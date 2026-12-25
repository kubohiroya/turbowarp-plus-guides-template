import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {readCourse} from '../src/lesson-dsl.mjs';
import {installPractice} from '../src/practice.mjs';
import {copyStory,inspectionStory,validateInspection} from '../src/inspection.mjs';

for (const language of ['ja','en']) test('inspector lessons in '+language,async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'inspect-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    execFileSync(process.execPath,[join(import.meta.dirname,'../cli.mjs'),'inspector','lab',language],{cwd});
    const root=join(cwd,'lab');
    const {lessons}=await readCourse(root);
    assert.deepEqual(lessons.map(l=>l.entry.id),['binary-search','bubble-sort']);
    for(const lesson of lessons){
        const project={targets:[{isStage:true,broadcasts:{},variables:{},lists:{}}],extensions:[],monitors:[]};
        const target=await installPractice(root,lesson,project,{});
        const spec=lesson.presentation.inspection;
        assert.equal(spec.target,target);
        const before=JSON.stringify(lesson.document);
        const doc=JSON.parse(inspectionStory(lesson,project,true));
        const {inspect,manual}=doc.scenes.feature.at(-1).choice.options;
        assert.deepEqual(inspect.button.inspectData,spec);
        assert.equal(inspect.scene,'practice');
        assert.equal(manual.scene,'practice');
        assert(!manual.button.inspectData);
        assert.equal(inspectionStory(lesson,project,false),undefined);
        assert.equal(JSON.stringify(lesson.document),before);
        for(const bad of [{name:'missing'},{target:'missing'},{tab:'invalid'},{view:'window'},
            {focus:{from:4,to:3}},{record:true},{start:true},{clear:true},{url:'https://example.com'}])
            assert.throws(()=>validateInspection({...spec,...bad},project));
        const blocks=Object.values(project.targets[1].blocks);
        assert(!blocks.some(b=>b.opcode==='event_whenflagclicked'));
        assert(blocks.some(b=>b.opcode==='event_whenbroadcastreceived'));
        assert(blocks.some(b=>b.opcode==='control_repeat'||b.opcode==='control_repeat_until'));
    }
});

test('the composed story keeps the figures it declares',async t=>{
    const cwd=await mkdtemp(join(tmpdir(),'inspect-'));
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const from=join(cwd,'lessons'),to=join(cwd,'build');
    await mkdir(join(from,'figures/guide'),{recursive:true});
    await mkdir(to);
    await writeFile(join(from,'figures/guide/one.svg'),'<svg/>');
    const story=file=>JSON.stringify({assets:{board:{kind:'backdrop',name:'board'},one:{kind:'image',file}}});
    await copyStory(from,to,'a.k4.yml',story('figures/guide/one.svg'));
    assert.equal(await readFile(join(to,'figures/guide/one.svg'),'utf8'),'<svg/>');
    assert.equal(await readFile(join(to,'a.k4.yml'),'utf8'),story('figures/guide/one.svg'));
    await assert.rejects(copyStory(from,to,'a.k4.yml',story('figures/missing.svg')),{code:'ENOENT'});
    await assert.rejects(copyStory(from,to,'a.k4.yml',story('../secret.svg')),/outside the story folder/);
});
