// SPDX-License-Identifier: MPL-2.0
import {attempt,judge} from './activity.mjs';
import {loadActivities,source} from './activity-source.mjs';

import {createHash} from 'node:crypto';
import {translateScript,translator} from './ui.mjs';
import {mergeRecords,mergePlayback,recordStore,recordPanel} from './activity-records.mjs';

function mount(form,q,record,previousHints) {
    const state=attempt(q);
    let turn=1;
    const field=form.querySelector('fieldset');
    function add(tag,label,parent=form) {
        const node=document.createElement(tag);
        node.textContent=label;
        parent.append(node);
        return node;
    }
    const entries=[];
    if(q.type==='number') {
        const label=add('label','答え（'+q.unit+'） ',field);
        const input=add('input','',label);
        input.inputMode='decimal';
        entries.push(input);
    } else {
        for(const option of q.options) {
            const label=add('label','',field);
            label.style.display='block';
            const input=add(q.type==='order'?'select':'input','',label);
            if(q.type==='order') {
                add('option','順番',input).value='';
                q.options.forEach((_,i)=>add('option',String(i+1),input));
            } else {
                input.type=q.type==='single'?'radio':'checkbox';
                input.name='answer';
                input.value=option.id;
            }
            entries.push(input);
            label.append(' '+option.label);
        }
    }
    const submit=add('button','答えを確かめる');
    const hint=add('button','ヒント');
    const reset=add('button','もう一度');
    hint.type=reset.type='button';
    hint.hidden=!q.hints;
    const tips=add('div','');
    const output=add('p','');
    output.setAttribute('role','status');
    function reveal() {
        const tip=state.hint();
        if(tip) add('p',tip,tips);
        hint.disabled=tips.children.length===q.hints.length;
    }
    for(let i=0;i<previousHints;i++) reveal();
    hint.onclick=()=>{
        reveal();
        record('hint',tips.children.length);
    };
    reset.onclick=()=>{
        turn=state.reset();
        form.reset();
        field.disabled=submit.disabled=false;
        output.textContent='もう一度考えてみよう。';
        entries[0].focus();
    };
    form.onsubmit=event=>{
        event.preventDefault();
        let value;
        if(q.type==='number') value=entries[0].value.normalize('NFKC');
        else if(q.type==='order') {
            const ranks=entries.map(x=>Number(x.value));
            value=ranks.includes(0)||new Set(ranks).size!==ranks.length?[]:
                ranks.map((_,i)=>q.options[ranks.indexOf(i+1)].id);
        } else value=entries.filter(x=>x.checked).map(x=>x.value);
        const result=state.submit(value,turn);
        if(!result) return;
        output.textContent=({correct:'正解です。',retry:'もう一度考えてみよう。',invalid:''})[result.status]+result.message;
        if(result.status!=='invalid') {
            field.disabled=submit.disabled=true;
            record(result.status,result.hints,value);
        }
    };
}

const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function card(q,t) {
    const head='<details id="activity-'+q.id+'" data-version="'+q.version+'"><summary>'+t(q.difficulty)+t(' ・ ')+q.minutes+t('分　')+escape(q.prompt)+'</summary>';
    if(q.type==='task') return head+'<p>'+t('記録すること　')+escape(q.record)+'</p><p>'+t('確認の観点　')+escape(q.rubric)+'</p></details>';
    const fallback=(q.options??[]).map(o=>'<li>'+escape(o.label)+'</li>').join('');
    return head+'<form data-question="'+escape(JSON.stringify({...q,difficulty:t(q.difficulty)}))+'"><fieldset><legend>'+
        t({single:'一つ選ぼう',multiple:'当てはまるものをすべて選ぼう',order:'順番を数字で指定しよう',number:'数値を入力しよう'}[q.type])+
        '</legend></fieldset><noscript><ol>'+fallback+'</ol><details><summary>'+t('解説')+'</summary>'+escape(q.explanation)+'</details></noscript></form></details>';
}

export function revisionOf(course,questions,lesson) {
    return createHash('sha256').update(JSON.stringify([course.version,questions,lesson.source])).digest('hex');
}

export function rubric(course,lesson,items) {
    const questions=items.filter(q=>q.lesson===lesson.entry.id);
    const rules=questions.filter(q=>q.type!=='task').map(({id,type,version,answer,tolerance,before,options})=>
        ({id,type,version,answer,tolerance,before,options:options?.map(o=>o.id)}));
    if(!rules.length) throw Error('No automatically gradable questions');
    return {schema:'pura-rubric-v1',course:course.id,lesson:lesson.entry.id,revision:revisionOf(course,questions,lesson),rules};
}

/** A translated course passes its own items; otherwise they come from story/activities.json. */
export async function activityPage(root,lessons,course,{locale,items:translated}={}) {
    const items=translated??await loadActivities(root,lessons), t=translator(locale);
    const classroom=process.env.PURA_CLASSROOM==='1';
    const first=classroom?lessons[0]?.entry.id:items[0]?.lesson;
    return {
        sources:items.length?[source]:[],
        render(lesson) {
            const questions=items.filter(q=>q.lesson===lesson);
            const cards=questions.map(q=>card(q,t)).join('');
            if(!cards&&!classroom) return '';
            const scope={
                course:course.id, lesson,
                revision:revisionOf(course,questions,lessons.find(l=>l.entry.id===lesson)),
                items:questions.map(q=>({id:q.id,version:q.version,type:q.type,hints:q.hints?.length??0}))
            };
            if(classroom) {
                scope.classroom=true;
                scope.scenes=lessons.find(l=>l.entry.id===lesson).manifest.sections.map(s=>({id:s.id,lines:s.steps.length}));
            }
            // Inline the same pure functions so downloaded file:// pages also work.
            const script=lesson===first?`<script type="module">
${translateScript([judge,attempt,mount,mergeRecords,mergePlayback,recordStore,recordPanel].join('\n'),locale)}
for(const section of document.querySelectorAll('.activities[data-records]')) recordPanel(section);
</script>`:'';
            return '<section class="activities" data-records="'+escape(JSON.stringify(scope))+'"><h3>'+t('自分で試す')+'</h3>'+cards+'</section>'+script;
        }
    };
}
