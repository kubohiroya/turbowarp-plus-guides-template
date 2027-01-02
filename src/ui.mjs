// SPDX-License-Identifier: MPL-2.0
// Wording that the generator itself puts into pages and projects. Course wording is in story/locales.
import assert from 'node:assert/strict';
import {hasJapanese} from './i18n.mjs';

const en = {
    'Plus Editor で同じ保存欄を選ぶか、書き出した本編記録を「記録を読み込む」で追加できます。':'Select the same slot in Plus Editor or import the exported playback file.',
    'Plus Editor 本編（場面順） ':'Plus Editor playback by scene ',
    'Plus Editor 本編の記録なし':'No Plus Editor playback record',
    '本編記録を確認できません。':'Cannot check playback.',
    ' の本編再生記録を追加しますか？':' — add playback for this lesson?',
    'この画面で確定した最後の回答を再採点用に含める':'Include final answers from this session for grading',
    '授業提出用に書き出す':'Export for class',
    '会話本文の表示行数（視聴の証明ではありません） ':'Transcript lines displayed (not proof of viewing) ',
    // Projects
    'ステージをクリックして進む　Space で一時停止・再生': 'Click the stage to continue. Press Space to pause or play.',
    '講座の操作結果': 'lesson action result ',
    '実習': 'Practice',
    '実習スタート': 'Start practice',
    // Course pages
    'プラ': 'Pura', 'モコ': 'Moko', '｜': ' | ', '　': ' ',
    '仕組み': 'How it works', '用語': 'Terms', 'Plus Editorの操作': 'Using Plus Editor', 'FAQ': 'FAQ',
    'の操作': ': what to do',
    '予想して「観察を開く」を選ぶ': 'Predict and open the inspector',
    '配列を選んで自分で記録を開始する': 'Choose the array and start recording',
    '会話を開いて、ステージをクリック': 'Open the conversation and click the stage',
    '「実習スタートを送る」をクリック': 'Click "broadcast Start practice"',
    '単元の目次': 'Units', '学習パス': 'Learning path', '練習環境・短縮コース・確認票': 'Practice guide, short course and checklist', '用語索引': 'Glossary',
    '「単元を開く」でPlus Editorの会話と実習コードが開きます。拡張の提供元を確認し、信頼できる場合だけ実行してください。ステージをクリックして会話を進め、図はクリックで拡大、Escで閉じます。実習では右上の「ステージ」に切り替え、コードの左上にある「実習スタートを送る」をクリックします。「チャット」で会話に戻れます。緑の旗で会話をやり直せます。結果だけを大きく見るには、単元の説明から実習のみの作品を開きます。':
        '"Open unit" opens the conversation and the practice code in Plus Editor. Check who provides the extensions, and run them only if you trust them. Click the stage to go on with the conversation. Click a figure to enlarge it, and press Esc to close it. For the practice, switch to "Stage" at the upper right and click "broadcast Start practice" at the top left of the code. "Show chat" takes you back to the conversation, and the green flag starts it again. To see only the result in a large view, open the practice-only project from the description of the unit.',
    '{title}を開いて始める ↗': 'Open and start: {title} ↗',
    '開始条件': 'Before you start', '終了条件': 'You are done when', '確認の問い': 'Question',
    '自分の作品を保存してから単元専用の作品を開く。': 'Save your own project, then open the project for this unit.',
    '会話を読む': 'Read the conversation', 'この教材を別の方法で使う': 'Other ways to use this unit',
    '会話付き作品': 'Project with the conversation', '台本': 'Script', '実習のみ（緑の旗）': 'Practice only (green flag)',
    '← 前の単元': '← Previous unit', '次の単元 →': 'Next unit →', '図解目次に戻る': 'Back to the picture index', '実験手順・解答例': 'Steps and sample answers', '講座トップへ': 'Course top',
    '説明できたか確かめる': 'Check that you can explain it', '短縮コース': 'Short course', '確認票': 'Checklist',
    '各編の最初の単元を順に試し、説明できないところから続きを読みます。': "Try the first unit of each part in order. Read on from the first one you can't explain.",
    // Links above every page
    '全講座一覧': 'All courses (Japanese)', '講座トップ': 'Course top', '上位の目次': 'Pages above this one',
    // Picture index
    'を開く': 'Open unit {n}', 'の操作手順へ': 'Steps for unit {n}',
    '分野': 'Part', 'すべての分野': 'All parts', '単元を検索': 'Search units', '単元名やキーワードで検索': 'Search by unit or keyword',
    '単元{n}の説明を読む': 'Read about unit {n}', '説明を読む': 'Read about it', '図解の切り口': 'What the pictures show',
    'この単元の動く図解': 'Moving pictures for this unit', '動く図解目次': 'Moving picture index',
    '図を読み込めないため字幕を表示します。': "The picture can't be loaded, so its captions are shown.",
    '単元': ' units', '該当する単元がありません': 'No units match',
    // Questions
    '分　': ' min: ', '基礎': 'Basic', '標準': 'Standard', '発展': 'Advanced', '自分で試す': 'Try it yourself',
    '記録すること　': 'What to write down: ', '確認の観点　': 'What to check: ', '解説': 'Explanation', ' ・ ': ' · ',
    '一つ選ぼう': 'Choose one', '当てはまるものをすべて選ぼう': 'Choose all that apply', '順番を数字で指定しよう': 'Give the order in numbers', '数値を入力しよう': 'Enter a number',
    '答え（': 'Answer (', '） ': ') ', '順番': 'Order', '答えを確かめる': 'Check the answer', 'ヒント': 'Hint', 'もう一度': 'Try again',
    'もう一度考えてみよう。': 'Think about it once more. ', '正解です。': 'Correct. ', '回答の形式を確認してください。': 'Please check the form of your answer.',
    // Learning records
    '記録の形式・課題の版・重複を確認してください。': 'Check the format of the record, the version of the question, and duplicates.',
    '端末に保存できません。': "Can't save on this device.", '保存を中止しました。': 'Saving was stopped.',
    'この単元の学習記録': 'Learning record for this unit', 'この単元の学習記録　': 'Learning record for this unit: ',
    '初期状態ではページを閉じると消えます。共有端末では使い終わったら一時利用に戻してください。保存欄は他の利用者も開けます。':
        'Unless you choose a slot, the record is gone when you close the page. On a shared device, go back to temporary use when you finish. Other users can open the slots too.',
    'この単元の保存先': 'Where to save this unit', '一時利用': 'temporary use', 'この端末に保存 ': 'Save on this device: ',
    'この欄を消す': 'Clear this slot', 'この単元を書き出す': 'Export this unit', '記録を読み込む': 'Import a record',
    '書き出しはこの単元だけです。解答や氏名は含みません。記録は編集でき、成績の証明には使えません。':
        "Only this unit is exported, without your answers or name. A record can be edited, so it doesn't prove a grade.",
    '未着手': 'Not started', '実習済み（自己申告）': 'Practiced (your own report)', '閲覧済み': 'Viewed', '正答あり': 'Answered correctly', '再挑戦': 'Try again',
    ' ・ 回答 ': ' · answers: ', ' 回 ・ ヒント ': ' · hints: ', ' 件': '',
    '正答 ': 'correct ', ' 問　': ' · ', '保存欄 ': 'slot ',
    '端末に保存できないため、一時利用中です。必要なら書き出してください。': "This is temporary use, because this device can't save. Export the record if you need it.",
    '実習したことを記録': 'Record that I practiced', '操作できませんでした。記録は変更していません。': "That didn't work. The record hasn't changed.",
    '一時記録を破棄し、保存欄を開きますか？ 残す場合はキャンセルして書き出してください。': 'Discard the temporary record and open the slot? To keep it, cancel and export it first.',
    'この単元の記録を開きました。': 'Opened the record for this unit.', '一時利用に戻りました。': 'Back to temporary use.',
    'この単元の選択中の記録を削除しますか？': 'Delete the selected record for this unit?', '削除しました。': 'Deleted.', '新しい記録はありません。': 'There are no new records.',
    ' の記録 ': ': of ', ' 件中、新しい ': ' records, ', ' 件を追加しますか？': ' are new. Add them?', '記録を取り込みました。': 'The record was imported.'
};
const words = {en};

/** t('原文') or t('単元{n}', {n}); without a locale the Japanese source is returned. */
export function translator(locale) {
    assert.ok(!locale || words[locale], 'No interface wording for locale: ' + locale);
    return (ja, values = {}) => {
        const text = locale ? words[locale][ja] : ja;
        assert.ok(text !== undefined, `${locale}: no interface wording for: ${ja}`);
        return text.replace(/\{(\w+)\}/g, (all, key) => Object.hasOwn(values, key) ? values[key] : all);
    };
}

/** Browser code keeps Japanese literals in its source; replace every one of them for a translated page. */
export function translateScript(code, locale) {
    if (!locale) return code;
    const t = translator(locale);
    const result = code.replace(/'((?:[^'\\\n]|\\.)*)'/g, (all, text) => hasJapanese(text) || text === ' ・ ' ? JSON.stringify(t(text)) : all);
    const left = result.split('\n').filter(line => hasJapanese(line.replace(/\/\/.*$/, '')));
    assert.deepEqual(left, [], `${locale}: Japanese left in browser code`);
    return result;
}
