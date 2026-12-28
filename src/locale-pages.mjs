// SPDX-License-Identifier: MPL-2.0
// Course index and glossary for a translated locale. Which line uses which term comes from the
// Japanese conversation, so both languages list the same places.
import assert from 'node:assert/strict';
import {copyFile, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {Catalog, current, localizeCourse} from './i18n.mjs';
import {pathToFileURL} from 'node:url';

const sameKeys = (where, actual, expected) =>
    assert.deepEqual(Object.keys(actual).sort(), [...expected].sort(), `${where}: missing or extra translations`);

export async function writeLocalePages(root, {locale, lessons, storyRoot}, original, course) {
    // The glossary implementation belongs to the course (see glossary.lock.json).
    const {escape, findTerms, lineAnchor, places, targetStyle} = await import(pathToFileURL(path.join(root, 'scripts/glossary.ts')).href);
    const words = YAML.parse(await readFile(path.join(root, 'story/locales', locale, 'course.yml'), 'utf8'), {uniqueKeys: true});
    const {title, summary} = await localizeCourse(root, locale, course);
    sameKeys(`${locale}: units`, words.units, original.map(l => l.entry.id));
    const units = original.map(({entry, document}, i) => {
        const w = words.units[entry.id], lesson = lessons.find((l) => l.entry.id === entry.id);
        const unit = {id: entry.id, number: i + 1, chapter: 'chapter-' + String(i + 1).padStart(2, '0'), lesson,
            title: current(`${entry.id}: title`, w.title, document.variables.title),
            summary: current(`${entry.id}: summary`, w.summary, document.variables.summary)};
        if (lesson) for (const key of ['title', 'summary'])
            assert.equal(unit[key], lesson.document.variables[key], `${entry.id}: ${key} differs between course.yml and the unit`);
        return unit;
    });

    const common = new Catalog(locale, YAML.parse(await readFile(path.join(root, 'story/locales', locale, 'common.yml'), 'utf8')).strings);
    const sectionNames = new Map(original[0].manifest.sections.map((s) => [s.id, common.text(s.title)]));

    // The same rule as the Japanese glossary: the first line that uses a term explains it.
    const terms = (await readFile(path.join(root, 'story/terms.tsv'), 'utf8')).trimEnd().split(/\r?\n/).map(row => {
        const [id, term, reading, definition] = row.split('\t'), w = words.terms[id];
        assert.ok(w, `${locale}: missing term ${id}`);
        const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return {id, term, reading, definition, explained: [],
            match: [/^[A-Za-z0-9]+$/.test(term) ? `(?<![a-zA-Z0-9])${literal}(?![a-zA-Z0-9])` : literal],
            name: current(`${id}: term`, w.term, term), text: current(`${id}: definition`, w.definition, definition), uses: []};
    });
    sameKeys(`${locale}: terms`, words.terms, terms.map(t => t.id));
    const termsAt = new Map();
    for (const place of places(original)) {
        const found = [...new Set(findTerms(place.text, terms).map(hit => hit.term))];
        termsAt.set(lineAnchor(place.unit, place.line), found);
        for (const term of found) term.uses.push(place);
    }

    const editor = (unit) => `https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=${locale}&autoplay=1&screen=editor&project_url=` +
        encodeURIComponent(`https://kubohiroya.github.io/turbowarp-plus-guides-${course.id}/${locale}/work/${unit}-4.0.sb3`);
    const japanese = 'hreflang="ja" lang="ja"';
    const page = (name, heading, other, body) => writeFile(path.join(root, 'docs', locale, name), `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(heading)}</title>
<link rel="stylesheet" href="../guide.css">
<style>${targetStyle}nav ol{columns:1}article{padding:clamp(15px,3vw,28px);margin:0 0 18px;background:var(--card);border:1px solid var(--line);border-radius:14px;scroll-margin:16px}li:target{color:#242e49}.terms{color:var(--muted);display:block}h3{margin-bottom:.2em}</style>
</head>
<body><main>
<p><a href="https://kubohiroya.github.io/turbowarp-plus-packages/courses.html" hreflang="ja">All courses (Japanese)</a> · <a href="${other}" ${japanese}>日本語</a></p>
${body}
</main></body>
</html>
`);

    const figures = new Map(), folder = path.join(root, 'docs', locale, 'figures');
    await rm(folder, {recursive: true, force: true});
    for (const {entry, document} of lessons) for (const action of Object.values(document.scenes).flat()) {
        const say = action['Pura.say'] ?? action['Moko.say'];
        if (!say?.figure) continue;
        const file = document.assets[say.figure.asset].file, name = path.basename(file), source = path.join(storyRoot, path.dirname(entry.source), file);
        const [, width, height] = (await readFile(source, 'utf8')).match(/^<svg[^>]* viewBox="0 0 ([\d.]+) ([\d.]+)"/) ;
        await mkdir(folder, {recursive: true});
        await copyFile(source, path.join(folder, name));
        figures.set(lineAnchor(entry.id, say.anchor), `<figure><img src="figures/${name}" width="${width}" height="${height}" loading="lazy" alt="${escape(say.figure.alt)}"><figcaption>${escape(say.figure.caption)}</figcaption></figure>`);
    }

    const articles = units.map(({id, number, chapter, lesson, title, summary}) => {
        const head = `<article id="${chapter}"><h2>${number}. ${escape(title)}</h2><p>${escape(summary)}</p>`;
        const source = `<a href="../talk-lessons/index.html#${chapter}" ${japanese}>日本語</a>`;
        if (!lesson) return `${head}<p>Not translated yet. Read it in ${source}.</p></article>`;
        const {manifest} = lesson;
        const links = new Map(manifest.sections.flatMap((s) => s.steps).flatMap((s) => s.links ?? []).map((l) => [l.label, l.url]));
        const conversation = manifest.sections.map((s) => {
            const seen = new Set();
            return `<h3>${escape(s.title)}</h3>\n<ol>${s.steps.map((step) => {
                const anchor = lineAnchor(id, step.id), fresh = termsAt.get(anchor) .filter(t => !seen.has(t.id));
                fresh.forEach(t => seen.add(t.id));
                const notes = fresh.length ? `<small class="terms">Glossary: ${fresh.map(t => `<a href="glossary.html#term-${t.id}">${escape(t.name)}</a>`).join(', ')}</small>` : '';
                return `<li id="${anchor}"><strong>${escape(manifest.actors[step.actor].name)}</strong>: ${escape(step.text).replaceAll('\n', '<br>')}${notes}${figures.get(anchor) ?? ''}</li>`;
            }).join('\n')}</ol>`;
        }).join('\n');
        return `${head}
<p><a href="${escape(editor(id))}">Open this unit in TurboWarp Plus Editor</a> · <a href="work/${id}-4.0.sb3" download>Download the project (SB3)</a> · <a href="work/${id}.k4.yml">Lesson script</a> · ${source}</p>
${conversation}
<h3>Links</h3>
<ul>${[...links].map(([label, url]) => `<li><a href="${escape(url)}">${escape(label)}</a></li>`).join('')}</ul></article>`;
    });
    await page('index.html', title, '../index.html', `<header><h1>${escape(title)}</h1><p>${escape(summary)}</p>
${lessons.length < units.length ? `<p>English version in progress: ${lessons.length} of ${units.length} units translated.</p>` :
        `<p><a href="${escape(editor(course.legacyName))}">Play the whole course in TurboWarp Plus Editor</a> · <a href="work/${course.legacyName}-4.0.sb3" download>Download the whole course (SB3)</a></p>`}<p><a href="glossary.html">Glossary (${terms.length} terms)</a></p></header>
<nav aria-label="Units"><ol>${units.map(u => `<li><a href="#${u.chapter}">${escape(u.title)}</a>${u.lesson ? '' : ' (Japanese only)'}</li>`).join('')}</ol></nav>
${articles.join('\n')}`);

    const sorted = [...terms].sort((a, b) => a.name.localeCompare(b.name, locale));
    const entries = sorted.map(term => {
        assert.ok(term.uses.length, `Unused term: ${term.id}`);
        const rows = units.flatMap(unit => {
            const uses = term.uses.filter((p) => p.unit === unit.id);
            if (!uses.length) return [];
            const links = uses.map((p) => {
                const section = unit.lesson?.manifest.sections.find((s) => s.id === p.scene);
                const label = `${section?.title ?? sectionNames.get(p.scene)} ${p.step}${p === term.uses[0] ? ' (explained here)' : ''}`;
                const quote = section?.steps.find((s) => s.id === p.line).text;
                return `<a href="${unit.lesson ? 'index.html' : '../talk-lessons/index.html'}#${lineAnchor(p.unit, p.line)}"${quote ? ` title="${escape(quote)}"` : ' hreflang="ja"'}>${escape(label)}</a>`;
            });
            return [`<li>Unit ${unit.number}, "${escape(unit.title)}"${unit.lesson ? '' : ' (in Japanese)'}: ${links.join(', ')}</li>`];
        });
        return `<article id="term-${term.id}"><h2>${escape(term.name)} <small lang="ja">${escape(term.term)}</small></h2><p>${escape(term.text)}</p>
<p>Where it appears (${term.uses.length}):</p><ul>${rows.join('\n')}</ul></article>`;
    });
    await page('glossary.html', `Glossary — ${title}`, '../glossary.html', `<header><h1>Glossary</h1><p><a href="index.html">${escape(title)}</a></p>
<p>The ${terms.length} terms used in this course, in alphabetical order, each with the Japanese term beside it. The links open the line of the conversation where the term appears.${lessons.length < units.length ? " Units that aren't translated yet open in Japanese." : ''}</p></header>
<nav aria-label="Terms">${sorted.map(t => `<a href="#term-${t.id}">${escape(t.name)}</a>`).join(' · ')}</nav>
${entries.join('\n')}`);
}
