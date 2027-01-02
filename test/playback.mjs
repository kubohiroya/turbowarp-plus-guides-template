// SPDX-License-Identifier: MPL-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installPlayback} from '../src/playback.mjs';
import {mergePlayback} from '../src/activity-records.mjs';
import {revisionOf} from '../src/activity-page.mjs';

const course={id:'demo',version:1};
const unit={entry:{id:'one'},source:'original',manifest:{sections:[{id:'first',steps:[{},{}]}]}};
const revision=revisionOf(course,[],unit);
const scope={course:'demo',lesson:'one',revision,scenes:[{id:'first',lines:2}]};
test('playback uses compiled speech ordinals, ignoring non-speech actions',()=>{
    const source={text:'scenes: {first: [{stage: board}, {Pura.say: A}, {broadcastMessageAndWait: task}, {Moko.say: B}]}'};
    const comment={text:'{"plusPresentation":{"layout":"chat"}} // _twconfig_'};
    const project={targets:[{comments:{a:comment}}],extensionStorage:{kubohiroyakamishibairuntime4:{source}}};
    installPlayback(project,course,[unit],[]);
    const {units,script}=JSON.parse(comment.text.split(' // ')[0]).plusPresentation.lessonPlayback;
    assert.equal(units[0].revision,revision);
    assert.deepEqual(units[0].sections[0].actions,[1,3]);
    assert.match(script,/^[a-f0-9]{64}$/);
    source.text='scenes: {first: [{Pura.say: A}]}';
    assert.throws(()=>installPlayback(project,course,[unit],[]),/mismatch/);
});
test('merge reaches by scene, rejecting foreign lessons and invalid ordinals',()=>{
    const packet={...scope,schema:'pura-playback-v1',scenes:[{...scope.scenes[0],reached:[2]}]};
    assert.deepEqual(mergePlayback(scope,packet,packet),packet);
    const other={...packet,scenes:[{...packet.scenes[0],reached:[1]}]};
    assert.deepEqual(mergePlayback(scope,packet,other).scenes[0].reached,[1,2]);
    for(const change of [{lesson:'two'},{revision:'wrong'},{course:'other'},{scenes:[]},
        {scenes:[{...packet.scenes[0],id:'second'}]},{scenes:[{...packet.scenes[0],reached:[3]}]}]){
        assert.throws(()=>mergePlayback(scope,{...packet,...change}));
    }
});
