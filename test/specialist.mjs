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
