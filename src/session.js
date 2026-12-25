// A standard Web Crypto digest only identifies the exact patch a report belongs to.
// It is not a signature, an authorization check, encryption, or a secrecy feature.
import {displayPath} from './core.js';
const noteLimit=4000;
export const MAX_NOTES=160000,MAX_REVIEW_BYTES=4*1024*1024;
const prefix='Review: ';
function reject(s){throw new Error(prefix+s);}
export async function fingerprint(text,subtle=globalThis.crypto?.subtle){
  if(!subtle)return null;
  try {const bytes=new TextEncoder().encode(text);const digest=await subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');} catch{return null;}
}
export function updateNote(notes,key,raw){
  let remaining=MAX_NOTES;for(const [id,s] of notes){if(id!==key)remaining-=s.length;}
  const value=raw.slice(0,Math.min(noteLimit,Math.max(remaining,0)));
  if(value)notes.set(key,value);else notes.delete(key);
  return value;
}
export function restoreReview(patch,id,raw){
  if(typeof raw!=='string'||raw.length>MAX_REVIEW_BYTES||new TextEncoder().encode(raw).length>MAX_REVIEW_BYTES)reject('report exceeds 4 MiB.');
  let report;try {report=JSON.parse(raw);}catch{reject('invalid JSON file.');}
  if(!id||!report||report.format!=='patchdeck.review.v1'||report.patchId!==id||!Array.isArray(report.files))reject('this report does not match the selected patch.');
  if(report.files.length!==patch.files.length)reject('inconsistent file list.');
  const notes=new Map(),done=new Set();let budget=MAX_NOTES;
  const add=(key,text)=>{if(typeof text!=='string'||text.length>noteLimit||(budget-=text.length)<0)reject('invalid or oversized note.');if(text)notes.set(key,text);};
  for(let i=0;i<patch.files.length;i++){
    const f=patch.files[i],r=report.files[i];
    if(!r||r.path!==displayPath(f)||r.change!==f.status||r.binary!==f.binary||typeof r.reviewed!=='boolean'||!Array.isArray(r.notes)||r.notes.length>f.hunks.length)reject('inconsistent file list.');
    if(r.reviewed)done.add(f.id);add(f.id,r.fileNote);const seen=new Set();
    for(const n of r.notes){
      if(!n||!Number.isInteger(n.hunk)||n.hunk<1||n.hunk>f.hunks.length||seen.has(n.hunk))reject('invalid hunk reference.');
      const h=f.hunks[n.hunk-1];if(n.oldLine!==h.oldStart||n.newLine!==h.newStart)reject('invalid hunk reference.');
      seen.add(n.hunk);add(h.id,n.note);
    }
  }
  return {notes,done};
}
