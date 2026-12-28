import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import {Catalog, hasJapanese, localizeProject} from '../src/i18n.mjs';
import {translateActivity, translatePractice} from '../src/locale-course.mjs';
import {diagramIndex} from '../src/diagram-index-view.mjs';
import {activityPage} from '../src/activity-page.mjs';
import {translateScript, translator} from '../src/ui.mjs';

const words = [['得点', 'score'], ['練習', 'Drill'], ['成功', 'pass'], ['問い', 'Question'], ['正しい', 'Right'], ['違う', 'Wrong'], ['もう一度見よう', 'Look again'], ['理由', 'Reason'], ['ヒント1', 'Hint 1']].map(([ja, en]) => ({ja, en}));

test('a practice project keeps its IDs, also where a sprite uses a stage variable', () => {
    const project = {targets: [{isStage: true, name: 'Stage', variables: {'得点': ['得点', '']}, blocks: {}},
        {name: '練習', variables: {}, blocks: {a: {opcode: 'data_setvariableto', fields: {VARIABLE: ['得点', '得点']}, inputs: {VALUE: [1, [10, '成功']]}}}}],
    monitors: [{id: '得点', params: {VARIABLE: '得点'}}]};
    const pack = files => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
    const separate = JSON.parse(JSON.stringify(project).replaceAll('["得点","得点"]', '["得点","v1"]').replace('{"得点":["得点",""]}', '{"v1":["得点",""]}').replace('"id":"得点"', '"id":"v1"'));
    const result = JSON.parse(strFromU8(unzipSync(translatePractice(pack({'project.json': JSON.stringify(separate)}), new Catalog('x', words)))['project.json']));
    assert.deepEqual(result.targets[0].variables, {v1: ['score', '']});
    assert.deepEqual(result.targets[1].blocks.a.fields.VARIABLE, ['score', 'v1']);
    assert.deepEqual(result.targets[1].blocks.a.inputs.VALUE, [1, [10, 'pass']]);
    assert.deepEqual(result.monitors, [{id: 'v1', params: {VARIABLE: 'score'}}]);
    assert.ok(!hasJapanese(JSON.stringify(result)));
    assert.throws(() => translatePractice(pack({'project.json': JSON.stringify(separate), 'a.svg': '<title>図</title>'}), new Catalog('x', words)), /Japanese text in the picture/);
});

test('a name is translated also where the ID is the same text', () => {
    const block = {opcode: 'data_setvariableto', next: '得点', parent: null, fields: {VARIABLE: ['得点', '得点']}, inputs: {VALUE: [3, [12, '得点', '得点'], [10, '得点あり']], SUBSTACK: [2, '得点']}};
    const project = {targets: [{isStage: true, name: 'Stage', variables: {'得点': ['得点', '成功']}, lists: {bands: ['練習', ['得点あり']]}, broadcasts: {'得点': '得点'}, blocks: {a: block, '得点': [12, '得点', '得点', 1, 2]}}],
        monitors: [{id: '得点', params: {VARIABLE: '得点'}}, {id: 'bands', params: {LIST: '練習'}, value: ['得点あり']}]};
    const catalog = new Catalog('x', words, [{ja: '得点あり', en: 'scored'}]);
    assert.deepEqual(localizeProject(project, catalog), {targets: [{isStage: true, name: 'Stage', variables: {'得点': ['score', 'pass']}, lists: {bands: ['Drill', ['scored']]}, broadcasts: {'得点': 'score'},
        blocks: {a: {...block, fields: {VARIABLE: ['score', '得点']}, inputs: {VALUE: [3, [12, 'score', '得点'], [10, 'scored']], SUBSTACK: [2, '得点']}}, '得点': [12, 'score', '得点', 1, 2]}}],
    monitors: [{id: '得点', params: {VARIABLE: 'score'}}, {id: 'bands', params: {LIST: 'Drill'}, value: ['scored']}]});
});

test('writing in a picture is translated and the file gets the name of its new content', () => {
    const project = {targets: [{isStage: true, name: 'Stage', costumes: [{name: '練習', assetId: 'old', md5ext: 'old.svg'}, {name: '練習', assetId: 'keep', md5ext: 'keep.svg'}]}]};
    const files = unzipSync(translatePractice(zipSync({'project.json': strToU8(JSON.stringify(project)), 'old.svg': strToU8('<svg><text x="1">問い</text></svg>'), 'keep.svg': strToU8('<svg/>')}), new Catalog('x', words)));
    const [{assetId, md5ext}, kept] = JSON.parse(strFromU8(files['project.json'])).targets[0].costumes;
    const svg = strFromU8(files[md5ext]);
    assert.equal(svg, '<svg><text x="1">Question</text></svg>');
    assert.equal(assetId, createHash('md5').update(svg).digest('hex'));
    assert.equal(kept.md5ext, 'keep.svg');
    assert.deepEqual(Object.keys(files).sort(), [md5ext, 'keep.svg', 'project.json'].sort());
});

test('questions, records and the picture index have no Japanese left on a translated page', async () => {
    const item = {id: 'q', version: 1, lesson: 'one', anchor: 'a', type: 'single', difficulty: '基礎', minutes: 1, prompt: '問い', hints: ['ヒント1'],
        options: [{id: 'a', label: '正しい', feedback: '理由'}, {id: 'b', label: '違う', feedback: '理由'}], answer: ['a'], retry: 'もう一度見よう', explanation: '理由'};
    const translated = translateActivity(item, new Catalog('x', words));
    assert.deepEqual([translated.id, translated.answer, translated.options[0].label], ['q', ['a'], 'Right']);
    const lessons = [{entry: {id: 'one'}, source: ''}];
    const page = (await activityPage('.', lessons, {id: 'c', version: 1}, {locale: 'en', items: [translated]})).render('one');
    assert.ok(!hasJapanese(page.replace(/^\s*\/\/.*$/gm, '')), page.match(/.*[ぁ-んァ-ヶ一-龥].*/)?.[0]);
    assert.match(page, /Basic · 1 min: Question/);
    // The translated code still has to be valid JavaScript.
    assert.doesNotThrow(() => new Function(page.match(/<script type="module">([\s\S]*)<\/script>/)[1]));

    const units = [{id: 'one', number: 1, title: 'Title', topic: 'Part', project: 'p.sb3', launchHref: 'https://example.com/'}];
    const pictures = new Map([['one', [{category: 'Terms', src: 'a.svg', title: 'Title', description: 'D', captions: ['1', '2', '3']}]]]);
    assert.ok(!hasJapanese(diagramIndex(units, pictures, '', 'en')));
    assert.match(diagramIndex(units, pictures), /単元01<span class="di-name" hidden>　Title<\/span>を開く/);
    const script = await readFile(new URL('../assets/diagram-index.js', import.meta.url), 'utf8');
    assert.equal(translateScript(script), script);
    assert.doesNotThrow(() => new Function(translateScript(script, 'en')));
});

test('interface wording is complete or the build stops', () => {
    assert.equal(translator()('{title}を開いて始める ↗', {title: '題'}), '題を開いて始める ↗');
    assert.equal(translator('en')('{title}を開いて始める ↗', {title: 'A $& B'}), 'Open and start: A $& B ↗');
    assert.throws(() => translator('fr'), /No interface wording/);
    assert.throws(() => translator('en')('未知'), /no interface wording/);
    assert.throws(() => translateScript("const a = '未知';", 'en'), /no interface wording/);
    assert.throws(() => translateScript('const a = `未知`;', 'en'), /Japanese left/);
});
