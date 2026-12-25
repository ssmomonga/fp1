/* FP1級 過去問ドリル：出題中の画面（一問一答・過去問・元の過去問・読み返し）と結果 */
"use strict";
/* 解説の **語句** を太字にする（HTMLとしては解釈せず、文字列のまま組み立てる） */
function rich(str){
  return String(str).split(/\*\*(.+?)\*\*/s)   // 奇数番目が ** で囲まれた語句
    .map((t,i)=>!t?null:i%2?h("strong",{text:t}):document.createTextNode(t)).filter(Boolean);}

/* ---------- 画面の部品 ---------- */
const LABEL_ABC="abcdefgh";
function histDots(arr){  // 解いた回だけを古い順に。○＝正解、●＝誤答
  const d=h("div",{class:"hist",role:"img","aria-label":"直近の解答履歴（古い順）："+arr.map(x=>x[0]?"正解":"誤答").join("、")});
  for(const x of arr)d.append(h("i",{class:x[0]?"o":"x",title:x[0]?"正解":"誤答"}));
  return d;}
const figBox=src=>h("div",{class:"figwrap"},h("img",{src,alt:"問題の図（原本から転載）",loading:"lazy"}));
const curTag=()=>h("span",{class:"curtag",text:"この肢"});
/* (a)(b)(c) の記述。markIdx の記述に「この肢」 */
const itemList=(items,markIdx=-1)=>h("ul",{class:"pitems"},items.map((t,i)=>
  h("li",null,h("b",{text:`(${LABEL_ABC[i]})`}),h("span",{text:t}),i===markIdx?curTag():null)));
/* 過去問の選択肢1〜4。reveal なら正解を緑、選んだ誤答を赤。onPick が無ければ押せない */
function choiceList(q,{picked=null,reveal=false,onPick=null,markIdx=-1}={}){
  return h("ol",{class:"pch"},q.choices.map((c,i)=>{
    const k=i+1,cls=!reveal?"":k===q.answer?"correct":k===picked?"wrong":"";
    return h("li",null,h("button",{class:cls,disabled:!onPick,onclick:onPick&&(()=>onPick(k))},
      h("span",{class:"bub",text:k}),h("span",{class:"txt",text:c}),i===markIdx?curTag():null));}));}
const passRow=()=>h("div",{class:"row",style:"justify-content:center"},
  h("button",{class:"btn small qhb",text:"パス",title:"答えずに次へ（履歴に残りません）",onclick:passLimb}));
const verdictBox=(ok,text)=>h("div",{class:"verdict "+(ok?"ok":"ng"),text:(ok?"正解":"不正解")+"　"+text});
function histRow(id,label){
  const st=statOf(id);
  return h("div",{class:"row"},h("span",{class:"label",text:label}),histDots(st.arr),h("span",{class:"hint num",text:`${st.ok}/${st.n}`}));}
const nextRow=(text,key)=>h("div",{class:"row nextrow"},h("button",{class:"btn primary",text,onclick:next}),h("span",{class:"kbd",text:key||"Enter で次へ"}));
const unitName=()=>quiz.mode==="limb"?"肢":"問題";

/* ---------- 出題中 ---------- */
function viewQuiz(){
  const s=h("section",{class:"view"});
  if(quiz.done)return viewResult(s);
  const RV=quiz.rv!=null&&quiz.rv<quiz.i,idx=RV?quiz.rv:quiz.i;   // RV: 前の問題を読み返し中（解答は変えられない）
  if(!RV)quiz.rv=null;
  const it=getItem(quiz.list[idx]);
  if(!it){if(RV){quiz.rv=null;return viewQuiz();}next();return h("div");}
  const PAST=quiz.mode==="past",OYO=quiz.mode==="oyo";
  const picked=RV?pickedAt(idx,it):quiz.picked;
  s.append(h("p",{class:"qname",text:sessionName(quiz)}),scoreBar(),quizHead(idx,RV));
  if(RV)s.append(h("div",{class:"rvnote"},h("b",{text:"前の問題を表示中"}),h("span",{text:"　解答は変更できません。読み終えたら「今の問題に戻る」を押してください。"})));
  const p=h("div",{class:"panel"});
  p.append(cardHead(it,PAST||OYO));
  if(!PAST&&!OYO&&origOpen===it.id)origPanel(p,it,picked!=null);
  if(OYO)oyoQuestion(p,it,picked,RV,idx);else if(PAST)pastQuestion(p,it,picked,RV);else limbQuestion(p,it,picked,RV);
  answerSection(p,it,picked,RV,idx);
  s.append(p);
  return s;}
