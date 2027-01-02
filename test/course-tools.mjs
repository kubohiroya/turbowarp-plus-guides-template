// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {preview} from '../src/preview.mjs';
import {stageSvg} from '../src/stage-svg.mjs';
import {tools} from '../src/result-figures.mjs';
import {starPractice} from '../src/talk-star-practice.mjs';
import {SpriteBuilder, block, times} from '../src/talk-sprite-builder.mjs';
import {staleAppVersionLabels, syncAppVersionLabels} from '../src/app-version-labels.mjs';
import {publish} from '../src/attach-figure.mjs';

const temporary = async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'pura-tools-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    return root;
};

test('preview serves docs only, with the headers a local editor needs', async t => {
    const root = await temporary(t);
    await mkdir(path.join(root, 'docs/work'), {recursive: true});
    await mkdir(path.join(root, 'docs/talk-lessons'));
    await writeFile(path.join(root, 'secret.html'), 'secret');
    await writeFile(path.join(root, 'docs/index.html'), 'top');
    await writeFile(path.join(root, 'docs/work/a.sb3'), 'sb3');
    await writeFile(path.join(root, 'docs/talk-lessons/a.sprite3'), 'sprite');
    await writeFile(path.join(root, 'docs/a.unknown'), 'x');
    const server = await preview(root, 0);
    t.after(async () => {server.close(); await once(server, 'close');});
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = (url, options) => fetch(base + url, {redirect: 'manual', ...options});
    const read = async (url, options) => {const r = await get(url, options); return [r.status, await r.text(), r.headers];};
    assert.deepEqual((await read('/')).slice(0, 2), [200, 'top']);
    assert.equal((await read('/..%2fsecret.html'))[0], 404);
    assert.equal((await read('/missing.html'))[0], 404);
    assert.equal((await read('/a.unknown'))[0], 404);
    assert.equal((await read('/', {method: 'POST'}))[0], 405);
    const [status, , headers] = await read('/work');
    assert.deepEqual([status, headers.get('location')], [302, '/work/']);
    const origin = async (url, value) => (await read(url, {headers: {origin: value}}))[2].get('access-control-allow-origin');
    assert.equal(await origin('/work/a.sb3', 'http://localhost:8601'), 'http://localhost:8601');
    assert.equal(await origin('/work/a.sb3', 'https://example.com'), null);
    assert.equal(await origin('/talk-lessons/a.sprite3', 'https://example.com'), '*');
});

test('star practice has stable names for lesson lines to point at', () => {
    const {target, check} = starPractice('course', 'unit', '題', 5, true);
    for (const id of ['def', 'key', 'call', 'hkey', 'hcall']) assert.ok(target.blocks[id], id);
    assert.deepEqual(Object.keys(target.blocks.call.inputs), ['count', 'gap']);
    assert.equal(check.variables['表示した数'], 5);
    for (const [id, b] of Object.entries(target.blocks)) for (const ref of [b.next, b.parent]) if (ref) assert.ok(target.blocks[ref], id);
});

test('reporter procedures and number shadows are kept', () => {
    const b = new SpriteBuilder('c', '題');
    const price = b.procedure('料金', ['個数'], [1], [block('procedures_return', {VALUE: times(b.argument('個数'), 2)})], 0, 0, {reporter: true});
    b.variable('料金'); b.stack([b.set('料金', {...price(3), numberShadow: true})]);
    const call = Object.values(b.target.blocks).find(x => x.opcode === 'procedures_call');
    const set = Object.values(b.target.blocks).find(x => x.opcode === 'data_setvariableto');
    assert.equal(call.mutation.return, '1');
    assert.deepEqual([set.inputs.VALUE[0], set.inputs.VALUE[2]], [3, [4, '']]);
});

