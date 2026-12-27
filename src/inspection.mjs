// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,relative,resolve,isAbsolute} from 'node:path';
import {exercise} from './inspection-project.mjs';

export function validateInspection(spec,project) {
    const only=(obj,keys)=>obj && Object.keys(obj).every(k=>keys.includes(k));
    assert(only(spec,['target','name','view','tab','focus']),'Unexpected inspector action');
    const {target,name,view,tab,focus}=spec;
    assert(['auto','array'].includes(view)&&['values','events','stats'].includes(tab),'Unknown inspector view');
    assert(['read','write','insert','delete','swap','compare'].includes(focus)||
        (only(focus,['from','to'])&&Number.isSafeInteger(focus.from)&&Number.isSafeInteger(focus.to)&&
        focus.from>=1&&focus.to>=focus.from),'Invalid focus');
    assert([target,name].every(s=>typeof s==='string'&&s.trim()===s&&s.length&&s.length<=128),'Invalid reference');
    const matches=project.targets.filter(t=>target==='@stage'?t.isStage:!t.isStage&&t.name===target);
    assert.equal(matches.length,1,'Missing or ambiguous inspector target');
    assert(Object.values(matches[0].blocks).some(b=>b.opcode?.startsWith('kubohiroyastructureddata_')&&
        b.inputs.NAME?.[0]===1&&b.inputs.NAME[1]?.[0]===10&&b.inputs.NAME[1][1]===name),'Unknown data reference');
}

export function inspectionStory(lesson,project,supported) {
    const spec=lesson.presentation.inspection;
    if(!spec) return;
    validateInspection(spec,project);
    const doc=structuredClone(lesson.document);
    const steps=doc.scenes.feature;
    const ja=lesson.presentation.language==='ja';
    assert(['ja','en'].includes(lesson.presentation.language));
    assert.equal(steps.at(-1)?.goto,'practice');
    if(!supported) return; // Old hosts still get the full manual instructions.
    steps[steps.length-1]={choice:{
        presentation:{position:'center',layout:'row',title:ja?'配列を観察しよう':'Inspect the array'},
        options:{
            inspect:{scene:'practice',button:{text:ja?'観察を開く':'Open inspector',inspectData:spec}},
            manual:{scene:'practice',button:{text:ja?'手順を見る':'Show instructions'}}
        }
    }};
    return JSON.stringify(doc,null,2)+'\n';
}

/** Write the composed story to a build folder with the image files it declares, which the runtime reads beside it. */
export async function copyStory(from,to,name,story) {
    await writeFile(join(to,name),story);
    for(const {file} of Object.values(JSON.parse(story).assets??{})){
        if(!file)continue;
        const inside=relative(from,resolve(from,file));
        assert(!isAbsolute(inside)&&!inside.startsWith('..'),'Asset outside the story folder: '+file);
        await mkdir(dirname(join(to,inside)),{recursive:true});
        await copyFile(join(from,inside),join(to,inside));
    }
}

export async function createInspectionCourse(root,language) {
    const ja=language==='ja';
    const t=(a,b)=>ja?a:b;
    const save=(file,obj)=>writeFile(join(root,'story',file),JSON.stringify(obj,null,2)+'\n');
    const lessons=[];
    for(const binary of [true,false]){
        const id=binary?'binary-search':'bubble-sort';
        const title=binary?t('二分探索','Binary search'):t('バブルソート','Bubble sort');
        const target=t('実習','Practice'), name=t('数列','numbers');
        const doc=JSON.parse(await readFile(join(root,'story/lessons/race.k4.yml'),'utf8'));
        const predict=binary?t('1, 3, 5, 7, 9, 11, 13, 15 から 9 を探すよ。何回読めば見つかる？',
            'Find 9 in 1, 3, 5, 7, 9, 11, 13, 15. How many reads will it take?'):
            t('3, 1, 3, 2 を小さい順に並べるよ。最初に交換するのはどの二つ？','Sort 3, 1, 3, 2. Which two numbers will swap first?');
        const explain=binary?t('読んだ位置を順に挙げて、各回でどこを探さずに済んだか説明しよう。','List the indices read. Which part could you rule out each time?'):
            t('隣同士を6回比べても、交換はなぜ3回？ 同じ値が並んだときにも注目しよう。','Why did six comparisons produce only three swaps? What happened with equal values?');
        const pairs=[
            [predict,binary?t('位置は0から数えよう。真ん中が二つなら左側を読むよ。','Count from zero. Use the left middle position when there are two.'):
                t('左から隣同士を比べて、左が大きいときだけ交換しよう。','Scan from the left and swap only if the left value is larger.')],
            [t('予想をメモしたよ。実際の動きを見たいな。','I wrote down my guess. Can we check it?'),
                t('「観察を開く」があれば選ぼう。まだ記録は始まらないよ。','Choose Open inspector if available. Recording is still off.')],
            [t('開かないときは「パネル → データ構造の観察」から「実習」と「数列」を選ぼう。使えなければ紙に配列を書いて追えるよ。',
                'If needed, open Panels → Data Structure Inspector. Select Practice and numbers. Without the panel, trace the array on paper.'),
                t('自分で「記録開始」を押してから、実習の「x キーが押されたとき」の山をクリック。終わったら「記録終了」を押そう。',
                'Start recording. Click the “when x key pressed” stack in Practice. Stop recording when done.')],
            [binary?t('履歴の2〜4件目へ戻ろう。位置は3 → 5 → 4、読取3回。key を8に変えると結果はどうなる？',
                'Revisit steps 2–4. Three reads at indices 3, 5, 4. What changes if key is 8?'):
                t('履歴の4件目に戻ると 1, 3, 3, 2。最後は 1, 2, 3, 3 だね。','Go back to step 4. You should see 1, 3, 3, 2. The final array is 1, 2, 3, 3.'),explain]
        ];
        const headings=t(['予想','観察','実行','説明'],['Predict','Inspect','Run','Explain']);
        doc.variables.title=title;doc.variables.summary=predict;
        for(const [i,[key,actions]] of Object.entries(doc.scenes).entries()){
            doc.variables[key+'_title']=headings[i];
            for(const a of actions) for(const [j,speaker] of ['Moko.say','Pura.say'].entries()){
                if(!a[speaker])continue;
                a[speaker].text=pairs[i][j];
                delete a[speaker].point;
                if(i===2&&j===1)a[speaker].point={block:'puraSend'};
            }
        }
        const source='lessons/'+id+'.k4.yml',presentation='lessons/'+id+'.presentation.json';
        const project='talk-lessons/'+id+'.sb3';
        const expected=binary?{read:3,write:1,result:4,missingKey:8,missingResult:-1}:
            {read:13,write:1,swap:3,result:[1,2,3,3]};
        await save(source,doc);
        await save(presentation,{version:1,id,language,project,part:title,term:title,definition:pairs[0][1],
            goal:explain,practice:pairs[2][1],question:predict,rubric:explain,expected,
            inspection:{target,name,view:'array',tab:'values',focus:binary?{from:2,to:4}:'swap'}});
        await writeFile(join(root,'docs',project),exercise(binary,target,name));
        lessons.push({id,source,presentation});
    }
    const course=JSON.parse(await readFile(join(root,'story/course.json'),'utf8'));
    await save('course.json',{...course,lessons,title:t('配列の観察','Inspecting arrays'),
        summary:t('予想した操作を履歴と比べよう。','Compare your prediction with the recorded steps.')});
}
