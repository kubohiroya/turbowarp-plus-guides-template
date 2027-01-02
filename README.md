# プラとモコの講座テンプレート

Node.js 24 以上。既存講座に依存せず、新しい専門講座の目次、図解、学習パス、実習案内、用語索引と単元ごとの会話付きSB3を生成します。紙芝居Appは各講座でバージョンを固定します。

## 新しい講座を作る

雛形の実習ではAとBの待ち時間を変えます。生成先はテンプレートとは別のフォルダーです。既存フォルダーには上書きしません。

```sh
npx --yes @kubohiroya/turbowarp-plus-guides-template@latest init my-course
cd my-course
npm install
npm run build
```

npm から実行すると、生成した講座の依存先は使用したテンプレートのバージョンに固定されます。Git チェックアウトから直接実行した場合は、そのコミットのアーカイブ URL に固定します。生成した講座は単独で管理でき、package-lock.json もコミットしておけば次回から npm ci で再現できます。公開済み講座のテンプレートは自動更新されません。

特定の版を指定する場合は `init my-course <40桁のコミットSHA>`、手元の変更を試す場合は `init my-course --local` を使います。後者のみローカルの相対パスを使うため、講座を別の環境に移す前に依存先を固定してください。

GitHub Pagesでの公開先は kubohiroya/turbowarp-plus-guides-my-course の docs/。公開前は生成した docs/work/ のSB3をPlus Editorに読み込んで確認します。初回は公式Appのベース作品を取得しサイズとSHA-256を検証します。以後は app-base/ を再利用します。ランタイムは固定URLとダイジェストを作品が参照します。

### GitHub Pages への公開

新しい講座の公開は既定で無効です。`init` と `inspector` は、インストールした CLI と同じ版の [配信処理](.github/workflows/pages-deploy.yml) を講座の `.github/workflows/` にコピーします。通常の push と PR は検証だけを行います。

1. 講座の Settings → Pages で公開元を **GitHub Actions** にします。
2. Settings → Secrets and variables → Actions → Variables でリポジトリ変数 `PUBLISH_PAGES` に `true` を設定します。
3. Actions → Course CI → Run workflow で `main` を指定します。ビルドと検査を通過した `docs/` のみを公開します。以後の公開を止めるには変数を削除します。

#### 既存講座の移行

テンプレートの共通ワークフローが main に入った後、下記の `<SHA>` は確認したテンプレートの40桁のコミットSHAに置き換えてください。講座側の npm 依存の更新は不要です。

* **main の docs を公開している講座** では、`main` の `docs/**` と公開用ワークフローの変更時、および手動実行時に、次のジョブから [Jekyll ビルド](.github/workflows/pages-docs.yml) を呼び出します。ブランチ公開中は検証と成果物の保存まで行います。全ファイルの一致と Markdown から生成した HTML を確認してから公開元を GitHub Actions に変更し、main で手動実行します。

```yaml
jobs:
  publish:
    if: github.ref == 'refs/heads/main'
    permissions:
      contents: read
      pages: write
      id-token: write
    uses: kubohiroya/turbowarp-plus-guides-template/.github/workflows/pages-docs.yml@<SHA>
```

* **独自にビルドする講座** では [新規講座の例](starter/.github/workflows/course-ci.yml) と同様に、検証後の `actions/upload-pages-artifact` の出力 `artifact_id` をジョブの出力に渡します。配信ジョブで `kubohiroya/turbowarp-plus-guides-template/.github/workflows/pages-deploy.yml@<SHA>` を呼び出し、`with.artifact_id` にその値を指定します。配信権限は `pages: write` と `id-token: write` に限定し、各講座の公開条件を維持します。`gh-pages` から移行する場合は、切り替える前に公開ブランチとの一致も確認します。

共通処理は環境承認後に公開元を再確認し、OIDC と Pages API で配信します。Action の更新時は複合 Action 内部の実行環境も確認し、`node --test test/init.mjs test/pages.mjs` を実行します。公開後は Actions の注釈とログに Node.js 20 の非推奨通知や DEP0040 がないこと、公開したページ、翻訳版と実習ファイルが成果物に一致することを確認します。

切り戻す場合は元の公開ブランチの内容を確認し、公開元を変更した講座では元のブランチとフォルダーに戻します。講座側のワークフローを元の版に戻して公開内容を再確認します。

### 実習の変数・リスト表示を確認する

