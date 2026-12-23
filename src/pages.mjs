import {activityPage} from './activity-page.mjs';
// SPDX-License-Identifier: MPL-2.0
import {mkdir,readFile,writeFile,copyFile,access} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {diagramIndex} from './diagram-index-view.mjs';
import {addGuideNavigation} from './guide-navigation.mjs';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=i=>String(i+1).padStart(2,'0');
const categories=['仕組み','用語','Plus Editorの操作','FAQ'];
const colors=['#5937a6','#006b75','#205da3','#ac452b'];
function illustration(labels, mode){
    const color=colors[mode];
    const rows=labels.map((label,i)=>{
        const y=18+i*116;
        const chars=Array.from(label);
        const lines=Math.min(3,Math.ceil(chars.length/21));
        const chunk=Math.ceil(chars.length/lines);
        const font=Math.min(26,Math.floor(540/chunk));
        assert(font>=16,'Shorten diagram caption: '+label);
        const text=Array.from({length:lines},(_,k)=>`<text x="98" y="${y+56+(k-(lines-1)/2)*29}" font-size="${font}" fill="#172037">${esc(chars.slice(k*chunk,(k+1)*chunk).join(''))}</text>`).join('');
        return `<g><rect x="15" y="${y}" width="650" height="98" rx="18" fill="white" stroke="${color}" stroke-width="2"><animate attributeName="stroke-width" values="2;7;2;2;2" dur="6s" begin="${i*2}s" repeatCount="indefinite"/></rect>
        <circle cx="57" cy="${y+49}" r="26" fill="${color}"/><text x="57" y="${y+59}" text-anchor="middle" font-size="29" fill="white">${i+1}</text>${text}</g>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="364" viewBox="0 0 680 364" font-family="sans-serif">${rows.join('')}</svg>`;
}
export async function render(root,course,lessons){
    const docs=join(root,'docs'),talk=join(docs,'talk-lessons');
    const put=(name,data)=>writeFile(join(docs,name),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n');
    for(const file of ['diagram-index.css','diagram-index.js','guide.css'])await copyFile(join(import.meta.dirname,'../assets',file),join(file==='guide.css'?docs:talk,file));
    const byId=new Map();
    const units=lessons.map(({manifest:m,entry},i)=>{
        const work='work/'+entry.id+'-4.0.sb3';
        const launchHref='https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang='+(m.inspection&&m.language==='en'?'en':'ja')+'&amp;autoplay=1&amp;screen=editor&amp;project_url='+encodeURIComponent('https://kubohiroya.github.io/turbowarp-plus-guides-'+course.id+'/'+work);
        return {id:entry.id,number:i+1,title:m.title,topic:m.part,summary:m.summary,file:entry.id+'.json',project:'../'+work,script:'../work/'+entry.id+'.k4.yml',launchHref};
    });
    for(const [i,{manifest:m,document}] of lessons.entries()){
        const u=units[i];
        const captions=[
            m.sequence||[m.question,m.practice,m.goal],
            [m.term,m.definition,m.goal],
            m.inspection ? (m.language==='en'?
                ['Predict and open the inspector','Choose the array and start recording',m.practice]:
                ['予想して「観察を開く」を選ぶ','配列を選んで自分で記録を開始する',m.practice]):
                ['会話を開いて、ステージをクリック','「実習スタートを送る」をクリック',m.practice],
            [m.question,m.definition,m.rubric]
        ];
        const diagrams=[];
        for(const [k,category] of categories.entries()){
            const src='assets/'+u.id+'-'+k+'.svg';
            const labels=captions[k];
            assert(labels.length===3 && labels.every(x=>x.trim()));
            await put('talk-lessons/'+src,illustration(labels,k));
            diagrams.push({category,src,title:[m.title,m.term,m.title+'の操作',m.question][k],description:[m.goal,m.definition,m.practice,m.rubric][k],captions:labels});
        }
        byId.set(u.id,diagrams);
        for(const path of [m.project,m.page].filter(Boolean)){
            assert(/^[\w/-]+\.(sb3|html)$/.test(path));
            await access(join(docs,path));
        }
        for(const asset of Object.values(document.assets||{})){
            if(!asset.file)continue;
            assert(/^[\w/-]+\.svg$/.test(asset.file));
            const source=join(root,'story',lessons[i].entry.source,'..',asset.file);
            const dest=join(docs,'work',asset.file);
            await mkdir(dirname(dest),{recursive:true});
            await copyFile(source,dest);
        }
        await put('talk-lessons/'+u.file,{...m,diagrams});
    }
    const extras=course.extras||[];
    for(const x of extras){assert(/^[\w-]+\.html$/.test(x.href));await access(join(docs,x.href))}
    const pages=[{href:'talk-lessons/index.html',label:'単元の目次'},{href:'learning-path.html',label:'学習パス'},{href:'practice-guide.html',label:'練習環境・短縮コース・確認票'},{href:'glossary.html',label:'用語索引'},...extras];
    const page=(file,title,content)=>{
        const prefix=file.includes('/')?'../':'';
        const nav=pages.filter(x=>x.href!==file && !(course.externalGlossary && file.endsWith('index.html') && x.href==='glossary.html')).map(x=>`<a href="${prefix+x.href}">${esc(x.label)}</a>`).join('　');
        return put(file,`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title===course.title?title:title+"｜"+course.title)}</title><link rel="stylesheet" href="${prefix}guide.css"><main><header><h1>${esc(title)}</h1><p>${esc(course.summary)}</p><nav>${nav}</nav></header>${content}</main></html>\n`);
    };
    const parts=[...new Set(units.map(x=>x.topic))];
    const partsNav='<nav>'+parts.map((part,i)=>`<a href="#p${i+1}">${esc(part)}</a>`).join('　')+'</nav>';
    const instructions='<p>「単元を開く」でPlus Editorの会話と実習コードが開きます。拡張の提供元を確認し、信頼できる場合だけ実行してください。ステージをクリックして会話を進め、図はクリックで拡大、Escで閉じます。実習では右上の「ステージ」に切り替え、コードの左上にある「実習スタートを送る」をクリックします。「チャット」で会話に戻れます。緑の旗で会話をやり直せます。結果だけを大きく見るには、単元の説明から実習のみの作品を開きます。</p>';
    const chapter=i=>'chapter-'+num(i);
    const activities=await activityPage(root,lessons,course);
    const cards=lessons.map(({manifest:m},i)=>{
        const u=units[i];
        const transcript=m.sections.map(s=>`<h3>${esc(s.title)}</h3><ol>${s.steps.map(t=>`<li><strong>${t.actor==='pura'?'プラ':'モコ'}</strong>　${esc(t.text)}</li>`).join('')}</ol>`).join('');
        return `<article id="${chapter(i)}"><h2>${num(i)}　${esc(u.title)}</h2>
        <a data-project="${u.project}" href="${u.launchHref}" target="_blank" rel="noopener">${esc(u.title)}を開いて始める ↗</a>
        <dl><dt>開始条件</dt><dd>${esc(m.requires||'自分の作品を保存してから単元専用の作品を開く。')}</dd><dt>実習</dt><dd>${esc(m.practice)}</dd><dt>終了条件</dt><dd>${esc(m.rubric)}</dd><dt>確認の問い</dt><dd>${esc(m.question)}</dd></dl>
        ${activities.render(u.id)}<details><summary>会話を読む</summary>${transcript}</details>
        <details><summary>この教材を別の方法で使う</summary><a download href="${u.project}">会話付き作品</a> ・ <a href="${u.script}">台本</a> ・ <a download href="../${m.project}">実習のみ（緑の旗）</a></details>
        <nav class="unit-flow">${i?'<a href="#'+chapter(i-1)+'">← 前の単元</a>':''}<a href="#diagram-index">図解目次に戻る</a>${m.page?'<a href="../'+m.page+'">実験手順・解答例</a>':''}${i+1<units.length?'<a href="#'+chapter(i+1)+'">次の単元 →</a>':'<a href="../index.html">講座トップへ</a>'}</nav></article>`;
    });
    const groups=fn=>parts.map((part,k)=>`<section id="p${k+1}"><h2>${esc(part)}</h2>${units.map((u,i)=>u.topic===part?fn(u,i):'').join('')}</section>`).join('');
    const link=(u,i)=>`<a href="talk-lessons/index.html#${chapter(i)}">${num(i)}　${esc(u.title)}</a>`;
    await page('talk-lessons/index.html',course.title,instructions+partsNav+diagramIndex(units,byId)+groups((u,i)=>cards[i]));
    await page('index.html',course.title,instructions+diagramIndex(units,byId,'talk-lessons/'));
    await page('learning-path.html','学習パス',partsNav+groups((u,i)=>`<article><h3>${link(u,i)}</h3><p>${esc(u.summary)}</p><p>${esc(lessons[i].manifest.practice)}</p><details><summary>説明できたか確かめる</summary>${esc(lessons[i].manifest.rubric)}</details></article>`));
    await page('practice-guide.html','練習環境・短縮コース・確認票',instructions+'<h2>短縮コース</h2><p>各編の最初の単元を順に試し、説明できないところから続きを読みます。</p>'+parts.map(p=>{const i=units.findIndex(u=>u.topic===p);return '<p>'+link(units[i],i)+'</p>'}).join('')+'<h2>確認票</h2>'+units.map((u,i)=>`<p>${link(u,i)}<br><label><input type="checkbox"> ${esc(lessons[i].manifest.rubric)}</label></p>`).join(''));
    if(!course.externalGlossary)await page('glossary.html','用語索引','<dl>'+lessons.map(({manifest:m},i)=>`<dt id="term-${num(i)}">${esc(m.term)}</dt><dd>${esc(m.definition)}　${link(units[i],i)}</dd>`).join('')+'</dl>');
    await put('talk-lessons/index.json',{version:1,course:course.id,title:course.title,lessons:units});
    await put('talk-lessons/practice-checks.json',lessons.map(({manifest:m})=>({id:m.id,fixture:'../'+m.project,check:m.rubric})));
    await addGuideNavigation(root,course.id);
    const hashes=async files=>Object.fromEntries(await Promise.all(files.map(async p=>[p,createHash('sha256').update(await readFile(join(root,p))).digest('hex')])));
    await put('talk-lessons/build-manifest.json',{version:1,course:course.id,lessons:units.length,
        sources:await hashes(['story/course.json',...activities.sources,...lessons.flatMap(({entry})=>['story/'+entry.source,'story/'+entry.presentation])]),
        files:await hashes(['docs/index.html',...pages.map(x=>'docs/'+x.href),...units.map(u=>'docs/talk-lessons/'+u.file)])});
}
