// SPDX-License-Identifier: MPL-2.0
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import YAML from 'yaml';
import {judge} from './activity.mjs';

export const source = 'story/activities.json';
const text = x => typeof x==='string' && x.trim().length>0;
const id = x => text(x) && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(x);
const list = a => Array.isArray(a) && a.length>0;
const record = x => x && typeof x==='object' && !Array.isArray(x);
const unique = a => new Set(a).size===a.length;
const only = (x, fields) => record(x) && Object.keys(x).every(k=>fields.includes(k));

export function validateActivities(data, lessons) {
    if (!only(data,['schema','items']) || data.schema!==1 || !list(data.items))
        throw Error(source+': schema=1 と items が必要です');
    const ids = new Set();
    for (const [i,q] of data.items.entries()) {
        const check = (ok, reason) => {
            if (!ok) throw Error(source+' items['+i+'] '+(q?.id??'')+': '+reason);
        };
        check(record(q) && id(q.id) && !ids.has(q.id) && Number.isSafeInteger(q.version) && q.version>0,'課題IDの重複または版を確認');
        ids.add(q.id);
        const lesson = lessons.find(l=>l.entry.id===q.lesson);
        check(lesson && id(q.anchor) && lesson.manifest.sections.some(s=>s.steps.some(t=>t.id===q.anchor)), '単元ID・会話アンカーを確認');
        const extra = new Map([['single',['options','answer']],['multiple',['options','answer']],['order',['options','before']],['number',['answer','unit','tolerance']],['task',['rubric','record']]]);
        check(extra.has(q.type) && only(q,['id','version','lesson','anchor','type','prompt','minutes','difficulty','hints','terms',...(q.type==='task'?[]:['retry','explanation']),...extra.get(q.type)]),'未知の形式またはフィールド');
        check(text(q.prompt) && Number.isSafeInteger(q.minutes) && q.minutes>0 && ['基礎','標準','発展'].includes(q.difficulty),'問い・時間・難度を確認');
        for (const k of ['hints','terms']) if (k in q) check(list(q[k]) && q[k].every(text),k+' は文字列の配列');
        if (q.type==='task') {
            check(text(q.rubric) && text(q.record),'評価基準と記録内容を記載');
            continue;
        }
        check(text(q.retry) && text(q.explanation),'再挑戦の助言と解説を記載');
        if (q.type==='number') {
            check(Number.isFinite(q.answer) && Number.isFinite(q.tolerance) && q.tolerance>=0 && text(q.unit),'数値・単位・許容誤差を確認');
            continue;
        }
        check(list(q.options) && q.options.length>=2 && q.options.every(o=>only(o,['id','label','feedback']) && id(o.id) && text(o.label) && (q.type==='order'||text(o.feedback))),'選択肢ID・文言・解説を確認');
        const names=q.options.map(o=>o.id);
        check(unique(names) && unique(q.options.map(o=>o.label.trim())), '選択肢の重複');
        if (q.type!=='order') {
            check(list(q.answer) && judge(q,q.answer).status==='correct','正答IDを確認');
            continue;
        }
        check(list(q.before) && q.before.every(p=>Array.isArray(p)&&p.length===2&&p.every(k=>names.includes(k))),'順序制約のIDを確認');
        const remaining=new Set(names);
        while (remaining.size) {
            const next=[...remaining].find(b=>!q.before.some(([x,y])=>b===y&&remaining.has(x)));
            check(next,'順序の循環を解消');
            remaining.delete(next);
        }
    }
    return data.items;
}

export async function loadActivities(root, lessons) {
    let raw;
    try { raw=await readFile(join(root,source),'utf8'); }
    catch(e) { if(e.code==='ENOENT') return []; throw e; }
    JSON.parse(raw);
    return validateActivities(YAML.parse(raw,{schema:'json',uniqueKeys:true}),lessons);
}
