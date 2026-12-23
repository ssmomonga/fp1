#!/usr/bin/env python3
"""応用編の問題PDF → tools/oyo/<YYYYMM>.txt の下書き（本文だけ。表・図・解答・解説は手で書く）
使い方: python3 oyo_draft.py <問題PDF> <YYYYMM>   … 原文を txt/fp01_g_oyo_<YYYYMM>.txt に、下書きを標準出力に出す
pdftotext には poppler-data（日本語の対応表）が要る"""
import re, subprocess, sys
pdf, ym = sys.argv[1], sys.argv[2]
raw = subprocess.run(['pdftotext', '-raw', pdf, '-'], capture_output=True, text=True).stdout
open(f'txt/fp01_g_oyo_{ym}.txt', 'w').write(raw.replace('\f', '\n'))
lines = []
for page in raw.split('\f')[2:]:
    for l in page.split('\n'):
        l = l.strip()
        if l == '〉' and not (lines and lines[-1].endswith('）') and '〈' in lines[-1]): continue
        if not l or re.match(r'^(〈ファイナンシャル.*検定〉)?\s*－\d+－', l) or '学科（応用' in l or l.startswith('＊下書き欄') or l in ('（終）', '〈ファイナンシャル・プランニング技能検定〉'):
            continue
        lines.append(re.sub(r'(?<=[^\x00-\x7f]) (?=[^\x00-\x7f])', '', l).replace('Ⅹ', 'Ｘ'))
START = re.compile(r'^(〈(?!答〉)|[ⅠⅡⅢⅣⅤ][ ．「]|・(?!被保険者)|※|[①-⑳](?!から|および|～|・|の|を|は|に|[①-⑳]| ?[）)])|\(\d+\)|《問 ?\d+》(?![～をの])|【第|（注)')
def ends(l):   # 段落の終わりか（かっこの前後で行が割れるので、〉や」だけでは区切らない）
    return bool(re.search(r'。$|(です|ます|ません|でしょう)」$|加入歴$', l) or re.fullmatch(r'〈[^〉]*〉(（単位：.*）)?', l))
out = []
for l in lines:
    if out and not START.match(l) and not ends(out[-1]): out[-1] += l
    else: out.append(l)
for l in out:
    l = re.sub(r'（\s*([①-⑳])\s*）', r'（ \1 ）', l)
    m = re.match(r'【第(.)問】', l)
    if m: print(f'\n@set {"１２３４５".index(m[1]) + 1}'); continue
    if re.match(r'^(《問\d+》～.*|）に答えなさい。|《設例》)$', l): continue
    m = re.match(r'《問 ?(\d+)》 ?(.*)', l)
    if m: print(f'\n@q {m[1]}\n{m[2]}'); continue
    print(l.replace('《設例》', '', 1) if l.startswith('《設例》') and l[4] != 'の' else l)
