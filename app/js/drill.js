/* FP1級 過去問ドリル：出題設定の状態・中断データ・ルーティング・出題設定の画面・フラグのボタン */
"use strict";
/* ---------- 状態 ---------- */
/* 出題設定の絞り込み条件（端末に保存） */
const F=Object.assign({mode:"limb",exams:[],lv:[],pick:"random",type:"",subs:[],count:"20",ocount:"1"},lsGet("fp1.filter2",{}));
delete F.flag;delete F.rate;delete F.last;   // 廃止した絞り込み（旧フラグ・正答率・前回。2026-12-15）が保存されていれば消す
if(!Array.isArray(F.lv))F.lv=[];
/* 出題順 F.pick＝"random"｜"weak"（苦手問題を優先）｜"seq"（試験回・問題番号順）。
   2026-12-23 より前は番号順が F.order="seq"（過去問だけ、苦手優先でないときに有効）だったので F.pick に移す */
function migrateOrder(f){
  if(f.order==="seq"&&f.mode==="past"&&f.pick!=="weak")f.pick="seq";
  delete f.order;
  if(!["weak","seq"].includes(f.pick))f.pick="random";
  return f;}
migrateOrder(F);
const saveF=()=>lsSet("fp1.filter2",F);
let quiz=null;                      // 出題中の状態（null＝出題設定の画面）
let openCats=lsGet("fp1.open",{});  // 科目の開閉
const pendingConfirm=new Set();     // 成績タブで確認中の操作（"inc"＝フラグ+1、"reset"＝リセット、"reset2"＝リセットの2回目の確認）
let pendingDiscard=null;            // 破棄の確認中の中断データの sid
let origOpen=null;                  // 一問一答で元の過去問を開いている肢の id（保存しない）

/* ---------- 中断データ ----------
   出題状態はこの端末のブラウザにだけ保存し、「続きから出題する」に使う。
   中断中の出題は端末内に最大3つ（2026-12-16）。fp1.sessions＝[{sid,name,f,mode,exam,list,i,picked,results,passed,savedAt},…]。
   4つ目を始めると、いちばん古く保存されたものを破棄する。旧形式の fp1.session（1つだけ）は初回に移す */
const SKEY="fp1.sessions",SMAX=3;
const bySaved=(x,y)=>(y.savedAt||0)-(x.savedAt||0);   // 新しい順
function rawSessions(){
  let a=lsGet(SKEY,null);
  if(!Array.isArray(a)){
    a=[];
    const old=lsGet("fp1.session",null);
    if(old&&typeof old==="object")a.push({...old,sid:"s"+(old.savedAt||Date.now())});
    lsSet(SKEY,a);
    try{localStorage.removeItem("fp1.session");}catch{}}
  return a.filter(x=>x&&typeof x==="object"&&x.sid);}
function saveSession(){
  if(!quiz||quiz.done)return;
  if(!quiz.sid)quiz.sid="s"+Date.now()+Math.random().toString(36).slice(2,6);
  const rec={sid:quiz.sid,name:quiz.name||"",f:quiz.f||null,mode:quiz.mode||"limb",exam:quiz.exam||null,
    list:quiz.list,i:quiz.i,picked:quiz.picked,draft:quiz.draft||null,results:quiz.results,passed:quiz.passed||[],savedAt:Date.now()};
  lsSet(SKEY,[rec,...rawSessions().filter(x=>x.sid!==quiz.sid)].sort(bySaved).slice(0,SMAX));}
function clearSession(sid){if(sid)lsSet(SKEY,rawSessions().filter(x=>x.sid!==sid));}
function normSession(s){   // 保存された中断データを確かめて、再開できる形にする（再開できなければ null）
  if(!s||!Array.isArray(s.list)||!Array.isArray(s.results)||typeof s.i!=="number")return null;
  let i=s.i;
  if(s.picked!=null)i++;           // 解答直後に閉じた場合は次の肢から
  if(i>=s.list.length||!s.list.slice(i).some(id=>hasItem(id)))return null;
  return{sid:s.sid,name:typeof s.name==="string"?s.name:"",f:s.f&&typeof s.f==="object"?s.f:null,
    mode:MODES[s.mode]?s.mode:"limb",draft:s.draft&&s.draft.id===s.list[i]&&Array.isArray(s.draft.v)?s.draft:null,exam:typeof s.exam==="string"?s.exam:null,list:s.list,i,picked:null,
    results:s.results.filter(r=>r&&hasItem(r.id)),passed:(Array.isArray(s.passed)?s.passed:[]).filter(id=>hasItem(id)),savedAt:s.savedAt};}
