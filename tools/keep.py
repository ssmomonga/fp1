# 解説の書き直しで、解説・法改正注記以外（○×・分類・肢の文・設問）が変わっていないか検査する
import json,sys,subprocess
ym=sys.argv[1]
code={'05':'01','09':'02','01':'03'}[ym[4:]];y=int(ym[:4])-(1 if ym[4:]=='01' else 0);pre=f'{y}{code}-'
sys.path.insert(0,'.');from build import build
new,errs=build(ym)
if errs: print('build エラー:',errs);sys.exit(1)
base={x['id']:x for x in json.load(open('baseline.json')) if x['id'].startswith(pre)}
newd={x['id']:x for x in new}
bad=[]
if set(base)!=set(newd): bad.append(f'肢の集合が変わった: 追加{sorted(set(newd)-set(base))[:5]} 削除{sorted(set(base)-set(newd))[:5]}')
for k,b in base.items():
    n=newd.get(k)
    if not n: continue
    for f in ('answer','sub','stmt','stem'):
        if b[f]!=n[f]: bad.append(f'{k}: {f} が変わった')
short=[k for k,n in newd.items() if len(n['expl'])<=len(base.get(k,{}).get('expl',''))]
print(ym,'肢',len(newd),'変更禁止項目の差分',len(bad),'解説が長くなっていない肢',len(short))
for x in bad[:30]:print('  ',x)
if short: print('   長くなっていない:',short[:20])
sys.exit(1 if bad else 0)
