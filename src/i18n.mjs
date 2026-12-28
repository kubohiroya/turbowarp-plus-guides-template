// SPDX-License-Identifier: MPL-2.0
// Localized lessons are derived from the Japanese source: story/locales/<locale>/*.yml only holds
// wording, so scenes, blocks, layout and guide targets cannot drift between languages.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {copyFile, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {lessonManifest} from './specialist-dsl.mjs';

/** Locales with wording in story/locales; none for a course that is only in Japanese. */
export async function readLocales(root) {
    const entries = await readdir(path.join(root, 'story/locales'), {withFileTypes: true}).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
    });
    return entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
}

// Includes Japanese punctuation and full-width signs such as 「」 and ＋.
const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\u3000-\u303f\uff01-\uff60]/u;
export const hasJapanese = (text) => japanese.test(text);

/** The spoken text without inline styles, as lessonManifest reads it. */
export const plain = (text) => typeof text === 'string' ? text :
    text.map((run) => typeof run === 'string' ? run : run.span?.text ?? run.ruby.base).join('');
const styles = (text) => typeof text === 'string' ? [] : text.flatMap((run) => run.span ? [run.span.style] : []);

/** Exact-match translations. Every lookup is recorded so that leftovers can be reported. */
export class Catalog {
    entries = new Map();
    used = new Set();
    where;
    constructor(where, ...groups) {
        this.where = where;
        for (const {ja, en} of groups.flatMap(group => group ?? [])) {
            assert.ok(ja && en, `${where}: incomplete translation: ${ja}`);
            assert.ok(!hasJapanese(en), `${where}: untranslated text: ${en}`);
            assert.ok(!this.entries.has(ja) || this.entries.get(ja) === en, `${where}: conflicting translations: ${ja}`);
            this.entries.set(ja, en);
        }
    }
    text(ja) {
        if (!hasJapanese(ja)) return ja;
        const found = this.entries.get(ja);
        assert.ok(found !== undefined, `${this.where}: no translation for: ${ja}`);
        this.used.add(ja);
        return found;
    }
    /** A page that has its own translation can be listed under strings with its URL as ja; guide pages switch by themselves. */
    link(url) {
        if (!this.entries.has(url)) return englishGuide(url);
        this.used.add(url);
        return this.entries.get(url);
    }
    unused(group = []) {return group.map(e => e.ja).filter(ja => !this.used.has(ja));}
}

/** Return the translation, unless its recorded Japanese no longer matches the source. */
export const current = (where, entry, source) => {
    assert.ok(entry, `${where}: missing translation`);
    assert.equal(entry.ja, source, `${where}: the Japanese source changed; review the translation, then update ja`);
    assert.ok(entry.en && !hasJapanese(plain(entry.en)), `${where}: untranslated text`);
    return entry.en;
};

/** Translate wording only. Speech is matched by anchor, everything else by exact text. */
export function localizeDocument(source, wording, catalog, id) {
    const document = structuredClone(source), seen = new Set();
    document.presentation.chatTitle = catalog.text(document.presentation.chatTitle);
    for (const speaker of Object.values(document.presentation.speakers)) speaker.name = catalog.text(speaker.name);
    for (const [name, value] of Object.entries(document.variables)) document.variables[name] = catalog.text(value);
    for (const action of Object.values(document.scenes).flat()) {
        const [command, value] = Object.entries(action)[0];
        if (command === 'broadcastMessageAndWait') action[command] = catalog.text(value);
        if (!command.endsWith('.say')) continue;
        const entry = wording.lines?.[value.anchor], where = `${id}: ${value.anchor}`;
        const text = current(where, entry, plain(value.text));
        assert.deepEqual(styles(text).sort(), styles(value.text).sort(), `${where}: inline styles differ`);
        value.text = text; seen.add(value.anchor);
        assert.equal(!!entry.figure, !!value.figure, `${where}: figure wording does not match the source`);
        for (const key of ['alt', 'caption']) if (value.figure?.[key])
            value.figure[key] = current(`${where}: figure ${key}`, entry.figure[key], value.figure[key]);
    }
    assert.deepEqual(Object.keys(wording.lines ?? {}).filter(anchor => !seen.has(anchor)), [], `${id}: translations for removed lines`);
    return document;
}

