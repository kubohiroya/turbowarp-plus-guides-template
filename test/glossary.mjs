// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyse, findTerms, linkGuidePage, parseGuide, readGlossary} from '../src/glossary.mjs';
import {buildGlossary} from '../src/specialist-glossary.mjs';

const temporary = async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'glossary-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    return root;
};

test('説明より前の使用を見つけ、同じ場面の問いかけは導入として許す', () => {
    const lesson = (id, lines) => ({entry: {id}, manifest: {title: id, sections: [
        {id: 'motivation', title: '動機', steps: lines.map(([line, text]) => ({id: line, actor: 'pura', text}))}]}});
    const glossary = {title: 't', scope: {units: ['a', 'b']}, guideBase: '', terms: [
        {id: 'commit', term: 'コミット', reading: 'こみっと', match: ['コミット'], definition: '', explained: [{unit: 'b', line: 'def'}]}]};
    const early = analyse(glossary, [lesson('a', [['x', 'コミットしよう']]), lesson('b', [['def', '記録することをコミットと呼ぶよ']])]);
    assert.equal(early.problems.length, 1);
    const leadIn = analyse(glossary, [lesson('a', [['x', '前置き']]), lesson('b', [['q', 'コミットって何？'], ['def', '記録することをコミットと呼ぶよ']])]);
    assert.deepEqual(leadIn.problems, []);
});

test('複数の説明・except・二つの用語への一致を扱う', () => {
    const lesson = (id, lines) => ({entry: {id}, manifest: {title: id, sections: [
        {id: 'motivation', title: '動機', steps: lines.map(([line, text]) => ({id: line, actor: 'pura', text}))}]}});
    const lessons = [lesson('a', [['def', 'Scratchの舞台をステージと呼ぶよ'], ['use', 'ステージをクリック']]),
        lesson('b', [['git', '次のコミットに入れることもステージと呼ぶよ'], ['more', 'ステージの背景を変える']])];
    const stage = {id: 'stage', term: 'ステージ', reading: 'すてーじ', match: ['ステージ'], definition: '', explained: [{unit: 'a', line: 'def'}, {unit: 'b', line: 'more', note: '背景'}]};
    const staging = {id: 'staging', term: 'ステージ（Git）', reading: 'すてーじ', match: ['ステージ'], definition: '', explained: [{unit: 'b', line: 'git'}]};
    const scope = {units: ['a', 'b']};
    // 同じ文字列に二つの用語が一致し、どちらか決めていない
    const ambiguous = analyse({title: 't', scope, guideBase: '', terms: [stage, staging]}, lessons);
    assert.ok(ambiguous.problems.some(p => p.includes('両方に一致')));
    // except で意味を決めると、説明の順序も出現箇所も用語ごとに分かれる
    const resolved = analyse({title: 't', scope, guideBase: '', terms: [
        {...stage, except: [{unit: 'b', line: 'git', reason: 'Gitのステージ'}]},
        {...staging, except: [{unit: 'a', line: 'def', reason: 'Scratchのステージ'}, {unit: 'a', line: 'use', reason: 'Scratchのステージ'}, {unit: 'b', line: 'more', reason: 'Scratchのステージ'}]}]}, lessons);
    assert.deepEqual(resolved.problems, []);
    const [s1, s2] = [...resolved.explanations.values()];
    assert.deepEqual(s1.map(p => p.line), ['def', 'more']);
    assert.equal(s1[1].note, '背景');
    assert.deepEqual(s2.map(p => p.line), ['git']);
    assert.deepEqual([...resolved.occurrences.values()].map(ps => ps.map(p => p.line)), [['def', 'use', 'more'], ['git']]);
    // 一致しないセリフを except に書くと、不要な except として知らせる
    const stale = analyse({title: 't', scope, guideBase: '', terms: [{...stage, except: [{unit: 'a', line: 'nope', reason: 'x'}]}]}, lessons);
    assert.ok(stale.problems.some(p => p.includes('except の a/nope がありません')));
    // explained が読む順でない
    const reversed = analyse({title: 't', scope, guideBase: '', terms: [{...stage, explained: [...stage.explained].reverse()}]}, lessons);
    assert.ok(reversed.problems.some(p => p.includes('読む順')));
});