function scoreBar(){   // 正解数・正答率・残り
  const done=quiz.results.length,okN=quiz.results.filter(x=>x.ok).length,nPass=(quiz.passed||[]).length;
  return h("div",{class:"score"},
    h("div",null,h("span",{class:"label",text:"正解"}),
      h("span",{class:"val"},h("b",{class:"num",text:`${okN}`}),h("span",{class:"num",text:` / ${done}問`}))),
    h("div",null,h("span",{class:"label",text:"正答率"}),
      h("b",{class:"num",text:done?`${(okN/done*100).toFixed(1)}%`:"–"})),
    h("div",null,h("span",{class:"label",text:"残り"}),
      h("span",{class:"val"},h("b",{class:"num",text:`${quiz.list.length-done-nPass}`}),h("span",{class:"num",text:"問"}),
        nPass?h("span",{class:"hint num",text:`（パス ${nPass}）`}):null)));}
function quizHead(idx,RV){   // 進捗バーと「前の問題」（読み返し中は同じ場所に「次の問題」）「中断」
  return h("div",{class:"q-head"},
    h("span",{class:"num",text:`${idx+1} / ${quiz.list.length}`}),
    h("div",{class:"progress"},h("i",{style:`width:${quiz.i/quiz.list.length*100}%`})),
    RV?iconBtn(NEXT_SVG,"次の問題",{class:"btn small qhb",title:"次の問題へ進む（最後は今の問題に戻る）",onclick:()=>review(idx+1)})
      :quiz.i>0?iconBtn(PREV_SVG,"前の問題",{class:"btn small qhb",title:"前の問題と解説を読み返す",onclick:()=>review(quiz.i-1)}):null,
    iconBtn(PAUSE_SVG,"中断",{class:"btn small qhb",title:"中断する（続きから再開できます）",onclick:pauseQuiz}));}
function pauseQuiz(){
  Hist.flush();saveSession();
  if(quiz.results.length||(quiz.passed||[]).length){quiz.done=true;quiz.paused=true;}
  else quiz=null;
  render();}
function cardHead(it,PAST){   // 科目・分類・問題番号（一問一答では元の過去問を開くボタン）・フラグ
  const hasOrig=!PAST&&PBYID.has(it.id.replace(/-\d+$/,""));
  const open=origOpen===it.id;
  const qid=hasOrig
    ?h("button",{class:"qid qidbtn","aria-expanded":String(open),title:"元の過去問（4択）を表示する",onclick:()=>{origOpen=open?null:it.id;render();}},
      h("span",{text:it.id}),h("span",{class:"car",text:open?"▲":"▼"}))
    :h("span",{class:"qid",text:it.id});
  return h("div",{class:"row"},h("span",{class:"tag",text:`${it.cat} ${CATNAME[it.cat]||""}`}),h("span",{class:"hint",text:SUBNAME[it.sub]||""}),
    h("span",{class:"qmeta"},qid,flagBtn(it.id)));}
function limbQuestion(p,it,picked,RV){   // 一問一答：設問・図・肢の文・○×
  if(it.stem)p.append(h("p",{class:"stem",text:it.stem}));
  if(it.fig)p.append(figBox(it.fig));
  p.append(h("p",{class:"stmt",text:it.stmt}));
  p.append(h("div",{class:"ox"},[[true,"○","適切・正しい"],[false,"×","不適切・誤り"]].map(([v,mk,lb])=>{
    const cls=picked==null?"":v===it.answer?"correct":v===picked?"wrong":"";
    return h("button",{class:cls,disabled:picked!=null||RV,"aria-label":`${mk}（${lb}）`,onclick:()=>submitAnswer(v)},h("b",{text:mk}));})));}
