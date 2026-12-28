// SPDX-License-Identifier: MPL-2.0
// Shared markup for courses with different diagram sources. See scripts/diagrams/sync.mjs.
import {translator} from './ui.mjs';
const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
export function diagramIndex(index, byId, prefix = '', locale) {
    const t = translator(locale);
    const single = index.length === 1 && index[0].page?.startsWith('#');
    const action = single ? 'の操作手順へ' : 'を開く';
    const topics = [...new Set(index.map(item => item.topic).filter(Boolean))];
    const data = index.map(item => byId.get(item.id).map(diagram => ({
        ...diagram, src: prefix + diagram.src
    })));
    const categories = data[0].map(diagram => diagram.category);
    const tabs = categories.map((name,i) => `<button type="button" data-category="${i}" aria-pressed="${!i}">${esc(name)}</button>`);
    const filter = topics.length ? `<div class="di-filter">
        <label>${t('分野')} <select><option value="">${t('すべての分野')}</option>${topics.map(topic => `<option>${esc(topic)}</option>`).join('')}</select></label>
        <input type="search" aria-label="${t('単元を検索')}" placeholder="${t('単元名やキーワードで検索')}">
        <span role="status"></span></div>` : '';
    const list = index.map((item, i) => {
        const n = String(item.number ?? i + 1).padStart(2,'0');
        const chapter = (prefix ? prefix + 'index.html' : '') + '#chapter-' + n;
        const target = item.page ? esc(single ? item.page : prefix + item.page) : item.launchHref;
        if (!target) throw Error('Missing lesson destination: ' + item.id);
        const launch = item.page ? '' : ` data-di-project="${esc(prefix + item.project)}" target="_blank" rel="noopener"`;
        const first = data[i][0];
        // Japanese puts the action after the unit, English before it.
        const label = spoken => locale ?
            `${t(action, {n})}${spoken ? ': ' + esc(first.title) : `<span class="di-name" hidden>: ${esc(first.title)}</span>`}` :
            `単元${n}${spoken ? '　' + esc(first.title) : `<span class="di-name" hidden>　${esc(first.title)}</span>`}${action}`;
        const link = `<a class="di-unit" href="${target}"${launch} aria-label="${label(true)}">${label(false)} <span aria-hidden="true">${item.page ? '→' : '↗'}</span></a>`;
        const actions = item.page ? link : `<div class="di-links">
                ${link}
                <a class="di-details" href="${esc(chapter)}" aria-label="${t('単元{n}の説明を読む', {n})}">${t('説明を読む')}</a>
            </div>`;
        return `<li class="di-card" data-topic="${esc(item.topic || '')}">
            <div class="di-sub"><span>${n}</span>${esc(item.topic || item.title.split(locale ? ': ' : '：')[0])}</div>
            <h3>${esc(first.title)}</h3>
            <div class="di-view" hidden></div>
            <p class="di-desc">${esc(first.description)}</p>
            <ol hidden></ol>
            ${actions}
        </li>`;
    });
    return `<link rel="stylesheet" href="${prefix}diagram-index.css">
    <section id="diagram-index" aria-labelledby="di-title">
        <h2 id="di-title">${t(single ? 'この単元の動く図解' : '動く図解目次')}</h2>
        <div class="di-tools" hidden>
            <div role="group" aria-label="${t('図解の切り口')}" class="di-tabs">${tabs.join('')}</div>${filter}
        </div>
        <ul class="di-grid">${list.join('\n')}</ul>
        <script type="application/json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
    </section>
    <script defer src="${prefix}diagram-index.js"></script>`;
}
