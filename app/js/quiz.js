/* FP1級 過去問ドリル：出題中の画面（一問一答・過去問・元の過去問・読み返し）と結果 */
"use strict";
/* 解説の **語句** を太字にする（HTMLとしては解釈せず、文字列のまま組み立てる） */
function rich(str){const out=[];const parts=String(str).split(/\*\*(.+?)\*\*/s);
  parts.forEach((t,i)=>{if(!t)return;out.push(i%2?h("strong",{text:t}):document.createTextNode(t));});return out;}
/* ---------- 解答画面 ---------- */
function histDots(arr){  // 解いた回だけを古い順に。○＝正解、●＝誤答
  const d=h("div",{class:"hist",role:"img","aria-label":"直近の解答履歴（古い順）："+arr.map(x=>x[0]?"正解":"誤答").join("、")});
  for(const x of arr)d.append(h("i",{class:x[0]?"o":"x",title:x[0]?"正解":"誤答"}));return d;}
function viewQuiz(){
  const s=h("section",{class:"view"});
  if(quiz.done)return viewResult(s);
  const RV=quiz.rv!=null&&quiz.rv<quiz.i,idx=RV?quiz.rv:quiz.i;   // RV: 前の問題を読み返し中（解答は変えられない）
  if(!RV)quiz.rv=null;
  const it=getItem(quiz.list[idx]);
  if(!it){if(RV){quiz.rv=null;return viewQuiz();}next();return h("div");}
  const PAST=quiz.mode==="past";
  const picked=RV?pickedAt(idx,it):quiz.picked,passedRV=RV&&picked==null;
  const done=quiz.results.length,okN=quiz.results.filter(x=>x.ok).length,nPass=(quiz.passed||[]).length;
  s.append(h("div",{class:"score"},
    h("div",null,h("span",{class:"label",text:"正解"}),h("span",{class:"val"},h("b",{class:"num",text:`${okN}`}),h("span",{class:"num",text:` / ${done}問`}))),
    h("div",null,h("span",{class:"label",text:"正答率"}),h("b",{class:"num",text:done?`${(okN/done*100).toFixed(1)}%`:"–"})),
    h("div",null,h("span",{class:"label",text:"残り"}),h("span",{class:"val"},h("b",{class:"num",text:`${quiz.list.length-done-nPass}`}),h("span",{class:"num",text:"問"}),nPass?h("span",{class:"hint num",text:`（パス ${nPass}）`}):null))));
  s.append(h("div",{class:"q-head"},
    h("span",{class:"num",text:`${idx+1} / ${quiz.list.length}`}),
    h("div",{class:"progress"},h("i",{style:`width:${quiz.i/quiz.list.length*100}%`})),
    !RV&&quiz.i>0?iconBtn(PREV_SVG,"前の問題",{class:"btn small qhb",title:"前の問題と解説を読み返す",onclick:()=>review(quiz.i-1)}):null,
    iconBtn(PAUSE_SVG,"中断",{class:"btn small qhb",title:"中断する（続きから再開できます）",onclick:()=>{Hist.flush();saveSession();if(quiz.results.length||(quiz.passed||[]).length){quiz.done=true;quiz.paused=true;}else quiz=null;render();}})));
  if(RV)s.append(h("div",{class:"rvnote"},h("b",{text:"前の問題を表示中"}),h("span",{text:"　解答は変更できません。読み終えたら「今の問題に戻る」を押してください。"})));
  const p=h("div",{class:"panel"});
  p.append(h("div",{class:"row"},h("span",{class:"tag",text:`${it.cat} ${CATNAME[it.cat]||""}`}),h("span",{class:"hint",text:SUBNAME[it.sub]||""}),
    h("span",{class:"qmeta"},!PAST&&PBYID&&PBYID.get(it.id.replace(/-\d+$/,""))
      ?h("button",{class:"qid qidbtn","aria-expanded":String(origOpen===it.id),title:"元の過去問（4択）を表示する",onclick:()=>{origOpen=origOpen===it.id?null:it.id;render();}},h("span",{text:it.id}),h("span",{class:"car",text:origOpen===it.id?"▲":"▼"}))
      :h("span",{class:"qid",text:it.id}),flagBtn(it.id))));
  if(!PAST&&origOpen===it.id)origPanel(p,it,picked!=null);
  if(PAST){viewPastBody(p,it,picked,RV,passedRV,idx);s.append(p);return s;}
  if(it.stem)p.append(h("p",{class:"stem",text:it.stem}));
  if(it.fig)p.append(h("div",{class:"figwrap"},h("img",{src:it.fig,alt:"問題の図（原本から転載）",loading:"lazy"})));
  p.append(h("p",{class:"stmt",text:it.stmt}));
  const ox=h("div",{class:"ox"});
  [[true,"○","適切・正しい"],[false,"×","不適切・誤り"]].forEach(([v,mk,lb])=>{
    let cls="";if(picked!=null){if(v===it.answer)cls="correct";else if(v===picked)cls="wrong";}
    ox.append(h("button",{class:cls,disabled:picked!=null||RV,"aria-label":`${mk}（${lb}）`,onclick:()=>answer(v)},h("b",{text:mk})));});
  p.append(ox);
  if(passedRV){p.append(h("p",{class:"hint",text:"この肢はパスしました（解説は表示しません）。"}));reviewNav(p,idx);s.append(p);return s;}
  if(picked==null)p.append(h("div",{class:"row",style:"justify-content:center"},h("button",{class:"btn small qhb",text:"パス",title:"答えずに次へ（履歴に残りません）",onclick:passLimb})));
  if(picked!=null){const ok=picked===it.answer;
    p.append(h("div",{class:"verdict "+(ok?"ok":"ng"),text:(ok?"正解":"不正解")+`　この肢は ${it.answer?"○（適切）":"×（不適切）"}`}));
    if(it.law)p.append(h("div",{class:"lawnote"},h("b",{text:"法改正等の注意　"}),...rich(it.law)));
    if(it.expl)p.append(h("p",{class:"explain"},...rich(it.expl)));
    const st=statOf(it.id);
    p.append(h("div",{class:"row"},h("span",{class:"label",text:"直近の履歴"}),histDots(st.arr),h("span",{class:"hint num",text:`${st.ok}/${st.n}`})));
    if(RV)reviewNav(p,idx);
    else p.append(h("div",{class:"row nextrow"},h("button",{class:"btn primary",text:quiz.i+1<quiz.list.length?"次の肢へ":"結果を見る",onclick:next}),h("span",{class:"kbd",text:"Enter で次へ"})));
  }else p.append(h("span",{class:"kbd",text:"キーボード: O または 1 で○、X または 2 で×、P でパス、F でフラグを1つ減らす"}));
  s.append(p);return s;}
