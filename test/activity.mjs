import test from 'node:test';
import assert from 'node:assert/strict';
import {judge,attempt} from '../src/activity.mjs';
import {validateActivities,loadActivities} from '../src/activity-source.mjs';
import {choiceScenes} from '../src/activity-scenes.mjs';
import {activityPage} from '../src/activity-page.mjs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import fixture from '../src/examples/refactoring.json' with {type:'json'};
const [q,task]=fixture.items;
const lessons=[{entry:{id:q.lesson},manifest:{sections:[{steps:[{id:q.anchor},{id:task.anchor}]}]}}];
const validate=(...items)=>validateActivities({schema:1,items},lessons);
const order={...q,type:'order',before:[['merge','keep']],options:[...q.options,{id:'third',label:'動作確認'}]};
delete order.answer;
const num={...q,type:'number',answer:47.5,tolerance:0.1,unit:'秒'};
delete num.options;
test('validate and reject malformed questions',()=>{
    validate(q,task);
    validate(num);
    validate(order);
    assert.throws(()=>validate(q,q));
    for(const patch of [{answer:['missing']},{lesson:'gone'},{anchor:'gone'},{run:'x()'},{answer:['keep','keep']},{version:0}])
        assert.throws(()=>validate({...q,...patch}));
    assert.throws(()=>validate({...order,before:[['merge','keep'],['keep','merge']]}));
});
test('partial order, multiple selection, review and numeric limits',()=>{
    for(const values of [['merge','keep','third'],['third','merge','keep']]) assert.equal(judge(order,values).status,'correct');
    assert.equal(judge(order,['keep','merge','third']).status,'retry');
    assert.equal(judge(order,['merge','merge','third']).status,'invalid');
    assert.equal(judge({...q,type:'multiple',answer:['merge','keep']},['keep','merge']).status,'correct');
    for(const v of ['',' ','Infinity','0x2f','47秒']) assert.equal(judge(num,v).status,'invalid');
    assert.equal(judge(num,'47.6').status,'correct');
    assert.equal(judge(num,'47.61').status,'retry');
    assert.equal(judge(task,'ok').status,'review');
});
test('attempts isolate duplicate and delayed submissions, retain hints',()=>{
    const s=attempt(q);
    assert.equal(s.hint(),q.hints[0]);
    assert.equal(s.submit([],1).status,'invalid');
    assert.equal(s.submit(['merge'],1).status,'retry');
    assert.equal(s.submit(['keep'],1),null);
    const n=s.reset();
    assert.equal(s.submit(['keep'],1),null);
    assert.deepEqual(s.submit(['keep'],n),{turn:2,status:'correct',hints:1,message:q.explanation});
});
test('DSL shares feedback and always has an exit',()=>{
    const scenes=choiceScenes(q,'quiz','resume');
    assert.equal(scenes.quiz[0].choice.options.skip.scene,'resume');
    assert.equal(scenes.quiz_answer0[0]['Pura.say'].text,q.options[0].feedback);
    assert.equal(scenes.quiz_answer0[1].goto,'quiz');
    assert.equal(scenes.quiz_answer1[1].goto,'resume');
});
test('optional source, escaped HTML, deterministic page and duplicate keys',async t=>{
    const root=await mkdtemp(join(tmpdir(),'activities-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    await mkdir(join(root,'story'));
    const file=join(root,'story/activities.json');
    assert.deepEqual(await loadActivities(root,lessons),[]);
    await writeFile(file,JSON.stringify(fixture).replace(q.prompt,'</script><img src=x>'));
    const page=await activityPage(root,lessons,{id:'demo',version:1});
    assert.doesNotMatch(page.render(q.lesson),/<img/);
    assert.equal(page.render(q.lesson),(await activityPage(root,lessons,{id:'demo',version:1})).render(q.lesson));
    await writeFile(file,'{"schema":1,"schema":1,"items":[]}');
    await assert.rejects(loadActivities(root,lessons),/unique/);
});

test('inserted choices return to the original anchor, leaving source intact', async ()=>{
    const {withChoices}=await import('../src/activity-scenes.mjs');
    const {readCourse}=await import('../src/lesson-dsl.mjs');
    const {lessons:[lesson]}=await readCourse(join(import.meta.dirname,'../starter'));
    const original=lesson.document;
    const question={...q,anchor:'morePura'};
    const copy=withChoices(original,[question]);
    assert.equal(copy.scenes.more.at(-1).goto,'quiz1');
    assert.equal(copy.scenes.quiz1_resume[0]['Pura.say'].anchor,'morePura');
    assert.deepEqual(Object.keys(original.scenes),['motivation','feature','practice','more']);
    assert.throws(()=>withChoices(original,[question,question]),/Two choices/);
    assert.throws(()=>withChoices(original,[q]),/Unknown anchor/);
});

import {mergeRecords} from '../src/activity-records.mjs';
test('records are additive, deduplicated and reject cross-version and private fields',()=>{
    const scope={course:'demo',lesson:q.lesson,revision:'abc',items:[{...q,hints:2},{...task,hints:0}]};
    const packet={schema:1,course:'demo',lesson:q.lesson,revision:'abc',events:[]};
    const row={activity:q.id,id:'f'.repeat(32),at:12,version:1,kind:'retry',hints:1};
    const incoming={...packet,events:[row]};
    const result=mergeRecords(scope,packet,incoming);
    assert.deepEqual(mergeRecords(scope,result,incoming),result);
    assert.equal(packet.events.length,0);
    for(const patch of [{schema:0},{revision:'old'},{lesson:'other'},{course:'other'},{name:'private'},{events:[row,row]}])
        assert.throws(()=>mergeRecords(scope,result,{...incoming,...patch}));
    for(const patch of [{activity:'other'},{version:2},{kind:'teacher'},{answer:'text'},{hints:3},{at:13}])
        assert.throws(()=>mergeRecords(scope,result,{...incoming,events:[{...row,...patch}]}));
});

test('classroom export is opt-in, including lessons without quizzes',async()=>{
    const old=process.env.PURA_CLASSROOM;
    try {
        delete process.env.PURA_CLASSROOM;
        const render=async()=> (await activityPage('.',lessons,{id:'demo',version:1},{items:[]})).render(q.lesson);
        assert.equal(await render(),'');
        process.env.PURA_CLASSROOM='1';
        assert.match(await render(),/pura-classroom-v1/);
        const english=await activityPage('.',lessons,{id:'demo',version:1},{locale:'en',items:[]});
        assert.match(english.render(q.lesson),/Export for class/);
    } finally {
        if(old===undefined) delete process.env.PURA_CLASSROOM;
        else process.env.PURA_CLASSROOM=old;
    }
});

test('teacher rubric binds the same revision without self-reported tasks',async()=>{
    const {rubric}=await import('../src/activity-page.mjs');
    const course={id:'demo',version:1};
    const result=rubric(course,lessons[0],[q,task]);
    const page=await activityPage('.',lessons,course,{items:[q,task]});
    assert.ok(page.render(q.lesson).includes(result.revision));
    assert.deepEqual(result.rules.map(r=>r.id),[q.id]);
    assert.throws(()=>rubric(course,lessons[0],[task]));
});

test('public catalog keeps lesson order and excludes answers', async()=>{
    const {catalog}=await import('../src/catalog.mjs');
    const root=join(import.meta.dirname,'../starter');
    const result=await catalog([root]);
    assert.equal(result.courses[0].units[0].id,'race');
    assert.ok(result.courses[0].units[0].scenes[0].lines>0);
    assert.doesNotMatch(JSON.stringify(result),/"answer"|"before"|"tolerance"/);
    await assert.rejects(catalog([root,root]),/Duplicate course/);
});
