// SPDX-License-Identifier: MPL-2.0
// These functions are also embedded in static course pages. Use only browser APIs.
export function mergeRecords(scope, current, incoming) {
    const failure = () => { throw Error('記録の形式・課題の版・重複を確認してください。'); };
    const exact = (obj, keys) => obj && typeof obj==='object' && !Array.isArray(obj) &&
        Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
    const rows = new Map();
    for (const packet of [current,incoming]) {
        if (!exact(packet,['schema','course','lesson','revision','events']) ||
            packet.schema!==1 || packet.course!==scope.course || packet.lesson!==scope.lesson ||
            packet.revision!==scope.revision || !Array.isArray(packet.events)) failure();
        const seen = new Set();
        for (const row of packet.events) {
            const keys=['id','activity','version','at','kind','hints'];
            if (!exact(row,keys)) failure();
            const q=scope.items.find(x=>x.id===row.activity);
            const allowed=q?.type==='task'?['view','practice']:['view','hint','correct','retry'];
            if (!q || row.version!==q.version || !allowed.includes(row.kind) ||
                typeof row.id!=='string' || !/^[0-9a-f]{32}$/.test(row.id) || seen.has(row.id) ||
                !Number.isSafeInteger(row.at) || row.at<0 || row.at>8640000000000000 ||
                !Number.isInteger(row.hints) || row.hints<0 || row.hints>q.hints ||
                (row.kind==='hint' && row.hints===0)) failure();
            const prev=rows.get(row.id);
            if (prev && keys.some(k=>prev[k]!==row[k])) failure();
            seen.add(row.id);
            rows.set(row.id,row);
        }
    }
    return {...current,events:[...rows.values()]};
}

// The editor and Web transcript are separate evidence. Merge only matching speech ordinals.
export function mergePlayback(scope,...packets) {
    const {course,lesson,revision}=scope;
    const scenes=scope.scenes.map(({id,lines})=>({id,lines,reached:[]}));
    const fail=()=>{throw Error('Invalid playback record');};
    for(const packet of packets) {
        if(packet?.schema!=='pura-playback-v1'||packet.course!==course||packet.lesson!==lesson||
            packet.revision!==revision||!Array.isArray(packet.scenes)||packet.scenes.length!==scenes.length)fail();
        for(const [i,scene] of scenes.entries()) {
            const part=packet.scenes[i];
            if(part?.id!==scene.id||part.lines!==scene.lines||!Array.isArray(part.reached)||
                part.reached.length>scene.lines||!part.reached.every(n=>Number.isInteger(n)&&n>=1&&n<=scene.lines))fail();
            scene.reached=[...new Set([...scene.reached,...part.reached])].sort((a,b)=>a-b);
        }
    }
    return {schema:'pura-playback-v1',course,lesson,revision,scenes};
}

