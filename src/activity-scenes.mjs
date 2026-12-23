// SPDX-License-Identifier: MPL-2.0
import {judge} from './activity.mjs';

// Compose into a copy before building DSL4. Original scenes and anchors stay intact.
export function choiceScenes(q, prefix, resume) {
    if (q.type!=='single'|| ![prefix,resume].every(x=>typeof x==='string' && /^[A-Za-z][A-Za-z0-9_]*$/.test(x)))
        throw Error('Expected a single choice and DSL scene names');
    const options={};
    const scenes={[prefix]:[{choice:{presentation:{title:q.prompt},options}}]};
    for(const [i,o] of q.options.entries()) {
        const scene=prefix+'_answer'+i;
        const result=judge(q,[o.id]);
        options['pick'+i]={scene,button:{text:o.label}};
        scenes[scene]=[
            {'Pura.say':{styles:['pura'],anchor:scene+'_feedback',text:result.message,waitFor:'advance'}},
            {goto:result.status==='correct'?resume:prefix}
        ];
    }
    options.skip={scene:resume,button:{text:'先へ進む'}};
    if(Object.hasOwn(scenes,resume)) throw Error('Resume scene overlaps a generated scene');
    return scenes;
}

// Insert a choice before the designated utterance. Skipping resumes the
// original explanation and never drops an operation wait or original line.
export function withChoices(original, items) {
    const doc=structuredClone(original);
    const used=new Set();
    for(const [i,q] of items.entries()) {
        if(q.type!=='single') continue;
        if(used.has(q.anchor)) throw Error('Two choices at '+q.anchor);
        used.add(q.anchor);
        const prefix='quiz'+(i+1), resume=prefix+'_resume';
        const scenes=choiceScenes(q,prefix,resume);
        if([resume,...Object.keys(scenes)].some(name=>Object.hasOwn(doc.scenes,name)))
            throw Error('Scene conflict: '+prefix);
        const find=actions=>actions.findIndex(a=>['Pura.say','Moko.say'].some(k=>a[k]?.anchor===q.anchor));
        const actions=Object.values(doc.scenes).find(a=>find(a)>=0);
        if(!actions) throw Error('Unknown anchor: '+q.anchor);
        const tail=actions.splice(find(actions));
        actions.push({goto:prefix});
        Object.assign(doc.scenes,scenes,{[resume]:tail});
    }
    return doc;
}
