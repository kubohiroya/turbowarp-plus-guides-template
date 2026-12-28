import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));

function checkChromiumSetup(commands,check){
    const installs=commands.filter(cmd=>cmd?.includes('playwright install'));
    assert.deepEqual(installs,['npx --no-install playwright install --with-deps --only-shell chromium'],
        'Install only the Chromium headless shell and its system dependencies once');
    assert.ok(commands.indexOf(installs[0])<check,'Install Chromium before the browser test');
}

test('template CI installs only the headless shell before checking chapter links',async ()=>{
    const workflow=parse(await readFile(join(root,'.github/workflows/ci.yml'),'utf8'));
    const commands=workflow.jobs.test.steps.map(step=>step.run);
    checkChromiumSetup(commands,commands.indexOf('node --test test/browser/chapter-scroll.mjs'));
});

async function checkCourseCI(course,pkg){
    const workflow=parse(await readFile(join(course,'.github/workflows/course-ci.yml'),'utf8'));
    assert.ok(workflow.on.includes('push') && workflow.on.includes('pull_request'));
    assert.ok(workflow.on.includes('workflow_dispatch'));
    const deploy=workflow.jobs.deploy;
    const verify=workflow.jobs['verify-course'];
    const gate="github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && vars.PUBLISH_PAGES == 'true'";
    assert.equal(deploy.if,gate);
    assert.equal(deploy.needs,'verify-course');
    assert.equal(deploy.uses,'./.github/workflows/pages-deploy.yml');
    assert.equal(await readFile(join(course,deploy.uses),'utf8'),await readFile(join(root,deploy.uses),'utf8'));
    assert.deepEqual(deploy.permissions,{pages:'write','id-token':'write'});
    assert.equal(deploy.with.artifact_id,'${{ needs.verify-course.outputs.artifact_id }}');
    assert.equal(verify.outputs.artifact_id,'${{ steps.upload.outputs.artifact_id }}');
    const upload=verify.steps.at(-1);
    assert.equal(upload.id,'upload');
    assert.equal(upload.if,gate);
    assert.equal(upload.uses,'actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf');
    assert.equal(upload.with.path,'docs');
    const commands=verify.steps.map(step=>step.run);
    const build=commands.indexOf('npm run build');
    const panel=commands.indexOf('npm run check:variable-panel');
    assert.ok(build>=0 && panel>build,'Check the generated variable panel after building');
    assert.equal(pkg.scripts['check:variable-panel'],'pura-guides check:variable-panel');
    const check=commands.indexOf('npm run check:chapter-scroll');
    assert.ok(build>=0 && check>build,'Run the browser test after building the course');
    checkChromiumSetup(commands,check);
    const template=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
    assert.equal(pkg.devDependencies.playwright,template.devDependencies.playwright);
    assert.equal(pkg.scripts['check:chapter-scroll'],'pura-guides check:chapter-scroll');
}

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
    await checkCourseCI(join(cwd,'sample'),pkg);
    assert.throws(()=>init('--local'));
    assert.deepEqual(await read('package.json'),pkg);
});

test('packed CLI pins the npm version without a Git checkout',async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'packed-init-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const [archive]=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--pack-destination',cwd],{cwd:root,encoding:'utf8'}));
    assert.ok(archive.files.some(file=>file.path==='src/variable-panel.mjs'));
    assert.ok(archive.files.some(file=>file.path==='src/chapter-scroll.mjs'));
    assert.ok(!archive.files.some(file=>file.path==='starter/test/browser/chapter-scroll.mjs'));
    execFileSync('tar',['-xzf',archive.filename],{cwd});
    const {symlink}=await import('node:fs/promises');
    await symlink(join(root,'node_modules'),join(cwd,'node_modules'),'dir');
    execFileSync(process.execPath,['package/cli.mjs','init','sample'],{cwd});
    const pkg=JSON.parse(await readFile(join(cwd,'sample/package.json'),'utf8'));
    assert.equal(pkg.dependencies[archive.name],archive.version);
    await checkCourseCI(join(cwd,'sample'),pkg);
});
