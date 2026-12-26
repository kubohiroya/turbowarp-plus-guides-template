// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFile, mkdir, mkdtemp, rm, symlink} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {chromium} from 'playwright';
import {followChapterLink} from '../../src/chapter-scroll.mjs';
import {readCourse} from '../../src/lesson-dsl.mjs';
import {buildTalkAssets} from '../../src/build-talk-assets.mjs';
import {render} from '../../src/pages.mjs';

const root = join(import.meta.dirname, '../..');
for (const [command, args, count] of [['init', ['--local'], 1], ['inspector', ['ja'], 2]]) {
    test(`${command} checks expanded chapter headings`, async t => {
        // Resolve Playwright from the template's dev dependencies without installing the App.
        const cwd = await mkdtemp(join(root, '.scroll-'));
        t.after(() => rm(cwd, {recursive: true, force: true}));
        execFileSync(process.execPath, [join(root, 'cli.mjs'), command, 'sample', ...args], {cwd});
        const dir = join(cwd, 'sample');
        const {course, lessons} = await readCourse(dir);
        assert.equal(lessons.length, count);
        await buildTalkAssets(dir, course, lessons);
        await render(dir, course, lessons);
        // Mimic npm's local bin link without installing all course dependencies.
        const bin = join(dir, 'node_modules/.bin');
        await mkdir(bin, {recursive: true});
        await symlink(join(root, 'cli.mjs'), join(bin, 'pura-guides'));
        const check = (...args) => execFileSync('npm', ['run', 'check:chapter-scroll', '--', ...args], {
            cwd: dir, encoding: 'utf8', stdio: 'pipe'
        });
        if (count === 1) {
            assert.throws(() => check('--require-multiple'), error => error.stderr.includes('Expected at least two chapters'));
        }
        const output = count === 1 ? check() : check('--require-multiple');
        for (const size of ['390x844', '1280x800']) {
            assert.ok(output.includes(`PASS ${size}: ${count} expanded chapters`), output);
        }

        // Reproduce the old centering bug only in the temporary page.
        await appendFile(join(dir, 'docs/talk-lessons/index.html'), `
            <style>article details[open] { min-height: 150vh; }</style>
            <script>addEventListener('hashchange', () => {
                document.querySelector('article:target').scrollIntoView({block: 'center'});
            });</script>`);
        assert.throws(check, error => error.stderr.includes('heading outside viewport'));
    });
}

test('a custom route can still use the chapter after a transcript link changes the fragment', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
        <a href="#chapter-01">Start</a>
        <article id="chapter-01">
            <h2>Chapter</h2>
            <details open><summary>会話を読む</summary><p id="line-01">Text</p></details>
        </article>`);
    const chapter = await followChapterLink(page, page.locator('a'), 'chapter-01');
    await page.evaluate(() => { location.hash = 'line-01'; });
    assert.equal(await chapter.locator('#line-01:target').count(), 1);
});