function pastQuestion(p,it,picked,RV){   // 過去問：問題文・図・(a)(b)(c)・選択肢
  p.append(h("p",{class:"stmt",style:"font-size:.98rem",text:it.stem}));
  if(it.fig)p.append(figBox(it.fig));
  if(it.items&&it.items.length)p.append(itemList(it.items));
  p.append(choiceList(it,{picked,reveal:picked!=null,onPick:picked!=null||RV?null:submitAnswer}));}
/* 解答の前後（パス・判定・解説・履歴・次へ）。一問一答と過去問で共通 */
function answerSection(p,it,picked,RV,idx){
  const PAST=quiz.mode==="past",OYO=quiz.mode==="oyo",U=unitName();
  if(RV&&picked==null){   // 読み返しでパスした問題
    p.append(h("p",{class:"hint",text:`この${U}はパスしました（解説は表示しません）。`}));reviewNav(p,idx);return;}
  if(picked==null){
    p.append(passRow(),OYO?null:h("span",{class:"kbd",text:PAST
      ?"キーボード: 1〜4 で選択、P でパス、F でフラグを1つ減らす、矢印の ↑→ でフラグ＋1・↓← で−1"
      :"キーボード: O または 1 で○、X または 0 で×、P でパス、F でフラグを1つ減らす、矢印の ↑→ でフラグ＋1・↓← で−1"}));
    return;}
  const ok=OYO?picked.every(x=>x.ok):picked===it.answer;
  if(OYO){
    p.append(verdictBox(ok,`${picked.length}か所中 ${picked.filter(x=>x.ok).length}か所正解`));
    if(it.law)p.append(h("div",{class:"lawnote"},h("b",{text:"法改正等の注意　"}),richText(it.law)));
    p.append(h("span",{class:"label",text:"解説"}),h("div",{class:"lexp oexp"},richText(it.expl)),histRow(it.id,"この問題の直近の履歴"));
  }else if(PAST){
    p.append(verdictBox(ok,`正解は ${it.answer}`),histRow(it.id,"この問題の直近の履歴"));
    pastExplanations(p,it);
  }else{
    p.append(verdictBox(ok,`この肢は ${it.answer?"○（適切）":"×（不適切）"}`));
    if(it.law)p.append(h("div",{class:"lawnote"},h("b",{text:"法改正等の注意　"}),...rich(it.law)));
    if(it.expl)p.append(h("p",{class:"explain"},...rich(it.expl)));
    p.append(histRow(it.id,"直近の履歴"));}
  if(RV)reviewNav(p,idx);
  else p.append(nextRow(quiz.i+1<quiz.list.length?`次の${U}へ`:"結果を見る"));}
/* 過去問の解説。計算問題と、空欄に入る語句を選ぶ問題は、正しい答え（空欄ごと）の解説だけを出す（わかりやすさ優先。2026-12-14）。
   適切／不適切を選ぶ形の計算問題（202402-k20 など）は各肢が別々の計算なので肢別のまま（2026-12-22）。それ以外は肢別 */
function pastExplanations(p,it){
  const limbs=it.limbs.map(lid=>BYID.get(lid));
  const blankQ=it.kind==="combo"&&limbs.every(L=>/^空欄/.test(L?.stmt||""));
  const box=(L,head)=>{
    const b=h("div",{class:"lexp"},head);
    if(it.kind==="combo")b.append(h("p",{class:"lst",text:L.stmt}));
    if(L.expl)b.append(h("p",{class:"explain"},...rich(L.expl)));
    return b;};
  if((it.calc&&(it.kind==="calc"||it.kind==="combo"))||blankQ){
    p.append(h("span",{class:"label",text:blankQ?"解説（空欄ごと）":"解説"}));
    for(const L of limbs)if(L&&L.answer)p.append(box(L,null));
    return;}
  p.append(h("span",{class:"label",text:"各肢の解説"}));
  limbs.forEach((L,i)=>{
    if(!L)return;
    const name=it.kind==="cnt"?`(${LABEL_ABC[i]})`:it.kind==="combo"?`記述${i+1}`:`肢${i+1}`;
    p.append(box(L,h("div",{class:"lh"},h("span",{text:name}),h("span",{class:"mk",text:L.answer?"○":"×"}),
      h("span",{class:"hint",text:L.answer?"適切・正しい":"不適切・誤り"}))));});}

