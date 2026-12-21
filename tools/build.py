import re,json,sys,glob,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from extract import parse
ANS=json.load(open('answers.json'))
SUBS={c+str(i) for c,n in zip("ABCDEF",[6,6,8,7,6,7]) for i in range(1,n+1)}
def yr(ym):
    y,m=int(ym[:4]),int(ym[4:]);return (y,1) if m==5 else (y,2) if m==9 else (y-1,3)
def parse_au(path):
    qs={};cur=None
    for line in open(path):
        line=line.rstrip('\n')
        if not line.strip():continue
        if line.startswith('@'):
            p=line[1:].split();cur={'q':int(p[0]),'sub':p[1],'type':p[2] if len(p)>2 else '','tags':set(p[2:]),'limbs':[],'S':None,'F':''};qs[cur['q']]=cur
        elif line.startswith('S:'):cur['S']=line[2:].strip().replace('\\n','\n')
        elif line.startswith('F:'):cur['F']=line[2:].strip()
        elif line.startswith('L:'):
            m=re.match(r'L:([ox])\s*(.*)',line)
            if not m: raise SystemExit(f'{path}: L: の後に当時の正誤 o/x が必要: {line[:50]}')
            cur['limbs'][-1]['orig']=m.group(1)=='o';cur['limbs'][-1]['law']=m.group(2).strip().replace('\\n','\n')
        elif line.startswith('T:'):cur['limbs'][-1]['stmt']=line[2:].strip().replace('\\n','\n')
        else:
            m=re.match(r'(\d+)\s+([ox])\s+(.*)',line)
            if not m: raise SystemExit(f'{path}: bad line: {line[:50]}')
            n,a,rest=m.groups();lb={'n':int(n),'a':a=='o','law':''}
            if '||' in rest: s,e=rest.split('||',1);lb['stmt']=s.strip().replace('\\n','\n');lb['e']=e.strip().replace('\\n','\n')
            else: lb['e']=rest.strip().replace('\\n','\n')
            cur['limbs'].append(lb)
    return qs
def stem_of(q):
    s=re.sub(r'次の記述のうち、(最も)?(不)?適切なものは(どれか|いくつあるか)。','次の記述は適切か。',q['stem'])
    s=re.sub(r'次のうち最も適切なものはどれか。','次の内容は正しいか。',s)
    return s
def build(ym):
    ex=parse(ym);au=parse_au(f'au/{ym}.txt');ans=ANS[ym];y,r=yr(ym);out=[];errs=[]
    for qn in range(1,51):
        if qn not in au: errs.append(f'Q{qn}: 未作成');continue
        A=au[qn];E=ex[qn];off=int(ans[str(qn)]) if ans[str(qn)].isdigit() else None
        if A['sub'] not in SUBS: errs.append(f'Q{qn}: 分類 {A["sub"]} 不明')
        st=E['stem'];kind='cnt' if 'いくつ' in st else 'calc' if A['type']=='calc' else 'combo' if A['type']=='combo' else 'neg' if ('最も不適切' in st or 'not' in A['tags']) else 'pos'
        src=E['items'] if kind in('cnt','combo') else E['choices']
        L=A['limbs'];og=lambda l:l.get('orig',l['a']);o=[l['n'] for l in L if og(l)];x=[l['n'] for l in L if not og(l)]
        if [l['n'] for l in L]!=list(range(1,len(L)+1)): errs.append(f'Q{qn}: 肢番号が連番でない')
        if not all(l.get('stmt') for l in L) and len(L)!=len(src): errs.append(f'Q{qn}: 肢数 {len(L)} ≠ 原文 {len(src)}')
        if kind=='pos' and o!=[off]: errs.append(f'Q{qn}: 適切問題 正解{off} だが○={o}')
        if kind=='neg' and x!=[off]: errs.append(f'Q{qn}: 不適切問題 正解{off} だが×={x}')
        if kind=='calc' and o!=[off]: errs.append(f'Q{qn}: 計算問題 正解{off} だが○={o}')
        if kind=='cnt':
            exp={1:1,2:2,3:3,4:0}.get(off)
            if len(o)!=exp: errs.append(f'Q{qn}: 個数問題 正解{exp}つ だが○={len(o)}')
        if kind=='combo': errs.append(f'Q{qn}: (注意) 組合せ問題は自動照合できないため目視確認が必要') if False else None
        if A['F'] and not os.path.exists(os.path.join('..','app',A['F'])): errs.append(f'Q{qn}: 図 {A["F"]} が app/ にない')
        if kind=='calc' and not A['S']: errs.append(f'Q{qn}: 計算問題の設問(S:)がない')
        for l in L:
            stmt=l.get('stmt') or (src[l['n']-1] if l['n']<=len(src) else None)
            if not stmt: errs.append(f'Q{qn}-{l["n"]}: 肢文なし');continue
            if not l['e']: errs.append(f'Q{qn}-{l["n"]}: 解説なし')
            for nm,tx in (('解説',l['e']),('注記',l['law'])):
                if tx.count('**')%2: errs.append(f'Q{qn}-{l["n"]}: {nm}の ** が閉じていない')
            out.append({'id':f'{y}{r:02d}-k{qn:02d}-{l["n"]}','year':y,'round':r,'q':qn,'limb':l['n'],'cat':A['sub'][0],'sub':A['sub'],
                'stem':A['S'] or stem_of(E),'stmt':stmt,'answer':l['a'],'expl':l['e'],'law':l['law'],'kind':kind,'calc':kind=='calc' or 'calc' in A['tags'],**({'fig':A['F']} if A['F'] else {})})
    return out,errs
if __name__=='__main__':
    allrec=[];bad=False;only=sys.argv[1:]
    for f in sorted(glob.glob('au/*.txt')):
        if only and os.path.basename(f)[:6] not in only: continue
        ym=os.path.basename(f)[:6];recs,errs=build(ym)
        print(ym,'肢数',len(recs),'法改正注記',sum(1 for x in recs if x['law']),'エラー',len(errs))
        for e in errs:print('  ',e)
        bad|=bool(errs);allrec+=recs
    if only: print('（検査のみ。questions.json は書き出していません）'); sys.exit(1 if bad else 0)
    allrec.sort(key=lambda x:x['id'])
    with open('questions.json','w') as fo:
        fo.write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False) for x in allrec)+'\n]\n')
    print('合計',len(allrec),'NG' if bad else 'OK')
