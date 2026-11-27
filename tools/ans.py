import re,glob,json
Z=str.maketrans('０１２３４５６７８９','0123456789')
res={}
for f in sorted(glob.glob('txt/fp01_g_2*.txt')):
    ym=f[-10:-4]; t=open(f).read().translate(Z)
    t=t.split('《応用編》')[0]
    head=t[:600]
    nums=[];ans=[]
    for line in t.split('\n'):
        s=line.strip()
        if s.startswith('番号'): nums+= [int(x) for x in re.findall(r'問\s*(\d+)',s)]
        elif s.startswith('正解'): ans+= re.findall(r'(\d|※|-|－|全)',s[2:])
    res[ym]=dict(zip(map(str,nums),ans))
    print(ym,len(nums),len(ans),[l.strip() for l in head.split('\n') if '実施' in l][:2])
json.dump(res,open('answers.json','w'),ensure_ascii=False,indent=0)
