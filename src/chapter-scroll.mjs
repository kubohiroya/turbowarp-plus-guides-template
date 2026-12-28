// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {glob} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// The transcript of a unit, on Japanese and translated pages.
const transcript = /会話.*読む|Read the conversation/;

async function checkChapters(page, requireMultiple, file) {
    const {width, height} = page.viewportSize();
    // Keep the test independent of the shared header hosted on GitHub Pages.
    await page.route(/^https?:\/\//, route => route.abort());
    await page.goto(pathToFileURL(file).href);
    const chapters = page.locator('article[id^="chapter-"]');
    const articles = await chapters.evaluateAll((nodes, pattern) => nodes.map(article => {
        const summary = [...article.querySelectorAll('details > summary')]
            .find(el => new RegExp(pattern).test(el.textContent));
        if (!summary) throw new Error(`Missing transcript in ${article.id}`);
        summary.parentElement.open = true;
        return article.id;
    }), transcript.source);
    // The index preserves course order even when articles are grouped by topic.
    const ids = await page.locator('#diagram-index a.di-details').evaluateAll(links =>
        links.map(link => link.hash.slice(1)));
    assert.ok(ids.length, 'Expected at least one chapter link');
    if (requireMultiple) assert.ok(ids.length >= 2, 'Expected at least two chapters');
    assert.equal(new Set(ids).size, ids.length, 'Duplicate chapter links');
    assert.deepEqual([...ids].sort(), articles.sort(), 'Index and chapter IDs differ');

    // Go back from chapter two, or use the index for a one-chapter course.
    let from = ids[1] ?? 'diagram-index';
    for (const to of ids) {
        await followChapterLink(page, page.locator(`#${from} a[href="#${to}"]`), to);
        from = to;
    }
    console.log(`PASS ${width}x${height}: ${ids.length} expanded chapters${file === 'docs/talk-lessons/index.html' ? '' : ' in ' + file.split(/[\\/]/)[1]}`);
}

// Reuse this check on courses with custom navigation and their own browser context.
export async function followChapterLink(page, link, to) {
    const {width, height} = page.viewportSize();
    const label = `${width}x${height} ${new URL(page.url()).pathname}#${to}`;
    // Native fragment scrolling happens before the page's hashchange handler.
    await page.evaluate(() => {
        window.arrivedAt = null;
        window.addEventListener('hashchange', () => { window.arrivedAt = location.hash; }, {once: true});
    });
    await link.click();
    await page.waitForFunction(() => window.arrivedAt !== null);
    assert.equal(await page.evaluate(() => window.arrivedAt), '#' + to, label);

    assert.equal(await page.locator('article:target').getAttribute('id'), to, label);
    // Keep a stable locator when the caller follows a transcript line later.
    const target = page.locator('article#' + to);
    assert.equal(await target.locator('details[open] > summary').filter({hasText: transcript}).count(), 1,
        `${label}: transcript collapsed`);
    const heading = target.locator(':scope > h2');
    const box = await heading.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= height,
        `${label}: heading outside viewport ${JSON.stringify(box)}`);
    assert.ok(await heading.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), `${label}: heading obscured`);
    return target;
}

export async function checkChapterScroll(chromium, {requireMultiple = false} = {}) {
    const browser = await chromium.launch();
    try {
        for (const viewport of [{width: 390, height: 844}, {width: 1280, height: 800}]) {
            for await (const file of glob(['docs/talk-lessons/index.html', 'docs/*/talk-lessons/index.html'])) {
                const page = await browser.newPage({viewport, reducedMotion: 'reduce'});
                await checkChapters(page, requireMultiple, file);
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
}
