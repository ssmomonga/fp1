/* FP1級 過去問ドリル：成績の画面（カレンダー・表・フラグ+1・リセット・書き出し取り込み） */
"use strict";
/* ---------- 成績 ---------- */
let statMode=lsGet("fp1.statMode","limb");   // 一問一答／過去問（基礎編）／応用編
let statShut=lsGet("fp1.statShut",[]);       // 科目・分類別の表でたたんでいる科目
if(!Array.isArray(statShut))statShut=[];
function foldStat(v){statShut=v;lsSet("fp1.statShut",v);render();}
let calYM=null,calSel=null;                  // カレンダーで表示中の年月（[年,月0-11]）と選んだ日

/* 集計（各肢の直近8回）: n＝解答数、ok＝正解数、done＝解いたことのある数、ng＝前回不正解の数、total＝件数、fl＝今のフラグの数（理解度）の合計 */
function agg(list){
  let n=0,ok=0,done=0,ng=0,fl=0;
  for(const it of list){const s=statOf(it.id);n+=s.n;ok+=s.ok;if(s.n)done++;if(s.last==="ng")ng++;fl+=Hist.level(it.id);}
  return{n,ok,done,ng,fl,total:list.length};}
/* 正答率の棒の色（2026-12-26 に4色へ）。表に出す四捨五入後の % で分ける */
const RATE_COLORS=[[90,"var(--r90)","90%以上"],[80,"var(--r80)","80%以上"],[70,"var(--r70)","70%以上"],[0,"var(--r0)","70%未満"]];
const rateColor=r=>r==null?"var(--line)":RATE_COLORS.find(([min])=>r>=min)[1];
const rateKey=()=>h("p",{class:"rkey"},RATE_COLORS.map(([,c,t])=>h("span",null,h("i",{style:`background:${c}`}),t)));
/* 表の1行。試験回別は 件数・解答済・正答率・棒・前回×、科目・分類別（byCat）は 件数・正答率・棒・フラグの残り/総数・残りの割合 */
function rowCells(label,a,cls,byCat){
  const r=pct(a.ok,a.n),num=(text,c="")=>h("td",{class:"r num"+c,text});
  return h("tr",{class:cls},h("td",null,label),num(a.total),byCat?null:num(a.done),num(r==null?"–":r+"%"),
    h("td",null,h("div",{class:"bar"},h("i",{style:`width:${r??0}%;background:${rateColor(r)}`}))),
    byCat?[num(`${a.fl}/${a.total*3}`," tfl"),num(restPct(a.fl,a.total*3)," tfl")]:num(a.ng||""));}
/* フラグの残りの割合。四捨五入するが、残っているのに0%、減っているのに100%とは出さない */
const restPct=(n,max)=>!max?"–":n<=0?"0%":n>=max?"100%":Math.min(99,Math.max(1,Math.round(n/max*100)))+"%";
/* 帯グラフ。parts＝[[ラベル, 数, 色のクラス], …]。0 の部分は帯に出さず、凡例には数と割合を必ず出す（色だけに頼らない） */
function band(name,parts,total){
  const row=parts.map(([l,n,c])=>({l,n,c,r:restPct(n,total)}));
  return[h("div",{class:"band",role:"img","aria-label":`${name}：`+row.map(x=>`${x.l} ${x.n}（${x.r}）`).join("、")},
      row.filter(x=>x.n).map(x=>h("i",{class:x.c,style:`flex-grow:${x.n}`,title:`${x.l} ${x.n}（${x.r}）`}))),
    h("div",{class:"bkey",style:`--n:${row.length}`},row.map(x=>h("div",null,h("span",null,h("i",{class:x.c}),x.l),h("b",{text:x.n}),h("small",{class:"num",text:x.r}))))];}
