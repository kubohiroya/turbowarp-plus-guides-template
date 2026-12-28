// SPDX-License-Identifier: MPL-2.0
import {glob, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {readLocales} from './i18n.mjs';
import {translator} from './ui.mjs';

const project = 'https://kubohiroya.github.io/turbowarp-plus-packages/';

// Write ordinary links so a bookmarked page works without JavaScript or browser history.
// The links read as a breadcrumb: from the list of courses down to the nearest parent of this page.
// The family header above it leads to the whole project.
function navigation(file, intro, realAI, t) {
    const prefix = '../'.repeat(file.split('/').length - 1);
    const links = [];
    const add = (url, title) => {
        const local = url.startsWith('https:') ? '' : ' data-catalog';
        links.push(`<a${local} href="${url}">${title}</a>`);
    };
    add(project + 'courses.html', t('全講座一覧'));
    if (file !== 'index.html' && file !== 'talk-lessons/specialists.html') {
        add(prefix + 'index.html', intro ? 'Plusエディター案内トップ' : t('講座トップ'));
    }
    if (file.startsWith('work/') || file === 'talk-lessons/environment.html' || (realAI && file === 'talk-lessons/real-ai.html')) {
        add(prefix + 'talk-lessons/index.html', t('単元の目次'));
    }
    if (file.startsWith('blocks/') && file !== 'blocks/index.html') add('index.html', 'ブロック台本編の目次');
    const separator = '<span aria-hidden="true" style="opacity:.6">›</span>';
    return `<div role="navigation" aria-label="${t('上位の目次')}" data-guide-up style="display:flex;flex-wrap:wrap;gap:.25rem .6rem;align-items:center;margin:0 0 1rem;font:600 .92rem/2 system-ui,sans-serif">${links.join(separator)}</div>`;
}

// The family menu, shared by every TurboWarp Plus site. The link inside the element shows
// until the script runs, and stays for a reader without JavaScript.
const familyHeader = `<turbowarp-plus-header family-only data-guide-family><a href="${project}" style="display:block;padding:.5rem 1rem;font:600 .92rem/1.6 system-ui,sans-serif">TurboWarp Plus</a></turbowarp-plus-header>` +
    '<script type="module" data-guide-family src="https://kubohiroya.github.io/turbowarp-plus-site-header/dist/auto.js"></script>';
const oldFamilyHeader = /<turbowarp-plus-header family-only data-guide-family>.*?<\/turbowarp-plus-header><script type="module" data-guide-family[^>]*><\/script>/g;

function withFamilyHeader(html) {
    const clean = html.replace(oldFamilyHeader, '');
    // A course that already places the header itself keeps its own.
    if (clean.includes('<turbowarp-plus-header')) return clean;
    // Some pages leave out <body>; there it goes before the first content, which can be
    // the page's own <header> rather than <main>.
    const body = clean.match(/<body\b[^>]*>/);
    if (body) return clean.replace(body[0], () => body[0] + familyHeader);
    return clean.replace(/<(?:header|nav|main)\b[^>]*>/, tag => familyHeader + tag);
}

export async function addGuideNavigation(root, course, {includeScripts = false, realAI = false, locale} = {}) {
    const docs = path.join(root, 'docs', locale ?? ''), t = translator(locale);
    // Translated pages get their own links when their locale is built.
    const others = locale ? [] : (await readLocales(root)).map(name => name + '/**');
    for await (const file of glob('**/*.html', {cwd: docs, exclude: ['features/**', ...others]})) {
        if (file === 'talk-lessons/specialists.html') continue; // legacy redirect, not a course page
        const filename = path.join(docs, file);
        const original = await readFile(filename, 'utf8');
        const clean = original.replace(/<div role="navigation" aria-label="[^"]*" data-guide-up[^>]*>.*?<\/div>/g, '');
        const anchor = clean.includes('<main') ? /<main\b[^>]*>/ : /<body\b[^>]*>/;
        if (!includeScripts && (file.startsWith('talk-lessons/scripts/') || (file==='glossary.html' && !anchor.test(clean)))) continue;
        if (!anchor.test(clean)) throw new Error('Missing guide container in ' + file);
        const result = withFamilyHeader(clean.replace(anchor, tag => tag + navigation(file.replaceAll('\\', '/'), course === 'intro', realAI, t)));
        if (result !== original) await writeFile(filename, result);
    }
}
