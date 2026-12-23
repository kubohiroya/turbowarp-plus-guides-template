import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {parseDiagrams} from '../src/diagram-index.mjs';
import {addGuideNavigation} from '../src/guide-navigation.mjs';
import {buildLessonPages} from '../src/specialist-pages.mjs';
import {buildTalkAssets} from '../src/specialist-assets.mjs';
import {readCourse} from '../src/specialist-dsl.mjs';

test('specialist exports and four diagram categories', () => {
    for (const fn of [readCourse,buildLessonPages,buildTalkAssets]) assert.equal(typeof fn,'function');
    const row = ['unit','a=A b=B c=C',...Array(4).fill('用語/例/確認'),'a=A','a=A b=B c=C','a=A b=B'].join('\t');
    const diagrams = parseDiagrams('header\n'+row).get('unit');
    assert.equal(diagrams.length,4);
    assert.equal(diagrams[1].captions[0],'用語とは？');
    assert.throws(()=>parseDiagrams('header\n'+row+'\n'+row), /Invalid diagram row/);
});

test('script pages and real AI breadcrumbs are opt-in and idempotent',async t=>{
    const root = await mkdtemp(path.join(tmpdir(),'guide-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    const dir = path.join(root,'docs/talk-lessons');
    await mkdir(path.join(dir,'scripts'),{recursive:true});
    const pages = ['real-ai.html','scripts/1.html'].map(f=>path.join(dir,f));
    for (const f of pages) await writeFile(f,'<main></main>');
    await addGuideNavigation(root,'sample');
    assert.equal(await readFile(pages[1],'utf8'),'<main></main>');
    assert.doesNotMatch(await readFile(pages[0],'utf8'),/単元の目次/);
    for (let i=0;i<2;i++) await addGuideNavigation(root,'sample',{realAI:true,includeScripts:true});
    assert.match(await readFile(pages[0],'utf8'),/単元の目次/);
    assert.equal((await readFile(pages[1],'utf8')).match(/data-guide-up/g).length,1);
});

test('every navigated page carries one family header, outside its main content',async t=>{
    const root = await mkdtemp(path.join(tmpdir(),'guide-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    await mkdir(path.join(root,'docs'),{recursive:true});
    const page = name => path.join(root,'docs',name);
    await writeFile(page('index.html'),'<!doctype html><title>a</title><main><h1>a</h1></main>');
    await writeFile(page('body.html'),'<!doctype html><body class="b"><main><h1>b</h1></main></body>');
    await writeFile(page('titled.html'),'<!doctype html><title>c</title><header><h1>c</h1></header><main></main>');
    await writeFile(page('own.html'),'<body><turbowarp-plus-header></turbowarp-plus-header><main></main></body>');
    for (let i=0;i<2;i++) await addGuideNavigation(root,'sample');
    for (const name of ['index.html','body.html']) {
        const html = await readFile(page(name),'utf8');
        assert.equal(html.match(/<turbowarp-plus-header/g).length,1,name);
        assert.equal(html.match(/turbowarp-plus-site-header\/dist\/auto\.js/g).length,1,name);
        assert.ok(html.indexOf('</turbowarp-plus-header>') < html.indexOf('<main'),name);
        assert.match(html,/family-only[^>]*><a href="https:\/\/kubohiroya\.github\.io\/turbowarp-plus-packages\/"/,name);
        // The breadcrumb starts at the list of courses.
        const trail = html.match(/data-guide-up[^>]*>(.*?)<\/div>/s)[1];
        assert.doesNotMatch(trail,/specialists\.html|専門講座一覧/);
        assert.ok(trail.startsWith('<a href="https://kubohiroya.github.io/turbowarp-plus-packages/courses.html">全講座一覧</a>'),name);
    }
    assert.match(await readFile(page('titled.html'),'utf8'),/<\/title><turbowarp-plus-header.*<\/script><header><h1>/);
    assert.match(await readFile(page('body.html'),'utf8'),/<body class="b"><turbowarp-plus-header/);
    assert.equal((await readFile(page('own.html'),'utf8')).match(/<turbowarp-plus-header/g).length,1);
});
