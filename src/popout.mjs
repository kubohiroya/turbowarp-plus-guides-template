// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';

export const guideTargets = new Set([
    'editor.fileMenu',
    'editor.editMenu',
    'editor.codeMenu',
    'editor.logo',
    'editor.projectTitle',
    'editor.runView',
    'editor.stage',
    'editor.runMenu',
    'editor.displayMenu',
    'editor.sourceTab',
    'palette.events',
    'palette.guide',
    'tutorial.references',
    'tutorial.notes',
    'tutorial.toggle',
    'editor.pair',
    'editor.account',
    'editor.greenFlag',
    'sprite.list',
    'sprite.search',
    'drawer.projectFolder',
    'drawer.gitHistory',
    'drawer.agents',
    'project.search',
    'panel.layout',
    'panel.code',
    'panel.functions',
    'panel.calls',
    'panel.costumes',
    'panel.sounds',
    'panel.variables',
    'panel.messages',
    'palette.categories',
    'palette.variables',
    'palette.menu',
    'code.find',
    'code.workspace',
    'code.zoom'
]);

// Only author-specified speech cues may point at an editor control or practice block.
// The Workbench owns the learner's session opt-out. Never change that preference here.
export function installPopout(project, lessons, bindings, navigation) {
    const practices = new Map();
    for (const lesson of lessons) {
        const id = lesson.entry?.id ?? lesson.id;
        const binding = bindings.get(id);
        const cues = lesson.manifest.sections.flatMap(section => section.steps)
            .filter(step => step.point !== undefined);
        assert.ok(cues.length, id + ': missing guide cue');
        assert.ok(binding && typeof binding.prefix === 'string', id + ': missing practice binding');
        const targets = project.targets.filter(t => !t.isStage && t.name === binding.name);
        assert.equal(targets.length, 1, id + ': missing or ambiguous practice sprite ' + binding.name);
        for (const {point} of cues) {
            if (typeof point === 'string') {
                assert.ok(guideTargets.has(point), id + ': unknown guide target ' + point);
            } else {
                assert.ok(point && typeof point.block === 'string', id + ': invalid guide point');
                const block = targets[0].blocks[binding.prefix + point.block];
                assert.ok(block?.opcode && (point.input === undefined || Object.hasOwn(block.inputs, point.input)),
                    id + ': missing practice block or input ' + JSON.stringify(point));
            }
        }
        practices.set(id, binding);
    }
    assert.ok(practices.size && practices.size === lessons.length, 'Missing or duplicate guide unit');
    const marker = ' // _twconfig_';
    const comments = Object.values(project.targets[0].comments);
    const comment = comments.find(c => c.text.split('\n').some(line => line.endsWith(marker)));
    assert.ok(comment, 'Missing chat configuration');
    comment.text = comment.text.split('\n').map(line => {
        if (!line.endsWith(marker)) return line;
        const config = JSON.parse(line.slice(0, -marker.length));
        const chat = config.plusPresentation;
        assert.equal(chat?.layout, 'chat', 'Missing tutorial chat');
        chat.guidePractices = Object.fromEntries(practices);
        chat.guideAutoPopout = true;
        if (navigation) chat.lessonNavigation = navigation;
        return JSON.stringify(config) + marker;
    }).join('\n');
}