const englishGuide = (url) =>
    url.replace(/^(https:\/\/kubohiroya\.github\.io\/turbowarp-plus-guides-editor\/features\/(?:[\w-]+\/)?)(?=#|$)/, '$1index.en.html')
        .replace(/^https:\/\/docs\.github\.com\/ja(?=\/|$)/, 'https://docs.github.com/en');

export function localizePresentation(source, catalog) {
    const result = structuredClone(source);
    for (const actor of Object.values(result.actors ?? {})) actor.name = catalog.text(actor.name);
    for (const note of Object.values(result.annotations)) {
        if (note.stamp) note.stamp.alt = catalog.text(note.stamp.alt);
        for (const link of note.links ?? []) Object.assign(link, {label: catalog.text(link.label), url: catalog.link(link.url)});
    }
    result.operationWaits = Object.fromEntries(Object.entries(result.operationWaits).map(([message, spec]) =>
        [catalog.text(message), {...spec, message: catalog.text(spec.message)}]));
    // The inspector opens on the translated sprite and data.
    const watched = result.inspection;
    if (watched) Object.assign(watched, {target: catalog.text(watched.target), name: catalog.text(watched.name)});
    return result;
}

/** Translate names, literals and notes. IDs stay as they are, so every reference still resolves. */
export const localizeSprite = (source, catalog) => localizeTargets(source, [source], catalog);

/** The same for a whole project, where a sprite can use the variables of the stage. */
export const localizeProject = (project, catalog) => localizeTargets(project, project.targets, catalog);

function localizeTargets(source, targets, catalog) {
    const groups = ['variables', 'lists', 'broadcasts', 'blocks', 'comments'];
    const ids = new Set(targets.flatMap(target => groups.flatMap(group => Object.keys(target[group] ?? {}))));
    // A name can be the same string as an ID; its position tells them apart.
    const name = (value) => typeof value === 'string' ? catalog.text(value) : visit(value);
    const entries = (object, change) => Object.fromEntries(Object.entries(object).map(([key, child]) => [key, change(child, key)]));
    const named = {
        variables: (group) => entries(group, ([label, ...rest]) => [name(label), ...rest.map(visit)]),
        lists: (group) => entries(group, ([label, ...rest]) => [name(label), ...rest.map(visit)]),
        broadcasts: (group) => entries(group, name),
        // A field that refers to a variable, list or message: [name, ID].
        fields: (group) => entries(group, (field) => Array.isArray(field) && ids.has(field[1]) ? [name(field[0]), ...field.slice(1)] : visit(field)),
        params: (group) => entries(group, (value, key) => ['VARIABLE', 'LIST'].includes(key) ? name(value) : visit(value)),
        // The same reference as a compact input: [11 message | 12 variable | 13 list, name, ID].
        inputs: (group) => entries(group, (input) => Array.isArray(input) ? input.map(reference) : visit(input))
    };
    const reference = (value) => Array.isArray(value) && [11, 12, 13].includes(value[0]) ? [value[0], name(value[1]), ...value.slice(2)] : visit(value);
    const visit = (value) => typeof value === 'string' ? (ids.has(value) ? value : catalog.text(value)) :
        Array.isArray(value) ? value.map(visit) :
        value && typeof value === 'object' ? entries(value, (child, key) =>
            key === 'blocks' && child ? entries(child, reference) :
            named[key] && child && typeof child === 'object' && !Array.isArray(child) ? named[key](child) : visit(child)) : value;
    return visit(source);
}

export function localizeSvg(svg, entries, where) {
    const catalog = new Catalog(where, entries);
    const xml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const result = svg.replace(/(<text\b[^>]*>)([^<]*)(<\/text>)/g, (_, open, text, close) => open + xml(catalog.text(text)) + close);
    assert.ok(!hasJapanese(result), `${where}: Japanese text outside <text>`);
    assert.deepEqual(catalog.unused(entries), [], `${where}: translations for removed labels`);
    return result;
}

export async function localizeCourse(root, locale, course) {
    const words = YAML.parse(await readFile(path.join(root, 'story/locales', locale, 'course.yml'), 'utf8'), {uniqueKeys: true});
    return {title: current(`${locale}: title`, words.title, course.title),
        summary: current(`${locale}: summary`, words.summary, course.summary)};
}

/** One unit's wording together with the strings and lines every unit shares. */
export async function readUnit(folder, id) {
    const read = async (file) => YAML.parse(await readFile(path.join(folder, file), 'utf8'), {uniqueKeys: true});
    const [common, wording] = await Promise.all([read('common.yml'), read(id + '.yml')]);
    return {...wording, common: common.strings, lines: {...common.lines, ...wording.lines}};
}

/** Wording for a result figure (figures:results): names, expected values, labels, alt and caption. */
export async function localizeResult(root, locale, id, anchor, figure) {
    const wording = await readUnit(path.join(root, 'story/locales', locale), id);
    const catalog = new Catalog(`${locale}/${id}`, wording.common, wording.strings, wording.resultLabels);
    const say = value => typeof value === 'string' ? catalog.text(value) : Array.isArray(value) ? value.map(say) : value;
    const {alt, caption} = wording.lines[anchor].figure;
    return {...figure, alt: alt.en, caption: caption.en, show: figure.show.map(say),
        expect: Object.fromEntries(Object.entries(figure.expect).map(([name, value]) => [say(name), say(value)])),
        do: figure.do.map(([operation, value]) => [operation, say(value)])};
}

/** Load the translated units and lay out their sources and figures under .tmp for the App builder. */
/** A generic course passes its own toManifest and has the unit's goal, question and other details translated too. */
export async function readLocale(root, locale, lessons, {draft = false, toManifest = lessonManifest, details = false} = {}) {
    const folder = path.join(root, 'story/locales', locale), storyRoot = path.join(root, '.tmp/locales', locale);
    const files = (await readdir(folder)).filter(file => file.endsWith('.yml') && !['common.yml', 'course.yml'].includes(file));
    assert.deepEqual(files.filter(file => !lessons.some(l => l.entry.id + '.yml' === file)), [], `${locale}: unknown units`);
    await rm(storyRoot, {recursive: true, force: true});
    const translated = [];
    for (const lesson of lessons.filter(l => files.includes(l.entry.id + '.yml'))) {
        const id = lesson.entry.id, wording = await readUnit(folder, id);
        const catalog = new Catalog(`${locale}/${id}`, wording.common, wording.strings);
        const document = localizeDocument(lesson.document, wording, catalog, id);
        const presentation = localizePresentation(lesson.presentation, catalog);
        if (details) for (const [key, value] of Object.entries(presentation)) if (!['annotations', 'operationWaits'].includes(key))
            presentation[key] = Array.isArray(value) ? value.map(item => catalog.text(item)) : typeof value === 'string' ? catalog.text(value) : value;
        // The choices that open the inspector follow the language.
        if (presentation.inspection) presentation.language = locale;
        const base = path.join(storyRoot, path.dirname(lesson.entry.source)), drawn = new Set();
        await mkdir(base, {recursive: true});
        for (const asset of Object.values(document.assets ?? {})) {
            if (asset.kind !== 'image') continue;
            const original = path.join(root, 'story', path.dirname(lesson.entry.source), asset.file);
            const redrawn = path.join(folder, asset.file), target = path.join(base, asset.file);
            await mkdir(path.dirname(target), {recursive: true});
            if (wording.figures?.[asset.file]) {
                drawn.add(asset.file);
                await writeFile(target, localizeSvg(await readFile(original, 'utf8'), wording.figures[asset.file], `${id}: ${asset.file}`));
            } else if (existsSync(redrawn)) {
                assert.ok(!hasJapanese(await readFile(redrawn, 'utf8')), `${id}: ${asset.file} still has Japanese text`);
                await copyFile(redrawn, target);
            } else {
                assert.ok(draft, `${id}: ${asset.file} has no ${locale} version; run figures:blocks -- --locale=${locale}`);
                console.warn(`DRAFT ${id}: Japanese ${asset.file}`);
                await copyFile(original, target);
            }
        }
        assert.deepEqual(Object.keys(wording.figures ?? {}).filter(file => !drawn.has(file)), [], `${id}: translations for removed figures`);
        const source = `# ${document.variables.title}\n# Generated from the Japanese source story/${lesson.entry.source} and story/locales/${locale}/${id}.yml.\n` +
            YAML.stringify(document, {lineWidth: 0, aliasDuplicateObjects: false});
        await writeFile(path.join(storyRoot, lesson.entry.source), source);
        translated.push({entry: lesson.entry, source, document, presentation, catalog, wording,
            manifest: toManifest(document, presentation)});
    }
    return {locale, storyRoot, lessons: translated, unusedStrings: () => translated.flatMap(l => l.catalog.unused(l.wording.strings))};
}
