/* FP1級 過去問ドリル：過去問（応用編）。設例1つに3問が付く記述式。答えを欄ごとに入力して自動で判定する（2026-12-23） */
"use strict";
/* ---------- 本文の表示 ----------
   |a|b| は表（|! で始まる行は見出し行）、![説明](figs/x.png) は図、（ ① ） は空欄、〈…〉と【…】は見出し */
function richText(str){
  const out=[];let rows=null;
  const blanks=t=>rich(t).flatMap(n=>n.nodeType!==3?[n]:n.data.split(/(（ [①-⑳] ）)/).filter(Boolean).map(x=>/^（ [①-⑳] ）$/.test(x)?h("b",{class:"bk",text:x}):x));
  for(const l of String(str).split("\n")){
    if(l.startsWith("|")){
      if(!rows){rows=h("tbody");out.push(h("div",{class:"table-wrap otbl"},h("table",null,rows)));}
      const head=l[1]==="!",cells=l.slice(head?2:1).replace(/\|$/,"").split("|");
      rows.append(h("tr",null,cells.map(c=>h(head?"th":"td",null,blanks(c)))));
      continue;}
    rows=null;
    const fig=l.match(/^!\[.*\]\((.+)\)$/);
    if(fig)out.push(figBox(fig[1]));
    else if(!l)out.push(h("div",{class:"gap"}));
    else out.push(h("p",{class:/^(〈(?!答〉)[^〉]*〉|【[^】]*】)/.test(l)?"oh2":/^[・※①-⑳]/.test(l)?"oli":""},blanks(l)));}
  // 数字だけの列は右寄せ
  for(const o of out)for(const t of o.querySelectorAll?.("table")||[]){
    const R=[...t.rows].filter(r=>r.cells[0].tagName==="TD");
    for(let i=1;i<(R[0]?.cells.length||0);i++)
      if(R.every(r=>/^(-?[\d.,０-９]+\s*(円|％|万円|株|百万株|㎡|月)?|□□□|（ [①-⑳] ）|[―\s]*)$/.test(r.cells[i]?.textContent||"")))for(const r of R)r.cells[i]?.classList.add("r","num");}
  return h("div",{class:"otext"},out);}

/* ---------- 判定 ----------
   全角・半角、カンマ、空白、単位の有無、カ月／か月などの違いは無視する。金額は「1億6,000万円」「16000（万円）」のどちらでもよい */
function normAns(s){
  return String(s??"").normalize("NFKC").replace(/[\s,、。・「」『』()\[\]]/g,"").replace(/[‐‑–—―−ｰ]/g,"-")
    .replace(/[ヶケか箇ヵカ]月/g,"カ月").replace(/^(\d+)\/(\d+)$/,"$2分の$1").replace(/m2/gi,"㎡").replace(/㎡/g,"m2").toLowerCase();}
function numAns(s,unit){   // 数値として読む（読めなければ null）。円の単位は円にそろえる
  let t=normAns(s);const u=normAns(unit);
  if(!t)return null;
  if(u.endsWith("円")){
    if(!t.endsWith("円"))t+=/[億万]$/.test(t)?"円":u;
    const m=t.match(/^(-?)(?:([\d.]+)億)?(?:([\d.]+)万)?([\d.]+)?円$/);
    if(!m||(m[2]==null&&m[3]==null&&m[4]==null))return null;
    const v=(+m[2]||0)*1e8+(+m[3]||0)*1e4+(+m[4]||0);
    return Number.isFinite(v)?Math.round(v*100)/100*(m[1]?-1:1):null;}
  if(u&&t.endsWith(u))t=t.slice(0,-u.length);
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t)?Number(t):null;}
function gradeBlank(b,v){
  if(!normAns(v))return false;
  const u=normAns(b.u),cut=x=>u&&x!==u&&x.endsWith(u)?x.slice(0,-u.length):x;
  return b.a.some(a=>{
    if(b.n){const x=numAns(v,b.u);return x!=null&&x===numAns(a,b.u);}
    return cut(normAns(v))===cut(normAns(a));});}
const ansText=b=>(/^\d{4,}$/.test(b.a[0])?Number(b.a[0]).toLocaleString("en-US"):b.a[0])+(b.u?` ${b.u}`:"");
const blankCount=pick=>`${pick.filter(x=>x.ok).length}/${pick.length}欄`;

