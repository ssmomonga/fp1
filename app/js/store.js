/* FP1級 過去問ドリル：解答履歴・フラグ・得点・日ごとの記録の保存と同期（claude.ai の db／Firebase／端末）、苦手度、PWA 版の起動 */
"use strict";
/* ---------- 解答履歴（実施回ごとに1ドキュメント、各肢の直近8回） ----------
   doc "h-202601" = { h: { "202601-k01-1": [[1, 1767225600], [0, ...]] } }  (古い→新しい) */
/* 通信を減らすため、○×・フラグの変更はいったん端末内（pending）にため、「次の肢へ」などでまとめてサーバーに書き込む。
   pending はブラウザを閉じても失われないよう localStorage（fp1.pending）にも保存し、次回起動時に送る。 */
const PKEY="fp1.pending";
const SCORE_MAX=8;
/* 履歴（h-<年度回>）以外の記録。どれも1つの記録にまとめて保存する。
   doc＝記録名、k＝記録の中のキー（pending と書き出しでも同じキー）、p＝Hist の中の名前 */
const SINGLE_DOCS=[
  {doc:"flags", k:"f",p:"flags"},    // 旧フラグ（読むだけ。2026-12-13 まで）
  {doc:"levels",k:"l",p:"levels"},   // フラグ（理解度 0〜3）
  {doc:"scores",k:"s",p:"scores"},   // 過去問の1回分の得点
  {doc:"daily", k:"d",p:"daily"}];   // 日ごとの記録
/* 端末に保存するときのキー（db が使えないとき） */
const LOCAL_KEYS={docs:"fp1.hist",flags:"fp1.flags",levels:"fp1.levels",scores:"fp1.scores",daily:"fp1.daily"};
const emptyPending=()=>({h:{},f:{},l:{},s:{},d:{}});
const nowSec=()=>Math.floor(Date.now()/1000);
/* 時刻で重複を除いて古い順に並べ、新しいほうから max 件を残す */
function mergeByTime(a,b,timeOf,keyOf,max){
  const seen=new Set();
  return [...a,...b].sort((x,y)=>timeOf(x)-timeOf(y))
    .filter(x=>{const k=keyOf(x);if(seen.has(k))return false;seen.add(k);return true;}).slice(-max);}

