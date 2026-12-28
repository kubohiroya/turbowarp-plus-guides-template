import {activityPage} from './activity-page.mjs';
// SPDX-License-Identifier: MPL-2.0
import {mkdir,readFile,writeFile,copyFile,access} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {diagramIndex} from './diagram-index-view.mjs';
import {addGuideNavigation} from './guide-navigation.mjs';
import {readLocales} from './i18n.mjs';
import {translator,translateScript} from './ui.mjs';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=i=>String(i+1).padStart(2,'0');
const categories=['仕組み','用語','Plus Editorの操作','FAQ'];
const languages={en:'English version'};
const colors=['#5937a6','#006b75','#205da3','#ac452b'];
// English breaks between words, so its lines are filled instead of cut into equal parts.
function wrapWords(label){
    for(let font=26;font>=16;font-=2){
        const lines=[''];
        for(const word of label.split(' ')){
            const line=(lines.at(-1)+' '+word).trim();
            if(lines.at(-1)&&line.length*font*0.52>540)lines.push(word);else lines[lines.length-1]=line;
        }
        if(lines.length<=3&&lines.every(line=>line.length*font*0.52<=540))return {font,lines};
    }
    assert.fail('Shorten diagram caption: '+label);
}
function illustration(labels, mode, words){
    const color=colors[mode];
    const rows=labels.map((label,i)=>{
        const y=18+i*116;
        const chars=Array.from(label);
        const lines=Math.min(3,Math.ceil(chars.length/21));
        const chunk=Math.ceil(chars.length/lines);
        const font=Math.min(26,Math.floor(540/chunk));
        assert(words||font>=16,'Shorten diagram caption: '+label);
        const wrapped=words&&wrapWords(label);
        const text=wrapped?wrapped.lines.map((line,k)=>`<text x="98" y="${y+56+(k-(wrapped.lines.length-1)/2)*29}" font-size="${wrapped.font}" fill="#172037">${esc(line)}</text>`).join(''):Array.from({length:lines},(_,k)=>`<text x="98" y="${y+56+(k-(lines-1)/2)*29}" font-size="${font}" fill="#172037">${esc(chars.slice(k*chunk,(k+1)*chunk).join(''))}</text>`).join('');
        return `<g><rect x="15" y="${y}" width="650" height="98" rx="18" fill="white" stroke="${color}" stroke-width="2"><animate attributeName="stroke-width" values="2;7;2;2;2" dur="6s" begin="${i*2}s" repeatCount="indefinite"/></rect>
        <circle cx="57" cy="${y+49}" r="26" fill="${color}"/><text x="57" y="${y+59}" text-anchor="middle" font-size="29" fill="white">${i+1}</text>${text}</g>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="364" viewBox="0 0 680 364" font-family="sans-serif">${rows.join('')}</svg>`;
}
/** A translation (see locale-course.mjs) is written into docs/<locale>, with the same files as the Japanese course. */
export async function render(root,course,lessons,{locale,storyRoot=join(root,'story'),items,sources=[]}={}){
    const folder=locale?'docs/'+locale:'docs',docs=join(root,folder),talk=join(docs,'talk-lessons'),t=translator(locale);
    const others=locale?[]:await readLocales(root);
    await mkdir(join(talk,'assets'),{recursive:true});
    const put=(name,data)=>writeFile(join(docs,name),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n');
    for(const file of ['diagram-index.css','diagram-index.js','guide.css'])await writeFile(join(file==='guide.css'?docs:talk,file),translateScript(await readFile(join(import.meta.dirname,'../assets',file),'utf8'),file.endsWith('.js')?locale:undefined));
    const byId=new Map();
    const units=lessons.map(({manifest:m,entry},i)=>{
        const work='work/'+entry.id+'-4.0.sb3';
        const launchHref='https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang='+(locale??(m.inspection&&m.language==='en'?'en':'ja'))+'&amp;autoplay=1&amp;screen=editor&amp;project_url='+encodeURIComponent('https://kubohiroya.github.io/turbowarp-plus-guides-'+course.id+'/'+(locale?locale+'/':'')+work);
        return {id:entry.id,number:i+1,title:m.title,topic:m.part,summary:m.summary,file:entry.id+'.json',project:'../'+work,script:'../work/'+entry.id+'.k4.yml',launchHref};
    });
    for(const [i,{manifest:m,document}] of lessons.entries()){
        const u=units[i];
        const captions=[
            m.sequence||[m.question,m.practice,m.goal],
            [m.term,m.definition,m.goal],
            m.inspection ? (m.language==='en'?
                ['Predict and open the inspector','Choose the array and start recording',m.practice]:
                [t('予想して「観察を開く」を選ぶ'),t('配列を選んで自分で記録を開始する'),m.practice]):
                [t('会話を開いて、ステージをクリック'),t('「実習スタートを送る」をクリック'),m.practice],
            [m.question,m.definition,m.rubric]
        ];
        const diagrams=[];
        for(const [k,category] of categories.entries()){
            const src='assets/'+u.id+'-'+k+'.svg';
            const labels=captions[k];
            assert(labels.length===3 && labels.every(x=>x.trim()));
            await put('talk-lessons/'+src,illustration(labels,k,!!locale));
            diagrams.push({category:t(category),src,title:[m.title,m.term,m.title+t('の操作'),m.question][k],description:[m.goal,m.definition,m.practice,m.rubric][k],captions:labels});
        }
        byId.set(u.id,diagrams);
        for(const path of [m.project,m.page].filter(Boolean)){
            assert(/^[\w/-]+\.(sb3|html)$/.test(path));
            // A course can add the translated page after this build; check-locales follows every link.
            if(locale&&path===m.page)continue;
            await access(join(docs,path));
        }
        for(const asset of Object.values(document.assets||{})){
            if(!asset.file)continue;
            assert(/^[\w/-]+\.svg$/.test(asset.file));
            const source=join(storyRoot,lessons[i].entry.source,'..',asset.file);
            const dest=join(docs,'work',asset.file);
            await mkdir(dirname(dest),{recursive:true});
            await copyFile(source,dest);
        }
        await put('talk-lessons/'+u.file,{...m,diagrams});
    }
    const extras=course.extras||[];
    for(const x of extras){assert(/^[\w-]+\.html$/.test(x.href));await access(join(x.missing?root:docs,x.missing?'docs/'+x.href:x.href))}
    const pages=[{href:'talk-lessons/index.html',label:t('単元の目次')},{href:'learning-path.html',label:t('学習パス')},{href:'practice-guide.html',label:t('練習環境・短縮コース・確認票')},{href:'glossary.html',label:t('用語索引')},...extras];
    const page=(file,title,content)=>{
        const prefix=file.includes('/')?'../':'';
        const nav=pages.filter(x=>x.href!==file && !(course.externalGlossary && file.endsWith('index.html') && x.href==='glossary.html')).map(x=>x.missing?`<a href="${prefix}../${x.href}" hreflang="ja">${esc(x.label)} (Japanese)</a>`:`<a href="${prefix+x.href}">${esc(x.label)}</a>`).concat(
            others.map(name=>`<a href="${prefix+name}/${file}" hreflang="${name}" lang="${name}">${languages[name]}</a>`),
            locale?[`<a href="${prefix}../${file}" hreflang="ja" lang="ja">日本語</a>`]:[]).join(locale?' · ':'　');
        return put(file,`<!doctype html><html lang="${locale??'ja'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title===course.title?title:title+t('｜')+course.title)}</title><link rel="stylesheet" href="${prefix}guide.css"><main><header><h1>${esc(title)}</h1><p>${esc(course.summary)}</p><nav>${nav}</nav></header>${content}</main></html>\n`);
    };
    const parts=[...new Set(units.map(x=>x.topic))];
    const partsNav='<nav>'+parts.map((part,i)=>`<a href="#p${i+1}">${esc(part)}</a>`).join(locale?' · ':'　')+'</nav>';
    const instructions='<p>'+t('「単元を開く」でPlus Editorの会話と実習コードが開きます。拡張の提供元を確認し、信頼できる場合だけ実行してください。ステージをクリックして会話を進め、図はクリックで拡大、Escで閉じます。実習では右上の「ステージ」に切り替え、コードの左上にある「実習スタートを送る」をクリックします。「チャット」で会話に戻れます。緑の旗で会話をやり直せます。結果だけを大きく見るには、単元の説明から実習のみの作品を開きます。')+'</p>';
    const chapter=i=>'chapter-'+num(i);
    const activities=await activityPage(root,lessons,course,{locale,items});
    const cards=lessons.map(({manifest:m},i)=>{
        const u=units[i];
        const transcript=m.sections.map(s=>`<h3>${esc(s.title)}</h3><ol>${s.steps.map(line=>`<li><strong>${t(line.actor==='pura'?'プラ':'モコ')}</strong>${t('　')}${esc(line.text)}</li>`).join('')}</ol>`).join('');
        return `<article id="${chapter(i)}"><h2>${num(i)}${t('　')}${esc(u.title)}</h2>
        <a data-project="${u.project}" href="${u.launchHref}" target="_blank" rel="noopener">${t('{title}を開いて始める ↗',{title:esc(u.title)})}</a>
        <dl><dt>${t('開始条件')}</dt><dd>${esc(m.requires||t('自分の作品を保存してから単元専用の作品を開く。'))}</dd><dt>${t('実習')}</dt><dd>${esc(m.practice)}</dd><dt>${t('終了条件')}</dt><dd>${esc(m.rubric)}</dd><dt>${t('確認の問い')}</dt><dd>${esc(m.question)}</dd></dl>
        ${activities.render(u.id)}<details><summary>${t('会話を読む')}</summary>${transcript}</details>
        <details><summary>${t('この教材を別の方法で使う')}</summary><a download href="${u.project}">${t('会話付き作品')}</a>${t(' ・ ')}<a href="${u.script}">${t('台本')}</a>${t(' ・ ')}<a download href="../${m.project}">${t('実習のみ（緑の旗）')}</a></details>
        <nav class="unit-flow">${i?'<a href="#'+chapter(i-1)+'">'+t('← 前の単元')+'</a>':''}<a href="#diagram-index">${t('図解目次に戻る')}</a>${m.page?'<a href="../'+m.page+'">'+t('実験手順・解答例')+'</a>':''}${i+1<units.length?'<a href="#'+chapter(i+1)+'">'+t('次の単元 →')+'</a>':'<a href="../index.html">'+t('講座トップへ')+'</a>'}</nav></article>`;
    });
    const groups=fn=>parts.map((part,k)=>`<section id="p${k+1}"><h2>${esc(part)}</h2>${units.map((u,i)=>u.topic===part?fn(u,i):'').join('')}</section>`).join('');
    const link=(u,i)=>`<a href="talk-lessons/index.html#${chapter(i)}">${num(i)}${t('　')}${esc(u.title)}</a>`;
    await page('talk-lessons/index.html',course.title,instructions+partsNav+diagramIndex(units,byId,'',locale)+groups((u,i)=>cards[i]));
    await page('index.html',course.title,instructions+diagramIndex(units,byId,'talk-lessons/',locale));
    await page('learning-path.html',t('学習パス'),partsNav+groups((u,i)=>`<article><h3>${link(u,i)}</h3><p>${esc(u.summary)}</p><p>${esc(lessons[i].manifest.practice)}</p><details><summary>${t('説明できたか確かめる')}</summary>${esc(lessons[i].manifest.rubric)}</details></article>`));
    await page('practice-guide.html',t('練習環境・短縮コース・確認票'),instructions+'<h2>'+t('短縮コース')+'</h2><p>'+t('各編の最初の単元を順に試し、説明できないところから続きを読みます。')+'</p>'+parts.map(p=>{const i=units.findIndex(u=>u.topic===p);return '<p>'+link(units[i],i)+'</p>'}).join('')+'<h2>'+t('確認票')+'</h2>'+units.map((u,i)=>`<p>${link(u,i)}<br><label><input type="checkbox"> ${esc(lessons[i].manifest.rubric)}</label></p>`).join(''));
    if(!course.externalGlossary)await page('glossary.html',t('用語索引'),'<dl>'+lessons.map(({manifest:m},i)=>`<dt id="term-${num(i)}">${esc(m.term)}</dt><dd>${esc(m.definition)}${t('　')}${link(units[i],i)}</dd>`).join('')+'</dl>');
    await put('talk-lessons/index.json',{version:1,course:course.id,title:course.title,lessons:units});
    await put('talk-lessons/practice-checks.json',lessons.map(({manifest:m})=>({id:m.id,fixture:'../'+m.project,check:m.rubric})));
    await addGuideNavigation(root,course.id,{locale});
    const hashes=async files=>Object.fromEntries(await Promise.all(files.map(async p=>[p,createHash('sha256').update(await readFile(join(root,p))).digest('hex')])));
    // A course with its own glossary writes the translated one after this build.
    await put('talk-lessons/build-manifest.json',{version:1,course:course.id,lessons:units.length,
        sources:await hashes(['story/course.json',...activities.sources,...lessons.flatMap(({entry})=>['story/'+entry.source,'story/'+entry.presentation]),...sources]),
        files:await hashes([folder+'/index.html',...pages.filter(x=>!x.missing&&!(locale&&course.externalGlossary&&x.href==='glossary.html')).map(x=>folder+'/'+x.href),...units.map(u=>folder+'/talk-lessons/'+u.file)])});
}