/* 一問一答の肢から元の過去問（4択）をカード内に開く。公式の正解は肢を解答した後だけ表示（2026-12-21） */
function origPanel(p,it,answered){
  const q=PBYID.get(it.id.replace(/-\d+$/,""));if(!q)return;
  const li=q.limbs.indexOf(it.id),choiceMark=["pos","neg","calc"].includes(q.kind)&&li>=0;
  const box=h("div",{class:"orig"});
  box.append(h("div",{class:"oh"},h("span",{text:`元の過去問　${examLabel(q.id.slice(0,6))} 問${q.q}`}),
    h("span",{class:"hint",text:answered?`正解は ${q.answer}`:"正解は肢を解答した後に表示します"})));
  box.append(h("p",{class:"ostem",text:q.stem}));
  if(q.fig&&q.fig!==it.fig)box.append(figBox(q.fig));
  if(q.items&&q.items.length)box.append(itemList(q.items,q.kind==="cnt"?li:-1));
  box.append(choiceList(q,{reveal:answered,markIdx:choiceMark?li:-1}));
  if(q.kind==="combo")box.append(h("span",{class:"hint",text:"組合せ問題のため、一問一答の肢は選択肢の記述を1つずつ取り出したものです。"}));
  p.append(box);}

/* ---------- 1回分（ある試験回の過去問を全問。出題しない問題を除く）。得点を記録する ---------- */
function examQuestions(ek,mode="past"){return MODES[mode].list().filter(it=>examKey(it)===ek).sort((a,b)=>a.q-b.q);}
const scoreKey=(ek,mode)=>mode==="oyo"?ek+"o":ek;   // 得点の記録名
function fullExamOf(ids,mode){
  if(mode==="limb"||!MODES[mode]||!ids.length)return null;
  const ek=ids[0].slice(0,6);
  if(!ids.every(id=>id.slice(0,6)===ek))return null;
  const all=examQuestions(ek,mode);
  return all.length===ids.length&&new Set(ids).size===all.length?scoreKey(ek,mode):null;}
