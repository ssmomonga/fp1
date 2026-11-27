import re,json,sys,glob
def clean(s):
    s=re.sub(r'〈ファイナンシャル・プランニング技能検定〉\s*－\d+－','',s)
    s=re.sub(r'－\d+－\s*〈\d{4}\.\d+\s*１級・学科（基礎）〉','',s)
    s=re.sub(r'\s*\n\s*','',s)          # join lines
    s=re.sub(r'(?<=[^\x00-\x7F])\s+(?=[^\x00-\x7F])','',s)
    s=re.sub(r'(?<=[^\x00-\x7F])\s+(?=[0-9A-Za-z(])','',s)
    s=re.sub(r'(?<=[0-9A-Za-z)])\s+(?=[^\x00-\x7F])','',s)
    return s.strip()
def parse(ym):
    t=open(f'txt/fp01_g_kiso_{ym}.txt').read()
    parts=re.split(r'《問\s*(\d+)》',t)
    out={}
    for i in range(1,len(parts),2):
        n=int(parts[i]);b=parts[i+1]
        if n>50:break
        b=b.split('（終）')[0]
        m=re.split(r'\n\s*(?=[1-4]\)\s)',b)
        stem=m[0];ch=[re.sub(r'^[1-4]\)\s*','',x) for x in m[1:]]
        subs=[]
        sm=re.split(r'\n\s*(?=\([a-e]\)\s?)',stem)
        if len(sm)>1:
            stem=sm[0];subs=[re.sub(r'^\([a-e]\)\s*','',x) for x in sm[1:]]
        out[n]={'stem_raw':stem,'stem':clean(stem),'choices':[clean(c) for c in ch],'items':[clean(x) for x in subs]}
    return out
if __name__=='__main__':
    ym=sys.argv[1];d=parse(ym)
    json.dump(d,open(f'ex_{ym}.json','w'),ensure_ascii=False,indent=1)
    for n,q in d.items():
        print(n,len(q['choices']),len(q['items']),q['stem'][:60])
