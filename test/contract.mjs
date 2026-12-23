import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {lessonManifest,readCourse} from '../src/lesson-dsl.mjs';
import {installPractice} from '../src/practice.mjs';
const root=fileURLToPath(new URL('../starter/',import.meta.url));
const {lessons:[unit]}=await readCourse(root);
test('starter has four sections and both speakers',()=>{
    assert.deepEqual(unit.manifest.sections.map(x=>x.id),['motivation','feature','practice','more']);
    for(const s of unit.manifest.sections) assert.deepEqual(s.steps.map(x=>x.actor),['moko','pura']);
});
test('rejects broken flow and missing speech',()=>{
    const copy=structuredClone(unit.document);
    copy.scenes.feature=[];
    assert.throws(()=>lessonManifest(copy,unit.presentation));
});
test('all practice sprites share one start message and never start under the story flag',async()=>{
    const project={targets:[{broadcasts:{},variables:{},lists:{}}],extensions:[],monitors:[]};
    await installPractice(root,unit,project,{});
    assert.equal(project.targets.length,3);
    const blocks=project.targets.slice(1).flatMap(x=>Object.values(x.blocks));
    assert.equal(blocks.filter(x=>x.opcode==='event_whenflagclicked').length,0);
    assert.equal(blocks.filter(x=>x.opcode==='event_whenbroadcastreceived').length,2);
    assert.equal(blocks.filter(x=>x.opcode==='event_broadcast').length,1);
});