const Hist={
  mode:"none",          // "db"（サーバー）／"local"（端末）
  docs:{},              // 履歴 { "<年度回>": { "<id>": [[正誤,時刻],…] } }
  flags:{},levels:{},scores:{},daily:{},
  hasDoc:{},            // サーバーに記録があるか（無ければ初回は set で全体を書く）
  exists:new Set(),     // サーバーにある履歴の年度回
  col:null,loaded:false,
  pending:emptyPending(),flushing:false,
  sending:emptyPending(),   // 送信中でまだ返事が来ていない変更。返事が来るまで捨てない

  async init(){
    this.readyP=new Promise(r=>this._ready=r);   // サーバーの履歴を読めたら true、読めなければ false で解決
    let db=null,uid=null;
    try{
      if(window.claude?.use){db=await claude.use("db");const user=await claude.use("user");uid=user?await user.id():null;}
    }catch{}
    let col=null,label="履歴はあなた専用の領域に保存";
    if(db&&uid)col=db.collection("data/users/"+uid);
    else if(IS_PWA&&window.FP1_FIREBASE){
      const fb=await FB.start(window.FP1_FIREBASE);
      if(fb&&fb.user){col=fb.col;label="履歴を同期中（"+(fb.user.email||"Googleアカウント")+"）";}
    }
    if(!col){
      this.mode="local";
      for(const[p,key]of Object.entries(LOCAL_KEYS))this[p]=lsGet(key,{});
      this.loaded=true;
      setNote(IS_PWA&&window.FP1_FIREBASE?"ログインしていません（この端末にのみ保存）":"履歴はこのブラウザにのみ保存");
      this._ready(false);render();return;
    }
    this.mode="db";this.col=col;
    const pd=lsGet(PKEY,null);
    if(pd&&typeof pd==="object")for(const k of Object.keys(this.pending))this.pending[k]=pd[k]||{};
    let first=true;
    const timer=setTimeout(()=>{if(!this.loaded)setNote("履歴の保存先に接続できません");},10000);
    this.col.onSnapshot(snap=>{
      if(!snap.metadata.fromCache)clearTimeout(timer);
      const docs={},single={},ex=new Set();
      for(const s of snap.docs){
        if(s.id.startsWith("h-")){const ek=s.id.slice(2);docs[ek]=s.data()?.h||{};ex.add(ek);continue;}
        const D=SINGLE_DOCS.find(x=>x.doc===s.id);
        if(D)single[D.doc]=s.data()?.[D.k]||{};
      }
      // 未送信の変更を上に重ねる
      // （送信中の分も重ねる。1つ目の書き込みの通知が届いた時点では、残りの記録はまだサーバーに無い）
      for(const P of[this.sending,this.pending])for(const[ek,m]of Object.entries(P.h))docs[ek]={...(docs[ek]||{}),...m};
      this.docs=docs;this.exists=ex;
      for(const D of SINGLE_DOCS){this[D.p]={...(single[D.doc]||{}),...this.sending[D.k],...this.pending[D.k]};this.hasDoc[D.doc]=D.doc in single;}
      this.loaded=true;setNote(label);
      if(first&&!snap.metadata.fromCache){   // 前回送れなかった分を送る
        first=false;this._ready(true);if(this.hasPending())this.flush();}
      if(!quiz||quiz.done)render();
    },e=>{clearTimeout(timer);this.loaded=true;this._ready(false);setNote("履歴の保存先エラー（"+e.code+"）");render();});
  },

  get(id){return(this.docs[id.slice(0,6)]?.[id]||[]).slice(-HIST_MAX);},   // 以前の10回分が残っていても新しい8回だけ使う（保存は次に解いたとき8回になる）
  /* 変更を残す。サーバーのときは pending を端末に保存（送信は flush）、端末のときは指定した記録を保存 */
  persist(...props){
    if(this.mode==="db")this.savePending();
    else for(const p of props)lsSet(LOCAL_KEYS[p],this[p]);},
  /* 送信中の分も一緒に端末へ残す（送信中に閉じても次回起動時に送り直せるように） */
  savePending(){
    const all=emptyPending();
    for(const P of[this.sending,this.pending])for(const k of Object.keys(all))
      for(const[id,v]of Object.entries(P[k]))all[k][id]=k==="h"?{...(all.h[id]||{}),...v}:v;
    lsSet(PKEY,all);},
  hasPending(){return Object.values(this.pending).some(m=>Object.keys(m||{}).length>0);},
  /* 1つの記録の1項目を書き換える（通信しない） */
  setOne(p,k,key,v){
    this[p][key]=v;
    if(this.mode==="db")this.pending[k][key]=v;},

  exportData(){return{app:"fp1",v:1,exportedAt:new Date().toISOString(),h:this.docs,f:this.flags,l:this.levels,s:this.scores,d:this.daily};},
  /* 取り込み。履歴と得点は時刻で重複を除いて合わせ、直近の回（履歴・得点とも8回）を残す。フラグは取り込む側の値で上書き。
     日ごとの記録は解答数の多いほうを残す（二重に数えない）。戻り値は取り込んだ履歴の件数 */
  async importData(o){
    if(!o||o.app!=="fp1"||typeof o.h!=="object")throw new Error("形式が違います");
    let n=0;
    for(const[ek,m]of Object.entries(o.h||{})){
      if(!/^\d{6}$/.test(ek)||typeof m!=="object")continue;
      for(const[id,arr]of Object.entries(m)){
        if(!Array.isArray(arr)||!hasItem(id))continue;
        const valid=arr.filter(x=>Array.isArray(x)&&(x[0]===0||x[0]===1)&&typeof x[1]==="number");
        const all=mergeByTime(this.get(id),valid,x=>x[1],x=>x[0]+":"+x[1],HIST_MAX);
        this.docs[ek]={...(this.docs[ek]||{}),[id]:all};
        if(this.mode==="db")(this.pending.h[ek]=this.pending.h[ek]||{})[id]=all;
        n++;}}
    for(const[id,v]of Object.entries(o.f||{}))if(hasItem(id)&&(v===0||v===1))this.setOne("flags","f",id,v);
    for(const[id,v]of Object.entries(o.l||{}))if(hasItem(id)&&[0,1,2,3].includes(v))this.setOne("levels","l",id,v);
    for(const[ek,arr]of Object.entries(o.s||{})){
      if(!/^\d{6}o?$/.test(ek)||!Array.isArray(arr))continue;
      const valid=arr.filter(x=>x&&typeof x.c==="number"&&typeof x.n==="number"&&typeof x.t==="number");
      this.setOne("scores","s",ek,mergeByTime(this.scores[ek]||[],valid,x=>x.t,x=>x.t,SCORE_MAX));}
    for(const[day,v]of Object.entries(o.d||{})){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!v||typeof v!=="object")continue;
      const cur=this.daily[day]||{},nv={...cur};
      for(const m of["l","p","o"]){
        const cnt=+v[m]||0,okN=+v[m+"o"]||0;
        if(cnt>(+cur[m]||0)){nv[m]=cnt;nv[m+"o"]=Math.min(okN,cnt);}}
      for(const m of["fl","fp","fo"])if(cur[m]==null&&typeof v[m]==="number")nv[m]=v[m];   // フラグ総数は、こちらに無い日だけ取り込む
      this.setOne("daily","d",day,nv);}
    this.persist(...Object.keys(LOCAL_KEYS));
    if(this.mode==="db")await this.flush();
    return n;},

  addScore(ek,score){   // 1回分を解き終えたときの得点。通信しない（次の flush で送る）
    this.setOne("scores","s",ek,[...(this.scores[ek]||[]),{...score,t:nowSec()}].slice(-SCORE_MAX));
    this.persist("scores");},
  setHist(id,arr){
    const ek=id.slice(0,6);
    this.docs[ek]={...(this.docs[ek]||{}),[id]:arr};
    if(this.mode==="db")(this.pending.h[ek]=this.pending.h[ek]||{})[id]=arr;},
  amendLast(id,ok){   // 直前の記録の正誤を直す（応用編で自分で○×を直したとき）。日ごとの正解数も合わせる
    const arr=this.get(id),last=arr[arr.length-1];
    if(!last||!!last[0]===ok)return;
    this.setHist(id,[...arr.slice(0,-1),[ok?1:0,last[1]]]);
    const day=dayKey(new Date(last[1]*1000)),m=MODES[modeOfId(id)].k,cur=this.daily[day]||{};
    this.setOne("daily","d",day,{...cur,[m+"o"]:Math.max(0,(+cur[m+"o"]||0)+(ok?1:-1))});
    this.persist("docs","daily");},
  record(id,ok){   // 解答を1つ記録する。通信しない
    this.setHist(id,[...this.get(id),[ok?1:0,nowSec()]].slice(-HIST_MAX));
    // 日ごとの解答数・正解数（端末の日付）
    const day=dayKey(new Date()),m=MODES[modeOfId(id)].k,cur=this.daily[day]||{};
    this.setOne("daily","d",day,{...cur,[m]:(+cur[m]||0)+1,[m+"o"]:(+cur[m+"o"]||0)+(ok?1:0)});
    this.persist("docs","daily");},
  // フラグ＝理解度 0〜3（2026-12-14 から）。levels に記録が無い肢は、旧フラグから決める（フラグあり＝3・外した肢＝2）。旧 flags の記録は変えない
  level(id){
    const v=this.levels[id];
    if(v===0||v===1||v===2||v===3)return v;
    return this.flags[id]===0?2:3;},
  setLevel(id,v){   // 通信しない
    this.setOne("levels","l",id,v);this.persist("levels");return v;},
  // 今日のフラグ総数（理解度の合計）を日ごとの記録に残す。fl＝一問一答の肢、fp＝過去問の問題、fo＝応用編の問。値が変わったときだけ書く（通信は次の flush）
  snapFlags(){
    if(!this.loaded||!ITEMS.length)return;
    const day=dayKey(new Date()),cur=this.daily[day]||{},nv={...cur};
    for(const M of Object.values(MODES))if(M.list().length)nv["f"+M.k]=M.list().reduce((a,it)=>a+this.level(it.id),0);
    if(Object.keys(nv).every(k=>nv[k]===cur[k]))return;
    this.setOne("daily","d",day,nv);this.persist("daily");},

  /* ためた変更をまとめて書き込む（変更のあった記録だけ。履歴は試験回ごと、ほかは1つの記録）。失敗分は pending に戻して次の機会に再送 */
  async flush(){
    if(this.mode!=="db"||this.flushing||!this.hasPending())return;
    this.flushing=true;
    const snap=this.sending=this.pending;this.pending=emptyPending();
    const fail=emptyPending();let failed=false;
    for(const[ek,m]of Object.entries(snap.h)){
      if(!(ek in snap.h))continue;   // 送信中にリセットされた
      try{
        const ref=this.col.doc("h-"+ek);
        if(this.exists.has(ek))await ref.update({h:m});
        else{await ref.set({h:{...(this.docs[ek]||{}),...m}});this.exists.add(ek);}
      }catch(e){fail.h[ek]=m;failed=true;}}
    for(const D of SINGLE_DOCS){
      const m=snap[D.k];if(!Object.keys(m).length)continue;
      try{
        const ref=this.col.doc(D.doc);
        if(this.hasDoc[D.doc])await ref.update({[D.k]:m});
        else{await ref.set({[D.k]:{...this[D.p],...m}});this.hasDoc[D.doc]=true;}
      }catch(e){fail[D.k]=m;failed=true;}}
    if(failed){
      for(const[ek,m]of Object.entries(fail.h))if(ek in snap.h)this.pending.h[ek]={...m,...(this.pending.h[ek]||{})};
      for(const D of SINGLE_DOCS)this.pending[D.k]={...fail[D.k],...this.pending[D.k]};
      toast("履歴を保存できませんでした。次の操作のときに再送します");}
    this.sending=emptyPending();this.savePending();
    this.flushing=false;},

  async clearAll(){   // 解答履歴をすべて消し、フラグ（理解度）も初期状態（すべて 3）に戻す（2026-12-15）
    this.pending.h={};for(const ek of Object.keys(this.sending.h))delete this.sending.h[ek];this.savePending();
    if(this.mode==="db"){for(const ek of Object.keys(this.docs))await this.col.doc("h-"+ek).delete();this.exists=new Set();}
    this.docs={};this.persist("docs");
    await this.setAllLevels(()=>3);},
  async setAllLevels(fn){   // 一問一答の全肢と過去問の全問題のフラグを fn(今の値) にして、すぐ書き込む
    let n=0;
    for(const it of[...ITEMS,...PITEMS,...OITEMS]){
      const v=Math.max(0,Math.min(3,fn(this.level(it.id))));
      if(this.levels[it.id]!==v){this.setOne("levels","l",it.id,v);n++;}}
    this.persist("levels");
    if(this.mode==="db")await this.flush();
    return n;}
};
// 画面を閉じる・別アプリに切り替えるときは、未送信分を送っておく（送れなくても次回起動時に送る）
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")Hist.flush();});
/* 1つの肢（問題）の直近8回: n＝解答数、ok＝正解数、last＝前回の正誤、arr＝履歴 */
function statOf(id){
  const a=Hist.get(id),n=a.length,ok=a.reduce((s,x)=>s+x[0],0);
  return{n,ok,last:n?(a[n-1][0]?"ok":"ng"):null,arr:a};}
