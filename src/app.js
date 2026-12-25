import {parsePatch,displayPath,safeLabel,lookup,reviewReport,markdown,limits} from './core.js';
import {getLocale,setLocale,t,count,errorText} from './i18n.js';
import {fingerprint,MAX_REVIEW_BYTES,restoreReview,updateNote} from './session.js';
import * as offline from './offline.js';
import {demo} from './demo.js';
const $=id=>document.getElementById(id);
const e=(tag,cls='',value='')=>{const n=document.createElement(tag); if(cls)n.className=cls; n.textContent=value; return n;};
const btn=(txt,fn,cls='btn')=>{const b=e('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b;};
const state={patch:null,src:'',sourceKind:'file',fingerprint:null,selected:'',h:0,page:0,only:false,done:new Set(),notes:new Map(),dirty:false};
const pageSize=100;
const visibleFiles=()=>lookup(state.patch.files,$('find').value,$('filter').value,state.done);
const selected=()=>state.patch.files.find(f=>f.id===state.selected);
const note=(id,v)=>{const applied=updateNote(state.notes,id,v);state.dirty=true;if(applied!==v)announce(t('Session note limit reached.'));return applied;};
function announce(s){$('live').textContent=s;}
function load(patch,name,kind='file',id=null,restored=null) {
  Object.assign(state,{patch,src:safeLabel(name),sourceKind:kind,fingerprint:id,selected:patch.files[0].id,h:0,page:0,only:false,done:new Set(),notes:restored?.notes??new Map(),dirty:false});
  if(restored)state.done=restored.done;
  $('find').value='';$('filter').value='all';$('source').textContent=state.src;
  $('delta').replaceChildren(e('span','add','+'+patch.added),document.createTextNode('  /  '),e('span','del','−'+patch.removed));
  render();announce(getLocale()==='ru'?'Загружено: '+count(patch.files.length,'file')+'.':'Loaded '+count(patch.files.length,'file')+'.');
}
function render(){
  $('source').textContent=state.sourceKind==='file'?state.src:t(state.src);$('changes').textContent=count(state.patch.files.length,'file')+' · '+count(state.patch.hunks,'hunk');
  const view=visibleFiles();if(!view.some(f=>f.id===state.selected)){state.selected=view[0]?.id||'';state.h=0;state.page=0;}
  $('progress').textContent=state.done.size+' / '+state.patch.files.length;$('file-count').textContent=state.patch.files.length;
  const list=$('files');list.replaceChildren();
  for(const f of view){const p=displayPath(f),at=p.lastIndexOf('/'),name=p.slice(at+1),dir=p.slice(0,at+1);
    const b=e('button','file'+(f.id===state.selected?' active':''));b.title=p;b.dataset.file=f.id;if(f.id===state.selected)b.setAttribute('aria-current','true');
    const textNode=e('span','filetext');textNode.append(e('strong','',name),e('small','',dir||'./'));
    b.append(e('span','kind '+f.status,({added:'+',modified:'~',renamed:'↗',deleted:'−'})[f.status]),textNode,e('span','tick',state.done.has(f.id)?'✓':''));
    b.setAttribute('aria-label',p+', '+t(f.status)+(state.done.has(f.id)?', '+t('reviewed'):''));b.addEventListener('click',()=>{const hadFocus=document.activeElement===b;state.selected=f.id;state.h=0;state.page=0;render();if(window.innerWidth<=720)$('work').focus();else if(hadFocus)document.querySelector('[data-file="'+f.id+'"]')?.focus({preventScroll:true});});list.append(b);}
  if(!view.length)list.append(e('p','empty',t('No matching files.')));
  renderFile();
}
function renderFile(){
  const f=selected();const noFile=!f;
  $('reviewed').hidden=noFile;$('toolbar').hidden=noFile||!f.hunks.length;document.querySelector('.file-notes').hidden=noFile;
  if(!f){$('file-index').textContent=t('02 / READER');$('file-title').textContent=t('Nothing selected');$('file-meta').textContent=t('Clear your filters to return to the patch.');$('diff').replaceChildren(btn(t('Reset filters'),()=>{$('find').value='';$('filter').value='all';render();},'btn reset'));return;}
  const idx=state.patch.files.indexOf(f)+1;$('file-index').textContent=t('02 / READER')+'     ·     '+t('FILE')+' '+String(idx).padStart(2,'0')+' '+t('OF')+' '+String(state.patch.files.length).padStart(2,'0');
  $('file-title').textContent=displayPath(f);$('file-meta').textContent=[t(f.status),f.binary?t('binary'):null,count(f.hunks.length,'hunk'),'+'+f.added+' / −'+f.removed].filter(Boolean).join('   ·   ');
  $('reviewed').textContent=state.done.has(f.id)?t('✓ Reviewed'):t('○ Mark reviewed');$('reviewed').setAttribute('aria-pressed',String(state.done.has(f.id)));
  $('file-note').value=state.notes.get(f.id)||'';const select=$('hunk-select');select.replaceChildren(...f.hunks.map((h,i)=>{const o=e('option','',''+(i+1)+' / '+f.hunks.length);o.value=i;return o;}));select.value=state.h;
  $('unified').setAttribute('aria-pressed',String(!state.only));$('changeonly').setAttribute('aria-pressed',String(state.only));renderDiff();
}
function renderDiff(){
  const f=selected(),target=$('diff');target.replaceChildren();if(!f)return;
  if(!f.hunks.length){const b=e('div','metadata');b.append(e('div','eyebrow',t('FILE RECORD')),e('h3','',f.binary?t('Binary change'):t('Metadata change')));
    if(f.status==='renamed')b.append(e('p','',safeLabel(f.old)+'  →  '+displayPath(f)));
    for(const s of f.metadata)b.append(e('p','mono',s));
    b.append(e('p','muted',f.binary?t('Binary contents are not displayed or decoded.'):t('This file has no textual hunks.')));target.append(b);return;}
  const h=f.hunks[state.h]; const view=state.only?h.rows.filter(x=>x.type!==' '):h.rows;
  const pages=Math.max(1,Math.ceil(view.length/pageSize));state.page=Math.max(0,Math.min(pages-1,state.page));
  const cap=e('div','hunk-cap');cap.append(e('b','',t('HUNK')+' '+String(state.h+1).padStart(2,'0')),e('code','','@@ −'+h.oldStart+','+h.oldCount+' +'+h.newStart+','+h.newCount+' @@'),e('span','section-label',safeLabel(h.section)));
  const wrap=e('div','code-wrap');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',t('Code diff, scroll horizontally to see long lines'));
  const code=e('table','code');const th=e('thead'),hdr=e('tr');for(const lab of ['Old','New','±','Line'])hdr.append(e('th','',t(lab)));th.append(hdr);const tb=e('tbody');
  for(const r of view.slice(state.page*pageSize,(state.page+1)*pageSize)){const tr=e('tr',r.type==='+'?'plus':r.type==='-'?'minus':'');tr.append(e('td','ln',r.a??''),e('td','ln',r.b??''),e('td','op',r.type),e('td','content',safeLabel(r.text.replaceAll('\t','    '))));tb.append(tr);if(r.noNewline){const nr=e('tr','marker');const td=e('td','',t('No newline at end of file'));td.colSpan=4;nr.append(td);tb.append(nr);}}
  code.append(th,tb);wrap.append(code);target.append(cap,wrap);
  if(!view.length)target.append(e('p','empty',t('No changed rows in this hunk.')));
  if(pages>1){const p=e('div','paging');const back=btn(t('← Previous'),()=>{state.page--;renderDiff();},'mini'),next=btn(t('Next →'),()=>{state.page++;renderDiff();},'mini');back.disabled=state.page===0;next.disabled=state.page===pages-1;p.append(back,e('span','',t('Page')+' '+(state.page+1)+' / '+pages),next);target.append(p);}
  const hn=e('details','hnote');const oldNote=state.notes.get(h.id)||'';hn.open=!!oldNote;const summary=e('summary','',oldNote?t('Hunk note · saved in session'):t('Add a note to this hunk'));
  const ta=e('textarea');ta.maxLength=4000;ta.rows=2;ta.value=oldNote;ta.placeholder=t('What needs another look?');ta.setAttribute('aria-label',t('Note for hunk')+' '+(state.h+1));ta.addEventListener('input',()=>{const value=note(h.id,ta.value);if(ta.value!==value)ta.value=value;summary.textContent=ta.value?t('Hunk note · saved in session'):t('Add a note to this hunk');});hn.append(summary,ta);target.append(hn);
}
$('find').addEventListener('input',render);$('filter').addEventListener('change',render);
$('hunk-select').addEventListener('change',()=>{state.h=+$('hunk-select').value;state.page=0;renderDiff();});
$('unified').onclick=()=>{state.only=false;state.page=0;renderFile();};$('changeonly').onclick=()=>{state.only=true;state.page=0;renderFile();};
$('reviewed').onclick=()=>{const f=selected();if(state.done.has(f.id))state.done.delete(f.id);else state.done.add(f.id);state.dirty=true;render();announce(t('Review status updated.'));};
$('file-note').oninput=()=>{if(selected()){const field=$('file-note'),value=note(selected().id,field.value);if(field.value!==value)field.value=value;}};
const modal=$('modal'),body=$('modal-body');modal.setAttribute('aria-labelledby','modal-title');$('close').onclick=()=>modal.close();
function show(k,title){$('modal-kicker').textContent=k;$('modal-title').textContent=title;body.replaceChildren();modal.showModal();}
function openImport(){
  show(t('SOURCE / INPUT'),t('Import a patch'));body.append(e('p','desc',t('Choose a UTF-8 diff file or paste its text. Everything stays in this tab. Maximum 2 MiB.')));
  if(state.dirty)body.append(e('p','warning',t('A successful import replaces the current review, including your notes. Export first if you need them.')));
  const chooser=e('input','fileinput');chooser.type='file';chooser.id='choose-patch';chooser.setAttribute('aria-label',t('Choose local patch file'));
  const lbl=e('label','field',t('Or paste unified diff'));lbl.htmlFor='paste';const ta=e('textarea','paste');ta.id='paste';ta.placeholder='diff --git a/… b/…';ta.rows=5;ta.spellcheck=false;ta.maxLength=limits.bytes+1;
  const resume=e('details','resume');resume.append(e('summary','',t('Restore notes from a previous JSON export')));
  const rinfo=e('p','desc',t('Optional: select an exported review and the exact original patch. Nothing is sent to a server.'));
  const rfile=e('input','fileinput');rfile.type='file';rfile.id='choose-report';rfile.accept='.json,application/json';rfile.setAttribute('aria-label',t('Choose review JSON'));resume.append(rinfo,rfile);
  const msg=e('p','error');msg.setAttribute('role','alert');const use=btn(t('Review patch'),run,'btn primary');let active=true;
  const close=()=>{active=false;modal.removeEventListener('close',close);};modal.addEventListener('close',close);
  async function run(){msg.textContent='';use.disabled=true;
    try{const file=chooser.files[0];if(file&&ta.value.trim())throw new Error('Choose a file or paste text, not both.');if(!file&&!ta.value.trim())throw new Error('Choose a file or paste a unified diff first.');if(file&&file.size>limits.bytes)throw new Error('Patch exceeds the 2 MiB limit.');
    const content=file?new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()):ta.value, patch=parsePatch(content);
    const id=await fingerprint(content);const reportFile=rfile.files[0];let restored=null;
    if(reportFile){if(reportFile.size>MAX_REVIEW_BYTES)throw new Error('Review: report exceeds 4 MiB.');if(!id)throw new Error('Restore requires HTTPS or localhost.');restored=restoreReview(patch,id,await reportFile.text());}
    if(active&&modal.open){load(patch,file?file.name:'Pasted patch',file?'file':'paste',id,restored);modal.close();}}
    catch(err){if(active)msg.textContent=errorText(err instanceof TypeError?'Unsupported text encoding. Use UTF-8.':err.message||'Could not read the patch.');}finally{use.disabled=false;}}
  body.append(chooser,lbl,ta,resume,msg,use);ta.focus();
}
$('import').onclick=openImport;
function download(name,value,mime){const blob=new Blob([value],{type:mime}),url=URL.createObjectURL(blob),a=e('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('export').onclick=()=>{show(t('REVIEW / OUTPUT'),t('Export your review'));body.append(e('p','desc',t('Download review status, file names and notes. Patch source lines are not included. Check notes and names for secrets before sharing.')));
 if(!state.fingerprint)body.append(e('p','warning',t('Patch identity is unavailable. The JSON can be read but cannot restore this session.')));
 const report=reviewReport(state.patch,state);const row=e('div','export-row');row.append(btn('↓ Markdown (.md)',()=>{download('patchdeck-review.md',markdown(report),'text/markdown;charset=utf-8');announce(t('Markdown export created.'));},'btn primary'),btn('↓ JSON (.json)',()=>{download('patchdeck-review.json',JSON.stringify(report,null,2)+'\n','application/json');announce(t('JSON export created.'));}));body.append(row);};
$('info').onclick=()=>{show(t('FIELD MANUAL / 01'),t('A private review desk'));body.append(e('p','desc',t('PatchDeck reads only files you pick or text you paste. It does not execute changes, fetch repositories or send patches anywhere. No analytics or account. Your inputs stay in memory.')),e('h3','',t('Format notes')),e('p','desc',t('Two-way Git and unified text diffs are supported. Binary changes and file modes appear as metadata. Combined merges, copy records, word/color diffs and applying patches are not supported.')),e('h3','',t('Session only')),e('p','desc',t('Closing or refreshing clears the review. Export your notes before leaving. Review notes may contain secrets; this is not a secret scanner.')));
  addOfflineControls();
};
function addOfflineControls(){
  const lead=e('p','desc',t('Optional: save only the public app files and sample for offline reopening. Your patch and notes are never cached.'));
  body.append(e('h3','',t('Offline access')),lead);
  if(!offline.available()){body.append(e('p','warning',t('Offline access needs HTTPS or localhost.')));return;}
  const msg=e('p','desc offline-status');msg.setAttribute('role','status');
  const control=btn(t('Checking…'),async()=>{
    control.disabled=true;msg.textContent=t('Checking…');
    try{if(await offline.enabled()){await offline.disable();control.textContent=t('Enable offline');msg.textContent=t('Offline files removed. Close this tab to finish.');}
    else{await offline.enable();control.textContent=t('Remove offline files');msg.textContent=t('Ready to reopen offline. You can also install from your browser menu.');}}
    catch(err){msg.textContent=t(err.message==='Another app already owns this offline scope.'?err.message:'Offline installation failed.');}
    finally{control.disabled=false;}
  });control.id='offline-action';control.disabled=true;body.append(control,msg);
  offline.enabled().then(yes=>{control.textContent=t(yes?'Remove offline files':'Enable offline');control.disabled=false;msg.textContent=t(yes?'This app is available offline.':'Offline caching is off.');}).catch(()=>{msg.textContent=t('Offline access unavailable in this browser.');});
}
window.addEventListener('beforeunload',event=>{if(state.dirty){event.preventDefault();event.returnValue='';}});
function labels(){
  document.documentElement.lang=getLocale();document.title='PatchDeck · '+t('Review bench');
  for(const n of document.querySelectorAll('[data-msg]'))n.textContent=t(n.dataset.msg);
  for(const n of document.querySelectorAll('[data-label]'))n.setAttribute('aria-label',t(n.dataset.label));
  for(const n of document.querySelectorAll('[data-placeholder]'))n.placeholder=t(n.dataset.placeholder);
  $('lang').textContent=getLocale()==='ru'?'EN':'RU';$('lang').setAttribute('aria-label',getLocale()==='ru'?'Switch to English':'Переключить на русский');
}
const explicit=new URLSearchParams(location.search).get('lang');
setLocale(explicit==='ru'||explicit==='en'?explicit:navigator.language.toLowerCase().startsWith('ru')?'ru':'en');labels();
$('lang').onclick=()=>{setLocale(getLocale()==='ru'?'en':'ru');labels();render();};
const demoPatch=parsePatch(demo);load(demoPatch,'Reading list · sample','sample');
fingerprint(demo).then(id=>{if(state.patch===demoPatch)state.fingerprint=id;});
