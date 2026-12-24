/* 画面の HTML の比較（リファクタリングで見た目が変わっていないかを確かめる）
   約27の画面（出題設定・一問一答・過去問・読み返し・結果・中断・成績・使い方）を、乱数と時刻を固定して開き、#main の HTML を書き出す。
   使い方（例: 直前のコミットと作業中のファイルを比べる）:
     git worktree add /tmp/old HEAD && cp app/questions.json app/past.json /tmp/old/app/
     python3 /tmp/old/tools/pages_wrap.py /tmp/site-old && python3 tools/pages_wrap.py /tmp/site-new
     node tests/snapshot.js /tmp/site-old /tmp/old.json && node tests/snapshot.js /tmp/site-new /tmp/new.json
     node tests/snapshot.js --compare /tmp/old.json /tmp/new.json
   画面に意図した変更があれば差分が出る（その画面だけ目視で確認する） */
if(process.argv[2]==="--compare"){
  const fs=require("fs");const a=JSON.parse(fs.readFileSync(process.argv[3])),b=JSON.parse(fs.readFileSync(process.argv[4]));
  let n=0;
  for(const k of Object.keys(a)){if(k==="errors"||a[k]===b[k])continue;n++;
    const x=a[k],y=b[k]||"";let i=0;while(i<x.length&&x[i]===y[i])i++;
    console.log(`DIFF ${k}\n old: ${x.slice(Math.max(0,i-150),i+150)}\n new: ${y.slice(Math.max(0,i-150),i+150)}`);}
  console.log("errors:",JSON.stringify(a.errors),JSON.stringify(b.errors));
  console.log(`${Object.keys(a).length-1-n} same, ${n} diff`);process.exit(n||b.errors.length?1:0);}
const { chromium } = require("playwright");const fs=require("fs"),path=require("path");
const [SITE,OUT]=process.argv.slice(2);
const T={html:"text/html",json:"application/json",js:"text/javascript",css:"text/css",png:"image/png"};
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
 await ctx.addInitScript(()=>{let s=1;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};});
 await ctx.route("https://fp1.test/**",r=>{const p=decodeURIComponent(new URL(r.request().url()).pathname).slice(1)||"index.html";
   if(p==="firebase-config.js")return r.fulfill({body:"window.FP1_FIREBASE=null;",contentType:"text/javascript"});
   const f=path.join(SITE,p);if(fs.existsSync(f))r.fulfill({body:fs.readFileSync(f),contentType:T[f.split(".").pop()]});else r.fulfill({status:404,body:""});});
 await ctx.route(/gstatic|googleapis/,r=>r.abort());
 const page=await ctx.newPage();const errs=[];page.on("pageerror",e=>errs.push(e.message));
 await page.clock.setFixedTime(new Date("2026-12-22T10:00:00"));
 await page.goto("https://fp1.test/index.html");await page.waitForSelector(".start-bar");
 const out={};const snap=async k=>{await page.waitForTimeout(30);out[k]=await page.$eval("#main",e=>e.innerHTML);};
 const ev=(f,a)=>page.evaluate(f,a);
 await snap("drill");
 await ev(()=>{F.mode="past";render();});await snap("drill-past");
 await ev(()=>{F.mode="limb";F.pick="weak";F.lv=["3"];F.exams=["202601"];F.subs=["C1","C2"];F.type="calc";render();});await snap("drill-filters");
 await ev(()=>{F.pick="random";F.lv=[];F.exams=[];F.subs=[];F.type="";render();});
 await ev(()=>startQuiz(["202401-k12-4","202401-k49-3","202402-k10-3","202403-k46-1","202401-k01-2"],"limb","t"));
 await snap("limb-before");
 await page.click(".qidbtn");await snap("limb-orig");
 await page.keyboard.press("0");await snap("limb-after-wrong");
 await page.keyboard.press("Enter");await page.click(".qidbtn");await snap("limb-orig-combo");
 await page.keyboard.press("1");await snap("limb-after-ok");
 await page.keyboard.press("Enter");await snap("limb-law");
 await page.keyboard.press("p");await snap("limb-fig");
 await page.click('button:has-text("前の問題")');await snap("rv-pass");
 await page.click('button:has-text("前の肢")');await snap("rv-answered");
 await page.keyboard.press("Escape");await page.keyboard.press("1");await page.keyboard.press("Enter");
 await page.keyboard.press("0");await page.keyboard.press("Enter");await snap("result");
 await page.click('button:has-text("出題設定に戻る")');
 await ev(()=>startQuiz(["202402-k21","202402-k20","202401-k46","202401-k02","202601-k19","202403-k46","202401-k03","202401-k04"],"past","p"));
 await snap("past-before");
 for(const [i,k] of [[1,"1"],[2,"4"],[3,"1"],[4,"2"],[5,"3"],[6,"1"]]){await page.keyboard.press(k);await snap("past-"+i);await page.keyboard.press("Enter");}
 await page.keyboard.press("p");await page.click('button:has-text("前の問題")');await snap("past-rv-pass");
 await page.click('button:has-text("前の問題")').catch(()=>{});
 await ev(()=>{quiz.rv=null;render();});
 await page.click('button:has-text("中断")');await snap("paused");
 await page.click('button:has-text("出題設定に戻る")');await snap("drill-resume");
 await ev(()=>{location.hash="#stats";});await page.waitForSelector(".cal");await snap("stats");
 await page.click('button:has-text("フラグをすべて +1")');await page.click('button:has-text("解答履歴とフラグをリセット")');await snap("stats-confirm");
 await page.click('.radio button:has-text("過去問")');await snap("stats-past");
 await ev(()=>{location.hash="#about";});await page.waitForSelector("table");await snap("about");
 out.errors=errs;fs.writeFileSync(OUT,JSON.stringify(out,null,1));await b.close();})();
