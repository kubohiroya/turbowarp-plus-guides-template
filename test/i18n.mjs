import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {strToU8, zipSync} from 'fflate';
import {Catalog, localizeDocument, localizePresentation, localizeResult, localizeSprite, localizeSvg, readLocales} from '../src/i18n.mjs';
import {compareProjects} from '../src/locale-check.mjs';
import {dslBuilder, lessonWorkspace} from '../src/specialist-build.mjs';

const strings = [{ja: 'プラとモコ', en: 'Pura and Moko'}, {ja: 'プラ', en: 'Pura'}, {ja: '題', en: 'Title'}, {ja: '確かめる', en: 'check'}, {ja: '押す', en: 'Press'}];
const source = {presentation: {chatTitle: 'プラとモコ', speakers: {Pura: {name: 'プラ'}}}, variables: {title: '題'}, scenes: {motivation: [
    {'Pura.say': {anchor: 'a', text: ['まず', {span: {text: '見る', style: 'keyword'}}], figure: {asset: 'x', alt: '図', caption: '説明'}}},
    {broadcastMessageAndWait: '確かめる'}]}};
const wording = () => ({lines: {a: {ja: 'まず見る', en: ['First ', {span: {text: 'look', style: 'keyword'}}],
    figure: {alt: {ja: '図', en: 'Figure'}, caption: {ja: '説明', en: 'Caption'}}}}});
const run = edit => {
    const document = structuredClone(source), words = wording();
    edit?.(document, words);
    return localizeDocument(document, words, new Catalog('unit', strings), 'unit');
};

test('translation replaces wording and keeps the script structure', () => {
    const document = run();
    assert.equal(document.presentation.speakers.Pura.name, 'Pura');
    assert.equal(document.scenes.motivation[0]['Pura.say'].text[1].span.text, 'look');
    assert.equal(document.scenes.motivation[0]['Pura.say'].figure.alt, 'Figure');
    assert.equal(document.scenes.motivation[1].broadcastMessageAndWait, 'check');
    assert.equal(source.variables.title, '題');
});

test('missing, extra, stale and untranslated wording is rejected', () => {
    assert.throws(() => run((_, w) => { delete w.lines.a; }), /missing translation/);
    assert.throws(() => run((_, w) => { w.lines.b = w.lines.a; }), /removed lines/);
    assert.throws(() => run(d => { d.scenes.motivation[0]['Pura.say'].text = 'もう一度見る'; }), /Japanese source changed/);
    assert.throws(() => run((_, w) => { w.lines.a.en = '見る'; }), /untranslated text/);
    assert.throws(() => run((_, w) => { w.lines.a.en = 'First look'; }), /inline styles differ/);
    assert.throws(() => run(d => { d.variables.title = '新しい題'; }), /no translation for: 新しい題/);
    assert.throws(() => new Catalog('x', [{ja: '題', en: 'A'}], [{ja: '題', en: 'B'}]), /conflicting/);
    assert.throws(() => localizeSvg('<text>題</text>', [], 'x'), /no translation/);
    assert.throws(() => localizeSvg('<text>1</text>', [{ja: '題', en: 'Title'}], 'x'), /removed labels/);
    assert.equal(localizeSvg('<text x="1">題</text>', [{ja: '題', en: 'A & B'}], 'x'), '<text x="1">A &amp; B</text>');
});

test('sprite IDs survive translation, and feature guide links switch language', () => {
    const catalog = new Catalog('x', [{ja: '得点', en: 'score'}]);
    const sprite = localizeSprite({name: '得点', variables: {'v-得点': ['得点', 0]}, blocks: {a: {fields: {VARIABLE: ['得点', 'v-得点']}}}}, catalog);
    assert.deepEqual(sprite, {name: 'score', variables: {'v-得点': ['score', 0]}, blocks: {a: {fields: {VARIABLE: ['score', 'v-得点']}}}});
    const features = 'https://kubohiroya.github.io/turbowarp-plus-guides-editor/features/';
    const result = localizePresentation({actors: {}, operationWaits: {'確かめる': {target: 'project.search', message: '押す'}},
        annotations: {a: {links: [{label: 'A', url: features + 'search/#x'}, {label: 'B', url: 'https://example.com/'},
            {label: 'C', url: 'https://example.com/course/'}]}}}, new Catalog('x', [...strings, {ja: 'https://example.com/course/', en: 'https://example.com/course/en/'}]));
    assert.deepEqual(result.operationWaits, {check: {target: 'project.search', message: 'Press'}});
    assert.deepEqual(result.annotations.a.links.map(l => l.url), [features + 'search/index.en.html#x', 'https://example.com/', 'https://example.com/course/en/']);
});