/* サマリ（2026-12-30）。解いた数＝帯、正答率＝円、フラグの内訳＝帯、フラグ総数＝棒。並びは 2026-12-26 のユーザー指定のまま */
function summaryPanel(L,U){
  const t=agg(L),r=pct(t.ok,t.n),max=t.total*3,rk=r==null?null:RATE_COLORS.find(([min])=>r>=min);
  const head=(label,v,rest)=>h("div",{class:"sh"},h("span",{text:label}),h("span",{class:"num"},h("b",{text:v}),rest));
  return h("div",{class:"panel sum"},h("h2",{text:"サマリ"}),
    h("div",{class:"sb"},head("解いたことのある"+U,t.done,` / ${t.total}${U}（${restPct(t.done,t.total)}）`),
      band("前回の結果",[["前回正解",t.done-t.ng,"c-ok"],["前回不正解",t.ng,"c-ng"],["まだ解いていない",t.total-t.done,"c-no"]],t.total)),
    h("div",{class:"sb ringrow"},
      h("div",{class:"ring",role:"img","aria-label":"正答率 "+(r==null?"なし":r+"%"),style:`--p:${r??0};--c:${rateColor(r)}`},h("b",{text:r==null?"–":r+"%"})),
      h("div",null,h("span",{class:"sl",text:"正答率"}),h("span",{class:"num",text:t.n?`${t.n}回中 ${t.ok}回 正解`:"まだ解答がありません"}),
        h("small",{text:`各${U}の直近8回で計算`}),rk?h("p",{class:"rkey"},h("span",null,h("i",{style:`background:${rk[1]}`}),"色："+rk[2])):null)),
    h("div",{class:"sb"},h("div",{class:"sh"},h("span",{text:"フラグの内訳"})),
      band("フラグの内訳",[0,1,2,3].map(n=>["フラグ "+n,L.filter(it=>Hist.level(it.id)===n).length,"c-f"+n]),t.total)),
    h("div",{class:"sb"},head("フラグ総数",t.fl,` / ${max}（残り ${restPct(t.fl,max)}）`),
      h("div",{class:"bar flbar",role:"img","aria-label":`フラグの残り ${restPct(t.fl,max)}`},h("i",{style:`width:${max?t.fl/max*100:0}%`})),
      h("small",{text:"棒が短くなるほど、理解が進んでいます"})));}
/* フラグの数（理解度 0〜3）ごとの件数。全体と科目別（2026-12-26） */
function flagTable(L,U){
  const row=(label,l,cls)=>h("tr",{class:cls},h("td",null,label),
    [0,1,2,3].map(n=>h("td",{class:"r num",text:l.filter(it=>Hist.level(it.id)===n).length})),h("td",{class:"r num",text:l.length}));
  return h("div",{class:"panel"},h("h2",{text:`フラグの数ごとの${U}数`}),h("div",{class:"table-wrap"},h("table",{class:"flt"},
    h("thead",null,h("tr",null,h("th",{text:"科目"}),[0,1,2,3].map(n=>h("th",{class:"r",text:"フラグ"+n})),h("th",{class:"r",text:"計"}))),
    h("tbody",null,row("全体",L,"main"),CATS.map(c=>[c,L.filter(it=>it.cat===c.code)]).filter(([,l])=>l.length).map(([c,l])=>row(`${c.code} ${CSHORT[c.code]}`,l,"sub"))))));}
function thead(first,u,byCat){
  const r=text=>h("th",{class:"r",text});
  return h("thead",null,h("tr",null,h("th",{text:first}),r(u+"数"),byCat?null:r("解答済"),r("正答率"),h("th",{text:""}),
    byCat?[r("フラグ"),r("残り")]:r("前回×")));}
const WEEK="日月火水木金土";
const fmtMD=k=>{const d=new Date(k+"T00:00:00");return`${d.getMonth()+1}/${d.getDate()}`;};
const signed=n=>n>0?"+"+n:n<0?"−"+(-n):"±0";
const rate1=(ok,n)=>(ok/n*100).toFixed(1)+"%";

