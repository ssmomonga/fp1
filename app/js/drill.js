/* FP1級 過去問ドリル：出題設定の状態・中断データ・ルーティング・出題設定の画面・フラグのボタン */
"use strict";
/* ---------- 状態 ---------- */
const F=Object.assign({mode:"limb",order:"random",exams:[],rate:"",last:"",flag:"",lv:[],pick:"random",type:"",subs:[],count:"20"},lsGet("fp1.filter2",{}));
if(!Array.isArray(F.lv))F.lv=[];F.flag="";F.rate="";F.last="";if(F.pick!=="weak")F.pick="random";   // 正答率・前回の絞り込みは 2026-12-15 に廃止   // 旧フラグ（あり／なし）の絞り込みは使わない
const saveF=()=>lsSet("fp1.filter2",F);
let quiz=null;let openCats=lsGet("fp1.open",{});let pendingReset=false;let pendingInc=false;let pendingDiscard=null;let origOpen=null;   // 一問一答で元の過去問を開いている肢の id（保存しない）
   // 破棄の確認中の中断データの sid
/* 出題状態はこの端末のブラウザにだけ保存し、「続きから出題する」に使う */
/* 中断中の出題は端末内に最大3つ（2026-12-16）。fp1.sessions＝[{sid,mode,exam,list,i,picked,results,passed,savedAt},…]。
   4つ目を始めると、いちばん古く保存されたものを破棄する。旧形式の fp1.session（1つだけ）は初回に移す */
const SKEY="fp1.sessions",SMAX=3;
function rawSessions(){
  let a=lsGet(SKEY,null);
  if(!Array.isArray(a)){a=[];const old=lsGet("fp1.session",null);if(old&&typeof old==="object"){a.push({...old,sid:"s"+(old.savedAt||Date.now())});}
    lsSet(SKEY,a);try{localStorage.removeItem("fp1.session");}catch{}}
  return a.filter(x=>x&&typeof x==="object"&&x.sid);}
function saveSession(){if(!quiz||quiz.done)return;
  if(!quiz.sid)quiz.sid="s"+Date.now()+Math.random().toString(36).slice(2,6);
  const rec={sid:quiz.sid,name:quiz.name||"",f:quiz.f||null,mode:quiz.mode||"limb",exam:quiz.exam||null,list:quiz.list,i:quiz.i,picked:quiz.picked,results:quiz.results,passed:quiz.passed||[],savedAt:Date.now()};
  const a=[rec,...rawSessions().filter(x=>x.sid!==quiz.sid)].sort((x,y)=>(y.savedAt||0)-(x.savedAt||0)).slice(0,SMAX);
  lsSet(SKEY,a);}
function clearSession(sid){if(!sid)return;lsSet(SKEY,rawSessions().filter(x=>x.sid!==sid));}
function normSession(s){
  if(!s||!Array.isArray(s.list)||!Array.isArray(s.results)||typeof s.i!=="number")return null;
  let i=s.i;if(s.picked!=null)i++;           // 解答直後に閉じた場合は次の肢から
  if(i>=s.list.length||!s.list.slice(i).some(id=>hasItem(id)))return null;
  return{sid:s.sid,name:typeof s.name==="string"?s.name:"",f:s.f&&typeof s.f==="object"?s.f:null,mode:s.mode==="past"?"past":"limb",exam:typeof s.exam==="string"?s.exam:null,list:s.list,i,picked:null,results:s.results.filter(r=>r&&hasItem(r.id)),passed:(Array.isArray(s.passed)?s.passed:[]).filter(id=>hasItem(id)),savedAt:s.savedAt};}