test('the inspector watches the translated sprite and data', () => {
    const inspection = {target: '実習', name: '数列', view: 'array', tab: 'values', focus: {from: 2, to: 4}}, source = {annotations: {}, operationWaits: {}, inspection};
    const result = localizePresentation(source, new Catalog('x', [{ja: '実習', en: 'Practice'}, {ja: '数列', en: 'numbers'}]));
    assert.deepEqual(result.inspection, {...inspection, target: 'Practice', name: 'numbers'});
    assert.equal(source.inspection.target, '実習');
});

test('courses without translations have no locales, and result figures are translated', async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'locale-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    assert.deepEqual(await readLocales(root), []);
    const folder = path.join(root, 'story/locales/en');
    await mkdir(folder, {recursive: true});
    await writeFile(path.join(folder, 'common.yml'), 'strings: [{ja: 得点, en: score}, {ja: 成功, en: pass}]\n');
    await writeFile(path.join(folder, 'u.yml'), 'strings: []\nlines: {a: {ja: あ, en: A, figure: {alt: {ja: 図, en: Alt}, caption: {ja: 説明, en: Caption}}}}\nresultLabels: [{ja: 後, en: After}]\n');
    assert.deepEqual(await readLocales(root), ['en']);
    const figure = await localizeResult(root, 'en', 'u', 'a', {alt: '図', caption: '説明', show: ['得点'], expect: {得点: '成功'}, do: [['key', 'd'], ['wait', 300], ['snap', '後']]});
    assert.deepEqual(figure, {alt: 'Alt', caption: 'Caption', show: ['score'], expect: {score: 'pass'}, do: [['key', 'd'], ['wait', 300], ['snap', 'After']]});
});

test('a translated project must keep the blocks and lose the Japanese', () => {
    const project = (name, script, edit) => {
        const target = (name, isStage = false) => ({name, isStage, blocks: {}, variables: {}, lists: {}, broadcasts: {}, comments: {}, costumes: [], x: 0, y: 0, layerOrder: 0});
        const practice = target(name);
        practice.blocks.hat = {opcode: 'event_whenflagclicked', next: null, parent: null, x: 1, y: 2, inputs: {}, fields: {}};
        practice.variables['v-得点'] = ['score', 0];
        // A sprite block can also use a variable of the stage, whose ID keeps the Japanese name.
        const stage = target('Stage', true);
        stage.variables['var-回数'] = ['count', 0];
        practice.blocks.reset = {opcode: 'data_setvariableto', next: null, parent: null, inputs: {}, fields: {VARIABLE: ['count', 'var-回数']}};
        const value = {targets: [stage, practice, target('Pura'), target('Moko'), target('Heading')],
            extensionStorage: {kubohiroyakamishibai4: {components: {kubohiroyakamishibairuntime4: {source: {text: script}}}}}};
        edit?.(practice);
        return zipSync({'project.json': strToU8(JSON.stringify(value))});
    };
    const japanese = project('実習', 'title: 題');
    compareProjects(japanese, project('Practice', 'title: Title'));
    assert.throws(() => compareProjects(japanese, project('実習', 'title: Title')), /Japanese left in 実習/);
    assert.throws(() => compareProjects(japanese, project('Practice', 'title: 題')), /Japanese left in the script/);
    assert.throws(() => compareProjects(japanese, project('Practice', 'title: Title', p => { p.blocks.hat.x = 5; })), /blocks differ/);
});

test('the shared builder takes each course layout', () => {
    assert.deepEqual(Object.keys(dslBuilder('.', {scale: () => 0.5})), ['buildDslLessons', 'buildAll', 'main']);
    const workspace = lessonWorkspace({targets: [{isStage: true, costumes: []}]}, 'p', 'd', 'Practice', 0.45);
    assert.equal(workspace.slices.workspace.panels['lesson-practice'].pane.code.scale, 0.45);
});
