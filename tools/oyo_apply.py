#!/usr/bin/env python3
"""下書き（oyo_draft.py の出力）に、表・図の置き換えと、解答・解説を入れて oyo/<YYYYMM>.txt を作る。
使い方: python3 oyo_apply.py <下書き> <追記ファイル> <出力>
追記ファイル:  @rep <行の先頭の文字>  … その行を、次の行からの文に置き換える（空なら削除）
              @qa 51 A4 [calc]      … 問51 の分類と、解答（①=65|万円）・@e 以下の解説・@law 以下の注記"""
import re, sys
draft, extra = open(sys.argv[1]).read().strip('\n').split('\n'), open(sys.argv[2]).read()
reps, qa = [], {}
for b in re.split(r'^(?=@rep |@qa |@title )', extra, flags=re.M)[1:]:
    head, _, body = b.partition('\n')
    body = body.strip('\n')
    if head.startswith('@rep '): reps.append([head[5:], body, 0])
    elif head.startswith('@title '): n, t = head[7:].split(' ', 1); qa['s' + n] = t
    else: p = head[4:].split(); qa[p[0]] = (p[1:], body)
out, cur = [], None
def close():
    if cur: out.append('@a\n' + qa[cur][1] + '\n')
for l in draft:
    m = re.match(r'@(set|q) (\d+)', l)
    if m:
        close(); cur = None
        while out and not out[-1]: out.pop()
        if m[1] == 'set': out.append(f'\n@set {m[2]} {qa["s" + m[2]]}')
        else: cur = m[2]; out.append(f'\n@q {cur} ' + ' '.join(qa[cur][0]))
        continue
    hit = next((r for r in reps if not r[2] and l.startswith(r[0])), None)
    if hit:
        hit[2] = 1
        if hit[1]: out.append(hit[1])
    elif l: out.append(l)
close()
left = [r[0] for r in reps if not r[2]]
if left: sys.exit('使われなかった @rep: ' + ' / '.join(left))
open(sys.argv[3], 'w').write('\n'.join(out).strip('\n') + '\n')
