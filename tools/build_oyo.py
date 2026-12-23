#!/usr/bin/env python3
"""応用編: oyo/<YYYYMM>.txt → ../app/oyo.json。公式の模範解答・原文との照合をして、エラーがあれば書き出さない。
使い方: python3 build_oyo.py          （oyo/ にある全回）
書式（oyo/*.txt）:
  @set <1〜5> <科目> <題名>   … 以下、設例の本文
  @q <問番号> <小分類> [calc]  … 以下、問題文
  @a                          … ①=65|万円（答え|単位。答えの別表記は 「 or 」で区切る。空欄が1つだけなら =1272|円）
  @e                          … 解説（**太字**、【①　…】は見出し）
  @law                        … 法改正等の注記。答えを現行法に直した欄は「①! 当時の答え」の行を付ける（公式の模範解答との照合に使う）
  本文の |a|b| は表（|! で始まる行は見出し行）、![説明](figs/x.png) は図"""
import difflib, glob, json, os, re, sys, unicodedata
os.chdir(os.path.dirname(os.path.abspath(__file__)))
ROUND = {'05': 1, '09': 2, '01': 3}
N = lambda s: re.sub(r'[\s,，、。・|!]', '', unicodedata.normalize('NFKC', s))
errs, sets = [], []
def official(ym):   # 問番号 → 模範解答の文（正規化）
    t = open(f'txt/fp01_g_{ym}.txt').read(); t = t[t.index('《応用編》'):]
    return {int(m[1]): m[2] for m in re.finditer(r'《問 *(\d+)》(.*?)(?=《問 *\d+》|\Z)', t, re.S)}