`init` と `inspector` で作った講座では、ビルド後に CI が `npm run check:variable-panel` を実行します。ブラウザの起動は不要です。

[共通検査](src/variable-panel.mjs) は、単元の `project` が指す実習単体の SB3 と、生成した `docs/work/<単元ID>-4.0.sb3` を照合します。

- 変数一覧に保存した順に、ステージで表示していた変数とリストを重複なく加えます。項目の順序と所有者、参照先の存在を確認します。ステージだけの実習では組み込み先の「実習」スプライトを確認します。
- 会話付き作品で値がステージに重なったり、実習開始時に自動で再表示されたりすると失敗します。作者が用意した表示ボタンは使えます。
- 表示項目がない実習も検査します。`project` を持たない単元は対象外で、全単元が対象外なら `SKIP` と表示します。指定されたファイルがないときは単元IDを示して失敗します。

既存講座では、共通検査を含むテンプレートに更新し、`package.json` の `scripts` に次のように登録します。ビルド後に実行する `npm test` または CI に `npm run check:variable-panel` を加えてください。

```json
"check:variable-panel": "pura-guides check:variable-panel --hint 上の「変数」 --expect-visible 8"
```

どちらのオプションも省略できます。`--hint` は表示項目のある単元だけに含める案内文の一部です。講座の言語に合わせて指定します。`--expect-visible` は表示項目のある単元数です。上の例はプログラミング入門の全19単元中8単元を想定しています。表示対象を変更したら数も確認してください。

独自のビルド手順では、`@kubohiroya/turbowarp-plus-guides-template/src/variable-panel.mjs` から `checkVariablePanel` をインポートし、実習と会話付き作品のバイト列を順に渡すと1組ずつ検査できます。

### 単元リンクのスクロールを確認する

`init` と `inspector` で作った講座には、[GitHub Actions の設定](starter/.github/workflows/course-ci.yml)と[共通の回帰テスト](src/chapter-scroll.mjs)を呼び出す npm スクリプトが入ります。生成された `.github/` と `package.json`、初回の `npm install` でできた `package-lock.json` を講座のリポジトリに含めてください。push とプルリクエストのたびに、CI が講座をビルドしてテストします。既存の講座にファイルは追加されません。

テストは会話を展開し、1単元の講座では図解目次の「説明を読む」、2単元以上では第2単元の「前の単元」と第1単元からの「次の単元」を順にたどります。幅390pxと1280pxで、移動先の見出し全体が画面に収まるかを確認します。

複数単元が前提の既存講座では、`package.json` の `check:chapter-scroll` に `pura-guides check:chapter-scroll --require-multiple` を指定します。単元が1つに減るとエラーになり、前後リンクの検査が省略されるのを防ぎます。CI ではビルドと Chromium の準備後に `npm run check:chapter-scroll` を実行します。

教材のビルド用テンプレートを古い版に固定している場合は、ブラウザテスト用のフォルダーに検査用テンプレートだけを別途固定できます。講座のルートから検査を実行し、Playwright は講座側のものを使います。

独自の目次を持つ講座では、会話を開いた状態で次のように1つのリンクを検査できます。移動先の単元を返すので、講座固有の検査を続けられます。

```js
import {followChapterLink} from '@kubohiroya/turbowarp-plus-guides-template/src/chapter-scroll.mjs';

const chapter = await followChapterLink(page, page.locator('.lesson-list a').first(), 'chapter-01');
```

手元で確認するときは、講座のフォルダーで次のコマンドを実行します。Chromium のインストールは初回と Playwright の更新時に行います。

```sh
npx --no-install playwright install --only-shell chromium
npm run build
npm run check:chapter-scroll
```

## 講座ごとに記述するもの

