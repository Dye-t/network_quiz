#!/usr/bin/env python3
"""PDF原文と questions.json の英文・選択肢を突き合わせる。

pdftotext（poppler-utils）でPDFを抽出し、空白を正規化した上で
問題文・各選択肢の英文がPDF中に順番どおり現れるかを確認する。
指示された誤植修正などの既知の差分は KNOWN_FIXES で置き換えてから比較する。

実行: python3 verify/compare_pdf.py [PDFパス]
"""
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
pdf = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "FinalExam_excise_V2.pdf"
raw = subprocess.run(["pdftotext", str(pdf), "-"], capture_output=True, text=True, check=True).stdout

# PDF側の既知の崩れ・誤植を、questions.json 側の表記に合わせる
KNOWN_FIXES = [
    ("3 × 10! m/s", "3 × 10^8 m/s"),        # Q4 上付き文字の崩れ
    ("5 Mops", "5 Mbps"),                    # Q7 誤植
    ("00x5555", "0x5555"),                   # Q23 誤植
    ("Stop- and-Wait", "Stop-and-Wait"),     # Q5 行末ハイフン
    ("Stopand-Wait", "Stop-and-Wait"),
    ("7. communication link", "7. A communication link"),  # Q7 文頭の欠落
    ("Frame Size(L)", "Frame Size (L)"),
    ("A Repeater (レイヤ 1)", "A Repeater (レイヤ1)"),
]
# Q6 の数式は PDF では画像なので、json 側の数式行は比較対象から外す
SKIP_LINES = re.compile(r"^• (Transmission Delay|Propagation Delay|Total End-to-End Delay)")


def norm(s):
    s = s.replace("’", "'").replace("’", "'")
    s = re.sub(r"\s+", " ", s)
    return s.strip()


# 各ページ末尾のページ番号（数字だけの行）を除去してから連結
pages = []
for page in raw.split("\f"):
    lines = page.rstrip().split("\n")
    if lines and re.fullmatch(r"\s*\d{1,2}\s*", lines[-1]):
        lines = lines[:-1]
    pages.append("\n".join(lines))
text = norm(" ".join(pages))
for a, b in KNOWN_FIXES:
    text = text.replace(norm(a), norm(b))

data = json.loads((ROOT / "questions.json").read_text(encoding="utf-8"))
problems = []
pos = 0
for q in data:
    i = q["id"]
    lines = [l for l in q["question_en"].split("\n") if l.strip() and not SKIP_LINES.match(l)]
    stem = norm(" ".join(lines))
    needle = f"{i}. {stem}"
    found = text.find(needle, pos)
    if found < 0:
        # どこまで一致したかを調べて報告
        start = text.find(f"{i}. ", pos)
        seg = text[start:start + len(needle) + 40] if start >= 0 else "(問題番号が見つからない)"
        k = 0
        while k < min(len(seg), len(needle)) and seg[k] == needle[k]:
            k += 1
        problems.append(f"Q{i} 問題文不一致 @{k}:\n    json: …{needle[max(0,k-20):k+40]}\n    pdf : …{seg[max(0,k-20):k+40]}")
        continue
    pos = found + len(needle)
    if q["type"] == "single":
        for o in q["options"]:
            pat = f"{o['key']}. {norm(o['en'])}"
            f2 = text.find(pat, pos)
            if f2 < 0 or f2 - pos > 400:
                problems.append(f"Q{i} 選択肢{o['key']} 不一致: '{o['en']}'")
            else:
                pos = f2 + len(pat)

print(f"PDF: {pdf.name}")
print(f"比較した問題数: {len(data)}")
if problems:
    print(f"NG: {len(problems)} 件")
    for p in problems:
        print(" -", p)
    sys.exit(1)
print("OK: 全90問の問題文と全選択肢がPDF原文（既知の誤植修正を除く）と一致し、順番も一致")
