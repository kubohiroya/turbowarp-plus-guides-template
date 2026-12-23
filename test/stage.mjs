import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
import {exercise} from '../src/inspection-project.mjs';
const read=name=>readFileSync(new URL('../story/inspector/'+name,import.meta.url));
const project=bytes=>JSON.parse(strFromU8(unzipSync(bytes)['project.json']));
for(const key of [9,8]) test('separate initialization from search '+key,()=>{
    const bytes=exercise(true,'実習','数列',{prepared:true,key});
    assert.deepEqual(read('prepared-'+key+'.sb3'),Buffer.from(bytes));
    const {blocks}=project(bytes).targets[1];
    const find=opcode=>Object.values(blocks).find(b=>b.opcode===opcode);
    const init=blocks[find('event_whenflagclicked').next];
    assert.equal(init.inputs.TEXT[1][1],'[1,3,5,7,9]');
    assert.equal(init.next,null);
    const start=blocks[find('event_whenkeypressed').next];
    assert.equal(start.inputs.VALUE[1][1],String(key));
});
for(const id of ['binary-search','bubble-sort']) test('published lesson '+id,()=>{
    const spec=JSON.parse(read(id+'.presentation.json')).inspection;
    const data=project(read(id+'-4.0.sb3'));
    const blocks=Object.values(data.targets.find(t=>t.name===spec.target).blocks);
    assert(blocks.some(b=>b.opcode==='event_whenkeypressed'));
    assert(blocks.some(b=>b.inputs.NAME?.[1]?.[1]===spec.name));
});
