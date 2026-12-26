import http from 'node:http';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep,extname} from 'node:path';
const base=fileURLToPath(new URL('.',import.meta.url));
const port=Number(process.env.PORT??4173);
const mount=process.env.BASE_PATH??'/';
if(!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(mount))throw new Error('BASE_PATH must be / or a slash-terminated simple path.');
const files=new Set(['index.html','src/app.js','src/core.js','src/i18n.js','src/session.js','src/offline.js','sw.js','manifest.webmanifest','icons/192.png','icons/512.png','src/demo.js','src/style.css','assets/rainline-hero.jpg','assets/rainline-loop.webp','docs/mark.svg','examples/reading-list.diff']);
const types={'.jpg':'image/jpeg','.webp':'image/webp','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.diff':'text/plain; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}try{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(!pathname.startsWith(mount)){res.writeHead(404);return res.end('Not found');}
 const path=pathname.slice(mount.length)||'index.html';
 if(!files.has(path)){res.writeHead(404);return res.end('Not found');}
 const full=resolve(base,path);if(!full.startsWith(resolve(base)+sep))throw new Error();
 const data=await fs.readFile(full);res.writeHead(200,{'Content-Type':types[extname(path)],'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Length':data.length});res.end(req.method==='HEAD'?undefined:data);
}catch{res.writeHead(400);res.end('Bad request');}});server.listen(port,'127.0.0.1',()=>console.log('PatchDeck: http://127.0.0.1:'+server.address().port+mount));
