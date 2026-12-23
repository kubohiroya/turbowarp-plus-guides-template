import test from 'node:test';
import assert from 'node:assert/strict';
import {installPopout} from '../src/popout.mjs';
const lesson = (id, point) => ({entry:{id}, manifest:{sections:[{steps:[{point}]}]}});
const bindings = new Map(['a','b'].map(id=>[id,{name:'lab', prefix:'a:'}]));
const marker=' // _twconfig_';
const make=()=>({targets:[{isStage:true,comments:{config:{text:'keep\n{"plusPresentation":{"layout":"chat","history":true}}'+marker}}},
    {name:'lab',blocks:{'a:go':{opcode:'motion_movesteps',inputs:{STEPS:[]}}}}]});
test('combined lessons bind the same isolated practice and enable popout',()=>{
    const p=make();
    installPopout(p,[lesson('a','code.workspace'),lesson('b',{block:'go',input:'STEPS'})],bindings,{next:null});
    const [first,line]=p.targets[0].comments.config.text.split('\n');
    assert.equal(first,'keep');
    assert.deepEqual(JSON.parse(line.slice(0,-marker.length)).plusPresentation,
        {layout:'chat',history:true,guideAutoPopout:true,guidePractices:Object.fromEntries(bindings),lessonNavigation:{next:null}});
});
test('incomplete guides fail the build',()=>{
    for(const point of [undefined,'missing.control',{block:'none'},{block:'go',input:'BAD'}])
        assert.throws(()=>installPopout(make(),[lesson('a',point)],bindings));
    const p=make();
    p.targets.push(p.targets[1]);
    assert.throws(()=>installPopout(p,[lesson('a','editor.stage')],bindings),/ambiguous/);
});
