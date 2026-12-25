// Paths are untrusted display labels, never filesystem locations or object keys.
export const limits = Object.freeze({bytes: 2 * 1024 * 1024, lines: 25000, files: 300, hunks: 4000, line: 12000});
const fail = reason => { throw new Error(reason); };
const enc = new TextEncoder();
const unquotePath = str => {
  const s = str; // Spaces are meaningful in Git paths.
  if (!s.startsWith('"')) return s;
  if (!s.endsWith('"')) fail('Invalid quoted path.');
  const data = [];
  const escapes = {t:9,n:10,r:13,'"':34,'\\':92,b:8,f:12,v:11,a:7};
  for(let i=1;i<s.length-1;) {
    if(s[i] !== '\\') {const c=String.fromCodePoint(s.codePointAt(i)); data.push(...enc.encode(c)); i+=c.length; continue;}
    i++; const oct = /^[0-3][0-7]{2}/.exec(s.slice(i));
    if(oct) {data.push(parseInt(oct[0],8)); i+=3;}
    else if(Object.hasOwn(escapes,s[i])) {data.push(escapes[s[i++]]);} else fail('Unsupported quoted path escape.');
  }
  return new TextDecoder().decode(Uint8Array.from(data));
};
function path(raw, side, git=false) {
  const s = unquotePath(raw.split('\t')[0]);
  if(!s || s.length>1024) fail('Missing or oversized file name.');
  return git && s.startsWith(side+'/') ? s.slice(2) : s;
}
const visible = s => s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, c => '⟨U+'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')+'⟩');
export const safeLabel = visible;
const ident = x => /^(?:0|[1-9]\d*)$/.test(x) && Number.isSafeInteger(+x) && +x<=2147483647;
export function parsePatch(input) {
  if(typeof input!=='string' || input.length>limits.bytes || enc.encode(input).length>limits.bytes) fail('Patch exceeds the 2 MiB limit.');
  if(input.includes('\0')) fail('Binary input is not a text patch.');
  const physical=input.replace(/^\uFEFF/,'').split('\n');
  if(physical.at(-1)==='')physical.pop();
  if(physical.length>limits.lines)fail('Patch exceeds 25,000 lines.');
  // A CR in the body of an LF-framed Git patch is file content, not framing.
  const structural=physical.find(line=>/^(?:diff --(?:git|cc|combined) |--- |@@)/.test(line));
  const lines=structural?.endsWith('\r')?physical.map(line=>line.endsWith('\r')?line.slice(0,-1):line):physical;
  if(lines.some(x=>x.length>limits.line)) fail('One patch line exceeds 12,000 characters.');
  const files=[]; let current, h, left=0, right=0, nHunks=0, binaryPayload=false;
  const begin = git => {if(files.length>=limits.files) fail('Patch exceeds 300 files.'); current={id:'f'+files.length, git, old:'', path:'', hunks:[], added:0, removed:0, status:'modified', binary:false, headerSeen:false, metadata:[]}; files.push(current); binaryPayload=false; return current;};
  const setMeta=s=>{if(current.metadata.length<24)current.metadata.push(safeLabel(s));};
  for(let i=0;i<lines.length;i++) {
    const s=lines[i];
    if(h) {
      if(s==='\\ No newline at end of file') { const row=h.rows.at(-1); if(!row)fail('Misplaced no-newline marker.'); row.noNewline=true; continue; }
      if(left || right) {
        const type=s[0], consumesOld=type===' '||type==='-', consumesNew=type===' '||type==='+';
        if ((!consumesOld&&!consumesNew)||(consumesOld&&!left)||(consumesNew&&!right)) fail('Hunk does not match its declared line counts (line '+(i+1)+').');
        const a=consumesOld?h.oldStart+h.oldCount-left--:null, b=consumesNew?h.newStart+h.newCount-right--:null;
        h.rows.push({type, a, b, text:s.slice(1)}); if(type==='-')current.removed++; if(type==='+')current.added++; continue;
      }
      h=undefined;
    }
    if(/^diff --(?:cc|combined) |^@@@/.test(s)) fail('Combined merge diffs are unsupported. Export a two-way unified diff.');
    if(s.startsWith('diff --git ')) {
      begin(true); const fields=s.slice(11);
      // Git does not quote names simply because they contain spaces. Prefer the ---/+++ pair below.
      const m=/^("(?:\\.|[^"\\])*"|a\/.*?) ("(?:\\.|[^"\\])*"|b\/.*)$/.exec(fields);
      if(m) {
        let oldRaw=m[1],newRaw=m[2];
        if(fields.startsWith('a/')){
          // For metadata-only Git records, unquoted paths may themselves contain " b/".
          for(let pos=fields.indexOf(' b/');pos>=0;pos=fields.indexOf(' b/',pos+1)){
            const first=fields.slice(0,pos),second=fields.slice(pos+1);
            if(first.slice(2)===second.slice(2)){oldRaw=first;newRaw=second;break;}
          }
        }
        current.old=path(oldRaw,'a',true);current.path=path(newRaw,'b',true);
      }
      continue;
    }
    if(binaryPayload) continue;
    if(s.startsWith('--- ')&&lines[i+1]?.startsWith('+++ ')) {
      if(!current || current.headerSeen || !current.git)begin(false);
      current.old=path(s.slice(4),'a',current.git); current.path=path(lines[++i].slice(4),'b',current.git);current.headerSeen=true;
      if(current.old==='/dev/null')current.status='added'; else if(current.path==='/dev/null')current.status='deleted'; continue;
    }
    if(!current) continue; // email or format-patch preamble
    if(s.startsWith('@@')) {
      const m=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: (.*))?$/.exec(s);
      if(!current.headerSeen||!m||![m[1],m[2]??'1',m[3],m[4]??'1'].every(ident))fail('Unsupported or invalid hunk header (line '+(i+1)+').');
      if(++nHunks>limits.hunks) fail('Patch exceeds 4,000 hunks.');
      left=+(m[2]??1); right=+(m[4]??1);
      if((left>0&&!+m[1]) || (right>0&&!+m[3])) fail('Non-empty range starts at line zero.');
      h={id:current.id+'h'+current.hunks.length, oldStart:+m[1],oldCount:left,newStart:+m[3],newCount:right,section:m[5]||'', rows:[]}; current.hunks.push(h); continue;
    }
    if(s==='GIT binary patch' || /^Binary files .+ differ$/.test(s)){current.binary=true; binaryPayload=s==='GIT binary patch'; continue;}
    if(s.startsWith('rename from ')){current.old=path(s.slice(12),'a');current.status='renamed';continue;}
    if(s.startsWith('rename to ')){current.path=path(s.slice(10),'b');current.status='renamed';continue;}
    if(s.startsWith('copy from ')||s.startsWith('copy to ')){fail('Git copy records are unsupported; generate a patch without copy detection.');}
    if(/^new file mode /.test(s))current.status='added'; if(/^deleted file mode /.test(s))current.status='deleted';
    if(/^(?:old mode |new mode |new file mode |deleted file mode |similarity index |dissimilarity index )/.test(s)){setMeta(s);continue;}
    if((s.startsWith('+')||s.startsWith('-')) && s!=='-- ' && current.hunks.length)fail('Unexpected line outside its hunk (line '+(i+1)+').');
  }
  if(left||right)fail('Truncated patch: incomplete hunk.');
  if(!files.length || files.some(f=>!f.path||!f.old))fail('No complete unified file header found. Use git diff --no-color.');
  if(files.some(f=>!f.hunks.length&&!f.binary&&!f.metadata.length&&!['added','renamed','deleted'].includes(f.status)))fail('Found an empty or unsupported file record.');
  return {files, added:files.reduce((s,x)=>s+x.added,0),removed:files.reduce((s,x)=>s+x.removed,0),hunks:nHunks};
}
export function displayPath(f){return safeLabel(f.path==='/dev/null'?f.old:f.path);}
export function lookup(files, term, kind='all', done=new Set()) {
  const q=term.trim().toLowerCase(); return files.filter(f=>(kind==='all'||(kind==='open'?!done.has(f.id):kind==='done'?done.has(f.id):f.status===kind))&&displayPath(f).toLowerCase().includes(q));
}
export function reviewReport(patch,state) {
  return {format:'patchdeck.review.v1',patchId:state.fingerprint??null,files:patch.files.map(f=>({path:displayPath(f),change:f.status,binary:f.binary,reviewed:state.done.has(f.id),notes:f.hunks.map((h,i)=>({hunk:i+1,oldLine:h.oldStart,newLine:h.newStart,note:state.notes.get(h.id)||''})).filter(n=>n.note.trim()),fileNote:state.notes.get(f.id)||''})),summary:{files:patch.files.length,hunks:patch.hunks,added:patch.added,removed:patch.removed}};
}
function block(s){const fence='`'.repeat(Math.max(3, ...[...s.matchAll(/`+/g)].map(m=>m[0].length+1))); return fence+'text\n'+s+'\n'+fence;}
export function markdown(report){let a=['# PatchDeck · review','',`${report.summary.files} files · ${report.summary.hunks} hunks · +${report.summary.added} / −${report.summary.removed}`, '']; for(const f of report.files){a.push(`## ${f.reviewed?'Reviewed':'Open'} · ${f.change}`, '',block(f.path),'');if(f.fileNote.trim())a.push('File note:', '',block(f.fileNote),'');for(const n of f.notes)a.push(`Hunk ${n.hunk} · old ${n.oldLine} / new ${n.newLine}`, '',block(n.note),'');} return a.join('\n');}
