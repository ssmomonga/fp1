# FP1級 過去問ドリル

FP技能検定1級 学科試験・基礎編の過去問を、一肢一答（○×）で学習するWebアプリと、その問題データの作成ツール一式です。

- アプリ本体（claude.ai 上で公開。本人のみ閲覧可）: https://claude.ai/artifact/Dc9MYw4eALmYGxKEGnAjtE
- アプリ版（PWA、GitHub Pages）: https://ssmomonga.github.io/fp1/ （設定手順は `firebase/SETUP.md`）
- 収録: 2024年5月〜2026年9月の8回分、計1,573肢

## 著作権について

- 過去問の問題文・選択肢・正解の著作権は、一般社団法人 金融財政事情研究会に帰属します。
- 解説・分類・計算過程は、本リポジトリで独自に作成したものです。法改正等により内容が古くなっている場合があります。最新の法令・税制は公式情報で確認してください。

## 構成

| パス | 内容 |
|---|---|
| `app/index.html` | アプリ本体（1ファイルのHTML） |
| `app/questions.json` | 出題データ（1肢1レコード） |
| `tools/au/<YYYYMM>.txt` | 各試験回の正誤・解説・分類（手で編集する元データ） |
| `tools/txt/` | 問題・模範解答PDFから抜き出したテキスト |
| `tools/answers.json` | 公式の模範解答（問番号→正解番号） |
| `tools/extract.py` | 問題文・選択肢の抜き出し |
| `tools/build.py` | 元データを公式正解と照合し、questions.json を出力 |
| `tools/keep.py` | 解説の書き直しで ○×・分類・肢の文が変わっていないかを検査 |
| `tools/AUTHORING.md` / `tools/ENRICH.md` | データ作成・解説充実化の手順書 |
| `PROGRESS.md` / `REVIEW.md` | 進捗記録 / 要確認の肢の一覧 |

## 問題番号

`202601-k01-1` ＝ 2026年度・第1回（5月）・基礎編 問1・1肢目。第2回は9月、第3回は翌年1月の試験。

## データの再生成

```bash
cd tools
python3 build.py            # 全回を照合して tools/questions.json を出力
python3 build.py 202609     # 1回分だけ検査（出力なし）
cp questions.json ../app/questions.json
```

新しい試験回を追加するときは、PDFを `pdftotext -layout` で `tools/txt/` に置き、`python3 ans.py` で正解表を更新してから、`tools/au/<YYYYMM>.txt` を AUTHORING.md の書式で作成します。
