[English](README.md) · **日本語** · [Bahasa Indonesia](README_id.md) · [Tiếng Việt](README_vi.md) · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [العربية](README_ar.md) · [翻訳に協力する](astraJLPT/locale/README.md)

# astraJLPT-Editorial

初めての方は、[練習サイト](https://astrajlpt.github.io/astraJLPT-Editorial/)を開き、画面上部の言語メニューで「日本語」を選んでください。

![astraJLPTのレベル選択画面と表示設定](additional-assets/readme/site-overview.webp)

日本語能力試験（JLPT）の筆記問題をHTML、PDF、JSONで公開しています。ブラウザーで問題を解くと、進捗がそのブラウザーに保存されます。印刷用に読みやすく組んだ軽量なPDFをダウンロードしたり、JSONを大規模言語モデル（LLM）に渡して質問したりすることもできます。

## 聴解の練習

N1〜N3の問題一覧か、対応する筆記問題の上部または下部で「聴解 →」を選びます。筆記問題のタイマーが動いている場合は一時停止するので、戻ったら再開してください。解答を終えた回の復習時間は、自分で一時停止していない限り、戻ると自動で計測を再開します。

聴解のページでは「問1」〜「問5」で大問を移動できます。問題ごとに再生するほか、「連続再生」をオンにして続きを聞いたり、「スクリプト」を開いて聞きたい行だけを再生したりできます。

聴解の解答、再生位置、読んでいた位置は、筆記問題とは別に保存されます。「聴解の得点」で正解数を確認できます。試験モードでは「今すぐ採点」を押してください。採点対象外の1問と正解の訂正については[聴解の確認記録](pdf-render/web-src/listening-review.md)をご覧ください。

対応する筆記問題がない6回分は「聴解のみ」にあります。音声は[JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook)から再生するため、インターネット接続が必要です。ストリーミングができない場合は、音声全体をダウンロードして再度再生を試みます。それでも再生できないときは「音声を開く」を選び、リンクの横に表示されている時刻まで進めてください。

## 解説を読む

解説がある問題の下で「解説を表示」を選ぶと、各選択肢の正誤の理由を読めます。「辞書の項目」を開くと、その文脈での語義を確認できます。解説本文は英語です。ボタンを隠すには「設定 → 動作 → 解説 → 非表示」を選んでください。試験モードでは「今すぐ採点」を押した後に解説を読めます。[収録状況の確認方法と編集手順](pdf-render/web-tools/explanations.md)もあります。

## PDFを印刷する

サイトの「PDF ↗」で、選択した回のPDFを開けます。サイト上の「rubi」はふりがなのことです。筆記問題は[ふりがなあり](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs)と[ふりがななし](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi)からもダウンロードできます。

N1〜N3の聴解問題冊子95回分にも、[ふりがなあり](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/listening-pdfs)と[ふりがななし](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/listening-pdfs-norubi)があります。問題一覧で「聴解PDF ↗」、または聴解のページで「PDF ↗」を選ぶと、ふりがなの設定に応じた版が開きます。最後のページは正解一覧なので、練習用に印刷するときは除いてください。

2025年7月のN1は聴解のPDFのみです。ほかの94回分はオンラインでも練習できます。収録範囲については[聴解のスキャン資料と復元記録](additional-assets/listening/)をご覧ください。

<details>
<summary>練習用PDFと参照資料のPDFの違い</summary>

筆記の練習用PDFは、編集版のデータから `pdf-render/` を使って組版したものです。照合に使ったスキャン資料は[astraJLPT-Assets](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/principals)または[このリポジトリの資料集](additional-assets/principals/)にあります。開発者モードでは問題一覧からも参照できます。

</details>

## LLMに問題について質問する

[LLM用JSON](ai-ready-json/)から、全レベルの筆記問題をレベル別の5ファイルでダウンロードできます。LLMにファイルを添付し、JLPTの質問に答えるときに参照するよう伝えてください。各ファイルは9 MB未満で、`editorial-json/` から生成しています。ほとんどの分析にはこの5ファイルで十分です。

## 収録内容

現行のN1〜N5、旧試験の1〜4級、公式問題集、公式問題例を合わせて204件の文字・語彙、文法、読解の問題を収録しています。一部が欠けている回については、欠落箇所や暫定的な判断を記録しています。

校訂には推論の設定を最大にしたGPT-6 Astraを使い、入手できた資料を照合して誤りを修正しました。見落としや復元が不確かな箇所もあり得ます。公開している編集記録で、暫定修正、別案、残っている欠落箇所を確認できます。

## 編集記録の読み方

`unresolved_cases_<unit>.jsonl` には、未解決の事例と確定した事例の両方が入っています。「未解決・暫定」には、判断がつかない箇所や欠落（`unresolved`）と、採用後も確認が必要な暫定修正（`provisional_fix`）が含まれます。「練習用として確定」（`resolved`）は練習版での扱いが決まったことを示します。復元の根拠の強さは「確度」で別に示します。新しい資料が見つかれば再検討できます。

管理者が自ら決定したのか、Codexの具体案を承認したのか、検証をCodexに委任したのか、決定者の記録がないのかを区別しています。管理者が確認した後も保留になる場合があります。一括承認の対象は変更の反映のみです。練習版と参照資料に差異があれば、判断が確定した後も差異の記録は残ります。

[用語集と例（英語）](README.md#project-glossary) · [開発者・校訂者向けの続き（英語）](README.md#developers-and-auditors)