/* 日ごとの学習（月カレンダー）。mode＝MODES のキー、U＝単位（肢／問） */
function calendarPanel(mode,U){
  const ds=dailyStats(mode),today=new Date(),tk=dayKey(today);
  if(!calYM)calYM=[today.getFullYear(),today.getMonth()];
  if(!calSel)calSel=tk;
  const[y,mo]=calYM,first=new Date(y,mo,1),days=new Date(y,mo+1,0).getDate();
  const fk="f"+MODES[mode].k;   // フラグ総数（その日の最後の値）
  const flagOf=k=>typeof Hist.daily[k]?.[fk]==="number"?Hist.daily[k][fk]:null;
  const g=h("div",{class:"cal"});
  const lead=(first.getDay()+6)%7;   // 月曜始まり。1日の前の空きマスの数
  for(const i of[1,2,3,4,5,6,0])g.append(h("div",{class:"cal-w"+(i===0?" sun":i===6?" sat":""),text:WEEK[i]}));
  for(let i=0;i<lead;i++)g.append(h("div",{class:"cal-e"}));
  let mn=0,mok=0,md=0;   // 月の合計
  for(let d=1;d<=days;d++){
    const k=dayKey(new Date(y,mo,d)),v=ds[k],has=!!(v&&v.n),wd=(first.getDay()+d-1)%7,fl=flagOf(k);
    if(has){mn+=v.n;mok+=v.ok;md++;}
    const lv=!has?0:v.n<10?1:v.n<30?2:v.n<60?3:4;   // 解いた数で色の濃さ
    const label=`${mo+1}月${d}日 `+(has?`${v.n}${U}・正解${v.ok}・正答率${rate1(v.ok,v.n)}`:"記録なし")+(fl!=null?`・フラグ総数${fl}`:"");
    let flagEl=null;
    if(fl!=null){flagEl=h("span",{class:"cf num"});flagEl.innerHTML=FLAG_SVG;flagEl.append(String(fl));}
    g.append(h("button",{class:`cal-d lv${lv}`+(k===tk?" today":"")+(k===calSel?" sel":"")+(wd===0?" sun":wd===6?" sat":""),
      "aria-label":label,onclick:()=>{calSel=k;render();}},
      h("span",{class:"cd",text:d}),has?h("b",{class:"cn num",text:v.n}):null,has?h("span",{class:"cr num",text:`${Math.round(v.ok/v.n*100)}%`}):null,flagEl));}
  // 選んだ日の詳細。フラグ総数は前の記録の日との差も出す
  const fd=Object.keys(Hist.daily||{}).filter(k=>flagOf(k)!=null).sort();
  const sv=ds[calSel],sd=new Date(calSel+"T00:00:00");
  let fTxt="";
  if(fd.includes(calSel)){const pv=fd.filter(k=>k<calSel).pop();fTxt=`フラグ総数 ${flagOf(calSel)}`+(pv?`（${fmtMD(pv)} より ${signed(flagOf(calSel)-flagOf(pv))}）`:"");}
  const det=h("div",{class:"cal-det"},h("b",{text:`${sd.getMonth()+1}月${sd.getDate()}日（${WEEK[sd.getDay()]}）`}),
    sv&&sv.n?h("span",{class:"num",text:`　解いた数 ${sv.n}${U}・正解 ${sv.ok}・正答率 ${rate1(sv.ok,sv.n)}`}):h("span",{class:"hint",text:"　記録なし"}),
    fTxt?h("div",{class:"num",text:fTxt}):null);
  // 月のフラグ総数：最後の記録日時点と、前月末までの最後の記録（無ければ月内最初）からの増減
  const mk=`${y}-${pad2(mo+1)}`,inM=fd.filter(k=>k.startsWith(mk)),before=fd.filter(k=>k<mk+"-01").pop();
  const fStart=before||inM[0],fEnd=inM[inM.length-1];
  const fMonth=fEnd?`${mo+1}月のフラグ総数：${fmtMD(fEnd)} 時点 ${flagOf(fEnd)}`+(fStart&&fStart!==fEnd?`（${fmtMD(fStart)} の ${flagOf(fStart)} から ${signed(flagOf(fEnd)-flagOf(fStart))}）`:""):"";
  const nav=dm=>{let nm=mo+dm,ny=y;if(nm<0){nm=11;ny--;}if(nm>11){nm=0;ny++;}calYM=[ny,nm];render();};
  const isCur=y===today.getFullYear()&&mo===today.getMonth();   // 今月より先へは進めない
  return h("div",{class:"panel"},
    h("div",{class:"panel-head"},h("h2",{text:"日ごとの学習"}),
      h("div",{class:"cal-nav"},h("button",{class:"btn small","aria-label":"前の月",text:"‹",onclick:()=>nav(-1)}),
        h("span",{class:"num",text:`${y}年${mo+1}月`}),
        h("button",{class:"btn small","aria-label":"次の月",text:"›",disabled:isCur,onclick:()=>nav(1)}))),
    g,det,
    h("p",{class:"hint num",text:`${mo+1}月の合計：学習した日 ${md}日・解いた数 ${mn}${U}・正解 ${mok}・正答率 ${mn?rate1(mok,mn):"–"}`}),
    fMonth?h("p",{class:"hint num",text:fMonth}):null);}

