"""Run with Python Playwright and a local Chromium."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = subprocess.check_output(['node','--input-type=module','-e',"""
import {mkdtemp, mkdir, copyFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {activityPage} from './src/activity-page.mjs';
const root=await mkdtemp(join(tmpdir(),'quiz-browser-'));
try {
    await mkdir(join(root,'story'));
    await copyFile('src/examples/refactoring.json',join(root,'story/activities.json'));
    const id='refactoring-duplicate';
    const steps=[{id:'question'},{id:'practice-3'}];
    const lessons=[{entry:{id},manifest:{sections:[{steps}]}}];
    const page=await activityPage(root,lessons,{id:'refactoring',version:1});
    console.log('<!doctype html><meta charset="utf-8">'+page.render(id));
} finally { await rm(root,{recursive:true,force:true}); }
"""], cwd=root)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM'), args=['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--renderer-process-limit=1'])
    a = b.new_page(viewport={'width': 375, 'height': 800})
    a.set_default_timeout(4000)
    errors = []
    a.on('pageerror', lambda err: errors.append(str(err)))
    a.on('dialog', lambda dialog: dialog.accept())
    a.route('http://localhost/*', lambda r: r.fulfill(content_type='text/html;charset=utf-8', body=html))
    a.goto('http://localhost/quiz')
    c = a.locator('.activities>details').first
    d = a.locator('#activity-same-rule')
    c.locator('summary').click()

    def slot(name):
        c.locator('select').select_option(name)
        a.wait_for_function("!document.querySelector('.activities').inert")
    slot('A')
    d.locator('summary').click()
    d.get_by_text('ヒント', exact=True).click()
    for i in range(2):
        d.locator('input').nth(i).check()
        d.get_by_text('答えを確かめる').click()
        if i == 0:
            d.get_by_text('もう一度', exact=True).click()
    assert '回答 2 回' in d.inner_text()
    with a.expect_download() as dl:
        c.get_by_text('この単元を書き出す').click()
    f = dl.value.path()
    rows = json.loads(f.read_text())['events']
    print([e['kind'] for e in rows])
    assert [e['kind'] for e in rows] == ['view', 'hint', 'retry', 'correct']
    slot('B')
    assert not d.evaluate('x=>x.open')
    assert '未着手' in d.text_content()
    a.reload()
    if not c.evaluate('x=>x.open'):
        c.locator('summary').click()
    slot('A')
    assert '正答あり' in d.text_content()
    d.locator('summary').click()
    assert '時計を取ると' in d.inner_text()
    c.get_by_text('この欄を消す').click()
    c.locator('[role=status]').get_by_text('削除しました。').wait_for()
    assert '未着手' in d.text_content()
    for expected in ['取り込みました', '新しい記録はありません']:
        c.locator('[type=file]').set_input_files(f)
        c.locator('[role=status]').filter(has_text=expected).wait_for()
    a.add_init_script("Object.defineProperty(window,'indexedDB',{get(){throw new Error('disabled')}})")
    a.reload()
    if not c.evaluate('x=>x.open'):
        c.locator('summary').click()
    slot('B')
    print('Storage fallback verified')
    assert '保存できない' in c.inner_text()
    assert not errors
    b.close()
