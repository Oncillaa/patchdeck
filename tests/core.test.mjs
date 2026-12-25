import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {parsePatch,lookup,displayPath,safeLabel,reviewReport,markdown,limits} from '../src/core.js';import {demo} from '../src/demo.js';
const simple='--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new\n';
const diff=(name='file.txt',rows='-one\n+two')=>'diff --git a/'+name+' b/'+name+'\n--- a/'+name+'\n+++ b/'+name+'\n@@ -7 +8 @@ sample\n'+rows+'\n';
test('bundled demo is the exact redistributable fixture',async()=>assert.equal(demo,await readFile(new URL('../examples/reading-list.diff',import.meta.url),'utf8')));
test('synthetic patch has exact file, hunk and line totals',()=>{const p=parsePatch(demo);assert.deepEqual([p.files.length,p.hunks,p.added,p.removed],[4,4,15,3]);assert.deepEqual(p.files.map(f=>f.status),['modified','added','renamed','modified']);});
test('1-line implicit ranges preserve both line indices',()=>{const r=parsePatch(diff()).files[0].hunks[0].rows;assert.deepEqual(r,[{type:'-',a:7,b:null,text:'one'},{type:'+',a:null,b:8,text:'two'}]);});
test('plain diff paths are kept without stripping a/ and b/',()=>{const f=parsePatch(simple).files[0];assert.equal(f.old,'a/f');assert.equal(f.path,'b/f');});
test('plain multiple diffs including paths with spaces and timestamps',()=>{const g=parsePatch(simple+'--- old file\t2026-01-01\n+++ new file\t2026-01-02\n@@ -1 +1 @@\n-a\n+b\n');assert.deepEqual(g.files.map(displayPath),['b/f','new file']);});
test('UTF-8 BOM, CRLF and final line without newline are accepted',()=>{for(const text of ['\uFEFF'+simple,simple.replaceAll('\n','\r\n'),simple.trimEnd()])assert.equal(parsePatch(text).hunks,1);});
test('no-newline markers associate with each changed row',()=>{const f=parsePatch(diff('f','-one\n\\ No newline at end of file\n+two\n\\ No newline at end of file'));assert(f.files[0].hunks[0].rows.every(x=>x.noNewline));});
test('header-like text inside a hunk is not parsed as another file',()=>{const f=parsePatch(diff('f','--- old\n+++ new'));assert.equal(f.files.length,1);assert.deepEqual(f.files[0].hunks[0].rows.map(x=>x.text),['-- old','++ new']);});
test('empty added/deleted files and mode-only records do not invent lines',()=>{const f=parsePatch('diff --git a/empty b/empty\nnew file mode 100644\nindex 0..e\ndiff --git a/x b/x\ndeleted file mode 100644\ndiff --git a/m b/m\nold mode 100644\nnew mode 100755').files;assert.deepEqual(f.map(x=>x.status),['added','deleted','modified']);assert(f.every(x=>!x.hunks.length));});
test('rename with spaces retains old/new names',()=>{const f=parsePatch('diff --git a/a x b/b y\nsimilarity index 100%\nrename from a x\nrename to b y').files[0];assert.equal(f.old,'a x');assert.equal(f.path,'b y');});
test('Git-quoted UTF-8 bytes decode safely',()=>{const f=parsePatch(String.raw`diff --git "a/\320\260.txt" "b/\320\260.txt"
--- "a/\320\260.txt"
+++ "b/\320\260.txt"
@@ -1 +1 @@
-A
+B`);assert.equal(displayPath(f.files[0]),'а.txt');});
test('binary payloads are not interpreted as text hunks',()=>{const p=parsePatch('diff --git a/p.bin b/p.bin\nGIT binary patch\nliteral 4\nZx00\n'+diff());assert.equal(p.files[0].binary,true);assert.equal(p.hunks,1);});
test('binary summary records represent no textual change',()=>{const p=parsePatch('diff --git a/p b/p\nBinary files a/p and b/p differ');assert(p.files[0].binary);assert.equal(p.files[0].added,0);});
test('deletion path is the original name',()=>{const f=parsePatch('--- remove.me\n+++ /dev/null\n@@ -2 +1,0 @@\n-x').files[0];assert.equal(f.status,'deleted');assert.equal(displayPath(f),'remove.me');});
test('two-way zero ranges permit insertions',()=>{const f=parsePatch('--- /dev/null\n+++ new\n@@ -0,0 +1 @@\n+x').files[0];assert.equal(f.status,'added');assert.equal(f.hunks[0].rows[0].b,1);});
test('unsupported and partial input rejected',()=>{for(const s of ['hi','\0',diff().slice(0,-5),'diff --cc x\n@@@ -1 -1 +1 @@@','diff --git a/f b/f\ncopy from f\ncopy to g',diff()+'+surplus\n',simple.replace('@@ -1 +1','@@ -0 +1'),simple.replace('@@ -1 +1','@@ -999999999999999999 +1')])assert.throws(()=>parsePatch(s));});
test('enforces input ceilings before processing',()=>{for(const s of ['x'.repeat(limits.bytes+1),'Ж'.repeat(1+limits.bytes/2),'x\n'.repeat(limits.lines+1),simple+'x'.repeat(limits.line+1),diff().repeat(limits.files+1)])assert.throws(()=>parsePatch(s));});
test('paths stay inert even if an HTML-looking or relative label is passed',()=>{const p=parsePatch(diff('../<demo>.txt'));assert.equal(displayPath(p.files[0]),'../<demo>.txt');assert.equal(safeLabel('x\u202e.txt'),'x⟨U+202E⟩.txt');assert.equal(parsePatch(diff('__proto__')).files[0].path,'__proto__');});
test('file lookup is case-insensitive, literal and respects review filter',()=>{const p=parsePatch(demo),d=new Set(['f0']);assert.deepEqual(lookup(p.files,'STORE','done',d).map(x=>x.id),['f0']);assert.equal(lookup(p.files,'src','open',d).length,0);assert.equal(lookup(p.files,'','renamed').length,1);assert.equal(lookup(p.files,'[','all').length,0);});
test('review reports omit diff code and isolate notes by file/hunk',()=>{const p=parsePatch(demo),r=reviewReport(p,{notes:new Map([['f0','see hunk 2'],['f0h1','Review ordering']]),done:new Set(['f0'])});const out=JSON.stringify(r);assert(!out.includes('queue.sort'));assert.equal(r.files[0].reviewed,true);assert.deepEqual(r.files[0].notes,[{hunk:2,oldLine:29,newLine:32,note:'Review ordering'}]);assert(!r.files[1].reviewed);});
test('Markdown notes are fenced even with embedded Markdown fences',()=>{const p=parsePatch(simple);const r=reviewReport(p,{notes:new Map([['f0','A\n```\n#demo']]),done:new Set()});assert(markdown(r).includes('````text\nA\n```\n#demo\n````'));});
test('metadata-only binary paths containing a literal space-b-slash keep both identical names',()=>{
 const f=parsePatch('diff --git a/a b/x.bin b/a b/x.bin\nBinary files a/a b/x.bin and b/a b/x.bin differ\n').files[0];
 assert.equal(f.old,'a b/x.bin');assert.equal(f.path,'a b/x.bin');assert(f.binary);
});
test('preserves significant trailing spaces on unquoted Git paths',()=>{
 const f=parsePatch('diff --git a/trailing .txt  b/trailing .txt \n--- a/trailing .txt \t\n+++ b/trailing .txt \t\n@@ -1 +1 @@\n-a\n+b\n').files[0];
 assert.equal(f.old,'trailing .txt ');assert.equal(f.path,'trailing .txt ');
});
test('CR in changed lines of an LF-framed patch is content, unlike CRLF patch framing',()=>{
 const s='--- a/f\n+++ b/f\n@@ -1 +1 @@\n-one\r\n+one\n';
 for(const raw of [s,s.replaceAll('\n','\r\n')]){
  const rows=parsePatch(raw).files[0].hunks[0].rows;
  assert.equal(rows[0].text,'one\r');assert.equal(safeLabel(rows[0].text),'one⟨U+000D⟩');assert.equal(rows[1].text,'one');
 }
});
test('strict line limit includes final physical line without terminator',()=>{
 const full=simple.trimEnd();const count=full.split('\n').length;
 for(const suffix of ['','\n']){assert.throws(()=>parsePatch('p\n'.repeat(limits.lines-count+1)+full+suffix),/25,000 lines/);}
 assert.equal(parsePatch('p\n'.repeat(limits.lines-count)+full).hunks,1);
});
