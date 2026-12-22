/* FP1級 過去問ドリル：成績の画面（カレンダー・表・フラグ+1・リセット・書き出し取り込み） */
"use strict";
/* ---------- 成績 ---------- */
function agg(list){let n=0,ok=0,done=0,ng=0;for(const it of list){const s=statOf(it.id);n+=s.n;ok+=s.ok;if(s.n)done++;if(s.last==="ng")ng++;}return{n,ok,done,ng,total:list.length};}
function rowCells(label,a,cls){const r=pct(a.ok,a.n);const color=r==null?"var(--line)":r>=75?"var(--ok)":r>=50?"var(--warn)":"var(--ng)";
  return h("tr",{class:cls},h("td",null,label),h("td",{class:"r num",text:a.total}),h("td",{class:"r num",text:a.done}),
    h("td",{class:"r num",text:r==null?"–":r+"%"}),h("td",null,h("div",{class:"bar"},h("i",{style:`width:${r??0}%;background:${color}`}))),h("td",{class:"r num",text:a.ng||""}));}
const thead=(first,u="肢")=>h("thead",null,h("tr",null,h("th",{text:first}),h("th",{class:"r",text:u+"数"}),h("th",{class:"r",text:"解答済"}),h("th",{class:"r",text:"正答率"}),h("th",{text:""}),h("th",{class:"r",text:"前回×"})));
let statMode=lsGet("fp1.statMode","limb");
let calYM=null,calSel=null;   // カレンダーで表示中の年月（[年,月0-11]）と選んだ日
function calendarPanel(mode,U){
  const ds=dailyStats(mode),today=new Date(),tk=dayKey(today);
  if(!calYM)calYM=[today.getFullYear(),today.getMonth()];
  const[y,mo]=calYM,first=new Date(y,mo,1),days=new Date(y,mo+1,0).getDate();
  if(!calSel)calSel=tk;
  const g=h("div",{class:"cal"});
  "日月火水木金土".split("").forEach((w,i)=>g.append(h("div",{class:"cal-w"+(i===0?" sun":i===6?" sat":""),text:w})));
  for(let i=0;i<first.getDay();i++)g.append(h("div",{class:"cal-e"}));
  let mn=0,mok=0,md=0;const fk0=mode==="past"?"fp":"fl";
  for(let d=1;d<=days;d++){const k=dayKey(new Date(y,mo,d)),v=ds[k],wd=(first.getDay()+d-1)%7;
    if(v&&v.n){mn+=v.n;mok+=v.ok;md++;}
    const lv=!v||!v.n?0:v.n<10?1:v.n<30?2:v.n<60?3:4;
    g.append(h("button",{class:`cal-d lv${lv}`+(k===tk?" today":"")+(k===calSel?" sel":"")+(wd===0?" sun":wd===6?" sat":""),
      "aria-label":`${mo+1}月${d}日 `+(v&&v.n?`${v.n}${U}・正解${v.ok}・正答率${(v.ok/v.n*100).toFixed(1)}%`:"記録なし")+(typeof Hist.daily[k]?.[fk0]==="number"?`・フラグ総数${Hist.daily[k][fk0]}`:""),
      onclick:()=>{calSel=k;render();}},
      h("span",{class:"cd",text:d}),v&&v.n?h("b",{class:"cn num",text:v.n}):null,v&&v.n?h("span",{class:"cr num",text:`${Math.round(v.ok/v.n*100)}%`}):null,
      typeof Hist.daily[k]?.[fk0]==="number"?(()=>{const e=h("span",{class:"cf num"});e.innerHTML=FLAG_SVG;e.append(String(Hist.daily[k][fk0]));return e;})():null));}
  const sv=ds[calSel],sd=new Date(calSel+"T00:00:00");
  // フラグ総数（その日の最後の値）。前の記録の日との差も出す
  const fk=mode==="past"?"fp":"fl",fd=Object.keys(Hist.daily||{}).filter(k=>typeof Hist.daily[k]?.[fk]==="number").sort(),fv=k=>Hist.daily[k][fk];
  const fmtD=k=>{const d=new Date(k+"T00:00:00");return`${d.getMonth()+1}/${d.getDate()}`;},sgn=n=>n>0?"+"+n:n<0?"−"+(-n):"±0";
  let fTxt="";if(fd.includes(calSel)){const pv=fd.filter(k=>k<calSel).pop();fTxt=`フラグ総数 ${fv(calSel)}`+(pv?`（${fmtD(pv)} より ${sgn(fv(calSel)-fv(pv))}）`:"");}
  const det=h("div",{class:"cal-det"},h("b",{text:`${sd.getMonth()+1}月${sd.getDate()}日（${"日月火水木金土"[sd.getDay()]}）`}),
    sv&&sv.n?h("span",{class:"num",text:`　解いた数 ${sv.n}${U}・正解 ${sv.ok}・正答率 ${(sv.ok/sv.n*100).toFixed(1)}%`}):h("span",{class:"hint",text:"　記録なし"}),
    fTxt?h("div",{class:"num",text:fTxt}):null);
  const mk=`${y}-${String(mo+1).padStart(2,"0")}`,inM=fd.filter(k=>k.startsWith(mk)),before=fd.filter(k=>k<mk+"-01").pop();
  const fStart=before||inM[0],fEnd=inM[inM.length-1];
  const fMonth=fEnd?`${mo+1}月のフラグ総数：${fmtD(fEnd)} 時点 ${fv(fEnd)}`+(fStart&&fStart!==fEnd?`（${fmtD(fStart)} の ${fv(fStart)} から ${sgn(fv(fEnd)-fv(fStart))}）`:""):"";
  const nav=(dm)=>{let nm=mo+dm,ny=y;if(nm<0){nm=11;ny--;}if(nm>11){nm=0;ny++;}calYM=[ny,nm];render();};
  const isCur=y===today.getFullYear()&&mo===today.getMonth();
  return h("div",{class:"panel"},
    h("div",{class:"panel-head"},h("h2",{text:"日ごとの学習"}),
      h("div",{class:"cal-nav"},h("button",{class:"btn small","aria-label":"前の月",text:"‹",onclick:()=>nav(-1)}),
        h("span",{class:"num",text:`${y}年${mo+1}月`}),
        h("button",{class:"btn small","aria-label":"次の月",text:"›",disabled:isCur,onclick:()=>nav(1)}))),
    g,det,
    h("p",{class:"hint num",text:`${mo+1}月の合計：学習した日 ${md}日・解いた数 ${mn}${U}・正解 ${mok}・正答率 ${mn?(mok/mn*100).toFixed(1)+"%":"–"}`}),
    fMonth?h("p",{class:"hint num",text:fMonth}):null,
    h("p",{class:"hint",text:`マスの数字は解いた${U}数と正答率、旗印の数字はその日のフラグ総数です。日付はこの端末の時計によります。パスは数えません。フラグ総数は、各${U}のフラグの数（理解度 0〜3）の合計で、その日の最後の値です（2026年12月14日から記録）。日ごとの記録を始める前（2026年12月12日まで）の日は、各${U}の直近10回の解答履歴から数えているため、少なく出ることがあります。`}));}
