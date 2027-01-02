// SPDX-License-Identifier: MPL-2.0
// The translated edition of a course that uses `pura-guides build`. Everything but the wording comes
// from the Japanese course: scripts, practice projects, questions and pages.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {copyFile, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import YAML from 'yaml';
import {loadActivities, source as activitySource} from './activity-source.mjs';
import {buildDslLessons} from './build-dsl-lessons.mjs';
import {Catalog, hasJapanese, localizeCourse, localizeProject, readLocale} from './i18n.mjs';
import {lessonManifest} from './lesson-dsl.mjs';
import {render} from './pages.mjs';

/** The same blocks and IDs with translated names, values, notes and writing in the pictures. */
export function translatePractice(bytes, catalog) {
    const files = unzipSync(bytes), project = localizeProject(JSON.parse(strFromU8(files['project.json'])), catalog);
    for (const [name, data] of Object.entries(files)) if (name.endsWith('.svg')) {
        const original = strFromU8(data);
        if (!hasJapanese(original)) continue;
        const svg = original.replace(/(<text\b[^>]*>)([^<]*)(<\/text>)/g, (_, open, text, close) =>
            open + catalog.text(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close);
        assert.ok(!hasJapanese(svg), `${catalog.where}: Japanese text in the picture ${name}`);
        // The file is named after its content.
        const asset = createHash('md5').update(svg).digest('hex');
        delete files[name];
        files[asset + '.svg'] = strToU8(svg);
        for (const costume of project.targets.flatMap(target => target.costumes)) if (costume.md5ext === name)
            Object.assign(costume, {assetId: asset, md5ext: asset + '.svg'});
    }
    files['project.json'] = strToU8(JSON.stringify(project));
    return zipSync(files, {mtime: new Date(1980, 0, 1)});
}

/** Question wording. IDs, answers and versions stay as they are. */
export function translateActivity(item, catalog) {
    const copy = structuredClone(item), say = text => catalog.text(text);
    for (const key of ['prompt', 'retry', 'explanation', 'record', 'rubric', 'unit']) if (key in copy) copy[key] = say(copy[key]);
    for (const key of ['hints', 'terms']) if (copy[key]) copy[key] = copy[key].map(say);
    for (const option of copy.options ?? []) for (const key of ['label', 'feedback']) if (option[key]) option[key] = say(option[key]);
    return copy;
}

export async function buildLocale(root, locale, {course, lessons: original}) {
    const folder = path.join(root, 'story/locales', locale), docs = path.join(root, 'docs', locale);
    const {storyRoot, lessons} = await readLocale(root, locale, original, {toManifest: lessonManifest, details: true});
    assert.deepEqual(lessons.map(l => l.entry.id), original.map(l => l.entry.id), `${locale}: every unit needs a translation`);
    const words = YAML.parse(await readFile(path.join(folder, 'course.yml'), 'utf8'), {uniqueKeys: true});
    const names = new Catalog(`${locale}/course`, words.strings);
    await rm(docs, {recursive: true, force: true});
    await mkdir(docs, {recursive: true});

    const items = (await loadActivities(root, original)).map(item =>
        translateActivity(item, lessons.find(l => l.entry.id === item.lesson).catalog));
    const practices = new Map();
    for (const {manifest: {project}, catalog} of lessons) {
        const file = path.join(docs, project), bytes = translatePractice(await readFile(path.join(root, 'docs', project)), catalog);
        assert.ok(!practices.has(project) || Buffer.compare(practices.get(project), bytes) === 0, `${locale}: units translate ${project} differently`);
        practices.set(project, bytes);
        await mkdir(path.dirname(file), {recursive: true});
        await writeFile(file, bytes);
    }
    // Hand-written pages: story/locales/<locale>/pages/<name>. Without one, the link opens the Japanese page.
    const extras = [];
    for (const {href, label} of course.extras ?? []) {
        const page = path.join(folder, 'pages', href), missing = !existsSync(page);
        extras.push({href, label: names.text(label), ...(missing ? {missing} : {})});
        if (missing) continue;
        assert.ok(!hasJapanese((await readFile(page, 'utf8')).replace(/<(\w+)\b[^>]*\blang="ja"[^>]*>.*?<\/\1>/gs, '')), `${locale}: Japanese left in ${href}`);
        await copyFile(page, path.join(docs, href));
    }
    const translated = {...course, ...await localizeCourse(root, locale, course), extras};
    await buildDslLessons({locale, storyRoot, course: translated, lessons, items});
    const files = ['common', 'course', ...lessons.map(l => l.entry.id)].map(name => `story/locales/${locale}/${name}.yml`);
    await render(root, translated, lessons, {locale, storyRoot, items, sources: [...items.length ? [activitySource] : [], ...files]});

    const common = lessons[0].wording.common ?? [], unused = [
        ...names.unused(words.strings), ...lessons.flatMap(l => l.catalog.unused(l.wording.strings)),
        ...common.filter(({ja}) => !lessons.some(l => l.catalog.used.has(ja))).map(({ja}) => ja)];
    assert.deepEqual(unused, [], `${locale}: unused translations`);
}
