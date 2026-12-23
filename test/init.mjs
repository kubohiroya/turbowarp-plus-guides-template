import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
test('new courses pin the template checkout and do not overwrite existing work',async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'course-init-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const init=(...args)=>execFileSync(process.execPath,[join(root,'cli.mjs'),'init','sample',...args],{cwd,stdio:'pipe'});
    init();
    const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
    const read=async path=>JSON.parse(await readFile(join(cwd,'sample',path),'utf8'));
    const pkg=await read('package.json');
    assert.equal(pkg.dependencies['@kubohiroya/turbowarp-plus-guides-template'],
        'https://codeload.github.com/kubohiroya/turbowarp-plus-guides-template/tar.gz/'+sha);
    assert.equal((await read('story/course.json')).id,'sample');
    assert.throws(()=>init('--local'));
    assert.deepEqual(await read('package.json'),pkg);
});

test('packed CLI pins the npm version without a Git checkout',async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'packed-init-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const [archive]=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--pack-destination',cwd],{cwd:root,encoding:'utf8'}));
    execFileSync('tar',['-xzf',archive.filename],{cwd});
    const {symlink}=await import('node:fs/promises');
    await symlink(join(root,'node_modules'),join(cwd,'node_modules'),'dir');
    execFileSync(process.execPath,['package/cli.mjs','init','sample'],{cwd});
    const pkg=JSON.parse(await readFile(join(cwd,'sample/package.json'),'utf8'));
    assert.equal(pkg.dependencies[archive.name],archive.version);
});
