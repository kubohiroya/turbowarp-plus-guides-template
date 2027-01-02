// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import {revisionOf} from './activity-page.mjs';

export function sceneList(lesson) {
    return lesson.manifest.sections.map(s=>({id:s.id,lines:s.steps.length}));
}

// Use the packaged script, whose indices include setup, transitions and practice waits.
export function installPlayback(project,course,lessons,items) {
    installUnits(project,course.id,lessons.map(lesson=>{
        const id=lesson.entry.id;
        return {lesson:id,revision:revisionOf(course,items.filter(q=>q.lesson===id),lesson),scenes:sceneList(lesson)};
    }));
}

function installUnits(project,course,lessons) {
    const storage=project.extensionStorage;
    const runtime=storage.kubohiroyakamishibai4?.components?.kubohiroyakamishibairuntime4 ??
        storage.kubohiroyakamishibairuntime4;
    const source=runtime.source.text;
    const {scenes}=YAML.parse(source);
    const units=lessons.map(({lesson:id,revision,scenes:metadata})=>{
        const sections=metadata.map(({id:scene,lines})=>{
            const name=Object.hasOwn(scenes,id+'__'+scene)?id+'__'+scene:scene;
            const steps=scenes[name];
            assert.ok(Array.isArray(steps)&& (lessons.length===1||name!==scene),'Missing scene '+id+'/'+scene);
            const actions=steps.flatMap((action,i)=>action['Pura.say']||action['Moko.say']?[i]:[]);
            assert.equal(actions.length,lines,'Speech count mismatch '+id+'/'+scene);
            return {id:scene,name,actions};
        });
        return {lesson:id,revision,sections};
    });
    const marker=' // _twconfig_';
    const comment=Object.values(project.targets[0].comments).find(c=>c.text.split('\n').some(l=>l.endsWith(marker)));
    assert.ok(comment,'Missing project options');
    comment.text=comment.text.split('\n').map(line=>{
        if(!line.endsWith(marker))return line;
        const config=JSON.parse(line.slice(0,-marker.length));
        assert.equal(config.plusPresentation.layout,'chat');
        config.plusPresentation.lessonPlayback={schema:1,course,units,
            script:createHash('sha256').update(source).digest('hex')};
        return JSON.stringify(config)+marker;
    }).join('\n');
}

// Prepare a separate single-unit copy for courses with a custom SB3 builder.
export async function playbackCopy(root, id) {
    const {readFile}=await import('node:fs/promises');
    const {join}=await import('node:path');
    const {strFromU8,strToU8,unzipSync,zipSync}=await import('fflate');
    const {catalog}=await import('./catalog.mjs');
    const {courses:[course]}=await catalog([root]);
    const unit=course.units.find(u=>u.id===id);
    assert.ok(unit&&/^[a-z0-9_-]+$/.test(id),'Unknown lesson');
    const story=JSON.parse(await readFile(join(root,'story/course.json'),'utf8'));
    const source=await readFile(join(root,'story',story.lessons.find(l=>l.id===id).source),'utf8');
    const files=unzipSync(await readFile(join(root,'docs/work',id+'-4.0.sb3')));
    const project=JSON.parse(strFromU8(files['project.json']));
    const docs=project.extensionStorage.kubohiroyakamishibai4.components.kubohiroyakamishibairuntime4.sourceDocuments;
    assert.ok(docs.files[docs.entryPath]?.source===source,'The SB3 must be rebuilt from this edition first');
    installUnits(project,course.id,[{lesson:id,revision:unit.revision,scenes:unit.scenes}]);
    files['project.json']=strToU8(JSON.stringify(project));
    return zipSync(files,{mtime:new Date(1980,0,1)});
}
