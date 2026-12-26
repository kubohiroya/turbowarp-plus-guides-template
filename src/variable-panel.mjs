// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {strFromU8, unzipSync} from 'fflate';
import {readJSON} from './lesson-dsl.mjs';
import {screenState} from './practice.mjs';

function unpack(bytes) {
    const files = unzipSync(bytes, {filter: ({name}) => name === 'project.json' || name === screenState});
    const project = JSON.parse(strFromU8(files['project.json']));
    const screen = files[screenState] && JSON.parse(strFromU8(files[screenState]));
    return {project, items: screen?.slices?.variablePanel?.variables ?? []};
}

const visible = m => m.visible && ['data_variable', 'data_listcontents'].includes(m.opcode);

// Derive expectations from the standalone exercise independently of installPractice.
export function checkVariablePanel(exercise, lesson, {hint} = {}) {
    const {project: sample, items: saved} = unpack(exercise);
    const {project, items} = unpack(lesson);
    const expected = [...saved];
    for (const monitor of (sample.monitors ?? []).filter(visible)) {
        const {id, spriteName: sprite = null} = monitor;
        if (!expected.some(v => v.sprite === sprite && v.id === id)) expected.push({sprite, id});
    }
    if (sample.targets.length === 1 && sample.targets[0].isStage) {
        for (const item of expected) item.sprite = '実習';
    }
    assert.deepEqual(items, expected, 'Variable panel entries or order differ from the exercise');
    for (const {sprite, id} of items) {
        const owner = project.targets.find(t => sprite === null ? t.isStage : !t.isStage && t.name === sprite);
        assert.ok(owner && (Object.hasOwn(owner.variables, id) || Object.hasOwn(owner.lists, id)),
            `Unknown variable or list: ${sprite ?? 'Stage'} / ${id}`);
    }
    assert.deepEqual((project.monitors ?? []).filter(visible), [], 'Visible stage variable or list');
    // A hidden monitor can still be shown by the old startup sequence.
    for (const target of project.targets) {
        for (const [key, block] of Object.entries(target.blocks)) {
            if (key.startsWith('practice-') && ['data_showvariable', 'data_showlist'].includes(block.opcode)) {
                assert.fail(`Practice startup shows a stage monitor: ${key}`);
            }
        }
    }
    if (hint !== undefined) {
        const story = project.extensionStorage?.kubohiroyakamishibai4?.components?.kubohiroyakamishibairuntime4;
        assert.equal(typeof story?.source?.text, 'string', 'Missing embedded story');
        assert.equal(story.source.text.includes(hint), items.length > 0,
            `${items.length ? 'Missing' : 'Unexpected'} variable panel hint: ${hint}`);
    }
    return items.length;
}

export async function checkCourseVariablePanels(root, {hint, expectVisible} = {}) {
    const course = await readJSON(join(root, 'story/course.json'));
    assert.ok(course.lessons.length, 'No lessons');
    const totals = {checked: 0, visible: 0, items: 0, skipped: 0};
    for (const {id, presentation} of course.lessons) {
        try {
            assert.ok(!isAbsolute(presentation) && !presentation.split(/[\\/]/).includes('..'));
            const manifest = await readJSON(join(root, 'story', presentation));
            if (!Object.hasOwn(manifest, 'project')) {
                totals.skipped++;
                continue;
            }
            assert.match(id, /^[\w-]+$/);
            assert.match(manifest.project, /^[\w/-]+\.sb3$/);
            const docs = join(root, 'docs');
            const count = checkVariablePanel(await readFile(join(docs, manifest.project)),
                await readFile(join(docs, 'work', id + '-4.0.sb3')), {hint});
            totals.checked++;
            if (count) totals.visible++;
            totals.items += count;
        } catch (error) {
            throw new Error(`${course.id}/${id}: ${error.message}`, {cause: error});
        }
    }
    if (expectVisible !== undefined) {
        assert.equal(totals.visible, expectVisible, 'Unexpected number of lessons with variable panel entries');
    }
    return totals;
}