const fmtScore=x=>x.bn?`${x.c}/${x.n}問・${x.b}/${x.bn}欄（${pct(x.b,x.bn)}%）`:`${x.c}/${x.n}問（${x.c*2}点）`;
const fmtDate=t=>{try{const d=new Date(t*1000);return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`;}catch{return "";}};

/* ---------- 前の問題の読み返し：解いた（またはパスした）問題を、解答と解説つきで表示する。履歴や中断データは変えない ---------- */
function pickedAt(idx,it){
  const id=quiz.list[idx];let r=null;
  for(const x of quiz.results)if(x.id===id)r=x;
  if(!r)return null;
  if(quiz.mode==="oyo")return r.pick||null;
  if(quiz.mode==="past")return r.pick!=null?r.pick:(r.ok?it.answer:null);
  return r.ok?it.answer:!it.answer;}
function review(idx){quiz.rv=idx>=0&&idx<quiz.i?idx:null;render();window.scrollTo(0,0);}
function reviewNav(p,idx){
  const U=unitName();
  p.append(h("div",{class:"row rvnav"},
    h("button",{class:"btn small",text:`← 前の${U}`,disabled:idx<=0,onclick:()=>review(idx-1)}),
    idx+1<quiz.i?h("button",{class:"btn small",style:"margin-left:auto",text:`次の${U} →`,onclick:()=>review(idx+1)}):null));
  p.append(h("div",{class:"row nextrow"},h("button",{class:"btn primary",text:`今の${U}に戻る`,onclick:()=>review(-1)}),h("span",{class:"kbd",text:"Enter で戻る"})));}

/* ---------- 解答・パス・次へ ---------- */
function submitAnswer(pick){   // 一問一答は true/false、過去問は 1〜4
  if(quiz.picked!=null)return;
  const it=getItem(quiz.list[quiz.i]),ok=pick===it.answer;
  quiz.picked=pick;
  quiz.results.push(quiz.mode==="past"?{id:it.id,ok,pick}:{id:it.id,ok});
  saveSession();Hist.record(it.id,ok);render();}
function passLimb(){   // 答えずに次へ。履歴には記録しない
  if(quiz.picked!=null)return;
  (quiz.passed=quiz.passed||[]).push(quiz.list[quiz.i]);next();}
function next(){
  Hist.flush();quiz.rv=null;quiz.i++;quiz.picked=null;quiz.draft=null;caseOpen=null;
  if(quiz.i<quiz.list.length)saveSession();
  else{
    quiz.done=true;clearSession(quiz.sid);
    if(quiz.exam&&!quiz.score){   // 1回分を解き終えたら得点を記録（パスは不正解として数える）
      const ids=new Set(quiz.list),c=quiz.results.filter(r=>r.ok&&ids.has(r.id)).length;
      quiz.score={c,n:quiz.list.length};
      if(quiz.mode==="oyo"){   // 応用編は合っていた欄の数も残す
        quiz.score.b=quiz.results.reduce((a,r)=>a+(r.pick||[]).filter(x=>x.ok).length,0);
        quiz.score.bn=quiz.list.reduce((a,id)=>a+getItem(id).blanks.length,0);}
      Hist.addScore(quiz.exam,quiz.score);Hist.flush();}}
  render();window.scrollTo(0,0);}
document.addEventListener("keydown",e=>{
  if(!quiz||quiz.done||current()!=="drill")return;
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(/^(INPUT|TEXTAREA)$/.test(e.target.tagName||""))return;   // 応用編の入力中
  const k=e.key.toLowerCase(),step=ARROW_STEP[e.key];
  if(step&&!e.shiftKey){e.preventDefault();if(!e.repeat)flagKey(step);return;}   // 読み返し中も同じ。押しっぱなしは1回だけ
  if(quiz.rv!=null){   // 読み返し中
    if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();review(-1);}
    else if(k==="f")flagKey();
    return;}
  if(k==="f"){flagKey();return;}
  if(quiz.picked!=null){if(e.key==="Enter"){e.preventDefault();next();}return;}
  if(quiz.mode==="oyo")return;
  if(k==="p")passLimb();
  else if(quiz.mode==="past"){if(/^[1-4]$/.test(k))submitAnswer(+k);}
  else if(k==="o"||k==="1")submitAnswer(true);
  else if(k==="x"||k==="0")submitAnswer(false);});

/* ---------- 結果 ---------- */
function viewResult(s){
  const r=quiz.results,okN=r.filter(x=>x.ok).length,nPass=(quiz.passed||[]).length;
  const PAST=quiz.mode==="past",OYO=quiz.mode==="oyo",QU=MODES[quiz.mode].U;
  const p=h("div",{class:"panel"},h("h2",{text:quiz.paused?"中断時点の結果":"結果"}),
    quiz.paused?h("p",{class:"hint",text:"出題は中断中です。出題設定の画面の「続きから出題する」で、残りを解けます（この端末のブラウザに記録しています）。"}):null,
    h("div",{class:"big"},
      h("div",null,h("b",{text:`${okN}/${r.length}`}),h("span",{text:"正解数"})),
      h("div",null,h("b",{text:r.length?pct(okN,r.length)+"%":"–"}),h("span",{text:"正答率"})),
      nPass?h("div",null,h("b",{text:nPass}),h("span",{text:"パス"})):null));
  if(quiz.score)s.append(scorePanel());
  const txt=it=>OYO?`第${it.set.n}問 ${it.set.title}　${it.stem.split("\n")[0].slice(0,60)}…`:PAST?it.stem.split("\n")[0]:it.stmt;
  const pickOf=id=>(r.filter(x=>x.id===id).pop()||{}).pick||[];
  const row=(it,extra)=>h("div",{class:"qitem"},h("div",{class:"t"},h("span",{class:"qid",text:it.id+"　"}),txt(it)),
    h("div",{class:"row",style:"gap:6px"},extra,flagBtn(it.id)));
  const wrong=r.filter(x=>!x.ok).map(x=>getItem(x.id)).filter(Boolean);
  if(wrong.length)p.append(h("span",{class:"label",text:"間違えた"+QU}),
    h("div",{class:"qlist"},wrong.map(it=>row(it,h("span",{class:"hint",text:OYO?`正解 ${blankCount(pickOf(it.id))}`:PAST?`正解 ${it.answer}`:"正解 "+(it.answer?"○":"×")})))));
  const passed=(quiz.passed||[]).map(id=>getItem(id)).filter(Boolean);
  if(passed.length)p.append(h("span",{class:"label",text:"パスした"+QU}),h("div",{class:"qlist"},passed.map(it=>row(it,null))));
  // やり直し。名前は元の名前＋「（パスした肢）」など、絞り込み条件は元のまま
  const redo=(items,label,what)=>items.length&&!quiz.paused?h("button",{class:"btn primary",text:label,onclick:()=>
    startQuiz(OYO?quiz.list.filter(id=>items.some(x=>x.id===id)):shuffle(items.map(x=>x.id)),quiz.mode,quiz.name?quiz.name.replace(/（.*）$/,"")+`（${what}${QU}）`:what+QU,quiz.f)}):null;
  p.append(h("div",{class:"row"},
    redo(passed,`パスした${passed.length}${QU}を解く`,"パスした"),
    redo(wrong,`間違えた${wrong.length}${QU}をもう一度`,"間違えた"),
    h("button",{class:"btn",text:"出題設定に戻る",onclick:()=>{Hist.flush();quiz=null;render();}})));
  s.append(p);
  return s;}
function scorePanel(){   // 1回分を解き終えたときの得点
  const sc=quiz.score,hist=(Hist.scores[quiz.exam]||[]).slice(-SCORE_MAX).reverse();
  if(sc.bn)return h("div",{class:"panel resume",style:"flex-direction:column;align-items:flex-start"},
    h("h2",{text:`${examLabel(quiz.exam)} 応用編の結果`}),
    h("div",{class:"big"},
      h("div",null,h("b",{text:`${sc.b}/${sc.bn}`}),h("span",{text:`正解した欄（${pct(sc.b,sc.bn)}%）`})),
      h("div",null,h("b",{text:`${sc.c}/${sc.n}`}),h("span",{text:"すべての欄が合った問"}))),
    h("p",{class:"hint",text:"この結果を記録しました（この試験回の直近8回分を保存）。応用編の配点は公表されていないため、点数には換算していません。パスした問は、すべての欄を不正解として数えています。"}),
    hist.length>1?h("div",{class:"hint num",text:"直近の欄の正解率（新しい順）: "+hist.map(x=>`${pct(x.b,x.bn)}%`).join("・")}):null);
  return h("div",{class:"panel resume",style:"flex-direction:column;align-items:flex-start"},
    h("h2",{text:`${examLabel(quiz.exam)} の得点`}),
    h("div",{class:"big"},
      h("div",null,h("b",{text:`${sc.c}/${sc.n}`}),h("span",{text:"正解数"})),
      h("div",null,h("b",{text:`${sc.c*2}点`}),h("span",{text:`換算点（1問2点・${sc.n*2}点満点）`}))),
    h("p",{class:"hint",text:"得点を記録しました（この試験回の直近8回分を保存）。配点は公表されていないため、換算点は1問2点とした参考値です。パスした問題は不正解として数えています。"}),
    hist.length>1?h("div",{class:"hint num",text:"直近の得点（新しい順）: "+hist.map(x=>`${x.c*2}点`).join("・")}):null);}
