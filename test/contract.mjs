import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {lessonManifest,readCourse} from '../src/lesson-dsl.mjs';
import {installPractice} from '../src/practice.mjs';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {strFromU8,strToU8,zipSync} from 'fflate';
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

test('the variables of an exercise go to the variable panel instead of the stage',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'practice-'));
    t.after(()=>rm(dir,{recursive:true}));
    await mkdir(join(dir,'docs'));
    const monitor=(id,opcode,visible=true)=>({id,opcode,visible,spriteName:null,params:{}});
    const lab=(monitors,entries={})=>writeFile(join(dir,'docs/lab.sb3'),zipSync({'project.json':strToU8(JSON.stringify({
        targets:[{isStage:true,name:'Stage',variables:{v:['得点',0]},lists:{l:['記録',[]]},broadcasts:{},
            blocks:{a:{opcode:'event_whenflagclicked',fields:{},inputs:{},next:null,parent:null,topLevel:true,x:0,y:0}}}],
        monitors,extensions:[]})),...entries}));
    const install=async()=>{
        const project={targets:[{broadcasts:{},variables:{},lists:{}}],extensions:[],monitors:[]},files={};
        await installPractice(dir,{manifest:{project:'lab.sb3'}},project,files);
        const saved=files['tw-plus/workspace.json'];
        return {project,saved:saved&&JSON.parse(strFromU8(saved))};
    };
    await lab([monitor('v','data_variable'),monitor('l','data_listcontents'),monitor('hidden','data_variable',false),monitor('timer','sensing_timer')]);
    const {project,saved}=await install();
    assert.deepEqual(saved,{version:1,savedAt:0,slices:{variablePanel:{variables:[{sprite:'実習',id:'v'},{sprite:'実習',id:'l'}]}}});
    assert.deepEqual(project.monitors.map(m=>[m.id,m.visible]),[['v',false],['l',false],['hidden',false],['timer',true]]);
    assert(!Object.values(project.targets[1].blocks).some(b=>/data_show/.test(b.opcode)));
    // An exercise that already uses the panel keeps its choice and order.
    await lab([monitor('v','data_variable',false)],{'tw-plus/workspace.json':strToU8(JSON.stringify({version:1,savedAt:0,
        slices:{variablePanel:{variables:[{sprite:null,id:'l'},{sprite:null,id:'v'}],open:true}}}))});
    assert.deepEqual((await install()).saved.slices.variablePanel,{variables:[{sprite:'実習',id:'l'},{sprite:'実習',id:'v'}]});
    await lab([]);
    assert.equal((await install()).saved,undefined);
});