function viewStats(){
  const s=h("section",{class:"view"});
  if(!ITEMS.length){s.append(emptyState());return s;}
  const M=MODES[statMode]&&MODES[statMode].list().length?statMode:"limb",PAST=M!=="limb",L=MODES[M].list(),U=MODES[M].U;
  s.append(h("div",{class:"panel"},h("h2",{text:"表示する成績"}),h("div",{class:"radio"},
    [["limb","一問一答"],["past","過去問（基礎編）"],...(OITEMS.length?[["oyo","過去問（応用編）"]]:[])].map(([v,l])=>h("button",{"aria-pressed":String(M===v),text:l,onclick:()=>{statMode=v;lsSet("fp1.statMode",v);render();}})))));
  s.append(summaryPanel(L,U));
  s.append(calendarPanel(M,U));
  // 科目・分類別
  const tb=h("tbody");
  for(const c of CATS){
    const shut=statShut.includes(c.code);
    tb.append(rowCells(h("button",{class:"fold","aria-expanded":String(!shut),onclick:()=>foldStat(toggleIn(statShut,c.code))},
      h("span",{class:"car",text:shut?"▶":"▼"}),h("span",{text:`${c.code} ${c.name}`})),agg(L.filter(it=>it.cat===c.code)),"main",true));
    if(!shut)for(const[sc,sn]of c.subs){
      const l=L.filter(it=>it.sub===sc);
      if(l.length)tb.append(rowCells(sn,agg(l),"sub",true));}}   // 応用編で問題の無い分類は出さない
  const allShut=statShut.length===CATS.length;
  s.append(h("div",{class:"panel"},h("div",{class:"panel-head"},h("h2",{text:"科目・分類別"}),
      h("button",{class:"btn small",style:"margin-left:auto",text:allShut?"すべて開く":"すべてたたむ",onclick:()=>foldStat(allShut?[]:CATS.map(c=>c.code))})),h("div",{class:"table-wrap"},h("table",null,thead("科目・分類",U,true),tb)),
    rateKey(),h("p",{class:"hint",text:"棒の色は正答率の目安です（合格基準とは関係ありません）。"}),
    h("p",{class:"hint",text:`「フラグ」は、残り／総数です。残りは各${U}の今のフラグの数（理解度 0〜3）の合計、総数は${U}数×3（すべてフラグ 3 のとき）です。右端はその割合です。`})));
  s.append(flagTable(L,U));
  const exams=[...new Set(L.map(examKey))].sort().reverse();
  if(PAST)s.append(scoreTable(exams,M));
  s.append(h("div",{class:"panel"},h("h2",{text:"試験回別"}),h("div",{class:"table-wrap"},h("table",null,thead("試験回",U),
    h("tbody",null,exams.map(k=>rowCells(examLabel(k),agg(L.filter(it=>examKey(it)===k)))))))));
  s.append(
    confirmPanel({key:"inc",title:"フラグをすべて +1",
      hint:"一問一答の全肢と過去問（基礎編・応用編）の全問題のフラグを1つずつ増やします（3 のものは 3 のまま）。解答履歴は変わりません。",
      open:"フラグをすべて +1",ask:"すべてのフラグを +1 します。元に戻せません。",yes:"+1 する",
      run:()=>Hist.setAllLevels(v=>v+1),done:"フラグをすべて +1 しました",fail:"変更できませんでした"}),
    confirmPanel({key:"reset",title:"履歴のリセット",danger:true,
      hint:"一問一答と過去問の、すべての解答履歴を消し、フラグもすべて 3（初めの状態）に戻します。得点と日ごとの記録は消えません。",
      open:"解答履歴とフラグをリセット",ask:"解答履歴をすべて消し、フラグをすべて 3 に戻します。元に戻せません。このあと、もう一度確認します。",yes:"次へ",
      ask2:"最後の確認です。本当に、すべての解答履歴を消してフラグを 3 に戻しますか？",yes2:"本当に消去する",
      run:()=>Hist.clearAll(),done:"履歴を消去しました",fail:"消去できませんでした"}),
    transferPanel());
  return s;}
