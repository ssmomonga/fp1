/* FP1級 過去問ドリル：使い方・収録情報の画面 */
"use strict";
/* ---------- この問題集について ---------- */
const APP_URL="https://claude.ai/artifact/Dc9MYw4eALmYGxKEGnAjtE";
const IS_ANDROID=/Android/i.test(navigator.userAgent||"");
function copyUrl(){
  const done=()=>toast("URLをコピーしました");
  try{navigator.clipboard.writeText(APP_URL).then(done,()=>selectUrl());}catch{selectUrl();}}
function selectUrl(){const el=document.getElementById("appUrl");if(!el)return;const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);toast("URLを選択しました。長押しでコピーしてください");}
function homePanel(){
  return h("div",{class:"panel",id:"home"},h("h2",{text:"スマホのホーム画面に追加する"}),
    h("p",{class:"hint",text:"ホーム画面にアイコンを置くと、アプリのようにすぐ開けます。解答履歴とフラグはアカウントに保存されるので、ホーム画面から開いても同期されます。"}),
    h("div",{class:"row"},h("code",{id:"appUrl",class:"num",style:"font-size:.8rem;overflow-wrap:anywhere;user-select:all",text:APP_URL}),
      h("button",{class:"btn small",text:"URLをコピー",onclick:copyUrl})),
    h("span",{class:"label",text:"Android（Chrome）"}),
    h("ol",{class:"hint",style:"margin:0;padding-left:1.4em;display:flex;flex-direction:column;gap:4px"},
      h("li",{text:"Chromeで上のURLを開きます（Claudeアプリの中で見ている場合は、URLをコピーしてChromeに貼り付けてください）。claude.ai にログインした状態にしておきます。"}),
      h("li",{text:"右上のメニュー（︙）をタップし、「ホーム画面に追加」を選びます。"}),
      h("li",{text:"名前を「FP1過去問」など分かりやすく変えて「追加」をタップします。"})),
    h("span",{class:"label",text:"iPhone（Safari）"}),
    h("ol",{class:"hint",style:"margin:0;padding-left:1.4em;display:flex;flex-direction:column;gap:4px"},
      h("li",{text:"Safariで上のURLを開き、下の共有ボタンをタップします。"}),
      h("li",{text:"「ホーム画面に追加」を選び、「追加」をタップします。"})),
    h("p",{class:"hint",text:"アイコンの絵柄は claude.ai のものになります。開くとブラウザのタブとして表示されます。"}));}
function homeBanner(){
  let hidden=false;try{hidden=localStorage.getItem("fp1.homeBanner")==="0";}catch{}
  if(IS_PWA){
    if(IS_STANDALONE||!installPrompt)return null;
    return h("div",{class:"panel resume"},h("span",{class:"msg",text:"このアプリは端末にインストールできます（オフラインでも使えます）。"}),
      h("button",{class:"btn primary",text:"アプリとしてインストール",onclick:async()=>{const p=installPrompt;installPrompt=null;p.prompt();try{await p.userChoice;}catch{}render();}}));}
  if(!IS_ANDROID||hidden)return null;
  const b=h("div",{class:"panel",style:"flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px"},
    h("span",{style:"flex:1;min-width:12em;font-size:.88rem",text:"ホーム画面に追加すると、アプリのようにすぐ開けます。"}),
    h("a",{class:"btn small primary",href:"#about",text:"追加のしかた"}),
    h("button",{class:"btn small",text:"閉じる",onclick:()=>{try{localStorage.setItem("fp1.homeBanner","0");}catch{}b.remove();}}));
  return b;}
function pwaPanel(){
  const p=h("div",{class:"panel"},h("h2",{text:"アプリ版（PWA）"}),
    h("p",{class:"hint",text:"インストールして使えるアプリ版です。ホーム画面から専用の画面で開け、問題はオフラインでも解けます。解答履歴とフラグは、Google アカウントでログインすると端末間で同期できます（claude.ai 版の履歴とは別の保存先です。移すときは「成績」タブの書き出し・取り込みを使います）。"}),
    h("div",{class:"row"},h("code",{class:"num",style:"font-size:.8rem;overflow-wrap:anywhere;user-select:all",text:PWA_URL})),
    h("span",{class:"label",text:"Android（Chrome）でのインストール"}),
    h("ol",{class:"hint",style:"margin:0;padding-left:1.4em;display:flex;flex-direction:column;gap:4px"},
      h("li",{text:"Chrome で上の URL を開きます。"}),
      h("li",{text:"画面上の「アプリとしてインストール」か、右上のメニュー（︙）の「アプリをインストール」（または「ホーム画面に追加」→「インストール」）を選びます。"})));
  if(IS_PWA){
    if(!window.FP1_FIREBASE)p.append(h("p",{class:"hint",text:"端末間の同期はまだ設定されていません。履歴はこの端末にだけ保存されます。"}));
    else if(FB.user)p.append(h("div",{class:"row"},h("span",{class:"hint",text:"ログイン中: "+(FB.user.email||"Google アカウント")}),h("button",{class:"btn small",text:"ログアウト",onclick:()=>FB.signOut()})));
    else if(FB.auth)p.append(h("div",{class:"row"},h("button",{class:"btn primary",text:"Google でログイン",onclick:()=>FB.signIn()})));
  }
  return p;}
function viewAbout(){
  const s=h("section",{class:"view"});
  if(IS_PWA)s.append(pwaPanel());else s.append(homePanel(),pwaPanel());
  const p=h("div",{class:"panel"},h("h2",{text:"問題番号の読み方"}),
    h("p",{class:"num",style:"font-size:1.2rem;margin:0",text:"202601-k01-1"}),
    h("p",{class:"hint",text:"2026年度・第1回（5月）・基礎編の問1・1肢目。第2回は9月、第3回は翌年1月の試験です。計算問題や組み合わせ問題は、一肢ずつ○×で答えられる形に作り直しています。"}));
  const p2=h("div",{class:"panel"},h("h2",{text:"解答と解説について"}),
    h("p",{class:"hint",text:"解説は過去問をもとに独自に作成したものです。正解は現行法で判定しており、試験当時と正解が変わった肢には「法改正等の注意」として当時の正解と理由を示しています。作成時点で把握できていない改正がありうるため、最新の法令・税制は公式情報で確認してください。"}));
  const p3=h("div",{class:"panel"},h("h2",{text:"収録状況"}),
    h("div",{class:"table-wrap"},h("table",null,h("thead",null,h("tr",null,h("th",{text:"試験回"}),h("th",{class:"r",text:"問題数"}),h("th",{class:"r",text:"肢数"}),h("th",{class:"r",text:"法改正注意"}))),
      h("tbody",null,[...new Set(ITEMS.map(examKey))].sort().reverse().map(k=>{const l=ITEMS.filter(it=>examKey(it)===k);
        return h("tr",null,h("td",{text:examLabel(k)}),h("td",{class:"r num",text:new Set(l.map(x=>x.q)).size}),h("td",{class:"r num",text:l.length}),h("td",{class:"r num",text:l.filter(x=>x.law).length||""}));})))),
    ITEMS.length?null:h("p",{class:"hint",text:"まだ収録されていません。"}));
  s.append(p,p2,p3);return s;}