const dayKey=d=>`${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;   // 端末の日付 "YYYY-MM-DD"
/* 日ごとの解答数 {日付: {n, ok}}：記録（daily）があればそれを、記録を始める前の日は解答履歴（各肢の直近8回）から数えた値を使う。
   両方ある日は解答数の多いほう */
function dailyStats(mode){
  const out={},m=MODES[mode].k;
  for(const docm of Object.values(Hist.docs))for(const[id,arr]of Object.entries(docm||{})){
    if(modeOfId(id)!==mode||!Array.isArray(arr))continue;
    for(const x of arr){
      if(!Array.isArray(x))continue;
      const k=dayKey(new Date(x[1]*1000)),o=out[k]||(out[k]={n:0,ok:0});
      o.n++;o.ok+=x[0]?1:0;}}
  for(const[k,v]of Object.entries(Hist.daily||{})){
    const n=+v?.[m]||0;
    if(n&&n>=(out[k]?.n||0))out[k]={n,ok:+v[m+"o"]||0};}
  return out;}
/* 苦手度（0〜1）。直近8回の誤答率（新しい解答ほど重い。1つ前ごとに重み0.75倍）を 0.6、フラグの数（0〜3）を 0.4 の割合で合わせる。
   解答が少ない肢は誤答率を0.5に寄せる（1回だけの結果で極端にならないように）。まだ解いていない肢は誤答率0.5 */
function weakness(id){
  const a=Hist.get(id),n=a.length;
  let e=0.5;
  if(n){
    let ws=0,we=0;
    a.forEach((x,i)=>{const w=Math.pow(0.75,n-1-i);ws+=w;we+=w*(x[0]?0:1);});
    const c=Math.min(1,n/3);
    e=(we/ws)*c+0.5*(1-c);}
  return 0.6*e+0.4*Hist.level(id)/3;}
/* 最近正解した問題を出にくくする割合（2026-12-23）。最後の解答が正解なら、正解した直後は 0.1、7日かけて 1 に戻る。
   最後の解答が不正解、または未解答なら下げない（1）。苦手度の表示は変えない */
const REST_DAYS=7;
function restFactor(id,now=nowSec()){
  const a=Hist.get(id),last=a[a.length-1];
  if(!last||!last[0])return 1;
  return 0.1+0.9*Math.min(1,Math.max(0,now-last[1])/(REST_DAYS*86400));}
const pickWeight=id=>(0.05+weakness(id)**2)*restFactor(id);   // 選ばれやすさ
/* 苦手度で重み付けした無作為抽出（重み＝（0.05＋苦手度²）×最近正解した問題を下げる割合。重複なし。Efraimidis–Spirakis 法）。選ばれやすいものほど前に並ぶ */
function weakPick(list,n,w=it=>pickWeight(it.id)){
  return list.map(it=>({it,k:Math.log(Math.random())/w(it)}))
    .sort((a,b)=>b.k-a.k).slice(0,n).map(x=>x.it);}

/* ---------- PWA 版（GitHub Pages で公開）用 ---------- */
// claude.ai の中では iframe に埋め込まれるので、最上位で開かれ claude 実行環境がないときだけ PWA 版として動く
const IS_PWA=(()=>{try{return window.self===window.top&&!window.claude;}catch{return false;}})();
const PWA_URL="https://ssmomonga.github.io/fp1/";
const IS_STANDALONE=(()=>{try{return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;}catch{return false;}})();
let installPrompt=null;
function loadScript(src){
  return new Promise((ok,ng)=>{
    const e=document.createElement("script");
    e.src=src;e.onload=ok;e.onerror=()=>ng(new Error("読み込み失敗: "+src));
    document.head.append(e);});}
const FB={user:null,auth:null,
  async start(cfg){   // Firebase（Google ログイン＋Firestore）。users/<uid>/fp1/ 配下に claude.ai 版と同じ形で保存
    try{
      const V="https://www.gstatic.com/firebasejs/10.12.2/";
      await loadScript(V+"firebase-app-compat.js");
      await Promise.all([loadScript(V+"firebase-auth-compat.js"),loadScript(V+"firebase-firestore-compat.js")]);
      if(!firebase.apps.length)firebase.initializeApp(cfg);
      this.auth=firebase.auth();const fs=firebase.firestore();
      try{await fs.enablePersistence({synchronizeTabs:true});}catch{}   // オフラインでも読み書きでき、つながったときに送られる
      try{await this.auth.getRedirectResult();}catch{}
      const user=await new Promise(res=>{const off=this.auth.onAuthStateChanged(u=>{off();res(u);});});
      this.user=user;if(!user)return{user:null};
      const c=fs.collection("users/"+user.uid+"/fp1");
      // Firestore は「配列の中の配列」を保存できないため、履歴 [[正誤,時刻],…] は 時刻×2＋正誤 の数値の配列にして保存し、読むときに戻す
      const mapH=(d,f)=>{   // 記録 d の履歴 h の各配列の要素を f で変換する
        if(!d||typeof d.h!=="object")return d;
        const h={};
        for(const[id,a]of Object.entries(d.h))h[id]=Array.isArray(a)?a.map(f):a;
        return{...d,h};};
      const enc=d=>mapH(d,x=>Array.isArray(x)?x[1]*2+(x[0]?1:0):x);
      const dec=d=>mapH(d,n=>typeof n==="number"?[n%2,Math.floor(n/2)]:n);
      // claude.ai の db と同じ形の窓口にする（書き込みはすべて merge）
      const col={
        doc:id=>{const r=c.doc(id);return{set:d=>r.set(enc(d),{merge:true}),update:d=>r.set(enc(d),{merge:true}),delete:()=>r.delete()};},
        onSnapshot:(next,err)=>c.onSnapshot(snap=>next({metadata:snap.metadata,docs:snap.docs.map(x=>({id:x.id,data:()=>dec(x.data())}))}),err)};
      return{user,col};
    }catch(e){console.warn(e);setNote("同期を開始できませんでした（この端末にのみ保存）");return null;}},
  async signIn(){
    const p=new firebase.auth.GoogleAuthProvider();
    try{await this.auth.signInWithPopup(p);location.reload();}
    catch(e){if(/popup/.test(e?.code||""))await this.auth.signInWithRedirect(p);else toast("ログインできませんでした（"+(e?.code||"error")+"）");}},
  async signOut(){await Hist.flush();await this.auth.signOut();location.reload();}
};
function setupPWA(){
  if(!IS_PWA)return;
  const add=(tag,attrs)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);document.head.append(e);};
  if(!document.querySelector('link[rel="manifest"]'))add("link",{rel:"manifest",href:"manifest.webmanifest"});
  add("link",{rel:"apple-touch-icon",href:"icons/apple-touch-icon.png"});
  add("meta",{name:"theme-color",content:"#2f4fa8"});
  if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(e=>console.warn(e));
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;render();});
  window.addEventListener("appinstalled",()=>{installPrompt=null;toast("インストールしました");render();});
}
async function boot(){
  setupPWA();
  if(IS_PWA){try{await loadScript("firebase-config.js");}catch{}}
  // 未ログインのまま端末に記録した履歴は、ログイン後に一度だけ同期側へ取り込む
  await Hist.init();
  if(IS_PWA&&FB.user&&Hist.mode==="db"){
    const ok=await Promise.race([Hist.readyP,new Promise(r=>setTimeout(()=>r(false),15000))]);
    if(!ok)return;   // サーバーの履歴を読めないうちは取り込まない（上書きを防ぐ）
    // importData は問題データに無い id を読み飛ばすので、全部読めてから取り込む。読めなければ端末の履歴を残し、次に開いたときに取り込む
    if(!await itemsLoadedP)return;
    const loc=Object.fromEntries(Object.entries(LOCAL_KEYS).map(([p,key])=>[p,lsGet(key,null)||{}]));
    if(!Object.values(loc).some(m=>Object.keys(m).length))return;
    try{
      lsSet("fp1.preLogin",{...loc,savedAt:nowSec()});   // 取り込む前の控え（アプリでは使わない。直近の1回分だけ）
      const n=await Hist.importData(onlyMissing(loc));
      for(const key of Object.values(LOCAL_KEYS))try{localStorage.removeItem(key);}catch{}
      toast(n?`この端末の履歴（${n}肢分）を同期しました`:"この端末の記録を同期しました");render();
    }catch(e){console.warn(e);}}
}
/* 未ログイン時の記録 loc から、同期側に無い分だけを取り出して importData の形にする（2026-12-27 ユーザー指示。同期側の値は上書きしない）。
   履歴と得点は importData が時刻で合わせるのでそのまま渡す */
function onlyMissing(loc){
  const pick=(m,f)=>Object.fromEntries(Object.entries(m).filter(([k,v])=>f(k,v)));
  const noLevel=id=>Hist.levels[id]==null&&Hist.flags[id]==null;   // 理解度も旧フラグも無い
  const firstSync=!Object.keys(Hist.levels).length&&!Object.keys(Hist.flags).length;
  const d={};
  for(const[day,v]of Object.entries(loc.daily)){
    if(!v||typeof v!=="object")continue;
    const cur=Hist.daily[day]||{},nv={};
    for(const m of["l","p","o"])if(v[m]&&!cur[m]){nv[m]=v[m];nv[m+"o"]=v[m+"o"];}
    // フラグ総数は端末側のフラグの合計なので、同期側にまだフラグが1つも無い（初めて同期する）ときだけ取り込む
    if(firstSync)for(const m of["fl","fp","fo"])if(v[m]!=null)nv[m]=v[m];
    if(Object.keys(nv).length)d[day]=nv;}
  return{app:"fp1",h:loc.docs,f:pick(loc.flags,noLevel),l:pick(loc.levels,noLevel),s:loc.scores,d};}
function accountPanel(){   // PWA 版で同期が設定済みかつ未ログインのとき、出題画面の上に出す
  if(!IS_PWA||!window.FP1_FIREBASE||FB.user||!FB.auth)return null;
  return h("div",{class:"panel resume"},h("span",{class:"msg",text:"Google アカウントでログインすると、スマホとパソコンで解答履歴とフラグを同期できます。"}),
    h("button",{class:"btn primary",text:"Google でログイン",onclick:()=>FB.signIn()}));}