/* ---------- 出題中 ---------- */
let caseOpen=null;   // 設例の開閉 {i: 何番目の問題か, open}。設例の最初の問では開き、続きの問では閉じて始める
function oyoQuestion(p,it,picked,RV,idx){
  const st=it.set,prev=idx>0?getItem(quiz.list[idx-1]):null;
  const open=caseOpen&&caseOpen.i===idx?caseOpen.open:!(prev&&prev.set===st);
  p.append(h("div",{class:"ocase"},
    h("button",{class:"ocase-h","aria-expanded":String(open),onclick:()=>{caseOpen={i:idx,open:!open};render();}},
      h("span",null,h("b",{text:"設例"}),`　第${st.n}問　${st.title}`),h("span",{class:"car",text:open?"▲ 閉じる":"▼ 開く"})),
    open?richText(st.case):null));
  p.append(h("div",{class:"oq"},h("b",{text:`問${it.q}`}),h("span",{class:"hint",text:`この設例の ${it.q-st.qs[0].q+1}／${st.qs.length}問目`})),richText(it.stem));
  const draft=!RV&&quiz.draft&&quiz.draft.id===it.id?quiz.draft.v:[];
  if(picked==null&&RV)return;
  const f=h("form",{class:"oans",autocomplete:"off",onsubmit:e=>{e.preventDefault();submitOyo(it);}});
  it.blanks.forEach((b,i)=>{
    const id="ob"+i,lab=h("label",{class:"k",for:id,text:b.k||"答"});
    if(picked){
      const r=picked[i]||{v:"",ok:false};
      f.append(h("div",{class:"ob "+(r.ok?"ok":"ng")},lab,
        h("span",{class:"mk",text:r.ok?"○":"×","aria-label":r.ok?"正解":"不正解"}),
        h("div",{class:"obv"},h("b",{class:"num",text:ansText(b)}),r.ok&&gradeBlank(b,r.v)?null:h("span",{class:"hint",text:`あなたの答え：${r.v||"（空欄）"}`})),
        RV?null:h("button",{type:"button",class:"btn small",text:r.ok?"×に直す":"○に直す",onclick:()=>overrideOyo(it,i)})));
      return;}
    const inp=h("input",{id,type:"text",inputmode:b.n?"decimal":"text",enterkeyhint:i+1<it.blanks.length?"next":"done",autocomplete:"off",
      oninput:e=>{const v=quiz.draft&&quiz.draft.id===it.id?quiz.draft.v:[];v[i]=e.target.value;quiz.draft={id:it.id,v};},onchange:()=>saveSession(),
      onkeydown:e=>{if(e.key!=="Enter"||e.isComposing)return;e.preventDefault();const nx=document.getElementById("ob"+(i+1));if(nx)nx.focus();else e.target.blur();}});
    inp.value=draft[i]||"";
    f.append(h("div",{class:"ob"},lab,inp,h("span",{class:"u",text:b.u})));});
  if(!picked)f.append(h("button",{class:"btn primary",type:"submit",text:"答え合わせをする"}));
  p.append(f);}
function submitOyo(it){
  if(quiz.picked!=null)return;
  const v=quiz.draft&&quiz.draft.id===it.id?quiz.draft.v:[];
  if(!it.blanks.some((b,i)=>normAns(v[i]))){toast("答えを入力してください（答えずに進むときは「パス」）");return;}
  const pick=it.blanks.map((b,i)=>({v:String(v[i]||"").trim(),ok:gradeBlank(b,v[i])})),ok=pick.every(x=>x.ok);
  quiz.picked=pick;quiz.draft=null;
  quiz.results.push({id:it.id,ok,pick});
  saveSession();Hist.record(it.id,ok);render();}
function overrideOyo(it,i){   // 書き方の違いなどで判定が合わないとき、自分で○×を直す。問全体の正誤が変われば履歴も直す
  const r=quiz.results[quiz.results.length-1];if(!r||r.id!==it.id)return;
  r.pick=r.pick.map((x,k)=>k===i?{...x,ok:!x.ok}:x);quiz.picked=r.pick;
  const ok=r.pick.every(x=>x.ok);
  if(ok!==r.ok){r.ok=ok;Hist.amendLast(it.id,ok);}
  saveSession();render();}

/* ---------- 出題の単位は設例（3問まとめて） ---------- */
const setsOf=list=>[...new Set(list.map(it=>it.set))];
function pickSets(list,n){   // 条件に合う問を1つでも含む設例から n 題選び、それぞれの3問を続けて出す
  const S=setsOf(list),w=s=>s.qs.reduce((a,q)=>a+pickWeight(q.id),0)/s.qs.length;   // 設例の選ばれやすさ＝3問の平均
  const seq=(a,b)=>a.id.localeCompare(b.id,"en",{numeric:true});
  const got=F.pick==="weak"?weakPick(S,n,w):F.pick==="seq"?S.sort(seq).slice(0,n):shuffle(S).slice(0,n);
  return got.flatMap(s=>s.qs);}
