// SPDX-License-Identifier: MPL-2.0
import {attempt,judge} from './activity.mjs';
import {loadActivities,source} from './activity-source.mjs';

function mount(form,q) {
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
    hint.onclick=()=>{
        const tip=state.hint();
        if(tip) add('p',tip,tips);
        hint.disabled=tips.children.length===q.hints.length;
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
        if(result.status!=='invalid') field.disabled=submit.disabled=true;
    };
}

const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function card(q) {
    const head='<details id="activity-'+q.id+'" data-version="'+q.version+'"><summary>'+q.difficulty+' ・ '+q.minutes+'分　'+escape(q.prompt)+'</summary>';
    if(q.type==='task') return head+'<p>記録すること　'+escape(q.record)+'</p><p>確認の観点　'+escape(q.rubric)+'</p></details>';
    const fallback=(q.options??[]).map(o=>'<li>'+escape(o.label)+'</li>').join('');
    return head+'<form data-question="'+escape(JSON.stringify(q))+'"><fieldset><legend>'+
        ({single:'一つ選ぼう',multiple:'当てはまるものをすべて選ぼう',order:'順番を数字で指定しよう',number:'数値を入力しよう'})[q.type]+
        '</legend></fieldset><noscript><ol>'+fallback+'</ol><details><summary>解説</summary>'+escape(q.explanation)+'</details></noscript></form></details>';
}

export async function activityPage(root,lessons) {
    const items=await loadActivities(root,lessons);
    const first=items[0]?.lesson;
    return {
        sources:items.length?[source]:[],
        render(lesson) {
            const cards=items.filter(q=>q.lesson===lesson).map(card).join('');
            if(!cards) return '';
            // Inline the same pure functions so downloaded file:// pages also work.
            const script=lesson===first?`<script type="module">
${judge}
${attempt}
${mount}
for(const form of document.querySelectorAll('form[data-question]')) mount(form,JSON.parse(form.dataset.question));
</script>`:'';
            return '<section class="activities"><h3>自分で試す</h3>'+cards+'</section>'+script;
        }
    };
}
