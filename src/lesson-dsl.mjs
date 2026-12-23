import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
export const sectionIds = [
    'motivation',
    'feature',
    'practice',
    'more'
];
export const readJSON = async (filename)=>JSON.parse(await readFile(filename, 'utf8'));
export function lessonManifest(document, presentation) {
    assert.equal(document.kamishibai, '4.0');
    assert.deepEqual(Object.keys(document.scenes), [
        ...sectionIds
    ]);
    assert.equal(typeof document.variables.title, 'string');
    assert.equal(typeof document.variables.summary, 'string');
    const seen = new Set(), waits = new Set();
    const sections = sectionIds.map((id, index)=>{
        const actions = document.scenes[id];
        assert.ok(Array.isArray(actions), `${id}: expected scene actions`);
        let transitions = 0;
        const steps = actions.flatMap((action, actionIndex)=>{
            assert.equal(Object.keys(action).length, 1);
            const [command, value] = Object.entries(action)[0];
            if (command === 'goto') {
                transitions++;
                assert.equal(value, sectionIds[index + 1], `${id}: unexpected section transition`);
                assert.equal(actionIndex, actions.length - 1, `${id}: transition must follow conversation`);
                return [];
            }
            if (command === 'broadcastMessageAndWait') {
                assert.ok(presentation.operationWaits[value], `Unknown operation wait: ${value}`);
                waits.add(value);
                return [];
            }
            if (!command.endsWith('.say')) {
                assert.ok([
                    'stage',
                    'Pura.show',
                    'Moko.show',
                    'Pura.setSkin',
                    'Moko.setSkin',
                    'Heading.show',
                    'Heading.setText'
                ].includes(command), `Unsupported conversation action: ${command}`);
                return [];
            }
            assert.ok([
                'Pura.say',
                'Moko.say'
            ].includes(command));
            assert.equal(typeof value.anchor, 'string');
            const text = typeof value.text === 'string' ? value.text : value.text.map((run)=>{
                if (typeof run === 'string') return run;
                if (run.span) return run.span.text;
                if (run.ruby) return run.ruby.base;
                throw new Error('Unknown speech run');
            }).join('');
            assert.ok(text.trim());
            assert.equal(value.waitFor, 'advance');
            assert.deepEqual(value.styles, [
                command.startsWith('Pura.') ? 'pura' : 'moko'
            ], `${value.anchor}: ${command} needs styles: [${command.startsWith('Pura.') ? 'pura' : 'moko'}]`);
            assert.ok(!seen.has(value.anchor), `Duplicate utterance: ${value.anchor}`);
            seen.add(value.anchor);
            const detail = presentation.annotations[value.anchor] ?? {};
            assert.ok(!('text' in detail || 'actor' in detail || 'id' in detail || 'point' in detail), 'Speech belongs in the DSL');
            return [
                {
                    id: value.anchor,
                    actor: command.startsWith('Pura.') ? 'pura' : 'moko',
                    text,
                    ...value.point !== undefined ? {
                        point: value.point
                    } : {},
                    placement: presentation.placement,
                    ...detail
                }
            ];
        });
        assert.equal(transitions, index < sectionIds.length - 1 ? 1 : 0, `${id}: missing section transition`);
        assert.ok(steps.length > 0);
        assert.equal(typeof document.variables[id + '_title'], 'string');
        return {
            id,
            title: document.variables[id + '_title'],
            steps
        };
    });
    assert.deepEqual([
        ...waits
    ].sort(), Object.keys(presentation.operationWaits).sort(), 'Lost real operation wait');
    const { placement: _placement, annotations: _annotations, operationWaits: _waits, ...metadata } = presentation;
    return {
        ...metadata,
        title: document.variables.title,
        summary: document.variables.summary,
        sections
    };
}
export async function readCourse(root) {
    const course = await readJSON(path.join(root, 'story/course.json'));
    assert.match(course.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(course.lessons.length);
    const ids = new Set();
    const lessons = await Promise.all(course.lessons.map(async (entry)=>{
        assert.match(entry.id, /^[a-z][a-z0-9-]*$/);
        assert.ok(!ids.has(entry.id), 'Duplicate lesson');
        ids.add(entry.id);
        for (const key of [
            'source',
            'presentation'
        ]){
            assert.ok(!path.isAbsolute(entry[key]) && !entry[key].split(/[\\/]/).includes('..'));
        }
        const source = await readFile(path.join(root, 'story', entry.source), 'utf8');
        const document = YAML.parse(source, {
            uniqueKeys: true
        });
        const presentation = await readJSON(path.join(root, 'story', entry.presentation));
        presentation.annotations ??= {};
        presentation.operationWaits ??= {};
        for (const key of [
            'goal',
            'practice',
            'question',
            'rubric',
            'term',
            'definition',
            'part'
        ])assert.ok(presentation[key]?.trim(), entry.id + ' needs ' + key);
        const manifest = lessonManifest(document, presentation);
        assert.equal(entry.id, manifest.id);
        return {
            entry,
            source,
            document,
            presentation,
            manifest
        };
    }));
    return {
        course,
        lessons
    };
}
