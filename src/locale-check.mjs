// SPDX-License-Identifier: MPL-2.0
// Compare every translated project with its Japanese original, and check the translated pages.
import assert from 'node:assert/strict';
import {glob, readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8, unzipSync} from 'fflate';
import YAML from 'yaml';
import {hasJapanese, readLocales} from './i18n.mjs';

const practiceNames = project => new Set(project.targets.filter(t => !t.isStage).slice(0, -3).map(t => t.name));
const shape = project => project.targets.map(target => ({
    blocks: Object.fromEntries(Object.entries(target.blocks).map(([id, b]) => [id, Array.isArray(b) ? b[0] :
        {opcode: b.opcode, next: b.next, parent: b.parent, x: b.x, y: b.y, inputs: Object.keys(b.inputs), fields: Object.keys(b.fields)}])),
    variables: Object.keys(target.variables), lists: Object.keys(target.lists), broadcasts: Object.keys(target.broadcasts),
    comments: Object.keys(target.comments), x: target.x, y: target.y, layer: target.layerOrder}));
const strings = value => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];

/** Variables that every project gets from the Kamishibai App itself. */
const appVariables = ['ポーズ認識', 'チャージ'];

/** The same blocks, IDs and layout, and no Japanese in the practice, the script or the figures. */
export function compareProjects(japanese, translated, name = 'project') {
    const read = bytes => { const files = unzipSync(bytes); return {files, project: JSON.parse(strFromU8(files['project.json']))}; };
    const ja = read(japanese), en = read(translated);
    assert.deepEqual(shape(en.project), shape(ja.project), `${name}: blocks differ from the Japanese project`);
    const names = practiceNames(en.project);
    assert.ok(names.size, `${name}: missing practice sprite`);
    // An exercise can also bring variables, lists and messages of the stage.
    const shared = project => ['variables', 'lists', 'broadcasts'].flatMap(group => Object.values(project.targets[0][group] ?? {}).flatMap(strings));
    assert.deepEqual(shared(en.project).filter(text => hasJapanese(text) && !appVariables.includes(text)), [], `${name}: Japanese left on the stage`);
    // IDs come from the Japanese source; learners never see them. A sprite also uses those of the stage.
    const idsOf = target => ['variables', 'lists', 'broadcasts', 'blocks', 'comments'].flatMap(group => Object.keys(target[group] ?? {}));
    for (const target of en.project.targets.filter(t => names.has(t.name))) {
        const ids = new Set([...idsOf(en.project.targets[0]), ...idsOf(target)]);
        assert.deepEqual(strings(target).filter(text => hasJapanese(text) && !ids.has(text)), [], `${name}: Japanese left in ${target.name}`);
    }
    const {source} = en.project.extensionStorage.kubohiroyakamishibai4.components.kubohiroyakamishibairuntime4;
    assert.deepEqual(strings(YAML.parse(source.text)).filter(hasJapanese), [], `${name}: Japanese left in the script`);
    for (const [file, bytes] of Object.entries(en.files)) if (file.endsWith('.svg'))
        assert.deepEqual([...strFromU8(bytes).matchAll(/<text[^>]*>([^<]*)/g)].map(m => m[1]).filter(hasJapanese), [], `${name}: Japanese left in ${file}`);
}

export async function checkLocales(root) {
    const course = JSON.parse(await readFile(path.join(root, 'story/course.json'), 'utf8')), results = [];
    for (const locale of await readLocales(root)) {
        const written = (await readdir(path.join(root, 'story/locales', locale))).map(file => path.basename(file, '.yml'));
        const units = course.lessons.map(l => l.id).filter(id => written.includes(id));
        assert.ok(units.length, `${locale}: no translated units`);
        // The whole-course project exists once every unit is translated. Not every course builds one in Japanese.
        const whole = (await readdir(path.join(root, 'docs/work'))).includes(`${course.legacyName}-4.0.sb3`);
        const projects = whole && units.length === course.lessons.length ? [...units, course.legacyName] : units;
        for (const id of projects) compareProjects(await readFile(path.join(root, `docs/work/${id}-4.0.sb3`)),
            await readFile(path.join(root, `docs/${locale}/work/${id}-4.0.sb3`)), `${locale}/${id}`);
        const pages = [];
        for await (const file of glob('**/*.html', {cwd: path.join(root, 'docs', locale)})) pages.push(file);
        assert.ok(pages.includes('index.html'), `${locale}: no pages`);
        for (const page of pages) {
            const from = path.join(root, 'docs', locale, page), html = await readFile(from, 'utf8');
            for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
                if (/^(?:https?:|data:)/.test(link)) continue;
                const [file, hash] = link.split('#');
                const bytes = await readFile(file ? path.resolve(path.dirname(from), file) : from);
                if (hash) assert.equal(bytes.toString('utf8').split(`id="${hash}"`).length, 2, `${locale}/${page}: ${link}`);
            }
        }
        results.push({locale, projects: projects.length, pages: pages.length});
    }
    return results;
}