function loadSessions(){return rawSessions().map(normSession).filter(Boolean).sort(bySaved);}
const fmtWhen=t=>{try{const d=new Date(t);return`${d.getMonth()+1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;}catch{return"";}};

/* 中断データの名前（2026-12-16）。出題設定の絞り込み条件から自動で付ける。科目はアルファベットつき（2026-12-24）。例「一問一答／26年度1回／C 金融／計算／苦手優先」 */
const CSHORT={A:"ライフ",B:"リスク",C:"金融",D:"タックス",E:"不動産",F:"相続"};
const shortExam=k=>`${k.slice(2,4)}年度${+k.slice(4,6)}回`;   // 得点の記録名（応用編は "202602o"）でもよい
function filterName(){
  const parts=[{past:"過去問",oyo:"応用編"}[F.mode]||"一問一答"];
  if(F.exams.length===1)parts.push(shortExam(F.exams[0]));
  else if(F.exams.length>1)parts.push(`${F.exams.length}回分`);
  if(F.subs.length){
    const cats=[...new Set(F.subs.map(x=>x[0]))];
    const whole=cc=>{const c=CATS.find(x=>x.code===cc);return c&&c.subs.every(([sc])=>F.subs.includes(sc));};   // 科目の全分類を選んでいるか
    const short=cc=>CSHORT[cc]?`${cc} ${CSHORT[cc]}`:cc;
    if(F.subs.length===1)parts.push(SUBNAME[F.subs[0]]?`${cats[0]} ${SUBNAME[F.subs[0]]}`:F.subs[0]);
    else if(cats.length===1)parts.push(whole(cats[0])?short(cats[0]):`${short(cats[0])}の${F.subs.length}分類`);
    else if(!cats.every(whole))parts.push(`${F.subs.length}分類`);
    else parts.push(cats.length===CATS.length?"全科目":cats.sort().map(short).join("・"));}   // 全科目の全分類なら「全科目」（2026-12-22）
  if(!F.exams.length&&!F.subs.length)parts.push("全範囲");
  if(F.type)parts.push(F.type==="calc"?"計算":"計算以外");
  if(F.lv.length)parts.push("フラグ"+[...F.lv].sort().join("・"));
  if(F.pick==="weak")parts.push("苦手優先");
  return parts.join("／");}
// 中断データ・出題中の画面に出す名前（名前の無い古い中断データはモードから）
const sessionName=ss=>ss.name||(ss.mode==="oyo"?"応用編":ss.mode==="past"?(ss.exam?`過去問／${shortExam(ss.exam)}を通して`:"過去問"):"一問一答");
// 出題を始めたときの絞り込み条件（2026-12-18）。中断データに一緒に保存し、続きから再開するとこの条件を出題設定に戻す
const FKEYS=["mode","exams","subs","type","lv","pick","count","ocount"];
const clone=x=>JSON.parse(JSON.stringify(x));
const snapF=()=>clone(Object.fromEntries(FKEYS.map(k=>[k,F[k]])));
function restoreF(f){
  if(!f||typeof f!=="object")return;
  f=migrateOrder({...f});
  for(const k of FKEYS)if(f[k]!==undefined)F[k]=clone(f[k]);
  for(const k of["exams","subs","lv"])if(!Array.isArray(F[k]))F[k]=[];
  saveF();}
function startQuiz(ids,mode,name,f){
  Hist.flush();
  quiz={mode:mode||"limb",exam:fullExamOf(ids,mode),name:name||"",f:f||snapF(),list:ids,i:0,picked:null,results:[],passed:[]};
  pendingDiscard=null;saveSession();render();window.scrollTo(0,0);}

/* ---------- ルーティング（URL の # で画面を切り替える） ---------- */
const VIEWS=["drill","stats","about"];
function current(){const v=location.hash.slice(1);return VIEWS.includes(v)?v:"drill";}
window.addEventListener("hashchange",render);
function render(){
  const v=current();
  for(const a of document.querySelectorAll("#tabs a")){
    if(a.dataset.v===v)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
  if(dataState==="ok")Hist.snapFlags();   // 今日のフラグ総数を記録（変わったときだけ）
  const main=document.getElementById("main");main.replaceChildren();
  if(dataState==="loading"||!Hist.loaded){main.append(h("p",{class:"hint",text:"読み込んでいます…"}));return;}
  if(v==="drill"&&quiz){main.append(viewQuiz());return;}
  main.append({drill:viewDrill,stats:viewStats,about:viewAbout}[v]());}
function emptyState(){
  const err=dataState==="error";
  return h("div",{class:"panel"},h("div",{class:"empty"},
    h("div",{class:"sheetart"},h("i"),h("i"),h("i"),h("i")),
    h("h2",{text:err?"問題データを読み込めませんでした":"問題データを準備中です"}),
    h("p",{class:"hint",text:err?"ページを開き直してください。直らない場合は Claude に知らせてください。":"過去問PDFから一肢一答の問題を作成中です。収録が済むと、ここから出題できるようになります。"})));}

/* ---------- 出題設定 ---------- */
if(!MODES[F.mode])F.mode="limb";
const isPast=()=>F.mode==="past",isOyo=()=>F.mode==="oyo";
const pool=()=>MODES[F.mode].list();      // 出題の対象（一問一答＝肢、過去問＝問題、応用編＝問。応用編は設例ごとに3問まとめて出す）
const unit=()=>MODES[F.mode].U;
function filtered(){
  const ex=new Set(F.exams),sb=new Set(F.subs);
  return pool().filter(it=>{
    if(ex.size&&!ex.has(examKey(it)))return false;
    if(sb.size&&!sb.has(it.sub))return false;
    if(F.lv.length&&!F.lv.includes(String(Hist.level(it.id))))return false;
    if(F.type&&!!it.calc!==(F.type==="calc"))return false;
    return true;});}
/* 部品：単一選択（F[key] を切り替える）、複数選択のチップ（配列 F[key] に出し入れ）、見出しと右側の表示 */
const radio=(key,opts)=>h("div",{class:"radio"},opts.map(([v,l])=>
  h("button",{"aria-pressed":String(F[key]===v),text:l,onclick:()=>{F[key]=v;saveF();render();}})));
const toggleIn=(arr,v)=>arr.includes(v)?arr.filter(x=>x!==v):[...arr,v];
const chip=(key,v,label,cnt)=>h("button",{class:"chip","aria-pressed":String(F[key].includes(v)),onclick:()=>{F[key]=toggleIn(F[key],v);saveF();render();}},
  label,h("span",{class:"cnt num",text:cnt}));
const panelHead=(title,sel,...extra)=>h("div",{class:"panel-head"},h("h2",{text:title}),h("span",{class:"sel num",text:sel}),...extra);
const hint=text=>h("p",{class:"hint",text});

function viewDrill(){
  const s=h("section",{class:"view"});
  if(!ITEMS.length){s.append(emptyState());return s;}
  const P=pool(),U=unit();
  const exams=[...new Set(P.map(examKey))].sort().reverse();
  s.append(...[accountPanel(),resumePanel(),homeBanner(),
    modePanel(),isPast()||(isOyo()&&P.length)?fullExamPanel(P,exams):null,examPanel(P,exams),catPanel(P,U),typePanel(P,U),flagPanel(P,U),orderPanel(U),countPanel(U),
    startBar(P,U)].filter(Boolean));
  return s;}
function modePanel(){
  return h("div",{class:"panel"},panelHead("出題モード",`一問一答 ${ITEMS.length}肢・基礎編 ${PITEMS.length}問・応用編 ${OITEMS.length}問`),
    radio("mode",[["limb","一問一答（肢ごとに○×）"],["past","過去問（基礎編・4択）"],["oyo","過去問（応用編・記述）"]]),
    hint(isOyo()
      ?"設例を読み、続けて3問に答えます。空欄や計算の答えを入力すると、欄ごとに自動で○×を付けます（全角・半角やカンマの違いは問いません）。書き方の違いで×になったときは、自分で○に直せます。すべての欄が合うと、その問は正解です。"
      :isPast()
      ?"試験と同じ4択で出題します。答えると正解と各肢の解説が表示されます。法改正で正解が変わった2問（2024年9月 問10・問30）は出題しません。履歴とフラグは一問一答とは別に記録します。"
      :"選択肢を1つずつ、適切（○）か不適切（×）かで答えます。"));}
function fullExamPanel(P,exams){   // 過去問モードだけ：1回分を通して解く
  const row=k=>{
    const sc=Hist.scores[scoreKey(k,F.mode)]||[],last=sc[sc.length-1];
    const info=last?`前回 ${fmtScore(last)}・${fmtDate(last.t)}${sc.length>1?`（${sc.length}回）`:""}`:`未実施（${P.filter(it=>examKey(it)===k).length}問）`;
    return h("div",{class:"qitem",style:"align-items:center"},
      h("div",{style:"min-width:0"},h("div",{text:examLabel(k)}),h("div",{class:"hint num",text:info})),
      h("button",{class:"btn small primary",text:"解く",onclick:()=>startQuiz(examQuestions(k,F.mode).map(x=>x.id),F.mode,`${isOyo()?"応用編":"過去問"}／${shortExam(k)}を通して`)}));};
  return h("div",{class:"panel"},h("h2",{text:"1回分を通して解く（得点を記録）"}),
    hint(isOyo()?"試験回の全15問を問51から順に出題します。最後まで解くと、正解した問と欄の数を記録し、試験回ごとに直近8回分を残します。":"試験回の全問を問1から順に出題します。最後まで解くと得点（正解数と1問2点の換算点）を記録し、試験回ごとに直近8回分を残します。"),
    h("div",{class:"qlist"},exams.map(row)));}
function examPanel(P,exams){   // 試験年度と回
  return h("div",{class:"panel"},
    h("div",{class:"panel-head"},h("h2",{text:"試験年度と回"}),h("span",{class:"sel",text:F.exams.length?`${F.exams.length}回分を選択中`:"すべての回"})),
    h("div",{class:"chips"},exams.map(k=>chip("exams",k,examLabel(k),P.filter(it=>examKey(it)===k).length))),
    hint("何も選ばなければ、すべての回が対象です。"));}
function catPanel(P,U){   // 科目と分類（科目ごとの折りたたみ。丸い科目記号で一括選択・解除）
  const tree=h("div",{class:"tree"});
  for(const c of CATS){
    const codes=c.subs.map(x=>x[0]),nOn=codes.filter(x=>F.subs.includes(x)).length,all=nOn===codes.length;
    const total=P.filter(it=>it.cat===c.code).length;
    const body=h("div",{class:"cat-body",hidden:!openCats[c.code]},c.subs.map(([sc,sn])=>chip("subs",sc,sn,P.filter(it=>it.sub===sc).length)));
    tree.append(h("div",{class:"cat"},h("div",{class:"cat-head"},
      h("button",{class:"code"+(all?" on":""),style:"cursor:pointer;background-clip:padding-box","aria-label":`${c.name}の分類をすべて${all?"解除":"選択"}`,title:"科目ごと選択／解除",text:c.code,onclick:()=>{
        F.subs=all?F.subs.filter(x=>!codes.includes(x)):[...new Set([...F.subs,...codes])];saveF();render();}}),
      h("span",{class:"nm",text:c.name}),
      h("span",{class:"cnt num",text:(nOn?`${nOn}/${codes.length}分類・`:"")+total+U}),
      h("button",{class:"toggle","aria-expanded":String(!!openCats[c.code]),text:openCats[c.code]?"閉じる":"分類を開く",onclick:()=>{
        openCats[c.code]=!openCats[c.code];lsSet("fp1.open",openCats);render();}})),body));}
  return h("div",{class:"panel"},
    h("div",{class:"panel-head"},h("h2",{text:"科目と分類"}),h("span",{class:"sel",text:F.subs.length?`${F.subs.length}分類を選択中`:"すべての分類"}),
      F.subs.length?h("button",{class:"btn small",text:"選択を解除",onclick:()=>{F.subs=[];saveF();render();}}):null),
    tree,hint("丸い記号を押すと、その科目の分類をまとめて選択・解除できます。"));}
function typePanel(P,U){   // 問題の種類（計算問題）
  const nCalc=P.filter(it=>it.calc).length;
  return h("div",{class:"panel"},panelHead("問題の種類",`計算問題 ${nCalc}${U}・計算問題以外 ${P.length-nCalc}${U}`),radio("type",TYPE_OPTS),
    hint(U==="問"?"計算問題は、金額・利回りなどを計算して答える問題です。":"計算問題は、金額・利回りなどの計算結果が正しいかを答える肢です。"));}
function flagPanel(P,U){   // フラグ（理解度）0〜3 の複数選択
  const nLv=[0,0,0,0];for(const it of P)nLv[Hist.level(it.id)]++;
  return h("div",{class:"panel"},
    h("div",{class:"panel-head"},h("h2",{text:"フラグ（理解度）"}),h("span",{class:"sel",text:F.lv.length?`フラグ ${[...F.lv].sort().join("・")} を選択中`:"すべて"})),
    h("div",{class:"chips"},[0,1,2,3].map(n=>chip("lv",String(n),"フラグ "+n,nLv[n]))),
    hint(`出題中の画面の3つのフラグで、${U}ごとの理解度を0〜3で記録できます（n個目を押すとn、塗られている一番右を押すと1つ減ります）。何も選ばなければすべてが対象です。`));}
function orderPanel(U){   // 出題順（2026-12-23 に「苦手問題」と過去問の「出題順」を1つにまとめた）
  const nWeak=filtered().filter(it=>weakness(it.id)>=0.6).length;
  return h("div",{class:"panel"},panelHead("出題順",`苦手度60以上 ${nWeak}${U}`),
    radio("pick",[["random","ランダム"],["weak","苦手問題を優先"],["seq","試験回・問題番号順"]]),
    hint(F.pick==="weak"?`絞り込んだ${U}の中から、苦手度の高い${U}ほど選ばれやすくなります（高い順にそのまま出すのではなく、低い${U}もときどき混ざります）。苦手度（0〜100）は、直近8回の正答率（新しい解答ほど重く数えます）とフラグの数から計算します。まだ解いていない${U}は、正答率を50%とみなします。最後に正解した${U}は、正解した直後は選ばれやすさを10分の1に下げ、${REST_DAYS}日かけて元に戻します。`
      :F.pick==="seq"?`古い試験回から順に、問1から出題します。出題数を絞ると、条件に合う${U}の先頭からその数だけ出題します。`
      :`絞り込んだ${U}の中から、ランダムに出題します。`));}
function countPanel(U){   // 出題数
  return h("div",{class:"panel"},h("h2",{text:"出題数"}),
    isOyo()?radio("ocount",[["1","1題"],["2","2題"],["3","3題"],["5","5題"],["all","全部"]]):radio("count",[["10","10"+U],["20","20"+U],["50","50"+U],["100","100"+U],["all","全部"]]),
    isOyo()?hint("1題は、設例1つと、それに付いた3問です。上の条件に合う問を1つでも含む設例から、3問まとめて出題します。"):null);}
function pickQuestions(list,n){   // 出題する n 件を選んで並べる
  if(isOyo())return pickSets(list,n);
  if(F.pick==="weak")return weakPick(list,n);
  if(F.pick==="seq")return list.slice().sort((a,b)=>a.id.localeCompare(b.id,"en",{numeric:true})).slice(0,n);   // id＝年度回-問-肢
  return shuffle(list).slice(0,n);}
function startBar(P,U){   // 画面下に固定の開始ボタン
  const O=isOyo(),list=filtered(),max=O?setsOf(list).length:list.length,cnt=O?F.ocount:F.count,n=cnt==="all"?max:Math.min(max,+cnt);
  const ss=loadSessions();
  return h("div",{class:"start-bar"},
    h("button",{class:"btn primary",disabled:!n,text:n?(O?`${n}題（${n*3}問）を解く`:`${n}${U}を解く`):`条件に合う${U}がありません`,onclick:()=>startQuiz(pickQuestions(list,n).map(x=>x.id),F.mode,filterName())}),
    h("span",{class:"avail",text:O?`条件に合う設例 ${max} / ${setsOf(P).length}題`:`条件に合う${U} ${list.length} / ${P.length}`}),
    ss.length>=SMAX?h("span",{class:"hint",style:"width:100%",text:`新しく解き始めると、いちばん古い中断（${fmtWhen(ss[ss.length-1].savedAt)}）は破棄されます（中断は${SMAX}つまで）。`}):null);}
function resumePanel(){   // 中断中の出題（新しい順。先頭の「続きから」だけ強調）
  const list=loadSessions();if(!list.length)return null;
  const p=h("div",{class:"panel resume"},h("span",{class:"msg"},h("b",{text:`中断中の出題（${list.length}／${SMAX}）`})));
  list.forEach((ss,k)=>{
    const okN=ss.results.filter(r=>r.ok).length;
    const nm=sessionName(ss);
    const info=`${fmtWhen(ss.savedAt)} に中断・${ss.i+1}／${ss.list.length}問目から（正解 ${okN} / ${ss.results.length}問${ss.passed.length?`・パス ${ss.passed.length}問`:""}）`;
    const row=h("div",{class:"rsm"},h("b",{class:"rsm-n",text:nm}),h("span",{class:"num rsm-t",text:info}));
    if(pendingDiscard===ss.sid)row.append(h("div",{class:"row"},h("span",{style:"font-size:.85rem",text:"この中断を破棄しますか？"}),
      h("button",{class:"btn small danger",text:"破棄する",onclick:()=>{clearSession(ss.sid);pendingDiscard=null;toast("中断中の出題を破棄しました");render();}}),
      h("button",{class:"btn small",text:"やめる",onclick:()=>{pendingDiscard=null;render();}})));
    else row.append(h("div",{class:"row"},
      h("button",{class:k===0?"btn primary small":"btn small",text:"続きから出題する",onclick:()=>{quiz=ss;restoreF(ss.f);saveSession();render();window.scrollTo(0,0);}}),
      h("button",{class:"btn small",text:"破棄する",onclick:()=>{pendingDiscard=ss.sid;render();}})));
    p.append(row);});
  p.append(h("p",{class:"hint",style:"width:100%;margin:0",text:"続きから出題すると、出題設定（絞り込み条件）もその出題を始めたときの条件に戻ります。"}));
  return p;}

/* ---------- アイコンとフラグのボタン ---------- */
const PREV_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="2.6" height="14" rx=".6"/><path d="M19 5.6v12.8a.8.8 0 0 1-1.2.7L8.6 12.7a.8.8 0 0 1 0-1.4l9.2-6.4a.8.8 0 0 1 1.2.7z"/></svg>';
const NEXT_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="matrix(-1 0 0 1 24 0)">'+PREV_SVG.replace(/^<svg[^>]*>|<\/svg>$/g,"")+'</g></svg>';   // 「前の問題」の左右反転
const PAUSE_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const FLAG_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
function iconBtn(svg,label,attrs){const b=h("button",attrs);b.innerHTML=svg;b.append(h("span",{text:label}));return b;}
function flagKey(step=0){   // F キー: 1つ減らす（0 の次は 3）。矢印キー: step（±1）だけ増減し、0 と 3 で止まる
  const g=document.querySelector(".panel .flaggrp");if(!g)return;
  const id=g.dataset.id,lv=Hist.level(id),to=step?Math.min(3,Math.max(0,lv+step)):(lv+3)%4;
  if(to!==lv){Hist.setLevel(id,to);render();}}
const ARROW_STEP={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1};
function flagBtn(id){   // フラグ3つ＝理解度 0〜3。n個目を押すと n、今と同じ位置を押すと n−1
  const lv=Hist.level(id);
  return h("span",{class:"flaggrp","data-id":id,role:"group","aria-label":`フラグ（理解度 ${lv}）`},[1,2,3].map(n=>{
    const b=h("button",{class:"flagbtn icon","aria-pressed":String(n<=lv),"aria-label":`フラグ ${n}`,title:`フラグ ${lv}（押すと ${n===lv?n-1:n}）`,
      onclick:()=>{Hist.setLevel(id,n===lv?n-1:n);render();}});
    b.innerHTML=FLAG_SVG;return b;}));}