const LABEL_ABC="abcdefgh";
/* 一問一答の肢から元の過去問（4択）をカード内に開く。公式の正解は肢を解答した後だけ表示（2026-12-21） */
function origPanel(p,it,answered){
  const q=PBYID&&PBYID.get(it.id.replace(/-\d+$/,""));if(!q)return;
  const li=q.limbs.indexOf(it.id),choiceMark=["pos","neg","calc"].includes(q.kind)&&li>=0;
  const box=h("div",{class:"orig"});
  box.append(h("div",{class:"oh"},h("span",{text:`元の過去問　${examLabel(q.id.slice(0,6))} 問${q.q}`}),
    answered?h("span",{class:"hint",text:`正解は ${q.answer}`}):h("span",{class:"hint",text:"正解は肢を解答した後に表示します"})));
  box.append(h("p",{class:"ostem",text:q.stem}));
  if(q.fig&&q.fig!==it.fig)box.append(h("div",{class:"figwrap"},h("img",{src:q.fig,alt:"問題の図（原本から転載）",loading:"lazy"})));
  if(q.items&&q.items.length)box.append(h("ul",{class:"pitems"},q.items.map((t,i)=>h("li",null,h("b",{text:`(${LABEL_ABC[i]})`}),h("span",{text:t}),q.kind==="cnt"&&i===li?h("span",{class:"curtag",text:"この肢"}):null))));
  box.append(h("ol",{class:"pch"},q.choices.map((c,i)=>{const k=i+1;
    return h("li",null,h("button",{class:answered&&k===q.answer?"correct":"",disabled:true},h("span",{class:"bub",text:k}),h("span",{class:"txt",text:c}),choiceMark&&i===li?h("span",{class:"curtag",text:"この肢"}):null));})));
  if(q.kind==="combo")box.append(h("span",{class:"hint",text:"組合せ問題のため、一問一答の肢は選択肢の記述を1つずつ取り出したものです。"}));
  p.append(box);}
