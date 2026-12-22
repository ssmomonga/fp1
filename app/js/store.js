/* FP1級 過去問ドリル：解答履歴・フラグ・得点・日ごとの記録の保存と同期（claude.ai の db／Firebase／端末）、苦手度、PWA 版の起動 */
"use strict";
/* ---------- 解答履歴（実施回ごとに1ドキュメント、各肢の直近10回） ----------
   doc "h-202601" = { h: { "202601-k01-1": [[1, 1767225600], [0, ...]] } }  (古い→新しい) */
/* 通信を減らすため、○×・フラグの変更はいったん端末内（pending）にため、「次の肢へ」などでまとめてサーバーに書き込む。
   pending はブラウザを閉じても失われないよう localStorage（fp1.pending）にも保存し、次回起動時に送る。 */
const PKEY="fp1.pending";
const SCORE_MAX=10;
const Hist={mode:"none",docs:{},flags:{},flagDoc:false,levels:{},levelDoc:false,scores:{},scoreDoc:false,daily:{},dailyDoc:false,exists:new Set(),col:null,loaded:false,
  pending:{h:{},f:{},l:{},s:{},d:{}},flushing:false,
  async init(){
    this.readyP=new Promise(r=>this._ready=r);   // サーバーの履歴を読み終えたら解決
    let db=null,uid=null;
    try{if(window.claude?.use){db=await claude.use("db");const user=await claude.use("user");uid=user?await user.id():null;}}catch{}
    let col=null,label="履歴はあなた専用の領域に保存";
    if(db&&uid)col=db.collection("data/users/"+uid);
    else if(IS_PWA&&window.FP1_FIREBASE){
      const fb=await FB.start(window.FP1_FIREBASE);
      if(fb&&fb.user){col=fb.col;label="履歴を同期中（"+(fb.user.email||"Googleアカウント")+"）";}
    }
    if(col){
      this.mode="db";this.col=col;
      const pd=lsGet(PKEY,null);if(pd&&typeof pd==="object")this.pending={h:pd.h||{},f:pd.f||{},l:pd.l||{},s:pd.s||{},d:pd.d||{}};
      let first=true;
      const timer=setTimeout(()=>{if(!this.loaded){setNote("履歴の保存先に接続できません");}},10000);
      this.col.onSnapshot(snap=>{
        if(!snap.metadata.fromCache)clearTimeout(timer);
        const d={};let fl={},hasFl=false,lv={},hasLv=false,sc={},hasSc=false,dy={},hasDy=false;const ex=new Set();
        for(const s of snap.docs){if(s.id.startsWith("h-")){d[s.id.slice(2)]=s.data()?.h||{};ex.add(s.id.slice(2));}else if(s.id==="flags"){fl=s.data()?.f||{};hasFl=true;}else if(s.id==="levels"){lv=s.data()?.l||{};hasLv=true;}else if(s.id==="scores"){sc=s.data()?.s||{};hasSc=true;}else if(s.id==="daily"){dy=s.data()?.d||{};hasDy=true;}}
        for(const[ek,m]of Object.entries(this.pending.h))d[ek]={...(d[ek]||{}),...m};   // 未送信の変更を上に重ねる
        this.docs=d;this.flags={...fl,...this.pending.f};this.flagDoc=hasFl;this.levels={...lv,...this.pending.l};this.levelDoc=hasLv;this.scores={...sc,...this.pending.s};this.scoreDoc=hasSc;this.daily={...dy,...this.pending.d};this.dailyDoc=hasDy;this.exists=ex;
        this.loaded=true;setNote(label);
        if(first&&!snap.metadata.fromCache){first=false;this._ready();if(this.hasPending())this.flush();}  // 前回送れなかった分
        if(!quiz||quiz.done)render();
      },e=>{clearTimeout(timer);this.loaded=true;this._ready();setNote("履歴の保存先エラー（"+e.code+"）");render();});
    }else{this.mode="local";this.docs=lsGet("fp1.hist",{});this.flags=lsGet("fp1.flags",{});this.levels=lsGet("fp1.levels",{});this.scores=lsGet("fp1.scores",{});this.daily=lsGet("fp1.daily",{});this.loaded=true;
      setNote(IS_PWA&&window.FP1_FIREBASE?"ログインしていません（この端末にのみ保存）":"履歴はこのブラウザにのみ保存");this._ready();render();}
  },
  get(id){return this.docs[id.slice(0,6)]?.[id]||[];},
  exportData(){return{app:"fp1",v:1,exportedAt:new Date().toISOString(),h:this.docs,f:this.flags,l:this.levels,s:this.scores,d:this.daily};},
  async importData(o){   // 同じ肢の履歴は時刻で重複を除いて合わせ、直近10回を残す。フラグ（理解度）は取り込む側の値で上書き
    if(!o||o.app!=="fp1"||typeof o.h!=="object")throw new Error("形式が違います");
    let n=0;
    for(const[ek,m]of Object.entries(o.h||{})){if(!/^\d{6}$/.test(ek)||typeof m!=="object")continue;
      for(const[id,arr]of Object.entries(m)){if(!Array.isArray(arr)||!hasItem(id))continue;
        const seen=new Set(),all=[...this.get(id),...arr].filter(x=>Array.isArray(x)&&(x[0]===0||x[0]===1)&&typeof x[1]==="number")
          .sort((a,b)=>a[1]-b[1]).filter(x=>{const k=x[0]+":"+x[1];if(seen.has(k))return false;seen.add(k);return true;}).slice(-HIST_MAX);
        this.docs[ek]={...(this.docs[ek]||{}),[id]:all};
        if(this.mode==="db")(this.pending.h[ek]=this.pending.h[ek]||{})[id]=all;n++;}}
    for(const[id,v]of Object.entries(o.f||{})){if(!hasItem(id)||(v!==0&&v!==1))continue;this.flags={...this.flags,[id]:v};if(this.mode==="db")this.pending.f[id]=v;}
    for(const[id,v]of Object.entries(o.l||{})){if(!hasItem(id)||![0,1,2,3].includes(v))continue;this.levels={...this.levels,[id]:v};if(this.mode==="db")this.pending.l[id]=v;}
    for(const[ek,arr]of Object.entries(o.s||{})){if(!/^\d{6}$/.test(ek)||!Array.isArray(arr))continue;   // 得点も時刻で重複を除いて直近10回
      const seen=new Set(),all=[...(this.scores[ek]||[]),...arr].filter(x=>x&&typeof x.c==="number"&&typeof x.n==="number"&&typeof x.t==="number")
        .sort((a,b)=>a.t-b.t).filter(x=>{if(seen.has(x.t))return false;seen.add(x.t);return true;}).slice(-SCORE_MAX);
      this.scores={...this.scores,[ek]:all};if(this.mode==="db")this.pending.s[ek]=all;}
    for(const[day,v]of Object.entries(o.d||{})){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!v||typeof v!=="object")continue;   // 日ごとの記録は大きいほうを残す（二重に数えない）
      const cur=this.daily[day]||{},nv={...cur};
      for(const m of["l","p"]){const n=+v[m]||0,o2=+v[m+"o"]||0;if(n>(+cur[m]||0)){nv[m]=n;nv[m+"o"]=Math.min(o2,n);}}
      for(const m of["fl","fp"])if(cur[m]==null&&typeof v[m]==="number")nv[m]=v[m];   // フラグ総数は、こちらに無い日だけ取り込む
      this.daily={...this.daily,[day]:nv};if(this.mode==="db")this.pending.d[day]=nv;}
    if(this.mode==="db"){this.savePending();await this.flush();}else{lsSet("fp1.hist",this.docs);lsSet("fp1.flags",this.flags);lsSet("fp1.levels",this.levels);lsSet("fp1.scores",this.scores);lsSet("fp1.daily",this.daily);}
    return n;},
  hasPending(){return Object.keys(this.pending.h).length>0||Object.keys(this.pending.f).length>0||Object.keys(this.pending.l||{}).length>0||Object.keys(this.pending.s||{}).length>0||Object.keys(this.pending.d||{}).length>0;},
  addScore(ek,c,n){   // 1回分を解き終えたときの得点。通信しない（次の flush で送る）
    const arr=[...(this.scores[ek]||[]),{c,n,t:Math.floor(Date.now()/1000)}].slice(-SCORE_MAX);
    this.scores={...this.scores,[ek]:arr};
    if(this.mode==="db"){this.pending.s[ek]=arr;this.savePending();}else lsSet("fp1.scores",this.scores);},
  savePending(){lsSet(PKEY,this.pending);},
  record(id,ok){   // 通信しない
    const ek=id.slice(0,6);const arr=[...this.get(id),[ok?1:0,Math.floor(Date.now()/1000)]].slice(-HIST_MAX);
    this.docs[ek]={...(this.docs[ek]||{}),[id]:arr};
    const day=dayKey(new Date()),m=isPastId(id)?"p":"l",cur=this.daily[day]||{};   // 日ごとの解答数・正解数（端末の日付）
    const nv={...cur,[m]:(+cur[m]||0)+1,[m+"o"]:(+cur[m+"o"]||0)+(ok?1:0)};this.daily={...this.daily,[day]:nv};
    if(this.mode==="db"){(this.pending.h[ek]=this.pending.h[ek]||{})[id]=arr;this.pending.d[day]=nv;this.savePending();}
    else{lsSet("fp1.hist",this.docs);lsSet("fp1.daily",this.daily);}},
  // フラグ＝理解度 0〜3（2026-12-14 から）。levels に記録が無い肢は、旧フラグから決める（フラグあり＝3・外した肢＝2）。旧 flags の記録は変えない
  level(id){const v=this.levels[id];if(v===0||v===1||v===2||v===3)return v;return this.flags[id]===0?2:3;},
  // 今日のフラグ総数（理解度の合計）を日ごとの記録に残す。fl＝一問一答の肢、fp＝過去問の問題。値が変わったときだけ書く（通信は次の flush）
  snapFlags(){
    if(!this.loaded||!ITEMS.length)return;
    let fl=0,fp=0;for(const it of ITEMS)fl+=this.level(it.id);for(const it of PITEMS)fp+=this.level(it.id);
    const day=dayKey(new Date()),cur=this.daily[day]||{};
    if(cur.fl===fl&&(cur.fp===fp||!PITEMS.length))return;
    const nv={...cur,fl};if(PITEMS.length)nv.fp=fp;this.daily={...this.daily,[day]:nv};
    if(this.mode==="db"){this.pending.d[day]=nv;this.savePending();}else lsSet("fp1.daily",this.daily);},
  setLevel(id,v){   // 通信しない
    this.levels={...this.levels,[id]:v};
    if(this.mode==="db"){this.pending.l[id]=v;this.savePending();}
    else lsSet("fp1.levels",this.levels);
    return v;},
  async flush(){   // ためた変更をまとめて書き込む（変更のあった記録だけ。履歴は試験回ごと、フラグは1つの記録）
    if(this.mode!=="db"||this.flushing||!this.hasPending())return;
    this.flushing=true;
    const snapH=this.pending.h,snapF=this.pending.f,snapL=this.pending.l||{},snapS=this.pending.s||{},snapD=this.pending.d||{};this.pending={h:{},f:{},l:{},s:{},d:{}};this.savePending();
    const failH={};let failF=null,failL=null,failS=null,failD=null;
    for(const[ek,m]of Object.entries(snapH)){
      try{const ref=this.col.doc("h-"+ek);
        if(this.exists.has(ek))await ref.update({h:m});else{await ref.set({h:this.docs[ek]||m});this.exists.add(ek);}}
      catch(e){failH[ek]=m;}}
    if(Object.keys(snapF).length){
      try{const ref=this.col.doc("flags");
        if(this.flagDoc)await ref.update({f:snapF});else{await ref.set({f:this.flags});this.flagDoc=true;}}
      catch(e){failF=snapF;}}
    if(Object.keys(snapL).length){
      try{const ref=this.col.doc("levels");
        if(this.levelDoc)await ref.update({l:snapL});else{await ref.set({l:this.levels});this.levelDoc=true;}}
      catch(e){failL=snapL;}}
    if(Object.keys(snapS).length){
      try{const ref=this.col.doc("scores");
        if(this.scoreDoc)await ref.update({s:snapS});else{await ref.set({s:this.scores});this.scoreDoc=true;}}
      catch(e){failS=snapS;}}
    if(Object.keys(snapD).length){
      try{const ref=this.col.doc("daily");
        if(this.dailyDoc)await ref.update({d:snapD});else{await ref.set({d:this.daily});this.dailyDoc=true;}}
      catch(e){failD=snapD;}}
    if(Object.keys(failH).length||failF||failL||failS||failD){   // 失敗分は戻して次の機会に再送
      for(const[ek,m]of Object.entries(failH))this.pending.h[ek]={...m,...(this.pending.h[ek]||{})};
      if(failF)this.pending.f={...failF,...this.pending.f};
      if(failL)this.pending.l={...failL,...this.pending.l};
      if(failS)this.pending.s={...failS,...this.pending.s};
      if(failD)this.pending.d={...failD,...this.pending.d};
      this.savePending();toast("履歴を保存できませんでした。次の操作のときに再送します");}
    this.flushing=false;},
  async clearAll(){
    this.pending={h:{},f:this.pending.f,l:this.pending.l||{},s:this.pending.s||{},d:this.pending.d||{}};this.savePending();
    if(this.mode==="db"){for(const ek of Object.keys(this.docs))await this.col.doc("h-"+ek).delete();this.exists=new Set();}
    this.docs={};if(this.mode!=="db")lsSet("fp1.hist",{});
    await this.setAllLevels(()=>3);},   // フラグ（理解度）も初期状態（すべて 3）に戻す（2026-12-15）
  async setAllLevels(fn){   // 一問一答の全肢と過去問の全問題のフラグを fn(今の値) にして、すぐ書き込む
    const nv={...this.levels};let n=0;
    for(const it of[...ITEMS,...PITEMS]){const cur=this.level(it.id),v=Math.max(0,Math.min(3,fn(cur)));
      if(this.levels[it.id]!==v){nv[it.id]=v;if(this.mode==="db")this.pending.l[it.id]=v;n++;}}
    this.levels=nv;
    if(this.mode==="db"){this.savePending();await this.flush();}else lsSet("fp1.levels",this.levels);
    return n;}
};
// 画面を閉じる・別アプリに切り替えるときは、未送信分を送っておく（送れなくても次回起動時に送る）
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")Hist.flush();});
function statOf(id){const a=Hist.get(id);const n=a.length,ok=a.reduce((s,x)=>s+x[0],0);
  return{n,ok,rate:n?ok/n*100:null,last:n?(a[n-1][0]?"ok":"ng"):null,arr:a};}
