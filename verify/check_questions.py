#!/usr/bin/env python3
"""questions.json の構造チェック。

- 問題数がちょうど90、id が 1〜90 で重複・欠番なし
- answer が options の key に含まれる
- question_ja / explanation_ja / question_en が空でない
- category が規定の8種類のどれか、かつ指定の問題番号割り当てどおり
- type と options の形（正誤問題は T/F）
- 参考解答キーとの一致
実行: python3 verify/check_questions.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((ROOT / "questions.json").read_text(encoding="utf-8"))

CATS = {
    "ネットワーク基礎": [1, 2, 3, 75, 76, 77],
    "遅延・効率の計算": [4, 5, 6, 7, 30, 70, 72],
    "アプリケーション層・ソケット": [8, 9, 10, 11, 12, 13, 14, 16, 78, 79, 89],
    "UDP・チェックサム": [15, 19, 20, 21, 22, 23, 24],
    "信頼性のあるデータ転送（SW/GBN/SR）": [17, 18, 25, 26, 27, 28, 29, 31, 32, 65, 68, 80, 81, 82],
    "TCP": [33, 34, 35, 36, 37, 38, 39, 67, 74, 83, 84, 85],
    "IP・ネットワーク層": [40, 41, 42, 43, 44, 45, 46, 49, 53, 66, 69, 86, 87, 88],
    "サブネット・CIDR": [47, 48, 50, 51, 52, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 71, 73, 90],
}
KEY = ("1C 2B 3E 4B 5D 6D 7A 8B 9B 10D 11B 12C 13A 14A 15A 16C 17B 18D 19B 20B "
       "21A 22B 23A 24A 25A 26A 27A 28C 29B 30C 31A 32A 33C 34C 35D 36C 37D 38D 39B 40A "
       "41B 42D 43C 44D 45B 46B 47D 48C 49D 50B 51C 52C 53C 54D 55C 56D 57C 58C 59B 60B "
       "61D 62C 63D 64D 65A 66D 67B 68D 69A 70B 71B 72B 73D 74C "
       "75F 76F 77F 78T 79F 80T 81T 82T 83T 84T 85T 86T 87T 88T 89F 90F")
REF = {int(t[:-1]): t[-1] for t in KEY.split()}
TF_OPTS = [{"key": "T", "en": "True", "ja": "正しい"}, {"key": "F", "en": "False", "ja": "誤り"}]
REQUIRED = ["id", "type", "category", "question_en", "question_ja", "options",
            "answer", "explanation_ja", "note_ja"]

errors = []
def err(msg):
    errors.append(msg)

if len(data) != 90:
    err(f"問題数が {len(data)}（90であるべき）")
ids = [q.get("id") for q in data]
if sorted(ids) != list(range(1, 91)):
    dup = sorted({i for i in ids if ids.count(i) > 1})
    missing = sorted(set(range(1, 91)) - set(ids))
    err(f"id 不正: 重複={dup} 欠番={missing}")
if ids != sorted(ids):
    err("id が昇順に並んでいない")

expected_cat = {i: c for c, lst in CATS.items() for i in lst}
if sorted(expected_cat) != list(range(1, 91)):
    err("カテゴリ表が1〜90をちょうど網羅していない")

for q in data:
    i = q.get("id")
    for f in REQUIRED:
        if f not in q:
            err(f"Q{i}: フィールド {f} がない")
    extra = set(q) - set(REQUIRED)
    if extra:
        err(f"Q{i}: 想定外のフィールド {extra}")
    for f in ("question_en", "question_ja", "explanation_ja"):
        if not isinstance(q.get(f), str) or not q[f].strip():
            err(f"Q{i}: {f} が空")
    if not isinstance(q.get("note_ja"), str):
        err(f"Q{i}: note_ja が文字列でない")
    if q.get("category") not in CATS:
        err(f"Q{i}: カテゴリ名 '{q.get('category')}' が規定外")
    elif q["category"] != expected_cat.get(i):
        err(f"Q{i}: カテゴリ '{q['category']}' だが指定は '{expected_cat.get(i)}'")
    keys = [o.get("key") for o in q.get("options", [])]
    if len(keys) != len(set(keys)):
        err(f"Q{i}: 選択肢のkeyが重複 {keys}")
    if q.get("answer") not in keys:
        err(f"Q{i}: answer '{q.get('answer')}' が options の key {keys} にない")
    for o in q.get("options", []):
        if set(o) != {"key", "en", "ja"}:
            err(f"Q{i}: 選択肢 {o.get('key')} のフィールドが不正 {set(o)}")
        if not str(o.get("en", "")).strip():
            err(f"Q{i}: 選択肢 {o.get('key')} の en が空")
    if i is not None and i <= 74:
        if q.get("type") != "single":
            err(f"Q{i}: type は single であるべき")
        if keys[:len(keys)] != [chr(65 + n) for n in range(len(keys))] or not 4 <= len(keys) <= 5:
            err(f"Q{i}: 選択肢キーが A〜D/E の連番でない {keys}")
    elif i is not None:
        if q.get("type") != "truefalse":
            err(f"Q{i}: type は truefalse であるべき")
        if q.get("options") != TF_OPTS:
            err(f"Q{i}: 正誤問題の options が規定形式でない")
    if i in REF and q.get("answer") != REF[i]:
        err(f"Q{i}: answer={q.get('answer')} だが参考キーは {REF[i]}")

# 既知の注意点が note_ja に書かれているか
for i in (4, 40, 68, 74):
    q = next((x for x in data if x.get("id") == i), None)
    if q and not q["note_ja"].strip():
        err(f"Q{i}: note_ja に既知の注意点が書かれていない")

# 誤植修正が反映されているか
text = json.dumps(data, ensure_ascii=False)
for bad in ("10!", "Mops", "00x5555", "Stopand"):
    if bad in text:
        err(f"誤植 '{bad}' が残っている")

cats = {}
for q in data:
    cats[q["category"]] = cats.get(q["category"], 0) + 1
print("カテゴリ別問題数:")
for c in CATS:
    print(f"  {c}: {cats.get(c, 0)}")
print(f"  正誤問題: {sum(1 for q in data if q['type'] == 'truefalse')}")
print(f"  note_ja あり: {[q['id'] for q in data if q['note_ja'].strip()]}")

if errors:
    print(f"\nNG: {len(errors)} 件")
    for e in errors:
        print("  -", e)
    sys.exit(1)
print("\nOK: すべてのチェックに合格（90問・id 1〜90・answer整合・必須項目・カテゴリ・参考キー一致）")