/* 1回分＝ある試験回の過去問を全問（出題しない問題を除く）出題したとき。得点を記録する */
function examQuestions(ek){return PITEMS.filter(it=>examKey(it)===ek).sort((a,b)=>a.q-b.q);}
function fullExamOf(ids,mode){
  if(mode!=="past"||!ids.length)return null;const ek=ids[0].slice(0,6);
  if(!ids.every(id=>id.slice(0,6)===ek))return null;
  const all=examQuestions(ek);return all.length===ids.length&&new Set(ids).size===all.length?ek:null;}
const fmtScore=x=>`${x.c}/${x.n}問（${x.c*2}点）`;
const fmtDate=t=>{try{const d=new Date(t*1000);return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`;}catch{return "";}};
function viewPastBody(p,it,picked,RV,passedRV,idx){   // 過去問（4択）：問題文・図・(a)(b)(c)・選択肢 → 解答後に正解と各肢の解説
  p.append(h("p",{class:"stmt",style:"font-size:.98rem",text:it.stem}));
  if(it.fig)p.append(h("div",{class:"figwrap"},h("img",{src:it.fig,alt:"問題の図（原本から転載）",loading:"lazy"})));
  if(it.items&&it.items.length)p.append(h("ul",{class:"pitems"},it.items.map((t,i)=>h("li",null,h("b",{text:`(${LABEL_ABC[i]})`}),h("span",{text:t})))));
  p.append(h("ol",{class:"pch"},it.choices.map((c,i)=>{const k=i+1;let cls="";
    if(picked!=null){if(k===it.answer)cls="correct";else if(k===picked)cls="wrong";}
    return h("li",null,h("button",{class:cls,disabled:picked!=null||RV,onclick:()=>answerPast(k)},h("span",{class:"bub",text:k}),h("span",{class:"txt",text:c})));})));
  if(passedRV){p.append(h("p",{class:"hint",text:"この問題はパスしました（解説は表示しません）。"}));reviewNav(p,idx);return;}
  if(picked==null){
    p.append(h("div",{class:"row",style:"justify-content:center"},h("button",{class:"btn small qhb",text:"パス",title:"答えずに次へ（履歴に残りません）",onclick:passLimb})));
    p.append(h("span",{class:"kbd",text:"キーボード: 1〜4 で選択、P でパス、F でフラグを1つ減らす"}));return;}
  const ok=picked===it.answer;
  p.append(h("div",{class:"verdict "+(ok?"ok":"ng"),text:(ok?"正解":"不正解")+`　正解は ${it.answer}`}));
  const st=statOf(it.id);
  p.append(h("div",{class:"row"},h("span",{class:"label",text:"この問題の直近の履歴"}),histDots(st.arr),h("span",{class:"hint num",text:`${st.ok}/${st.n}`})));
  // 計算問題と、空欄に入る語句を選ぶ問題は、肢ごとに分けず正しい答え（空欄ごと）の解説だけを出す（わかりやすさ優先。2026-12-14）
  const blankQ=it.kind==="combo"&&it.limbs.every(l=>/^空欄/.test(BYID.get(l)?.stmt||""));
  // 適切／不適切を選ぶ形の計算問題（202402-k20 など）は各肢が別々の計算なので肢別のまま（2026-12-22）
  if((it.calc&&(it.kind==="calc"||it.kind==="combo"))||blankQ){
    p.append(h("span",{class:"label",text:blankQ?"解説（空欄ごと）":"解説"}));
    it.limbs.map(lid=>BYID.get(lid)).filter(L=>L&&L.answer).forEach(L=>{
      const box=h("div",{class:"lexp"});
      if(it.kind==="combo")box.append(h("p",{class:"lst",text:L.stmt}));
      if(L.expl)box.append(h("p",{class:"explain"},...rich(L.expl)));
      p.append(box);});
  }else{
  p.append(h("span",{class:"label",text:"各肢の解説"}));
  it.limbs.forEach((lid,i)=>{const L=BYID.get(lid);if(!L)return;
    const name=it.kind==="cnt"?`(${LABEL_ABC[i]})`:it.kind==="combo"?`記述${i+1}`:`肢${i+1}`;
    const box=h("div",{class:"lexp"},h("div",{class:"lh"},h("span",{text:name}),h("span",{class:"mk",text:L.answer?"○":"×"}),h("span",{class:"hint",text:L.answer?"適切・正しい":"不適切・誤り"})));
    if(it.kind==="combo")box.append(h("p",{class:"lst",text:L.stmt}));
    if(L.expl)box.append(h("p",{class:"explain"},...rich(L.expl)));
    p.append(box);});
  }
  if(RV){reviewNav(p,idx);return;}
  p.append(h("div",{class:"row nextrow"},h("button",{class:"btn primary",text:quiz.i+1<quiz.list.length?"次の問題へ":"結果を見る",onclick:next}),h("span",{class:"kbd",text:"Enter で次へ"})));}
/* 前の問題の読み返し：解いた（またはパスした）問題を、解答と解説つきで表示する。履歴や中断データは変えない */
function pickedAt(idx,it){const id=quiz.list[idx];let r=null;for(const x of quiz.results)if(x.id===id)r=x;
  if(!r)return null;if(quiz.mode==="past")return r.pick!=null?r.pick:(r.ok?it.answer:null);return r.ok?it.answer:!it.answer;}
function review(idx){quiz.rv=idx>=0&&idx<quiz.i?idx:null;render();window.scrollTo(0,0);}
function reviewNav(p,idx){
  const unit=quiz.mode==="past"?"問題":"肢";
  p.append(h("div",{class:"row rvnav"},
    h("button",{class:"btn small",text:`← 前の${unit}`,disabled:idx<=0,onclick:()=>review(idx-1)}),
    idx+1<quiz.i?h("button",{class:"btn small",style:"margin-left:auto",text:`次の${unit} →`,onclick:()=>review(idx+1)}):null));
  p.append(h("div",{class:"row nextrow"},h("button",{class:"btn primary",text:`今の${unit}に戻る`,onclick:()=>review(-1)}),h("span",{class:"kbd",text:"Enter で戻る"})));}
function answerPast(k){
  if(quiz.picked!=null)return;const it=getItem(quiz.list[quiz.i]);const ok=k===it.answer;
  quiz.picked=k;quiz.results.push({id:it.id,ok,pick:k});saveSession();
  Hist.record(it.id,ok);
  render();}
async function answer(v){
  if(quiz.picked!=null)return;const it=BYID.get(quiz.list[quiz.i]);const ok=v===it.answer;
  quiz.picked=v;quiz.results.push({id:it.id,ok});saveSession();
  Hist.record(it.id,ok);
  render();}
function passLimb(){if(quiz.picked!=null)return;(quiz.passed=quiz.passed||[]).push(quiz.list[quiz.i]);next();}  // 履歴には記録しない
function next(){Hist.flush();quiz.rv=null;quiz.i++;quiz.picked=null;
  if(quiz.i>=quiz.list.length){quiz.done=true;clearSession(quiz.sid);
    if(quiz.exam&&!quiz.score){   // 1回分を解き終えたら得点を記録（パスは不正解として数える）
      const ids=new Set(quiz.list),c=quiz.results.filter(r=>r.ok&&ids.has(r.id)).length;
      quiz.score={c,n:quiz.list.length};Hist.addScore(quiz.exam,c,quiz.list.length);Hist.flush();}}
  else saveSession();render();window.scrollTo(0,0);}
document.addEventListener("keydown",e=>{
  if(!quiz||quiz.done||current()!=="drill")return;
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(quiz.rv!=null){if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();review(-1);}else if(k==="f")flagKey();return;}
  if(k==="f"){flagKey();return;}
  if(quiz.picked==null){if(quiz.mode==="past"){if(/^[1-4]$/.test(k))answerPast(+k);else if(k==="p")passLimb();}
    else if(k==="o"||k==="1")answer(true);else if(k==="x"||k==="2")answer(false);else if(k==="p")passLimb();}
  else if(e.key==="Enter"){e.preventDefault();next();}});
function viewResult(s){
  const r=quiz.results,okN=r.filter(x=>x.ok).length;
  const p=h("div",{class:"panel"},h("h2",{text:quiz.paused?"中断時点の結果":"結果"}),
    quiz.paused?h("p",{class:"hint",text:"出題は中断中です。出題設定の画面の「続きから出題する」で、残りを解けます（この端末のブラウザに記録しています）。"}):null,
    h("div",{class:"big"},h("div",null,h("b",{text:`${okN}/${r.length}`}),h("span",{text:"正解数"})),
      h("div",null,h("b",{text:r.length?pct(okN,r.length)+"%":"–"}),h("span",{text:"正答率"})),
      (quiz.passed||[]).length?h("div",null,h("b",{text:quiz.passed.length}),h("span",{text:"パス"})):null));
  const PAST=quiz.mode==="past",QU=PAST?"問":"肢";
  if(quiz.score){const hist=(Hist.scores[quiz.exam]||[]).slice().reverse();
    s.append(h("div",{class:"panel resume",style:"flex-direction:column;align-items:flex-start"},
      h("h2",{text:`${examLabel(quiz.exam)} の得点`}),
      h("div",{class:"big"},h("div",null,h("b",{text:`${quiz.score.c}/${quiz.score.n}`}),h("span",{text:"正解数"})),
        h("div",null,h("b",{text:`${quiz.score.c*2}点`}),h("span",{text:`換算点（1問2点・${quiz.score.n*2}点満点）`}))),
      h("p",{class:"hint",text:"得点を記録しました（この試験回の直近10回分を保存）。配点は公表されていないため、換算点は1問2点とした参考値です。パスした問題は不正解として数えています。"}),
      hist.length>1?h("div",{class:"hint num",text:"直近の得点（新しい順）: "+hist.map(x=>`${x.c*2}点`).join("・")}):null));}
  const txt=it=>PAST?it.stem.split("\n")[0]:it.stmt;
  const ansTxt=it=>PAST?`正解 ${it.answer}`:"正解 "+(it.answer?"○":"×");
  const wrong=r.filter(x=>!x.ok).map(x=>getItem(x.id)).filter(Boolean);
  if(wrong.length){p.append(h("span",{class:"label",text:"間違えた"+QU}));
    p.append(h("div",{class:"qlist"},wrong.map(it=>h("div",{class:"qitem"},h("div",{class:"t"},h("span",{class:"qid",text:it.id+"　"}),txt(it)),
      h("div",{class:"row",style:"gap:6px"},h("span",{class:"hint",text:ansTxt(it)}),flagBtn(it.id))))));}
  const passed=(quiz.passed||[]).map(id=>getItem(id)).filter(Boolean);
  if(passed.length){p.append(h("span",{class:"label",text:"パスした"+QU}));
    p.append(h("div",{class:"qlist"},passed.map(it=>h("div",{class:"qitem"},h("div",{class:"t"},h("span",{class:"qid",text:it.id+"　"}),txt(it)),
      h("div",{class:"row",style:"gap:6px"},flagBtn(it.id))))));}
  p.append(h("div",{class:"row"},
    passed.length&&!quiz.paused?h("button",{class:"btn primary",text:`パスした${passed.length}${QU}を解く`,onclick:()=>startQuiz(shuffle(passed.map(x=>x.id)),quiz.mode,(quiz.name?quiz.name.replace(/（.*）$/,"")+"（パスした"+QU+"）":"パスした"+QU),quiz.f)}):null,
    wrong.length&&!quiz.paused?h("button",{class:"btn primary",text:`間違えた${wrong.length}${QU}をもう一度`,onclick:()=>startQuiz(shuffle(wrong.map(x=>x.id)),quiz.mode,(quiz.name?quiz.name.replace(/（.*）$/,"")+"（間違えた"+QU+"）":"間違えた"+QU),quiz.f)}):null,
    h("button",{class:"btn",text:"出題設定に戻る",onclick:()=>{Hist.flush();quiz=null;render();}})));
  s.append(p);return s;}
