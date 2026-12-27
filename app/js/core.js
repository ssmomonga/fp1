/* FP1級 過去問ドリル：分類の定義・小道具・問題データの読み込み */
"use strict";
/* ---------- 分類（6科目 × 小分類） ---------- */
const CATS=[
 {code:"A",name:"ライフプランニングと資金計画",subs:[["A1","FPと関連法規・倫理"],["A2","ライフプラン・教育/住宅資金"],["A3","社会保険（医療・介護・労災・雇用）"],["A4","公的年金"],["A5","企業年金・個人年金"],["A6","中小法人の資金計画・その他"]]},
 {code:"B",name:"リスク管理",subs:[["B1","保険制度・契約者保護"],["B2","生命保険"],["B3","損害保険"],["B4","第三分野の保険"],["B5","保険と税金"],["B6","法人・事業のリスク管理"]]},
 {code:"C",name:"金融資産運用",subs:[["C1","経済・金融の基礎"],["C2","預貯金・債券"],["C3","株式"],["C4","投資信託"],["C5","外貨・デリバティブ・その他"],["C6","ポートフォリオ理論"],["C7","金融商品と税金"],["C8","関連法規・セーフティネット"]]},
 {code:"D",name:"タックスプランニング",subs:[["D1","所得税の仕組み・各種所得"],["D2","損益通算・所得控除"],["D3","税額控除・申告と納付"],["D4","法人税"],["D5","消費税"],["D6","会社と役員・法人の税務"],["D7","住民税・事業税・その他の税"]]},
 {code:"E",name:"不動産",subs:[["E1","不動産の見方（登記・価格）"],["E2","不動産の取引"],["E3","不動産に関する法令"],["E4","不動産の取得・保有の税金"],["E5","不動産の譲渡の税金"],["E6","不動産の有効活用・投資"]]},
 {code:"F",name:"相続・事業承継",subs:[["F1","贈与と法律"],["F2","贈与税"],["F3","相続と法律"],["F4","相続税"],["F5","財産評価（不動産）"],["F6","財産評価（株式・その他）"],["F7","事業承継対策"]]},
];
const SUBNAME=Object.fromEntries(CATS.flatMap(c=>c.subs));
const CATNAME=Object.fromEntries(CATS.map(c=>[c.code,c.name]));
const ROUND_MONTH={1:"5月",2:"9月",3:"1月"};
const TYPE_OPTS=[["","指定なし"],["text","計算問題以外"],["calc","計算問題"]];
const HIST_MAX=8;   // 各肢・各問の正誤を残す回数（2026-12-23 に10→8）

/* ---------- 小道具 ---------- */
/* 要素を作る。attrs の class・text・on〇〇（イベント）は特別扱い、null・false は付けない。子は Node か文字列 */
function h(tag,attrs,...kids){
  const el=document.createElement(tag);
  if(attrs)for(const[k,v]of Object.entries(attrs)){
    if(v==null||v===false)continue;
    if(k==="class")el.className=v;
    else if(k==="text")el.textContent=v;
    else if(k.startsWith("on"))el.addEventListener(k.slice(2),v);
    else el.setAttribute(k,v===true?"":v);}
  for(const c of kids.flat()){
    if(c==null||c===false)continue;
    el.append(c instanceof Node?c:document.createTextNode(String(c)));}
  return el;}
let toastTimer;
function toast(msg){
  const t=document.getElementById("toast");
  t.textContent=msg;t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,2600);}
const pad2=n=>String(n).padStart(2,"0");
const pct=(a,b)=>b?Math.round(a/b*100):null;
const shuffle=a=>{
  a=a.slice();
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;};
function lsGet(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch{return d;}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
const examKey=it=>String(it.year)+String(it.round).padStart(2,"0");   // 試験回 "202601"
const examLabel=k=>`${k.slice(0,4)}年度 第${+k.slice(4,6)}回（${ROUND_MONTH[+k.slice(4,6)]||""}）`;
function setNote(t){document.getElementById("storeNote").textContent=t;}

/* ---------- 問題データ ----------
   一問一答の肢（questions.json → ITEMS）と過去問の問題（past.json → PITEMS）。
   id の形が違う（肢 202601-k01-1／問題 202601-k01）ので、履歴・フラグは同じ保存先で区別できる */
let ITEMS=[],BYID=new Map(),PITEMS=[],PBYID=new Map(),dataState="loading";
let OITEMS=[],OBYID=new Map();   // 応用編の問（oyo.json。id は 202602-o51、設例 it.set に3問ずつ付く）
const getItem=id=>BYID.get(id)||PBYID.get(id)||OBYID.get(id);
const hasItem=id=>!!getItem(id);
/* 出題モード。U＝単位、k＝日ごとの記録のキー（解答数 k・正解数 k+"o"・フラグ総数 "f"+k） */
const MODES={
  limb:{name:"一問一答",U:"肢",k:"l",list:()=>ITEMS},
  past:{name:"過去問（基礎編）",U:"問",k:"p",list:()=>PITEMS},
  oyo:{name:"過去問（応用編）",U:"問",k:"o",list:()=>OITEMS}};
const modeOfId=id=>/-o\d+$/.test(id)?"oyo":/-k\d+-[^-]+$/.test(id)?"limb":"past";
function setOyo(sets){   // 設例の中の問を平らに並べ、試験回・科目・設例への参照を付ける
  OITEMS=sets.flatMap(s=>s.qs.map(q=>Object.assign(q,{year:s.year,round:s.round,cat:q.sub[0],set:s})));
  OBYID=new Map(OITEMS.map(x=>[x.id,x]));}
let itemsLoaded;                                      // 3つのデータを読み終えたら、全部読めたかどうか（true/false）で解決
const itemsLoadedP=new Promise(r=>itemsLoaded=r);
async function loadItems(){
  let pastOk=false,oyoOk=false;
  try{
    const r=await fetch("questions.json",{cache:"no-cache"});
    if(!r.ok)throw new Error(r.status);
    ITEMS=(await r.json()).filter(x=>x&&x.id);
    BYID=new Map(ITEMS.map(x=>[x.id,x]));
    dataState="ok";
    try{   // 過去問モードのデータ（読めなくても一問一答は使える）
      const pr=await fetch("past.json",{cache:"no-cache"});
      if(pr.ok){PITEMS=(await pr.json()).filter(x=>x&&x.id);PBYID=new Map(PITEMS.map(x=>[x.id,x]));pastOk=true;}
    }catch{}
    try{const or=await fetch("oyo.json",{cache:"no-cache"});if(or.ok){setOyo(await or.json());oyoOk=true;}}catch{}   // 応用編（読めなくてもほかは使える）
  }catch(e){dataState="error";}
  itemsLoaded(dataState==="ok"&&pastOk&&oyoOk);
  render();}