- story/course.json の id、title、summary と lessons の並び。各単元は重複しない id と source、presentation を持ちます。extras は実験シートなどの任意の補足ページです。
- story/lessons/*.k4.yml がセリフの正本です。動機、機能、使い方、補足の4場面を順に作り、プラとモコの発言に固有のanchorとスタイルを付けます。台本内の画像は台本からの相対パスで参照します。
- *.presentation.json に編名 part、到達目標 goal、操作 practice、問い question、終了条件 rubric、用語 term と定義 definition、練習用 project を指定します。任意で前提 requires、3段階の図解 sequence、解答例 page を指定します。
- project は docs/ 以下の信頼できる練習用SB3です。緑旗で始まるスプライト群、またはステージ単独の作品に対応します。紙芝居の緑旗と競合しないよう、組み込み時に「実習スタート」受信に変換します。ステージとスプライトの両方にコードがある場合は事前に分けてください。外部拡張の許可を省略する仕組みはありません。
- 実習の変数とリストは、ステージではなく Plus Editor の変数パネルに出します（会話画面では「変数」に切り替えて見ます）。練習用SB3でステージに表示している変数とリスト、または変数パネル（`tw-plus/workspace.json` の `variablePanel`）で選んだものが対象です。台本で結果を見てもらうときは、「変数」に切り替えることを伝えてください。Workbench 0.83.0 以降が必要です。

公開前には、会話の先頭、図の拡大、実習の開始と編集、再実行、前後の単元移動、狭幅と広幅、実習単独版を確認します。調査結果は [共通仕様](COURSES.md) を参照してください。

## 既存講座への段階的な適用

講座の scripts/ に既存の関数名を維持する薄いモジュールを置き、必要なものだけを再エクスポートします。Node 24 で講座のルートから実行します。

```js
export {readCourse, combineCourse} from '@kubohiroya/turbowarp-plus-guides-template/src/specialist-dsl.mjs';
```

- 専門講座の共通形式では specialist-dsl、specialist-assets、specialist-pages が単元の読込・素材・ページ生成を担当します。用語索引も `story/terms.tsv` から specialist-pages が生成し、`pura-guides check:glossary` が生成済みのページと照合します。
- 入門、Git、バイブコーディング、紙芝居制作など独自の単元形式や演習を持つ講座では、アプリ準備・図版表示・上位目次など互換性のある部分のみを利用します。台本ページにも目次を付ける場合は includeScripts、実 AI 実習への対応には realAI を有効にします。
- 用語の照合、初出検査、索引と台本ページの生成は `src/glossary.mjs` が全講座の正本です。0.14.0 以降、講座の `scripts/` に `glossary.ts`、`specialist-glossary.mjs`、`load-specialist.mjs`、`sync-glossary.mjs` と `glossary.lock.json` は要りません。使った版は `build-manifest.json` の `template` に残ります。
- 0.15.0 以降、次の処理も講座に複製せずに使えます。コマンドは講座のルートで実行します。
  - `pura-guides figures:results [単元ID ...] [--locale=en]`：「操作した後」の図。定義は講座の `scripts/result-figures.mjs` の `results` です。同じファイルの `settings` で、ステージの絵の列数 `columns`（既定は2）と、教材の拡張の実行方式 `sandbox`（既定は `worker`）を変えられます。文字幅は描く環境のフォントで変わります。
  - `pura-guides check:talk`：専門講座の会話、リンク、練習用スプライト、ビルド記録の検査。
  - `pura-guides preview [ポート] [最初のパス]`：`docs/` をこのコンピューターだけに公開します。`GUIDE_PORT` でもポートを変えられます。
  - `src/talk-sprite-builder.mjs`・`src/talk-star-practice.mjs`：練習用スプライトを作る部品。
  - `src/app-version-labels.mjs`：ページに書いた紙芝居 App の版を `app-release.json` に合わせる処理。
  - `src/block-svg.mjs`・`src/stage-svg.mjs`・`src/attach-figure.mjs`：図を描いて台本に付ける部品。
- 依存先をコミットと lockfile で固定し、更新時には講座ごとに再生成し、作品、用語、図版、リンクとビルド記録の差分を確認します。

## 英語版を作る（専門講座）

日本語の台本を正本とし、英語の語と文だけを `story/locales/en/` に置きます。場面、ブロック、配置、案内先は日本語版と共通です。[デバッグ講座](https://github.com/kubohiroya/turbowarp-plus-guides-debugging)が実例です。

- `common.yml`：全単元に共通する語 `strings` とセリフ `lines`
- `<単元ID>.yml`：`strings`、`lines`（`anchor` ごとのセリフと図の説明）、`figures`（図の中の文字）、`resultLabels`（結果の図の見出し）
- `course.yml`：講座と各単元の題名・概要、用語索引の語と説明

リンク先は、機能ガイドなら自動で英語版に変わります。ほかの講座などに英語版があるときは、`strings` に URL も `ja` と `en` で書きます。

どの項目にも原文 `ja` と訳文 `en` を書きます。訳の不足、余った訳、残った日本語、変更された原文があるとビルドが止まります。

講座の `scripts/build-dsl-lessons.ts` は、共通の生成器に講座ごとの設定を渡します。

```js
import {dslBuilder} from '@kubohiroya/turbowarp-plus-guides-template/src/specialist-build.mjs';
export const {buildDslLessons, buildAll, main} = dslBuilder(root, {scale: combined => combined ? 0.55 : 0.675});
```

- `scale(combined)`：練習ブロックの表示倍率。通し版では `combined` が true です。
- `adjustPractice(sprite, {combined, locale})`：任意。通し版でブロックの位置をずらす場合に使います。
- `navigation(name)`：任意。会話の下に出す次の単元へのリンクです。
- `dsl`：任意。講座独自の `readCourse` と `combineCourse` です。

`buildAll()` は日本語版に続けて `docs/en/` に目次、用語索引、図、SB3を作ります。通し版は全単元の訳がそろうと作ります。用語索引も `src/glossary.mjs` で作ります。

1. `node scripts/build-dsl-lessons.ts --locale=en --draft` で、図が日本語のままの仮の作品を作ります。
2. `pura-guides figures:blocks --locale=en` で英語のブロック図を描きます。結果の図を描くスクリプトでは、`src/i18n.mjs` の `localizeResult` で定義を訳せます。
3. ビルドし、`pura-guides check:locales` で日本語版とのブロック構造の一致、残った日本語、ページ内のリンクを検査します。

## 英語版を作る（`pura-guides build` の講座）

`pura-guides init` で作った講座では、`story/locales/en/` に訳を置いて `npm run build` を実行すると、日本語版に続けて `docs/en/` に同じ構成のページ、会話、作品ができます。[GitHub活用講座](https://github.com/kubohiroya/turbowarp-plus-guides-github)が実例です。

- `common.yml`：全単元に共通する語 `strings`
- `<単元ID>.yml`：`strings`（題名、到達目標、問い、確認問題、実習の変数名や値）と `lines`（`anchor` ごとのセリフ）
- `course.yml`：講座の題名 `title` と概要 `summary`、`extras` のページ名 `strings`
- `pages/<ファイル名>`：`extras` の手書きページの英語版。なければ日本語のページへ案内します。

実習の作品は、日本語版と同じブロックとIDのまま、言葉だけを替えて `docs/en/` に作ります。絵の中の日本語には対応していないので、見つかるとビルドが止まります。ボタンや見出しなど生成器が付ける言葉は `src/ui.mjs` にあります。訳は全単元そろえてください。

GitHub Docs の `/ja/` へのリンクは、自動で英語版に変わります。`pura-guides check:locales` と `check:chapter-scroll` は英語のページも検査します。`.gitignore` に `.tmp/` を加えてください。

## 共通ヘッダと上位目次

目次を付けるすべてのページに、TurboWarp Plus 共通のヘッダと、「全講座一覧」から始まる上位目次が入ります。ヘッダは [turbowarp-plus-site-header](https://github.com/kubohiroya/turbowarp-plus-site-header) の公開版を読み込むので、メニューの変更に教材の再生成は不要です。JavaScript が動かない環境では、代わりに「TurboWarp Plus」へのリンクを表示します。講座が自分で `<turbowarp-plus-header>` を置いたページには追加しません。

上位目次の先頭にあった「TurboWarp Plus プロジェクト」はヘッダのロゴに置き換わりました。これを確認するテストが講座側にある場合は、更新時に合わせて直してください。

## とびだすガイド

操作を説明する発話に `point` を指定します。例として `point: code.workspace` はコード領域を、`point: {block: puraSend}` は練習用スプライトの送信ブロックを指します。台詞のない場面に矢印は出ません。

独自の生成器では、SB3 の書き出し前に `src/popout.mjs` の `installPopout(project, lessons, bindings, navigation?)` を呼びます。bindings は単元 ID から練習用スプライトの `{name, prefix}` への Map です。通し版では各単元に対応する実際のブロック ID の接頭辞を使います。単元の案内が空、対象が不明、スプライト名が重複、ブロックや入力が欠落している場合は生成を停止します。

初回はオンです。同じタブで学習者がオフにした選択は Workbench が保持します。

## npm への正式公開

npm の Trusted Publisher にこのリポジトリの `release.yml` を登録します。
パッケージ、ロックファイル、starter の依存バージョンを更新し、
テストに通った PR を件名 `release(npm): X.Y.Z` で main にマージします。

件名が違うと公開は省略されます。`package.json` の版を上げる PR は、PR の題名もこの形にしておきます。スカッシュマージで付く「 (#番号)」は件名から外してください。
件名のバージョンと package.json が一致したときだけ、GitHub Actions が
テストを再実行し、OIDC で出所証明付きの公開を行います。npm トークンは不要です。

## 任意の確認問題と実習（試行版）

講座の `story/activities.json` に schema 1 と items を記載します。ファイルがなければ旧ページのままです。専門講座と標準のページ生成で、単元カードの「自分で試す」から問題を開けます。既定は一時利用で、ページを閉じると記録が消えます。解答は教材に含まれるので、成績認定には使いません。

[リファクタリング講座の第4単元の例](src/examples/refactoring.json) は、先に複製した講座で試してください。単元ID・発話アンカーは各講座のものに合わせます。既存の確認票や応用課題をそのまま使う場合、同じ内容の再入力は不要です。

- 共通の必須項目は id（講座内で一意）、version（正整数）、lesson、anchor、type、prompt、difficulty（基礎・標準・発展）、minutes。hints と terms は任意の文字列配列です。すべて任意参加です。
- single と multiple は options に id・label・feedback、answer に正答IDの配列を書きます。order は options と、先行・後続のID対の配列 before を指定します。number は数値の answer、絶対誤差 tolerance、単位 unit を指定します。各形式に retry と explanation を記載します。
- task は record（記録するもの）と rubric（評価の観点）を記載します。旧確認票の問いや transfer-checks の task を prompt に、record を記録欄に移し、別途観点を定めます。自動採点は行いません。

### 会話内の単一選択を試す

講座のルートで以下を実行します。標準形式の場合は --specialist を省きます。

```sh
pura-guides quiz refactoring-duplicate --specialist > story/lessons/trial.k4.yml
```

生成先は元台本と同じディレクトリの別名にし、素材の相対パスを維持してください。台本は指定発話の直前に DSL 4 の choice を挿入します。誤答時は助言を表示して再挑戦し、正解またはスキップで元の会話に戻ります。既存の問いと重なる場合は教材側で発話位置を調整してください。標準の配布SB3は書き換えません。4場面の編集用原本と分岐を含む試作用台本は区別します。

Webと紙芝居の分岐生成は同じ判定関数を使います。ブラウザー内で独立に利用できるため、新たなランタイム依存はありません。

## 配列を観察する実習を作る

![バブルソートの会話に続く「観察を開く」と「手順を見る」の選択肢](docs/inspector-choice.png)

新規フォルダーに二分探索とバブルソートの2単元を作成します。既存講座には変更を加えません。

```sh
pura-guides inspector array-lab ja
cd array-lab
npm install
npm run build
```

英語の会話・問い・操作手順は `pura-guides inspector array-lab-en en` で生成します。目次等は既存の共通テンプレートです。教材と一体の作品は `docs/work/*-4.0.sb3` です。

1. 予想をメモします。「観察を開く」を選びます。「手順を見る」でも会話を続けられます。
2. パネルが開かなければ「パネル → データ構造の観察」から「実習」「数列」（英語版は Practice、numbers）を選びます。観察パネルのない環境では紙の上で配列を追います。
3. 「記録開始」を押します。「実習」の X キーのブロックをクリックし、終了後に「記録終了」を押します。緑の旗は会話を最初から再生します。
4. 履歴で注目する操作に戻り、値・添字・回数と予想の違いを説明します。

| 実習 | 入力 | 観察の目安 |
|---|---|---|
| 二分探索 | [1,3,5,7,9,11,13,15] から 9 | 位置は0始まり。書込1回の後、3、5、4の順に3回読み、結果は4。keyを8にすると結果は−1 |
| バブルソート | [3,1,3,2] | 4件目で [1,3,3,2]。最終値は [1,2,3,3]。書込1回、交換3回、読取13回（出力用のJSON変換1回を含む） |

通常の比較ブロック6回は「明示比較」の計数に含まれません。1回ずつ記録を開始し直して比べます。

各単元の `*.presentation.json` の例です。対象はスプライト名または `@stage`、名前は対象の構造化データブロック内の直接入力と一致させます。

```json
{"language":"ja","inspection":{"target":"実習","name":"数列","view":"array","tab":"values","focus":{"from":2,"to":4}}}
```

```json
{"language":"en","inspection":{"target":"Practice","name":"numbers","view":"array","tab":"events","focus":"swap"}}
```

`view` は auto / array、`tab` は values / events / stats、注目箇所は1始まりの区間または read / write / swap / insert / delete / compare です。記録や消去の指定は許可しません。対象と名前を検証し、feature末尾からpracticeへ進む選択肢をビルド時に挿入します。観察例は自己完結した単一の台本です。

スターターは Kamishibai App 4.0.125 を使用します。観察ボタンを使うには sprite-panes 0.18.0 以降を組み込んだ TurboWarp Plus Editor が必要です。ボタンで開けない環境でも、台本に記載した手順で観察を続けられます。


### この単元の学習記録（Web）

1. 学習を始める前に「この単元の学習記録」を開き、必要な場合だけ保存欄 A〜D を選びます。共有端末では他の利用者も開けます。氏名や連絡先を入力する必要はありません。
2. 再開時は同じブラウザーで同じ単元の同じ欄を選びます。閲覧、正誤と試行回数、開いたヒント、実習の自己申告を復元します。入力中の答えや作品本体は保存しません。使用後は一時利用へ戻すか、不要な記録を削除します。
3. 端末を移るときは必要な単元だけJSONに書き出します。取込先で課題版と単元の一致、新規件数を確認してから追加します。上限は2 MBです。別の教材版は読み込めません。

IndexedDB が使えない場合は一時利用を続けます。保存欄はログインや個人認証の機能を持たず、JSONは変更可能です。個人記録の外部送信処理はありません。自己申告を教員確認に変換する処理もありません。

ブラウザーでの動作確認には Python の Playwright と Chromium を用意して `python test/activity-browser.py` を実行してください。既存の Chromium を使う場合は環境変数 CHROMIUM に実行ファイルを指定できます。

### 授業提出用データ（既定 OFF）

Web ページ生成時に `PURA_CLASSROOM=1` を指定すると、設問のない単元にも
記録欄を表示します。「会話を読む」の本文が画面に入った行を重複なく数えます。
Web 本文の表示行と、Plus Editor 本編の再生記録は別々に集計します。
保存欄を選んだときだけ到達行を別キーに保存します。「授業提出用に書き出す」で
選択中の一単元の表示行、正誤履歴、ヒント数、実習の自己申告を取り出し、
QR チャットの授業画面で確認して署名してください。従来の移行用 JSON は別形式です。
環境変数を外して再生成すると授業機能は無効になります。

再採点するときは、教材のディレクトリで `pura-guides rubric 単元ID` を実行し、
標準出力を教師用 JSON に保存します。専門講座には末尾に `--specialist` を付けます。
実習は採点しません。回答の追加は毎回任意で、現在の画面で確定した最後の回答のみ
対象です。回答は通常の保存欄に残さず、再読み込み・欄の切替で消えます。

### Plus Editor の本編再生記録

日本語の教材で Web ページと SB3 の両方を `PURA_CLASSROOM=1` で生成します。
共通ビルダーは単元版と通し版に、台本の版と場面ごとの発話位置を追加します。
独自ビルダーを使う場合は、講座ルートで対応する単元版をビルドしてから
`PURA_CLASSROOM=1 pura-guides playback chapter_01 chapter_01-classroom.sb3`
のように実行します。台本が一致する `docs/work/<単元ID>-4.0.sb3` から新しいファイルを作ります。
対応する Workbench の会話表示で再生してください。

1. 同じオリジン・同じブラウザーなら、Plus Editor と Web 教材で同じ保存欄 A〜D を選びます。
   共有端末での混在を避けるには専用プロファイルまたは一時記録を使います。
2. 別のオリジンや一時記録なら、Plus Editor の「記録↓」で単元ごとに JSON を書き出し、
   同じ版の Web 教材で「記録を読み込む」を選びます。重複した行は一度だけ数えます。
3. 「授業提出用に書き出す」で本編と Web の記録をまとめ、授業画面で内容を確認して署名します。
   課題のない単元は本編 JSON を直接署名することもできます。

保存欄を削除するとその単元の本編記録も消えます。提出済みの記録には影響しません。
切り戻す場合は環境変数を外し、Web ページと SB3 を再生成します。

### 学習ポートフォリオの教材一覧

`pura-guides catalog 講座ディレクトリ1 講座ディレクトリ2 > catalog.json` で、
指定順に講座をまとめます。引数を省くと現在の講座だけが対象です。
教材を更新したら再生成してください。順序は course.json、場面の行数は台本の
発話、課題IDは activities.json に基づきます。正答表や学習記録は含めません。