const isPastId=id=>!/-k\d+-[^-]+$/.test(id);   // 肢 id は 202601-k01-1、過去問の問題 id は 202601-k01
const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
/* 日ごとの解答数：記録（daily）があればそれを、記録を始める前の日は解答履歴（各肢の直近10回）から数えた値を使う */
function dailyStats(mode){
  const out={},m=mode==="past"?"p":"l";
  for(const docm of Object.values(Hist.docs))for(const[id,arr]of Object.entries(docm||{})){
    if(isPastId(id)!==(mode==="past")||!Array.isArray(arr))continue;
    for(const x of arr){if(!Array.isArray(x))continue;const k=dayKey(new Date(x[1]*1000));const o=out[k]||(out[k]={n:0,ok:0});o.n++;o.ok+=x[0]?1:0;}}
  for(const[k,v]of Object.entries(Hist.daily||{})){const n=+v?.[m]||0;if(n&&n>=(out[k]?.n||0))out[k]={n,ok:+v[m+"o"]||0};}
  return out;}
/* 苦手度（0〜1）。直近10回の誤答率（新しい解答ほど重い。1つ前ごとに重み0.75倍）を 0.6、フラグの数（0〜3）を 0.4 の割合で合わせる。
   解答が少ない肢は誤答率を0.5に寄せる（1回だけの結果で極端にならないように）。まだ解いていない肢は誤答率0.5 */
