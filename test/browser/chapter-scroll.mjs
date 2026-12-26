// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFile, mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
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
        const check = () => execFileSync('npm', ['run', 'check:chapter-scroll'], {
            cwd: dir, encoding: 'utf8', stdio: 'pipe'
        });
        const output = check();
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
