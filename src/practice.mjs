// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {unzipSync,strFromU8,strToU8} from 'fflate';
import {translator} from './ui.mjs';

/** The ZIP entry where Plus Editor keeps the screen of a project. Other editors ignore it. */
export const screenState='tw-plus/workspace.json';

/** The variables an exercise shows: those it chose for the variable panel, and those it shows on the stage. */
export function shownVariables(archive,project) {
    const saved=archive[screenState]&&JSON.parse(strFromU8(archive[screenState])).slices?.variablePanel?.variables;
    const chosen=[...saved||[]];
    for(const m of project.monitors||[]){
        if(!m.visible||!['data_variable','data_listcontents'].includes(m.opcode))continue;
        const sprite=m.spriteName??null;
        if(!chosen.some(v=>v.id===m.id&&v.sprite===sprite))chosen.push({sprite,id:m.id});
    }
    return chosen;
}

// Import a dedicated exercise. Keep green flag exclusively for narration.
export async function installPractice(root, {manifest}, project, files, {docs=join(root,'docs'),t=translator()}={}) {
    const file=manifest.project;
    assert.match(file,/^[\w/-]+\.sb3$/);
    const archive=unzipSync(await readFile(join(docs,file)));
    const lab=JSON.parse(strFromU8(archive['project.json']));
    const [stage,...sprites]=lab.targets;
    let shown=shownVariables(archive,lab);
    for(const [name,bytes] of Object.entries(archive)){
        if(/^[a-f0-9]{32}\.\w+$/.test(name)) files[name]=bytes;
    }
    for(const id of lab.extensions||[]){
        assert(!project.extensions.includes(id),'Exercise must not replace a runtime');
        project.extensions.push(id);
        if(lab.extensionURLs?.[id]) (project.extensionURLs??={})[id]=lab.extensionURLs[id];
    }
    // A stage-only calculation gets its own sprite, separate from story blocks.
    if(Object.keys(stage.blocks).length){
        assert(!sprites.length,'Use either a stage-only exercise or practice sprites');
        const {tempo,videoState,videoTransparency,textToSpeechLanguage,...target}=stage;
        sprites.push({...target,isStage:false,name:t('実習'),visible:false,x:0,y:0,size:100,direction:90,
            draggable:false,rotationStyle:"don't rotate"});
        for(const monitor of lab.monitors||[]) monitor.spriteName=t('実習');
        shown=shown.map(({id})=>({sprite:t('実習'),id}));
    }else{
        for(const key of ['variables','lists','broadcasts']){
            for(const [id,value] of Object.entries(stage[key]||{})){
                assert(!Object.hasOwn(project.targets[0][key],id));
                project.targets[0][key][id]=value;
            }
        }
    }
    assert(sprites.length);
    const name=t('実習スタート'), messageId='pura-practice-message';
    const stageTarget=project.targets[0];
    assert(!Object.hasOwn(stageTarget.broadcasts,messageId));
    stageTarget.broadcasts[messageId]=name;
    let hats=0;
    for(const sprite of sprites){
        assert(!['Pura','Moko','Heading','Stage'].includes(sprite.name));
        sprite.layerOrder=project.targets.length;
        for(const [id,b] of Object.entries(sprite.blocks)){
            if(b.opcode!=='event_whenflagclicked')continue;
            b.opcode='event_whenbroadcastreceived';
            b.fields={BROADCAST_OPTION:[name,messageId]};hats++;
            b.y+=190;
            // Keep the dialogue unobstructed until practice starts.
            const reveal=(opcode,fields={})=>{
                const key='practice-'+id+'-'+opcode+'-'+b.next;
                sprite.blocks[key]={opcode,fields,inputs:{},parent:id,next:b.next,shadow:false,topLevel:false};
                if(b.next)sprite.blocks[b.next].parent=key;
                b.next=key;
            };
            if(sprite.visible){sprite.visible=false;reveal('looks_show')}
        }
        project.targets.push(sprite);
    }
    assert(hats,'Exercise requires a green flag entry point');
    // Clicking the first stack also works on tablets, and when the chat owns keyboard focus.
    const blocks=sprites[0].blocks;
    assert(!blocks.puraLaunch && !blocks.puraSend);
    blocks.puraLaunch={opcode:'event_whenkeypressed',fields:{KEY_OPTION:['x',null]},inputs:{},
        next:'puraSend',parent:null,shadow:false,topLevel:true,x:32,y:40};
    blocks.puraSend={opcode:'event_broadcast',inputs:{BROADCAST_INPUT:[1,[11,name,messageId]]},
        fields:{},next:null,parent:'puraLaunch',shadow:false,topLevel:false};
    for(const monitor of lab.monitors||[]){
        // Variables stand in Plus Editor's variable panel, so that they do not cover the stage or the dialogue.
        if(['data_variable','data_listcontents'].includes(monitor.opcode))monitor.visible=false;
        project.monitors.push(monitor);
    }
    if(shown.length)files[screenState]=strToU8(JSON.stringify({version:1,savedAt:0,slices:{variablePanel:{variables:shown}}}));
    return sprites[0].name;
}
