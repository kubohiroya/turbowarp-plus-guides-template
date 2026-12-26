// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {strToU8, zipSync} from 'fflate';
import {checkVariablePanel} from '../src/variable-panel.mjs';

const hint = '上の「変数」';
const global = {sprite: null, id: 'score'};
const local = {sprite: 'A', id: 'visits'};
const stage = {isStage: true, variables: {score: ['得点', 0]}, lists: {}, blocks: {}};
const sprite = {isStage: false, name: 'A', variables: {}, lists: {visits: ['訪問記録', []]}, blocks: {}};
const monitor = {opcode: 'data_variable', id: 'score', spriteName: null, visible: true};
const list = {opcode: 'data_listcontents', id: 'visits', spriteName: 'A', visible: true};

function sb3({targets = [stage, sprite], monitors = [], items, text = ''} = {}) {
    const runtime = {source: {text}};
    const extensionStorage = {kubohiroyakamishibai4: {components: {kubohiroyakamishibairuntime4: runtime}}};
    const json = value => strToU8(JSON.stringify(value));
    const files = {'project.json': json({targets, monitors, extensionStorage})};
    if (items) files['tw-plus/workspace.json'] = json({slices: {variablePanel: {variables: items}}});
    return zipSync(files);
}

test('saved selections precede visible monitors, with overlap removed and owner retained', () => {
    const sample = sb3({items: [local], monitors: [monitor, list, {...monitor, id: 'hidden', visible: false}]});
    const built = sb3({items: [local, global], text: hint, monitors: [{opcode: 'sensing_timer', visible: true}]});
    assert.equal(checkVariablePanel(sample, built, {hint}), 2);
    for (const items of [undefined, [local], [global, local], [local, global, global], [local, {...global, sprite: 'A'}]]) {
        assert.throws(() => checkVariablePanel(sample, sb3({items})), /entries or order/);
    }
    assert.throws(() => checkVariablePanel(sample, sb3({items: [local, global], targets: [stage]})), /visits/);
    assert.throws(() => checkVariablePanel(sample, sb3({items: [local, global], targets: [stage, {...sprite, lists: {}}]})), /visits/);
});

test('a stage-only exercise moves saved variables and lists to the practice sprite', () => {
    const target = {...stage, lists: sprite.lists, blocks: {start: {opcode: 'event_whenflagclicked'}}};
    const sample = sb3({targets: [target], items: [global], monitors: [{...list, spriteName: null}]});
    const practice = {...target, isStage: false, name: '実習'};
    const items = [global, local].map(({id}) => ({sprite: '実習', id}));
    assert.equal(checkVariablePanel(sample, sb3({targets: [stage, practice], items})), 2);
});

test('rejects visible data monitors and old startup blocks, but allows authored controls', () => {
    for (const m of [monitor, list]) {
        assert.throws(() => checkVariablePanel(sb3(), sb3({monitors: [m]})), /Visible stage/);
    }
    for (const opcode of ['data_showvariable', 'data_showlist']) {
        const lesson = key => sb3({targets: [stage, {...sprite, blocks: {[key]: {opcode}}}]});
        assert.throws(() => checkVariablePanel(sb3(), lesson('practice-start-' + opcode)), /startup/);
        assert.equal(checkVariablePanel(lesson('user'), lesson('user')), 0);
    }
});

test('the optional guidance is required only for lessons that show values', () => {
    const sample = sb3({monitors: [monitor]});
    const lesson = sb3({items: [global], text: 'Choose Variables'});
    assert.equal(checkVariablePanel(sample, lesson, {hint: 'Choose Variables'}), 1);
    assert.throws(() => checkVariablePanel(sample, lesson, {hint}), /Missing variable panel hint/);
    assert.throws(() => checkVariablePanel(sb3(), sb3({text: hint}), {hint}), /Unexpected variable panel hint/);
});

test('CLI distinguishes missing output from a lesson without an exercise', async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'variable-panel-'));
    t.after(() => rm(cwd, {recursive: true, force: true}));
    const run = (...args) => execFileSync(process.execPath,
        [join(import.meta.dirname, '../cli.mjs'), 'check:variable-panel', ...args], {cwd, encoding: 'utf8', stdio: 'pipe'});
    await mkdir(join(cwd, 'story'));
    await mkdir(join(cwd, 'docs/work'), {recursive: true});
    const lessons = [{id: 'chapter_01', presentation: 'a.json'}];
    await writeFile(join(cwd, 'story/course.json'), JSON.stringify({id: 'example', lessons}));
    const file = join(cwd, 'story/a.json');
    await writeFile(file, '{}');
    assert.match(run(), /SKIP: .*1 without exercise/);
    await writeFile(file, JSON.stringify({project: 'sample.sb3'}));
    await writeFile(join(cwd, 'docs/sample.sb3'), sb3({monitors: [monitor]}));
    assert.throws(() => run(), e => e.stderr.includes('example/chapter_01') && e.stderr.includes('ENOENT'));
    await writeFile(join(cwd, 'docs/work/chapter_01-4.0.sb3'), sb3({items: [global], text: hint}));
    assert.match(run('--hint', hint, '--expect-visible', '1'), /PASS: 1 exercises, 1 with panel entries, 1 items/);
    assert.throws(() => run('--expect-visible', '2'), e => e.stderr.includes('Unexpected number'));
    assert.throws(() => run('--unknown'));
});