test('result figure tools edit blocks by the names written in Japanese', () => {
    const {target} = starPractice('course', 'unit', '題');
    const t = tools(target, v => v === '最後の間隔' ? 'last gap' : v);
    target.variables[Object.keys(target.variables).find(k => target.variables[k][0] === '最後の間隔')][0] = 'last gap';
    t.set('call', 'count', 3);
    assert.equal(target.blocks.call.inputs.count[1][1], '3');
    assert.deepEqual(t.marks, ['call']);
    assert.equal(t.variable('最後の間隔')[0], 'last gap');
    assert.throws(() => t.variable('ない変数'), /No ない変数/);
});

test('stage pictures wrap English at words and Japanese by length', () => {
    const say = text => [...stageSvg({label: '', backdrop: '', monitors: [], sprites: [{name: 's', x: 0, y: 0, size: 100, direction: 90,
        style: 'all around', center: [0, 0], svg: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', say: text}]}).svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]).filter(Boolean);
    assert.deepEqual(say('Press the green flag'), ['Press the', 'green flag']);
    assert.deepEqual(say('あいうえおかきくけこさしすせそ'), ['あいうえおかきくけこさしすせ', 'そ']);
});

test('app version labels follow app-release.json', async t => {
    const root = await temporary(t);
    await cp(new URL('../starter/app-release.json', import.meta.url), path.join(root, 'app-release.json'));
    const {version} = JSON.parse(await readFile(path.join(root, 'app-release.json'), 'utf8'));
    await writeFile(path.join(root, 'NOTICE.md'), 'Kamishibai App 1.2.3\n');
    assert.deepEqual(await staleAppVersionLabels(root), ['NOTICE.md']);
    assert.deepEqual(await syncAppVersionLabels(root), ['NOTICE.md']);
    assert.equal(await readFile(path.join(root, 'NOTICE.md'), 'utf8'), `Kamishibai App ${version}\n`);
    assert.deepEqual(await staleAppVersionLabels(root), []);
});

test('a result figure is attached once and translations never touch the lesson', async t => {
    const root = await temporary(t), before = process.cwd();
    await mkdir(path.join(root, 'story/lessons'), {recursive: true});
    const source = 'title: t\nassets:\n  other:\n    kind: image\nlines:\n  - text: x\n    anchor: practice-1\n    waitFor: advance\n';
    await writeFile(path.join(root, 'story/lessons/a.yml'), source);
    process.chdir(root); t.after(() => process.chdir(before));
    const args = {course: {id: 'c'}, lesson: {id: 'c-a', source: 'lessons/a.yml'}, anchor: 'practice-1', svg: '<svg/>', figure: {alt: '説明', caption: '題'}};
    await publish({...args, locale: 'en'});
    assert.equal(await readFile('story/lessons/a.yml', 'utf8'), source);
    assert.equal(await readFile('story/locales/en/figures/results/a-practice-1.svg', 'utf8'), '<svg/>');
    await publish(args);
    const once = await readFile('story/lessons/a.yml', 'utf8');
    assert.match(once, /asset: result_a_practice_1/);
    await publish(args);
    assert.equal(await readFile('story/lessons/a.yml', 'utf8'), once);
});

test('figures of a block page are stored beside its lesson', async t => {
    const root = await temporary(t), before = process.cwd();
    await mkdir(path.join(root, 'story/blocks'), {recursive: true});
    await writeFile(path.join(root, 'story/blocks/a.yml'), 'title: t\nassets:\n  other:\n    kind: image\nlines:\n  - text: x\n    anchor: practice-1\n    waitFor: advance\n');
    process.chdir(root); t.after(() => process.chdir(before));
    await publish({course: {id: 'c'}, lesson: {id: 'block-a', source: 'blocks/a.yml'}, anchor: 'practice-1', svg: '<svg/>', figure: {alt: '説明', caption: '題'}});
    assert.equal(await readFile('story/blocks/figures/results/block-a-practice-1.svg', 'utf8'), '<svg/>');
    assert.match(await readFile('story/blocks/a.yml', 'utf8'), /loading: eager/);
});
