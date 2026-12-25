# 既存講座の比較と共通仕様（2026-12-23）

[講座一覧](https://kubohiroya.github.io/turbowarp-plus-packages/courses.html) の並列を除く14講座の公開単元目次を照合し、入門・Git・イベント・バイブコーディングの生成元を確認しました。

|対象|観察した構成|テンプレートへの反映|
|---|---|---|
|[入門](https://kubohiroya.github.io/turbowarp-plus-guides-editor/talk-lessons/)|56単元、専門講座への入口、図解検索、用語索引|上位目次、検索、用語から単元へ。全講座の集約は入門の役割|
|[イベント](https://kubohiroya.github.io/turbowarp-plus-guides-events/talk-lessons/)、関数、拡張制作、ペアプログラミング、デバッグ、リファクタリング、状態設計、プレイテスト、リミックス、配布|各6単元。単元の図解、会話付き作品、開始・終了条件、確認課題と前後移動|イベントの生成処理と目次部品を抽出。4場面のDSL、図解の4分類、単元別作品、操作と到達条件、確認票を共通にする|
|[Git](https://kubohiroya.github.io/turbowarp-plus-guides-git/talk-lessons/)|15単元、前後編、用語索引、練習環境の違い|編名・前提・用語は入力。認証手順やリポジトリは講座固有|
|[バイブコーディング](https://kubohiroya.github.io/turbowarp-plus-guides-vibe-coding/talk-lessons/)|15単元、実習ファイルや外部AIの手順|補足資料へのリンクを設定可能にする|
|[紙芝居制作](https://kubohiroya.github.io/turbowarp-plus-guides-kamishibai-authoring/talk-lessons/)|複数の制作方法への入口と単元別作品|専門的な制作画面を講座側に残す|

全講座を一括で書き換える処理はありません。教材の固有データと生成器を分け、既存URLは移行先でも維持します。並列では処理方式、GPU非対応時の記録、実験シート、採点基準、実習用拡張の版固定を講座側が管理します。