test('機能ガイドの節を読む順に検査し、用語リンクを付け直せる', () => {
    const html = (body) => `<html><head><title>x</title></head><body><header>ヘッダーのコミット</header><main><p class="breadcrumb">パンくずのコミット</p><h1>保存</h1>${body}</main></body></html>`;
    const pages = [
        {page: 'save', title: '保存', file: '', html: html('<section id="a"><h2>保存する</h2><p>保存したらコミットします。</p></section><section id="b"><h2>記録</h2><p>変更を記録することをコミットと呼びます。コミットは何度でも。</p><!-- lesson-block:start --><p>コミット</p><!-- lesson-block:end --></section>')},
        {page: 'git', title: 'Git', file: '', html: html('<section id="c"><h2>履歴</h2><p>コミットを<code>コミット</code>で見ます。</p></section>')}];
    const term = {id: 'commit', term: 'コミット', reading: 'こみっと', match: ['コミット'], definition: ''};
    const base = {title: 't', scope: {units: ['none'], guidePages: ['save', 'git']}, guideBase: ''};
    // 節 a で、節 b の説明より前に使っている
    const early = analyse({...base, terms: [{...term, explained: [{page: 'save', anchor: 'b'}]}]}, [], pages);
    assert.ok(early.problems.some(p => p.includes('guide:save#b') && p.includes('guide:save#a')));
    // 説明がなければ、そう知らせる
    const missing = analyse({...base, terms: [{...term, explained: [{unit: 'none', line: 'x'}]}]}, [], pages);
    assert.ok(missing.problems.some(p => p.includes('機能ガイドに説明がありません')));
    // 節 a で説明すれば問題はない。パンくず・ヘッダー・講座への入口は読まない
    const ok = analyse({...base, terms: [{...term, explained: [{page: 'save', anchor: 'a'}]}]}, [], pages);
    assert.deepEqual(ok.problems, []);
    assert.deepEqual(ok.occurrences.get(ok.explanations.keys().next().value).map(p => p.line), ['a', 'b', 'c']);
    // 説明の節では dfn、ほかの節では最初の一つをリンクし、code の中は触らない。付け直しても同じ結果になる
    const once = linkGuidePage(pages[0], ok, '../../glossary.html');
    assert.match(once, /<dfn data-glossary id="dfn-commit"><a class="term" data-glossary href="\.\.\/\.\.\/glossary\.html#term-commit"[^>]*>コミット<\/a><\/dfn>します/);
    assert.equal((once.match(/class="term"/g) ?? []).length, 2);
    assert.equal(linkGuidePage({...pages[0], html: once}, ok, '../../glossary.html'), once);
    const other = linkGuidePage(pages[1], ok, '../../glossary.html');
    assert.match(other, /<code>コミット<\/code>/);
    assert.equal(parseGuide(once).segments.map(s => s.text).join('|'), parseGuide(pages[0].html).segments.map(s => s.text).join('|'));
});

test('長い用語を優先する', () => {
    const term = (id, word) => ({id, term: word, match: [word]});
    assert.deepEqual(findTerms('ローカルリポジトリ', [term('repository', 'リポジトリ'), term('local', 'ローカルリポジトリ')]).map(h => h.term.id), ['local']);
});

test('正本YAMLの書き間違いを読み込み時に止める', async t => {
    const root = await temporary(t), file = path.join(root, 'story/glossary.yml');
    await mkdir(path.dirname(file));
    const source = `title: t
scope:
  units: [a]
guideBase: ../
terms:
  - id: git
    term: Git
    reading: ぎっと
    match:
      - Git(?!Hub)
    definition: 記録
    explained:
      - unit: a
        line: x
`;
    const read = async yaml => { await writeFile(file, yaml); return readGlossary(root); };
    assert.equal((await read(source)).terms[0].id, 'git');
    await assert.rejects(read(source.replace('ぎっと', 'ギット')), /reading: ひらがな/);
    await assert.rejects(read(source.replace('(?!Hub)', '(?!Hub')), /match\[0\]: 正規表現/);
    await assert.rejects(read(source.replace('    term: Git\n', '    term: Git\n    tern: Git\n')), /知らない項目 tern/);
    await assert.rejects(read(source.replace('unit: a\n', 'unit: b\n')), /scope.units にない単元/);
});

test('専門講座の用語索引を作り、古くなった索引と使っていない語を見つける', async t => {
    const root = await temporary(t), docs = path.join(root, 'docs');
    await mkdir(path.join(docs, 'talk-lessons'), {recursive: true});
    await mkdir(path.join(root, 'story'));
    const terms = path.join(root, 'story/terms.tsv');
    await writeFile(terms, 'commit\tコミット\tこみっと\t変更の記録\n');
    await writeFile(path.join(docs, 'index.html'), '<main><h1>講座</h1></main>');
    await writeFile(path.join(docs, 'talk-lessons/index.html'), '<main><h1>目次</h1><ol><li><strong>プラ</strong>：コミットしよう</li></ol></main>');
    const course = {id: 'sample', title: '見本'};
    const source = JSON.stringify({kamishibai: '4.0', scenes: {motivation: [{'Pura.say': {anchor: 'first', text: 'コミットしよう'}}]}}, null, 2);
    const lessons = [{entry: {id: 'sample-a'}, source, manifest: {id: 'sample-a', title: '単元', sections: [
        {id: 'motivation', title: '動機', steps: [{id: 'first', actor: 'pura', text: 'コミットしよう'}]}]}}];
    assert.deepEqual(buildGlossary(root, course, lessons), ['../glossary.html', 'scripts/sample-a.html']);
    const page = await readFile(path.join(docs, 'talk-lessons/index.html'), 'utf8');
    assert.match(page, /id="sample-a--first"/);
    assert.match(page, /href="\.\.\/glossary\.html#term-commit"/);
    buildGlossary(root, course, lessons, true);
    await writeFile(terms, 'commit\tコミット\tこみっと\t別の説明\n');
    assert.throws(() => buildGlossary(root, course, lessons, true), /用語索引を再生成/);
    await writeFile(terms, 'commit\tコミット\tこみっと\t変更の記録\nmerge\tマージ\tまーじ\t統合\n');
    assert.throws(() => buildGlossary(root, course, lessons, true), /未使用語 マージ/);
});

test('check:glossary は講座のルートで動く', async t => {
    const cwd = await temporary(t);
    // 講座でない場所では、台本を読めずに止まる（コマンド名の誤りとは別の失敗）。
    assert.throws(() => execFileSync(process.execPath, [fileURLToPath(new URL('../cli.mjs', import.meta.url)), 'check:glossary'], {cwd, encoding: 'utf8', stdio: 'pipe'}),
        error => /course\.json/.test(error.stderr));
});