function weakness(id){
  const a=Hist.get(id),n=a.length;let e=0.5;
  if(n){let ws=0,we=0;a.forEach((x,i)=>{const w=Math.pow(0.75,n-1-i);ws+=w;we+=w*(x[0]?0:1);});const c=Math.min(1,n/3);e=(we/ws)*c+0.5*(1-c);}
  return 0.6*e+0.4*Hist.level(id)/3;}
/* 苦手度で重み付けした無作為抽出（重み＝0.05＋苦手度²。重複なし）。選ばれやすいものほど前に並ぶ */
function weakPick(list,n){
  return list.map(it=>{const w=0.05+weakness(it.id)**2;return{it,k:Math.log(Math.random())/w};}).sort((a,b)=>b.k-a.k).slice(0,n).map(x=>x.it);}
function rateBucket(r){if(r==null)return null;return r<25?"0":r<50?"25":r<75?"50":"75";}

/* ---------- PWA 版（GitHub Pages で公開）用 ---------- */
// claude.ai の中では iframe に埋め込まれるので、最上位で開かれ claude 実行環境がないときだけ PWA 版として動く
const IS_PWA=(()=>{try{return window.self===window.top&&!window.claude;}catch{return false;}})();
const PWA_URL="https://ssmomonga.github.io/fp1/";
const IS_STANDALONE=(()=>{try{return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;}catch{return false;}})();
let installPrompt=null;
function loadScript(src){return new Promise((ok,ng)=>{const e=document.createElement("script");e.src=src;e.onload=ok;e.onerror=()=>ng(new Error("読み込み失敗: "+src));document.head.append(e);});}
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
      const enc=d=>{if(!d||typeof d.h!=="object")return d;const h={};for(const[id,a]of Object.entries(d.h))h[id]=Array.isArray(a)?a.map(x=>Array.isArray(x)?x[1]*2+(x[0]?1:0):x):a;return{...d,h};};
      const dec=d=>{if(!d||typeof d.h!=="object")return d;const h={};for(const[id,a]of Object.entries(d.h))h[id]=Array.isArray(a)?a.map(n=>typeof n==="number"?[n%2,Math.floor(n/2)]:n):a;return{...d,h};};
      const col={doc:id=>{const r=c.doc(id);return{set:d=>r.set(enc(d),{merge:true}),update:d=>r.set(enc(d),{merge:true}),delete:()=>r.delete()};},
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
    const ok=await Promise.race([Hist.readyP.then(()=>true),new Promise(r=>setTimeout(()=>r(false),15000))]);
    if(!ok)return;   // サーバーの履歴を読めないうちは取り込まない（上書きを防ぐ）
    const lh=lsGet("fp1.hist",null),lf=lsGet("fp1.flags",null);
    if((lh&&Object.keys(lh).length)||(lf&&Object.keys(lf).length)){
      try{const n=await Hist.importData({app:"fp1",h:lh||{},f:lf||{}});try{localStorage.removeItem("fp1.hist");localStorage.removeItem("fp1.flags");}catch{}
        if(n)toast(`この端末の履歴（${n}肢分）を同期しました`);render();}catch(e){console.warn(e);}}}
}
function accountPanel(){   // PWA 版で同期が設定済みかつ未ログインのとき、出題画面の上に出す
  if(!IS_PWA||!window.FP1_FIREBASE||FB.user||!FB.auth)return null;
  return h("div",{class:"panel resume"},h("span",{class:"msg",text:"Google アカウントでログインすると、スマホとパソコンで解答履歴とフラグを同期できます。"}),
    h("button",{class:"btn primary",text:"Google でログイン",onclick:()=>FB.signIn()}));}