function scoreTable(exams,M){   // 過去問の1回分の得点（直近8回）
  const O=M==="oyo",val=x=>O?pct(x.b,x.bn):x.c*2,un=O?"%":"";
  const tb=h("tbody");
  for(const k of exams){
    const sc=(Hist.scores[scoreKey(k,M)]||[]).slice(-SCORE_MAX),best=sc.length?Math.max(...sc.map(val)):null,last=sc[sc.length-1];
    tb.append(h("tr",null,h("td",{text:examLabel(k)}),h("td",{class:"r num",text:sc.length||""}),h("td",{class:"r num",text:last?`${val(last)}${un}`:"–"}),
      h("td",{class:"r num",text:best!=null?`${best}${un}`:"–"}),h("td",{class:"num",style:"font-size:.78rem;color:var(--muted)",text:sc.map(val).join("・")})));}
  return h("div",{class:"panel"},h("h2",{text:"1回分の得点（直近8回）"}),h("div",{class:"table-wrap"},h("table",null,
    h("thead",null,h("tr",null,h("th",{text:"試験回"}),h("th",{class:"r",text:"回数"}),h("th",{class:"r",text:"前回"}),h("th",{class:"r",text:"最高"}),h("th",{text:"推移（古い順）"}))),tb)),
    h("p",{class:"hint",text:O?"正解した欄の割合です。配点は公表されていないため、点数には換算していません。「出題」タブの「1回分を通して解く」から解くと記録されます。":"点数は1問2点の換算点（100点満点。2024年度第2回は出題しない2問を除く96点満点）。配点は公表されていないため参考値です。「出題」タブの「1回分を通して解く」から解くと記録されます。"}));}
/* 確認をはさむ操作のパネル（フラグ+1・リセット）。押すと確認を出し（pendingConfirm に key を入れる）、確認で実行。
   ask2 があれば2回確認する（key+"2"）。2回目は連打で進まないよう、実行ボタンと「やめる」の並びを逆にし、1回目のボタンと同じ位置に実行ボタンが来ないよう yes は短くする */
function confirmPanel(o){
  const p=h("div",{class:"panel"},h("h2",{text:o.title}),h("p",{class:"hint",text:o.hint}));
  const k2=o.key+"2",close=()=>{pendingConfirm.delete(o.key);pendingConfirm.delete(k2);};
  const run=async()=>{
    close();
    try{await o.run();toast(o.done);}catch(e){toast(o.fail+"（"+(e?.code||"error")+"）");}
    render();};
  const stop=h("button",{class:"btn small",text:"やめる",onclick:()=>{close();render();}});
  const go=(text,onclick)=>h("button",{class:"btn danger small",text,onclick});
  if(pendingConfirm.has(k2))p.append(h("div",{class:"confirm"},h("b",{text:o.ask2}),stop,go(o.yes2,run)));
  else if(pendingConfirm.has(o.key))p.append(h("div",{class:"confirm"},h("span",{text:o.ask}),
    go(o.yes,o.ask2?()=>{pendingConfirm.add(k2);render();}:run),stop));
  else p.append(h("div",null,h("button",{class:o.danger?"btn danger small":"btn small",text:o.open,onclick:()=>{pendingConfirm.add(o.key);render();}})));
  return p;}
function transferPanel(){   // 書き出し・取り込み（控えを残す・別の端末やアカウントへ移す）
  const p=h("div",{class:"panel"},h("h2",{text:"履歴とフラグの書き出し・取り込み"}),
    h("p",{class:"hint",text:"「書き出す」で表示される内容をコピーして保存しておくと、記録の控えになります。控えを貼り付けて「取り込む」と、記録を戻したり、別のアカウントへ移したりできます。"}));
  const out=h("textarea",{id:"exportText",rows:"4",readonly:true,hidden:true,"aria-label":"書き出した内容"});
  const inp=h("textarea",{id:"importText",rows:"4",placeholder:"書き出した内容を貼り付け"});
  const doExport=()=>{
    out.value=JSON.stringify(Hist.exportData());out.hidden=false;out.select();
    try{navigator.clipboard.writeText(out.value).then(()=>toast("コピーしました"),()=>toast("選択した内容をコピーしてください"));}
    catch{toast("選択した内容をコピーしてください");}};
  const doImport=async()=>{
    try{const n=await Hist.importData(JSON.parse(inp.value));inp.value="";toast(`${n}肢分の履歴を取り込みました`);render();}
    catch(e){toast("取り込めませんでした（"+(e.message||"形式が違います")+"）");}};
  p.append(h("div",{class:"row"},h("button",{class:"btn",text:"書き出す",onclick:doExport})),out,
    h("label",{for:"importText",class:"label",text:"取り込む内容"}),inp,
    h("div",{class:"row"},h("button",{class:"btn primary",text:"取り込む",onclick:doImport}),
      h("span",{class:"hint",text:"同じ肢の履歴は合わせて直近8回を残し、フラグは取り込む内容で上書きします。"})));
  return p;}