export function recordStore() {
    return new Promise((resolve,reject)=>{
        const request=indexedDB.open('pura-moko-exercises',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('records');
        request.onerror=request.onblocked=()=>reject(Error('端末に保存できません。'));
        request.onsuccess=()=>{
            const db=request.result;
            db.onversionchange=()=>db.close();
            resolve((key,update)=>new Promise((done,fail)=>{
                const tx=db.transaction('records',update?'readwrite':'readonly');
                const store=tx.objectStore('records');
                const get=store.get(key);
                let value;
                get.onsuccess=()=>{
                    try {
                        value=get.result;
                        if(update) {
                            value=update(value);
                            if(value===undefined) store.delete(key);
                            else store.put(value,key);
                        }
                    } catch(e) { tx.abort(); fail(e); }
                };
                tx.oncomplete=()=>done(value);
                tx.onabort=()=>fail(tx.error||Error('保存を中止しました。'));
            }));
        };
    });
}

export function recordPanel(section) {
    const scope=JSON.parse(section.dataset.records);
    const {course,lesson,revision}=scope;
    const empty=()=>({schema:1,course,lesson,revision,events:[]});
    let data=empty(), slot='', store, pending=Promise.resolve();
    const controls=document.createElement('details');
    section.querySelector('h3').after(controls);
    const add=(tag,label)=>{
        const el=document.createElement(tag);
        el.textContent=label;
        controls.append(el);
        return el;
    };
    const summary=add('summary','この単元の学習記録');
    add('p','初期状態ではページを閉じると消えます。共有端末では使い終わったら一時利用に戻してください。保存欄は他の利用者も開けます。');
    const select=add('select','');
    select.setAttribute('aria-label','この単元の保存先');
    select.add(new Option('一時利用',''));
    for(const n of ['A','B','C','D']) select.add(new Option('この端末に保存 '+n,n));
    const erase=add('button','この欄を消す');
    const save=add('button','この単元を書き出す');
    const load=add('button','記録を読み込む');
    for(const node of [select,erase,save,load]) {
        node.style.margin='0.25rem';
        node.style.maxWidth='100%';
        if(node!==select) node.type='button';
    }
    const file=add('input','');
    file.type='file';
    file.accept='.json';
    file.hidden=true;
    const message=add('p','');
    message.setAttribute('role','status');
    add('small','書き出しはこの単元だけです。解答や氏名は含みません。記録は編集でき、成績の証明には使えません。');
    const key=()=>[course,lesson,revision,slot];
    const cards=[...section.querySelectorAll('details[data-version]')];
    const originals=cards.map(c=>c.cloneNode(true));
    const info=[];
    const scenes=scope.classroom?[...section.closest('article').querySelectorAll(':scope > details > ol > li')]:[];
    let playback;
    const playbackKey=()=>[...key(),'playback'];
    const player=scope.classroom?add('p',''):null;
    const progress=scope.classroom?add('p',''):null;
    const extraKey=()=>[...key(),'classroom'];
    let reached=new Set();
    const answers=new Map();
    function saveProgress() {
        if(!slot) return;
        const place=extraKey(), values=[...reached];
        pending=pending.then(()=>store(place,old=>[...new Set([...(old??[]),...values])])).catch(fallback);
    }
    if(scope.classroom) {
        add('small','Plus Editor で同じ保存欄を選ぶか、書き出した本編記録を「記録を読み込む」で追加できます。');
        const consent=add('input','');
        consent.type='checkbox';
        const label=add('label','この画面で確定した最後の回答を再採点用に含める');
        label.prepend(consent);
        const button=add('button','授業提出用に書き出す');
        button.type='button';
        button.onclick=()=>lock(async()=>{
            if(slot) await refreshPlayback();
            const report={schema:'pura-classroom-v1',course,lesson,revision,
                ...(playback?{playback:playback.scenes}:{}),
                transcript:{total:scenes.length,reached:[...reached].sort((a,b)=>a-b)},
                items:scope.items.map(q=>{
                    const events=data.events.filter(e=>e.activity===q.id);
                    return {id:q.id,version:q.version,type:q.type,
                        ...(consent.checked&&answers.has(q.id)?{answer:answers.get(q.id)}:{}),viewed:events.some(e=>e.kind==='view'),
                        practice:events.some(e=>e.kind==='practice'),
                        attempts:events.filter(e=>['retry','correct'].includes(e.kind)).map(e=>e.kind),
                        hints:events.reduce((n,e)=>Math.max(n,e.hints),0)};
                })};
            const link=document.createElement('a');
            link.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));
            link.download='classroom-'+lesson+'.json';
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        })();
        if(typeof IntersectionObserver!=='undefined'){
            const observer=new IntersectionObserver(entries=>{
                if(section.inert||document.hidden)return;
                const before=reached.size;
                for(const e of entries)if(e.isIntersecting&&e.intersectionRatio>0&&e.target.closest('details')?.open)
                    reached.add(scenes.indexOf(e.target)+1);
                if(before!==reached.size){saveProgress();show();}
            });
            for(const scene of scenes)observer.observe(scene);
        }
    }
    async function refreshPlayback() {
        if(!slot||!scope.classroom)return;
        const previous=slot;
        const saved=await store(playbackKey());
        if(previous!==slot)return;
        playback=saved?mergePlayback(scope,saved):undefined;
        show();
    }
    if(scope.classroom)window.addEventListener('focus',()=>{
        if(!section.inert)refreshPlayback().catch(()=>{message.textContent='本編記録を確認できません。';});
    });
    function show() {
        if(player)player.textContent=playback?'Plus Editor 本編（場面順） '+playback.scenes.map(s=>s.id+' '+s.reached.length+'/'+s.lines).join(' · '):'Plus Editor 本編の記録なし';
        if(progress)progress.textContent='会話本文の表示行数（視聴の証明ではありません） '+reached.size+' / '+scenes.length;

        let solved=0;
        for(const [i,q] of scope.items.entries()) {
            const events=data.events.filter(e=>e.activity===q.id);
            const results=events.filter(e=>['retry','correct'].includes(e.kind));
            const ok=results.some(e=>e.kind==='correct');
            if(ok) solved++;
            const hints=events.reduce((max,e)=>Math.max(max,e.hints),0);
            info[i].textContent=!events.length?'未着手':q.type==='task'?
                (events.some(e=>e.kind==='practice')?'実習済み（自己申告）':'閲覧済み'):
                (ok?'正答あり':results.length?'再挑戦':'閲覧済み')+' ・ 回答 '+results.length+' 回 ・ ヒント '+hints+' 件';
        }
        const total=scope.items.filter(q=>q.type!=='task').length;
        const score=total?'正答 '+solved+' / '+total+' 問　':'';
        summary.textContent='この単元の学習記録　'+score+(slot?'保存欄 '+slot:'一時利用');
    }
    function log(q,kind,hints=0) {
        const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
        const event={id,activity:q.id,version:q.version,at:Date.now(),kind,hints};
        data.events.push(event);
        show();
        if(!slot) return;
        const place=key();
        pending=pending.then(async()=>{
            if(!slot) return;
            try { await store(place,old=>mergeRecords(scope,old||empty(),{...empty(),events:[event]})); }
            catch { fallback(); }
        });
    }
    function fallback() {
        slot=select.value='';
        message.textContent='端末に保存できないため、一時利用中です。必要なら書き出してください。';
        show();
    }
    function mountCards() {
        answers.clear();
        const consent=controls.querySelector('input[type=checkbox]');
        if(consent) consent.checked=false;
        for(const [i,q] of scope.items.entries()) {
            const card=originals[i].cloneNode(true);
            cards[i].replaceWith(card);
            cards[i]=card;
            const status=document.createElement('small');
            card.querySelector('summary').after(status);
            info[i]=status;
            card.ontoggle=()=>{if(card.open && card.isConnected) log(q,'view');};
            const form=card.querySelector('form');
            if(form) {
                const count=data.events.reduce((n,e)=>e.activity===q.id?Math.max(n,e.hints):n,0);
                mount(form,JSON.parse(form.dataset.question),(kind,n,answer)=>{
                    if(scope.classroom&&answer!==undefined) answers.set(q.id,answer);
                    log(q,kind,n);
                },count);
            } else {
                const mark=document.createElement('button');
                mark.type='button';
                mark.textContent='実習したことを記録';
                mark.onclick=()=>log(q,'practice');
                card.append(mark);
            }
        }
        show();
    }
    // Disable the question controls while switching slots or confirming an import.
    const lock=action=>async()=>{
        section.inert=true;
        try { await pending; await action(); }
        catch(e) { message.textContent='操作できませんでした。記録は変更していません。'; }
        finally { section.inert=false; }
    };
    select.onchange=lock(async()=>{
        const next=select.value;
        if(!slot && (data.events.length||reached.size||playback) && !confirm('一時記録を破棄し、保存欄を開きますか？ 残す場合はキャンセルして書き出してください。')) {
            select.value=slot;
            return;
        }
        try {
            if(next) store ||= await recordStore();
            const saved=next?await store([course,lesson,revision,next]):null;
            const extra=scope.classroom&&next?await store([course,lesson,revision,next,'classroom']):[];
            const editor=scope.classroom&&next?await store([course,lesson,revision,next,'playback']):null;
            const record=editor?mergePlayback(scope,editor):undefined;
            data=mergeRecords(scope,empty(),saved||empty());
            playback=record;
            reached=new Set(extra);
            slot=next;
            message.textContent=slot?'この単元の記録を開きました。':'一時利用に戻りました。';
            mountCards();
        } catch { fallback(); }
    });
    erase.onclick=lock(async()=>{
        if(!confirm('この単元の選択中の記録を削除しますか？')) return;
        if(slot&&scope.classroom) await store(extraKey(),()=>undefined);
        if(slot&&scope.classroom)await store(playbackKey(),()=>undefined);
        playback=undefined;
        reached.clear();
        if(slot) await store(key(),()=>undefined);
        data=empty();
        mountCards();
        message.textContent='削除しました。';
    });
    save.onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
        a.download='practice-'+lesson+'.json';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    load.onclick=()=>file.click();
    file.onchange=lock(async()=>{
        const input=file.files[0];
        file.value='';
        if(!input) return;
        if(input.size>2000000) throw Error('size');
        const packet=JSON.parse(await input.text());
        if(scope.classroom&&packet?.schema==='pura-playback-v1'){
            const incoming=mergePlayback(scope,packet);
            if(!confirm(lesson+' の本編再生記録を追加しますか？'))return;
            const combine=old=>mergePlayback(scope,...(old?[old]:[]),incoming);
            playback=slot?await store(playbackKey(),combine):combine(playback);
            show();
            message.textContent='記録を取り込みました。';
            return;
        }
        const merged=mergeRecords(scope,data,packet);
        const diff=merged.events.length-data.events.length;
        if(!diff) { message.textContent='新しい記録はありません。'; return; }
        if(!confirm(lesson+' の記録 '+packet.events.length+' 件中、新しい '+diff+' 件を追加しますか？')) return;
        data=slot?await store(key(),old=>mergeRecords(scope,old||empty(),packet)):merged;
        mountCards();
        message.textContent='記録を取り込みました。';
    });
    mountCards();
}
