# ネットワーク概論 過去問クイズ

FinalExam_excise_V2.pdf（全90問）をブラウザで解く選択式クイズ。ビルド不要・外部ライブラリなし。

## 起動

```bash
python3 -m http.server 8000
```

ブラウザで http://localhost:8000/ を開く（index.html を直接開くと questions.json を読めません）。
GitHub Pages には index.html / style.css / app.js / questions.json をそのまま置けば動きます。

キーボード：1〜5 または A〜E / T・F で回答、Enter で次へ。

## 検証スクリプト（verify/）

```bash
python3 verify/check_questions.py   # questions.json の構造・カテゴリ・参考キー照合
python3 verify/calc.py              # 計算問題を実計算して answer と照合
python3 verify/compare_pdf.py       # PDF原文と英文・選択肢の突き合わせ（pdftotext が必要）
node verify/browser_test.js         # Playwright でUIテスト（先にサーバを起動しておく）
```