function viewStats(){
  const s=h("section",{class:"view"});
  if(!ITEMS.length){s.append(emptyState());return s;}
  const PAST=statMode==="past"&&PITEMS.length,L=PAST?PITEMS:ITEMS,U=PAST?"問":"肢";
  s.append(h("div",{class:"panel"},h("h2",{text:"表示する成績"}),h("div",{class:"radio"},
    [["limb","一問一答"],["past","過去問（4択）"]].map(([v,l])=>h("button",{"aria-pressed":String((PAST?"past":"limb")===v),text:l,onclick:()=>{statMode=v;lsSet("fp1.statMode",v);render();}})))));
  const t=agg(L);
  s.append(h("div",{class:"panel"},h("h2",{text:PAST?"過去問の全体":"一問一答の全体"}),h("div",{class:"big"},
    h("div",null,h("b",{text:t.total}),h("span",{text:"収録"+U+"数"})),
    h("div",null,h("b",{text:t.done}),h("span",{text:"解いたことのある"+U})),
    h("div",null,h("b",{text:(pct(t.ok,t.n)??"–")+(t.n?"%":"")}),h("span",{text:`正答率（各${U}の直近10回）`})),
    h("div",null,h("b",{text:t.ng}),h("span",{text:"前回不正解"})),
    h("div",null,h("b",{text:L.reduce((a,it)=>a+Hist.level(it.id),0)}),h("span",{text:`フラグ総数（最大 ${L.length*3}）`})),
    ...[0,1,2,3].map(n=>h("div",null,h("b",{text:L.filter(it=>Hist.level(it.id)===n).length}),h("span",{text:"フラグ "+n}))))));
  s.append(calendarPanel(PAST?"past":"limb",U));
  const tb=h("tbody");
  for(const c of CATS){tb.append(rowCells(`${c.code} ${c.name}`,agg(L.filter(it=>it.cat===c.code)),"main"));
    for(const[sc,sn]of c.subs)tb.append(rowCells(sn,agg(L.filter(it=>it.sub===sc)),"sub"));}
  s.append(h("div",{class:"panel"},h("h2",{text:"科目・分類別"}),h("div",{class:"table-wrap"},h("table",null,thead("科目・分類",U),tb)),
    h("p",{class:"hint",text:"色は 75%以上・50%以上・50%未満 の目安です（合格基準とは関係ありません）。"})));
  const exams=[...new Set(L.map(examKey))].sort().reverse();
  if(PAST){const tbS=h("tbody");
    for(const k of exams){const sc=Hist.scores[k]||[];const best=sc.length?Math.max(...sc.map(x=>x.c)):null;const last=sc[sc.length-1];
      tbS.append(h("tr",null,h("td",{text:examLabel(k)}),h("td",{class:"r num",text:sc.length||""}),h("td",{class:"r num",text:last?`${last.c*2}`:"–"}),
        h("td",{class:"r num",text:best!=null?`${best*2}`:"–"}),h("td",{class:"num",style:"font-size:.78rem;color:var(--muted)",text:sc.map(x=>x.c*2).join("・")})));}
    s.append(h("div",{class:"panel"},h("h2",{text:"1回分の得点（直近10回）"}),h("div",{class:"table-wrap"},h("table",null,
      h("thead",null,h("tr",null,h("th",{text:"試験回"}),h("th",{class:"r",text:"回数"}),h("th",{class:"r",text:"前回"}),h("th",{class:"r",text:"最高"}),h("th",{text:"推移（古い順）"}))),tbS)),
      h("p",{class:"hint",text:"点数は1問2点の換算点（100点満点。2024年度第2回は出題しない2問を除く96点満点）。配点は公表されていないため参考値です。「出題」タブの「1回分を通して解く」から解くと記録されます。"})));}
  s.append(h("div",{class:"panel"},h("h2",{text:"試験回別"}),h("div",{class:"table-wrap"},h("table",null,thead("試験回",U),
    h("tbody",null,exams.map(k=>rowCells(examLabel(k),agg(L.filter(it=>examKey(it)===k)))))))));
  const inc=h("div",{class:"panel"},h("h2",{text:"フラグをすべて +1"}),h("p",{class:"hint",text:"一問一答の全肢と過去問の全問題のフラグを1つずつ増やします（3 のものは 3 のまま）。解答履歴は変わりません。"}));
  if(pendingInc)inc.append(h("div",{class:"confirm"},h("span",{text:"すべてのフラグを +1 します。元に戻せません。"}),
    h("button",{class:"btn danger small",text:"+1 する",onclick:async()=>{pendingInc=false;try{await Hist.setAllLevels(v=>v+1);toast("フラグをすべて +1 しました");}catch(e){toast("変更できませんでした（"+(e?.code||"error")+"）");}render();}}),
    h("button",{class:"btn small",text:"やめる",onclick:()=>{pendingInc=false;render();}})));
  else inc.append(h("div",null,h("button",{class:"btn small",text:"フラグをすべて +1",onclick:()=>{pendingInc=true;render();}})));
  const reset=h("div",{class:"panel"},h("h2",{text:"履歴のリセット"}),h("p",{class:"hint",text:"一問一答と過去問の、すべての解答履歴を消し、フラグもすべて 3（初めの状態）に戻します。得点と日ごとの記録は消えません。"}));
  if(pendingReset)reset.append(h("div",{class:"confirm"},h("span",{text:"解答履歴をすべて消し、フラグをすべて 3 に戻します。元に戻せません。"}),
    h("button",{class:"btn danger small",text:"消去する",onclick:async()=>{pendingReset=false;try{await Hist.clearAll();toast("履歴を消去しました");}catch(e){toast("消去できませんでした（"+(e?.code||"error")+"）");}render();}}),
    h("button",{class:"btn small",text:"やめる",onclick:()=>{pendingReset=false;render();}})));
  else reset.append(h("div",null,h("button",{class:"btn danger small",text:"解答履歴とフラグをリセット",onclick:()=>{pendingReset=true;render();}})));
  s.append(inc,reset,transferPanel());return s;}
