// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {unzipSync,strFromU8} from 'fflate';

// Import a dedicated exercise. Keep green flag exclusively for narration.
export async function installPractice(root, {manifest}, project, files) {
    const file=manifest.project;
    assert.match(file,/^[\w/-]+\.sb3$/);
    const archive=unzipSync(await readFile(join(root,'docs',file)));
    const lab=JSON.parse(strFromU8(archive['project.json']));
    const [stage,...sprites]=lab.targets;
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
        sprites.push({...target,isStage:false,name:'実習',visible:false,x:0,y:0,size:100,direction:90,
            draggable:false,rotationStyle:"don't rotate"});
        for(const monitor of lab.monitors) monitor.spriteName='実習';
    }else{
        for(const key of ['variables','lists','broadcasts']){
            for(const [id,value] of Object.entries(stage[key]||{})){
                assert(!Object.hasOwn(project.targets[0][key],id));
                project.targets[0][key][id]=value;
            }
        }
    }
    assert(sprites.length);
    const name='実習スタート', messageId='pura-practice-message';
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
            if(hats===1)for(const monitor of lab.monitors||[]){
                if(!monitor.visible)continue;
                const list=monitor.opcode==='data_listcontents', field=list?'LIST':'VARIABLE';
                assert(monitor.params[field]);
                reveal(list?'data_showlist':'data_showvariable',{[field]:[monitor.params[field],monitor.id]});
                monitor.visible=false;
            }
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
    project.monitors.push(...lab.monitors||[]);
    return sprites[0].name;
}