function loadSessions(){return rawSessions().map(normSession).filter(Boolean).sort((x,y)=>(y.savedAt||0)-(x.savedAt||0));}
const fmtWhen=t=>{try{const d=new Date(t);return`${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;}catch{return"";}};
/* 中断データの名前（2026-12-16）。出題設定の絞り込み条件から自動で付ける。例「一問一答／26年度1回／金融／計算／苦手優先」 */
const CSHORT={A:"ライフ",B:"リスク",C:"金融",D:"タックス",E:"不動産",F:"相続"};
const shortExam=k=>`${k.slice(2,4)}年度${+k.slice(4)}回`;
function filterName(){
  const parts=[F.mode==="past"?"過去問":"一問一答"];
  if(F.exams.length===1)parts.push(shortExam(F.exams[0]));else if(F.exams.length>1)parts.push(`${F.exams.length}回分`);
  if(F.subs.length){const cats=[...new Set(F.subs.map(x=>x[0]))];
    if(F.subs.length===1)parts.push(SUBNAME[F.subs[0]]||F.subs[0]);
    else if(cats.length===1){const c=CATS.find(x=>x.code===cats[0]);parts.push(c&&c.subs.every(([sc])=>F.subs.includes(sc))?`${CSHORT[c.code]||c.code}`:`${CSHORT[cats[0]]||cats[0]}の${F.subs.length}分類`);}
    else{const full=cats.filter(cc=>{const c=CATS.find(x=>x.code===cc);return c&&c.subs.every(([sc])=>F.subs.includes(sc));});
      parts.push(full.length===cats.length?cats.sort().map(x=>CSHORT[x]||x).join("・"):`${F.subs.length}分類`);}}
  if(!F.exams.length&&!F.subs.length)parts.push("全範囲");
  if(F.type)parts.push(F.type==="calc"?"計算":"計算以外");
  if(F.lv.length)parts.push("フラグ"+[...F.lv].sort().join("・"));
  if(F.pick==="weak")parts.push("苦手優先");
  return parts.join("／");}
// 出題を始めたときの絞り込み条件（2026-12-18）。中断データに一緒に保存し、続きから再開するとこの条件を出題設定に戻す
const FKEYS=["mode","order","exams","subs","type","lv","pick","count"];
const snapF=()=>JSON.parse(JSON.stringify(Object.fromEntries(FKEYS.map(k=>[k,F[k]]))));
function restoreF(f){if(!f||typeof f!=="object")return;for(const k of FKEYS)if(f[k]!==undefined)F[k]=JSON.parse(JSON.stringify(f[k]));
  if(!Array.isArray(F.exams))F.exams=[];if(!Array.isArray(F.subs))F.subs=[];if(!Array.isArray(F.lv))F.lv=[];saveF();}
function startQuiz(ids,mode,name,f){Hist.flush();quiz={mode:mode||"limb",exam:fullExamOf(ids,mode),name:name||"",f:f||snapF(),list:ids,i:0,picked:null,results:[],passed:[]};pendingDiscard=null;saveSession();render();window.scrollTo(0,0);}

/* ---------- ルーティング ---------- */
const VIEWS=["drill","stats","about"];
function current(){const v=location.hash.slice(1);return VIEWS.includes(v)?v:"drill";}
window.addEventListener("hashchange",render);
function render(){
  const v=current();
  for(const a of document.querySelectorAll("#tabs a")){if(a.dataset.v===v)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
  if(dataState==="ok")Hist.snapFlags();   // 今日のフラグ総数を記録（変わったときだけ）
  const main=document.getElementById("main");main.replaceChildren();
  if(dataState==="loading"||!Hist.loaded){main.append(h("p",{class:"hint",text:"読み込んでいます…"}));return;}
  if(v==="drill"&&quiz){main.append(viewQuiz());return;}
  main.append({drill:viewDrill,stats:viewStats,about:viewAbout}[v]());
}
function emptyState(){
  return h("div",{class:"panel"},h("div",{class:"empty"},
    h("div",{class:"sheetart"},h("i"),h("i"),h("i"),h("i")),
    h("h2",{text:dataState==="error"?"問題データを読み込めませんでした":"問題データを準備中です"}),
    h("p",{class:"hint",text:dataState==="error"?"ページを開き直してください。直らない場合は Claude に知らせてください。":"過去問PDFから一肢一答の問題を作成中です。収録が済むと、ここから出題できるようになります。"})));}

/* ---------- 出題設定 ---------- */
const isPast=()=>F.mode==="past";
const pool=()=>isPast()?PITEMS:ITEMS;      // 出題の対象（一問一答＝肢、過去問＝問題）
const unit=()=>isPast()?"問":"肢";
function filtered(){
  const ex=new Set(F.exams),sb=new Set(F.subs);
  return pool().filter(it=>{
    if(ex.size&&!ex.has(examKey(it)))return false;
    if(sb.size&&!sb.has(it.sub))return false;
    if(F.lv.length&&!F.lv.includes(String(Hist.level(it.id))))return false;
    if(F.type&&!!it.calc!==(F.type==="calc"))return false;
    return true;});}
function viewDrill(){
  const s=h("section",{class:"view"});
  if(!ITEMS.length){s.append(emptyState());return s;}
  const P=pool(),U=unit();
  const radio=(key,opts)=>h("div",{class:"radio"},opts.map(([v,l])=>h("button",{"aria-pressed":String(F[key]===v),text:l,onclick:()=>{F[key]=v;saveF();render();}})));
  const pM=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"出題モード"}),h("span",{class:"sel num",text:`一問一答 ${ITEMS.length}肢・過去問 ${PITEMS.length}問`})),
    radio("mode",[["limb","一問一答（肢ごとに○×）"],["past","過去問（4択）"]]),
    h("p",{class:"hint",text:isPast()?"試験と同じ4択で出題します。答えると正解と各肢の解説が表示されます。法改正で正解が変わった2問（2024年9月 問10・問30）は出題しません。履歴とフラグは一問一答とは別に記録します。":"選択肢を1つずつ、適切（○）か不適切（×）かで答えます。"}));
  const exams=[...new Set(P.map(examKey))].sort().reverse();
  const exCnt=k=>P.filter(it=>examKey(it)===k).length;
  const pE=isPast()?h("div",{class:"panel"},h("h2",{text:"1回分を通して解く（得点を記録）"}),
    h("p",{class:"hint",text:"試験回の全問を問1から順に出題します。最後まで解くと得点（正解数と1問2点の換算点）を記録し、試験回ごとに直近10回分を残します。"}),
    h("div",{class:"qlist"},exams.map(k=>{const sc=Hist.scores[k]||[],last=sc[sc.length-1];
      return h("div",{class:"qitem",style:"align-items:center"},h("div",{style:"min-width:0"},h("div",{text:examLabel(k)}),
        h("div",{class:"hint num",text:last?`前回 ${fmtScore(last)}・${fmtDate(last.t)}${sc.length>1?`（${sc.length}回）`:""}`:`未実施（${exCnt(k)}問）`})),
        h("button",{class:"btn small primary",text:"解く",onclick:()=>startQuiz(examQuestions(k).map(x=>x.id),"past",`過去問／${shortExam(k)}を通して`)}));}))):null;
  // 試験年度と回
  const p1=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"試験年度と回"}),h("span",{class:"sel",text:F.exams.length?`${F.exams.length}回分を選択中`:"すべての回"})));
  p1.append(h("div",{class:"chips"},exams.map(k=>h("button",{class:"chip","aria-pressed":String(F.exams.includes(k)),onclick:()=>{
    F.exams=F.exams.includes(k)?F.exams.filter(x=>x!==k):[...F.exams,k];saveF();render();}},examLabel(k),h("span",{class:"cnt num",text:exCnt(k)})))),
    h("p",{class:"hint",text:"何も選ばなければ、すべての回が対象です。"}));
  // 科目と分類
  const p2=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"科目と分類"}),h("span",{class:"sel",text:F.subs.length?`${F.subs.length}分類を選択中`:"すべての分類"}),
    F.subs.length?h("button",{class:"btn small",text:"選択を解除",onclick:()=>{F.subs=[];saveF();render();}}):null));
  const tree=h("div",{class:"tree"});
  for(const c of CATS){
    const codes=c.subs.map(x=>x[0]);const nOn=codes.filter(x=>F.subs.includes(x)).length;
    const total=P.filter(it=>it.cat===c.code).length;
    const body=h("div",{class:"cat-body",hidden:!openCats[c.code]},c.subs.map(([sc,sn])=>h("button",{class:"chip","aria-pressed":String(F.subs.includes(sc)),onclick:()=>{
      F.subs=F.subs.includes(sc)?F.subs.filter(x=>x!==sc):[...F.subs,sc];saveF();render();}},sn,h("span",{class:"cnt num",text:P.filter(it=>it.sub===sc).length}))));
    tree.append(h("div",{class:"cat"},h("div",{class:"cat-head"},
      h("button",{class:"code"+(nOn===codes.length?" on":""),style:"cursor:pointer;background-clip:padding-box","aria-label":`${c.name}の分類をすべて${nOn===codes.length?"解除":"選択"}`,title:"科目ごと選択／解除",text:c.code,onclick:()=>{
        F.subs=nOn===codes.length?F.subs.filter(x=>!codes.includes(x)):[...new Set([...F.subs,...codes])];saveF();render();}}),
      h("span",{class:"nm",text:c.name}),h("span",{class:"cnt num",text:(nOn?`${nOn}/${codes.length}分類・`:"")+total+U}),
      h("button",{class:"toggle","aria-expanded":String(!!openCats[c.code]),text:openCats[c.code]?"閉じる":"分類を開く",onclick:()=>{openCats[c.code]=!openCats[c.code];lsSet("fp1.open",openCats);render();}})),body));}
  p2.append(tree,h("p",{class:"hint",text:"丸い記号を押すと、その科目の分類をまとめて選択・解除できます。"}));
  const nCalc=P.filter(it=>it.calc).length;
  const pT=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"問題の種類"}),h("span",{class:"sel num",text:`計算問題 ${nCalc}${U}・計算問題以外 ${P.length-nCalc}${U}`})),radio("type",TYPE_OPTS),
    h("p",{class:"hint",text:isPast()?"計算問題は、金額・利回りなどを計算して答える問題です。":"計算問題は、金額・利回りなどの計算結果が正しいかを答える肢です。"}));
  const nLv=[0,0,0,0];for(const it of P)nLv[Hist.level(it.id)]++;
  const pF=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"フラグ（理解度）"}),h("span",{class:"sel",text:F.lv.length?`フラグ ${[...F.lv].sort().join("・")} を選択中`:"すべて"})),
    h("div",{class:"chips"},[0,1,2,3].map(n=>h("button",{class:"chip","aria-pressed":String(F.lv.includes(String(n))),onclick:()=>{const k=String(n);
      F.lv=F.lv.includes(k)?F.lv.filter(x=>x!==k):[...F.lv,k];saveF();render();}},"フラグ "+n,h("span",{class:"cnt num",text:nLv[n]})))),
    h("p",{class:"hint",text:`出題中の画面の3つのフラグで、${U}ごとの理解度を0〜3で記録できます（n個目を押すとn、塗られている一番右を押すと1つ減ります）。何も選ばなければすべてが対象です。`}));
  // 苦手問題（2026-12-15）: 苦手度の高い肢ほど選ばれやすくする（高い順に並べるのではなく、選ばれる確率を上げる）
  const nWeak=filtered().filter(it=>weakness(it.id)>=0.6).length;
  const p3=h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"苦手問題"}),h("span",{class:"sel num",text:`苦手度60以上 ${nWeak}${U}`})),
    radio("pick",[["random","ランダムに出題"],["weak","苦手問題を優先して出題"]]),
    h("p",{class:"hint",text:`苦手度（0〜100）は、直近10回の正答率（新しい解答ほど重く数えます）とフラグの数から計算します。「苦手問題を優先」では、絞り込んだ${U}の中から苦手度の高い${U}ほど選ばれやすくなります（高い順にそのまま出すのではなく、低い${U}もときどき混ざります）。まだ解いていない${U}は、正答率を50%とみなします。`}));
  const p4=h("div",{class:"panel"},h("h2",{text:"出題数"}),radio("count",[["10","10"+U],["20","20"+U],["50","50"+U],["100","100"+U],["all","全部"]]),
    F.pick==="weak"?h("p",{class:"hint",text:"苦手問題を優先するときは、選ばれやすい"+U+"から順に出題します。"}):
    isPast()?h("div",{class:"row",style:"align-items:flex-start;flex-direction:column;gap:6px"},h("span",{class:"label",text:"出題順"}),radio("order",[["random","ランダム"],["seq","試験回・問題番号順"]])):
    h("p",{class:"hint",text:"出題順はランダムです。"}));
  const list=filtered();const n=F.count==="all"?list.length:Math.min(list.length,+F.count);
  const ordered=()=>F.pick==="weak"?weakPick(list,n):isPast()&&F.order==="seq"?list.slice().sort((a,b)=>examKey(a).localeCompare(examKey(b))||a.q-b.q).slice(0,n):shuffle(list).slice(0,n);
  const bar=h("div",{class:"start-bar"},
    h("button",{class:"btn primary",disabled:!n,text:n?`${n}${U}を解く`:`条件に合う${U}がありません`,onclick:()=>{
      startQuiz(ordered().map(x=>x.id),F.mode,filterName());}}),
    h("span",{class:"avail",text:`条件に合う${U} ${list.length} / ${P.length}`}),
    (()=>{const ss=loadSessions();if(ss.length<SMAX)return null;
      return h("span",{class:"hint",style:"width:100%",text:`新しく解き始めると、いちばん古い中断（${fmtWhen(ss[ss.length-1].savedAt)}）は破棄されます（中断は${SMAX}つまで）。`});})());
  s.append(...[accountPanel(),resumePanel(),homeBanner(),pM,pE,p1,p2,pT,pF,p3,p4,bar].filter(Boolean));return s;}
function resumePanel(){
  const list=loadSessions();if(!list.length)return null;
  const p=h("div",{class:"panel resume"},h("span",{class:"msg"},h("b",{text:`中断中の出題（${list.length}／${SMAX}）`})));
  list.forEach((ss,k)=>{
    const okN=ss.results.filter(r=>r.ok).length;
    const nm=ss.name||(ss.mode==="past"?(ss.exam?`過去問／${shortExam(ss.exam)}を通して`:"過去問"):"一問一答");
    const row=h("div",{class:"rsm"},h("b",{class:"rsm-n",text:nm}),h("span",{class:"num rsm-t",text:`${fmtWhen(ss.savedAt)} に中断・${ss.i+1}／${ss.list.length}問目から（正解 ${okN} / ${ss.results.length}問${ss.passed.length?`・パス ${ss.passed.length}問`:""}）`}));
    if(pendingDiscard===ss.sid)row.append(h("div",{class:"row"},h("span",{style:"font-size:.85rem",text:"この中断を破棄しますか？"}),
      h("button",{class:"btn small danger",text:"破棄する",onclick:()=>{clearSession(ss.sid);pendingDiscard=null;toast("中断中の出題を破棄しました");render();}}),
      h("button",{class:"btn small",text:"やめる",onclick:()=>{pendingDiscard=null;render();}})));
    else row.append(h("div",{class:"row"},h("button",{class:k===0?"btn primary small":"btn small",text:"続きから出題する",onclick:()=>{quiz=ss;restoreF(ss.f);saveSession();render();window.scrollTo(0,0);}}),
      h("button",{class:"btn small",text:"破棄する",onclick:()=>{pendingDiscard=ss.sid;render();}})));
    p.append(row);});
  p.append(h("p",{class:"hint",style:"width:100%;margin:0",text:"続きから出題すると、出題設定（絞り込み条件）もその出題を始めたときの条件に戻ります。"}));
  return p;}
const PREV_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="2.6" height="14" rx=".6"/><path d="M19 5.6v12.8a.8.8 0 0 1-1.2.7L8.6 12.7a.8.8 0 0 1 0-1.4l9.2-6.4a.8.8 0 0 1 1.2.7z"/></svg>';
const PAUSE_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
function iconBtn(svg,label,attrs){const b=h("button",attrs);b.innerHTML=svg;b.append(h("span",{text:label}));return b;}
const FLAG_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
function flagKey(){const g=document.querySelector(".panel .flaggrp");if(!g)return;const id=g.dataset.id;Hist.setLevel(id,(Hist.level(id)+3)%4);render();}   // F キー: 1つ減らす（0 の次は 3）
function flagBtn(id){   // フラグ3つ＝理解度 0〜3。n個目を押すと n、今と同じ位置を押すと n−1
  const lv=Hist.level(id);
  return h("span",{class:"flaggrp","data-id":id,role:"group","aria-label":`フラグ（理解度 ${lv}）`},[1,2,3].map(n=>{
    const b=h("button",{class:"flagbtn icon","aria-pressed":String(n<=lv),"aria-label":`フラグ ${n}`,title:`フラグ ${lv}（押すと ${n===lv?n-1:n}）`,onclick:()=>{Hist.setLevel(id,n===lv?n-1:n);render();}});
    b.innerHTML=FLAG_SVG;return b;}));}