function transferPanel(){
  const p=h("div",{class:"panel"},h("h2",{text:"履歴とフラグの書き出し・取り込み"}),
    h("p",{class:"hint",text:IS_PWA?"claude.ai 版で書き出した内容をここに貼り付けて「取り込む」と、履歴とフラグをこのアプリ版へ移せます。":"「書き出す」で表示される内容をコピーし、アプリ版（PWA）の「成績」タブで取り込むと、履歴とフラグを移せます。"}));
  const out=h("textarea",{id:"exportText",rows:"4",readonly:true,hidden:true,"aria-label":"書き出した内容"});
  const inp=h("textarea",{id:"importText",rows:"4",placeholder:"書き出した内容を貼り付け"});
  p.append(h("div",{class:"row"},
    h("button",{class:"btn",text:"書き出す",onclick:()=>{out.value=JSON.stringify(Hist.exportData());out.hidden=false;out.select();
      try{navigator.clipboard.writeText(out.value).then(()=>toast("コピーしました"),()=>toast("選択した内容をコピーしてください"));}catch{toast("選択した内容をコピーしてください");}}})),out,
    h("label",{for:"importText",class:"label",text:"取り込む内容"}),inp,
    h("div",{class:"row"},h("button",{class:"btn primary",text:"取り込む",onclick:async()=>{
      try{const n=await Hist.importData(JSON.parse(inp.value));inp.value="";toast(`${n}肢分の履歴を取り込みました`);render();}
      catch(e){toast("取り込めませんでした（"+(e.message||"形式が違います")+"）");}}}),
      h("span",{class:"hint",text:"同じ肢の履歴は合わせて直近10回を残し、フラグは取り込む内容で上書きします。"})));
  return p;}
