import {test} from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import fs from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {parsePatch,displayPath} from '../src/core.js';
const gitAvailable=spawnSync('git',['--version']).status===0;
test('real git diff parses UTF-8 filenames, blank lines, deletion and no final newline',{skip:!gitAvailable},async t=>{
 const dir=await fs.mkdtemp(join(tmpdir(),'patchdeck-fixture-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const git=(...args)=>{const a=spawnSync('git',args,{cwd:dir,encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_NOSYSTEM:'1'}});assert.equal(a.status,0,a.stderr);return a.stdout;};
 git('init','-q');await fs.writeFile(join(dir,'кино file.txt'),'before\n\nkeep\nold end');await fs.writeFile(join(dir,'gone.txt'),'gone\n');git('add','--','.');
 await fs.writeFile(join(dir,'кино file.txt'),'after\n\nkeep\nnew end');await fs.unlink(join(dir,'gone.txt'));
 const p=parsePatch(git('diff','--no-ext-diff','--no-color'));assert.equal(p.files.length,2);const f=p.files.find(f=>displayPath(f)==='кино file.txt');assert.equal(f.added,2);assert.equal(f.removed,2);assert(f.hunks[0].rows.some(x=>x.noNewline));assert.equal(p.files.find(f=>f.status==='deleted').old,'gone.txt');
});
