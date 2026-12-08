"""過去問モード（4択）用の app/past.json を作る。

一問一答の app/questions.json（build.py の出力）と、原本テキストの抜き出し（extract.py）、
元データ（au/*.txt）、公式正解（answers.json）から、1問1レコードを組み立てる。
  - 問題文: 原本の問題文。表などを書き直した設問（S:）がある問題は S: を使い、
            一問一答向けの結び（「次の記述は適切か」など）を原本の問いかけ（「最も適切なものはどれか」など）に戻す
  - 選択肢: 文章・計算問題は各肢の文（=原本の選択肢）、個数・組合せ問題は原本の選択肢（「１つ」など）
  - 正解:   公式の模範解答の番号
法改正で当時の正解と現行法の正誤が食い違う問題（L: 注記のある肢を含む問題）は出題しない。
使い方: cd tools && python3 build.py && cp questions.json ../app/ && python3 build_past.py
"""
import json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extract import parse
from build import parse_au, yr

ANS = json.load(open('answers.json'))
LIMBS = {x['id']: x for x in json.load(open('../app/questions.json'))}
Q_PAT = re.compile(r'次の[^。]*?(?:どれか|いくつあるか)。')
Q_ANY = re.compile(r'[^。]*?(?:どれか|いくつあるか)。')
S_END = re.compile(r'(、)?次の[^。]*?(?:適切か|正しいか|ものか)。|次の内容は正しいか。')


def orig_question(stem):
    m = list(Q_PAT.finditer(stem)) or list(Q_ANY.finditer(stem))
    return m[-1].group(0) if m else None


def uses_rewritten(E, A, kind):
    """書き直した設問（S:）を使うのは、表・図・計算・組合せの問題だけ（原本の表は抜き出すと読めないため）"""
    if not A['S']: return False
    if kind in ('calc', 'combo') or A['F']: return True
    return sum(1 for ln in E['stem_raw'].split('\n') if '：' in ln) >= 3


def past_stem(E, A, kind):
    if not uses_rewritten(E, A, kind):
        return E['stem']
    oq = orig_question(E['stem'])
    s = A['S']
    if kind == 'calc' or (oq and '次のうち' in oq):
        rep = oq if oq and '次のうち' in oq else '次のうち最も適切なものはどれか。'
        new, n = S_END.subn(lambda m: (m.group(1) or '') + rep, s, count=1)
    else:
        new, n = S_END.subn(oq or '', s, count=1)
    if not n:
        raise SystemExit(f'設問の結びを戻せない: {E["stem"][:30]}')
    return new


def main():
    out, skipped, errs = [], [], []
    for ym in sorted(ANS):
        ex = parse(ym); au = parse_au(f'au/{ym}.txt'); y, r = yr(ym)
        for qn in range(1, 51):
            E, A = ex[qn], au[qn]
            qid = f'{y}{r:02d}-k{qn:02d}'
            limbs = [LIMBS[f'{qid}-{l["n"]}'] for l in A['limbs']]
            if any(l['law'] for l in limbs):
                skipped.append(qid); continue
            kind = limbs[0]['kind']
            items = [l['stmt'] for l in limbs] if kind == 'cnt' else []
            # 選択肢は原本どおり。抜き出しで肢がつながった問題（4つにならない）だけ一問一答の肢の文を使う
            # 計算問題は一問一答で整えた選択肢の文（仕訳の表などを「借方：…／貸方：…」に直したもの）を使う
            choices = [l['stmt'] for l in limbs] if kind == 'calc' or len(E['choices']) != 4 else E['choices']
            choices = [re.sub(r'(?<=\S)([②③④])', r' \1', c) for c in choices]
            ans = int(ANS[ym][str(qn)])
            stem = past_stem(E, A, kind)
            if len(choices) != 4: errs.append(f'{qid}: 選択肢が {len(choices)} 個')
            if not re.search(r'どれか|いくつあるか', stem): errs.append(f'{qid}: 問いかけがない')
            rec = {'id': qid, 'year': y, 'round': r, 'q': qn, 'cat': A['sub'][0], 'sub': A['sub'], 'kind': kind,
                   'calc': any(l['calc'] for l in limbs), 'stem': stem, 'items': items, 'choices': choices,
                   'answer': ans, 'limbs': [l['id'] for l in limbs]}
            if limbs[0].get('fig'): rec['fig'] = limbs[0]['fig']
            out.append(rec)
    for e in errs: print('  ', e)
    with open('../app/past.json', 'w') as fo:
        fo.write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in out) + '\n]\n')
    print(f'過去問 {len(out)} 問（出題しない: {", ".join(skipped)}）', 'NG' if errs else 'OK')
    sys.exit(1 if errs else 0)


if __name__ == '__main__':
    main()