for f in sorted(glob.glob('oyo/*.txt')):
    ym = os.path.basename(f)[:6]; y, mo = int(ym[:4]), ym[4:]
    year = y - 1 if mo == '01' else y; ek = f'{year}{ROUND[mo]:02d}'; ans = official(ym)
    src = open(f).read(); nset = 0; allq = []
    for sb in re.split(r'^@set ', src, flags=re.M)[1:]:
        parts = re.split(r'^@q ', sb, flags=re.M)
        head, _, case = parts[0].partition('\n'); n, cat, title = head.split(' ', 2)
        st = {'id': f'{ek}-o{n}', 'year': year, 'round': ROUND[mo], 'n': int(n), 'cat': cat, 'title': title, 'case': case.strip(), 'qs': []}
        for qb in parts[1:]:
            h, _, rest = qb.partition('\n'); h = h.split(); q = int(h[0]); w = f'{ym} 問{q}'
            stem, rest = rest.split('\n@a\n', 1); a, e = rest.split('\n@e\n', 1); e, _, law = e.partition('\n@law\n')
            if not re.match(r'^[A-F]\d$', h[1]): errs.append(f'{w}: 分類 {h[1]}')
            old = dict(re.findall(r'^(.?)! ?(.+)$', law, re.M)); law = re.sub(r'^.?! ?.+\n?', '', law, flags=re.M).strip()
            blanks = []
            for l in a.strip().split('\n'):
                m = re.match(r'^([①-⑳]?)=([^|]+)(?:\|(.+))?$', l)
                if not m: errs.append(f'{w}: 解答の書式 {l}'); continue
                al = m[2].split(' or '); num = all(re.fullmatch(r'-?[\d.]+|\d+億(\d+)?', x) for x in al)
                blanks.append({'k': m[1], 'a': al, 'u': m[3] or '', **({'n': 1} if num else {})})
                # 公式の模範解答と照合（〈答〉の行にある「①…」）
                want = old.get(m[1], al[0]); body = ' '.join(x.split('〈答〉')[-1] if '〈答〉' in x else (x if re.match(r'^\s*[①-⑳]\s+\S', x) else '') for x in ans[q].split('\n'))
                body = re.sub(r'\s+', '', unicodedata.normalize('NFKC', re.sub(r'([①-⑳])', lambda k: f'<{ord(k[1]) - 9311}>', body))).replace(',', '')
                exp = re.sub(r'[\s,]', '', unicodedata.normalize('NFKC', want + ('' if m[1] in old and want.endswith('円') else (m[3] or '')))); mk = f'<{ord(m[1]) - 9311}>' if m[1] else ''  # 単位ごと変えた欄は「②! 88000円」と書く
                seg = [s for s in re.findall(re.escape(mk) + r'([^<]*)', body)] if mk else [body]
                if not any(re.sub(r'[()]', '', s).startswith(re.sub(r'[()]', '', exp)) for s in seg): errs.append(f'{w} {m[1]}: 模範解答と違う 入力={exp} 公式={seg}')
            ks = ''.join(b['k'] for b in blanks)
            if ks not in ('', '①②③④⑤⑥⑦⑧⑨⑩'[:len(ks)]): errs.append(f'{w}: 欄の番号 {ks}')
            nk = {c for l in ans[q].split('\n') if '〈答〉' in l or re.match(r'^\s*[①-⑳]\s+\S', l) for c in re.findall(r'[①-⑳]', l)}
            if len(nk) != len(ks): errs.append(f'{w}: 欄の数が模範解答と違う {ks}')
            for b in blanks:   # 解説に答えが書かれているか
                v = b['a'][0]; disp = f'{int(v):,}' if re.fullmatch(r'\d{4,}', v) else v
                if N(disp) not in N(e): errs.append(f'{w} {b["k"]}: 解説に答え {disp} が無い')
            if e.count('**') % 2: errs.append(f'{w}: ** の数')
            allq.append(q)
            st['qs'].append({'id': f'{ek}-o{q}', 'q': q, 'sub': h[1], 'calc': 'calc' in h[2:], 'stem': stem.strip(), 'blanks': blanks, 'expl': e.strip(), 'law': law})
        for m in re.findall(r'\]\((figs/[^)]+)\)', sb):
            if not os.path.exists('../app/' + m): errs.append(f'{ym}: 図が無い {m}')
        sets.append(st)
    if allq != list(range(51, 66)): errs.append(f'{ym}: 問の並び {allq}')
    # 原文との照合: 本文（表・問題文）と PDF の原文を、記号と空白を除いて文字の過不足で比べる
    raw = open(f'txt/fp01_g_oyo_{ym}.txt').read(); raw = raw[raw.index('【第１問】'):]
    raw = re.sub(r'－\d+－.*|〈ファイナンシャル.*|.*学科（応用.*|＊下書き.*|（終）|【第.問】.*', '', raw).replace('Ⅹ', 'Ｘ')
    mine = re.sub(r'^@(set|q|a) .*$', '', re.sub(r'^@a\n.*?(?=^@set|^@q|\Z)', '', src, flags=re.M | re.S), flags=re.M)
    a, b = N(raw), N(mine)
    from collections import Counter
    ca, cb = Counter(re.findall(r'\d+(?:\.\d+)?', unicodedata.normalize('NFKC', raw).replace(',', ''))), Counter(re.findall(r'\d+(?:\.\d+)?', unicodedata.normalize('NFKC', re.sub(r'!\[.*', '', mine)).replace(',', '')))
    if '-v' in sys.argv:
        print(ym, '原文だけの数字', dict(ca - cb), '／こちらだけの数字', dict(cb - ca))
        x, z = Counter(a), Counter(b); print('  原文だけの文字', ''.join((x - z).elements())[:300]); print('  こちらだけの文字', ''.join((z - x).elements())[:200])
print(f'{len(sets)}題 {sum(len(s["qs"]) for s in sets)}問 {sum(len(q["blanks"]) for s in sets for q in s["qs"])}欄 エラー{len(errs)}')
if errs: sys.exit('\n'.join(errs))
json.dump(sets, open('../app/oyo.json', 'w'), ensure_ascii=False, separators=(',', ':'))
