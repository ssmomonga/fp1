/* FP1級 過去問ドリル 回帰テスト（Playwright）
   使い方: node tests/e2e.js [テスト名の一部…]
   - tools/pages_wrap.py で配信用ファイルを一時フォルダに作り、https://fp1.test/ に割り当てて開く（ローカルサーバー不要）
   - スマホ幅（390px）。外部（Google Fonts・Firebase）は遮断
   - 端末保存モード（claude 実行環境なし）と、claude.ai の db をまねた偽サーバーのモードの両方を試す
   - アプリの内部の変数（quiz・F・Hist など）も一部で直接確かめる（リファクタリングで名前を変えたら合わせて直す） */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), "fp1-site-"));
execFileSync("python3", [path.join(ROOT, "tools/pages_wrap.py"), SITE], { stdio: "ignore" });
const Q = JSON.parse(fs.readFileSync(path.join(ROOT, "app/questions.json")));
const P = JSON.parse(fs.readFileSync(path.join(ROOT, "app/past.json")));
const O = JSON.parse(fs.readFileSync(path.join(ROOT, "app/oyo.json")));
const NCALC = Q.filter(x => x.calc).length;
const TYPES = { html: "text/html", json: "application/json", js: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/manifest+json" };

/* 偽の claude.ai db（localStorage の __fakedb に保存。update/set は入れ子の map を深くマージ＝Firestore の merge と同じ扱い） */
function fakeClaude(opts) {
  const KEY = "__fakedb", W = "__fakedb_writes";
  const load = () => JSON.parse(localStorage.getItem(KEY) || "{}");
  const save = d => localStorage.setItem(KEY, JSON.stringify(d));
  const merge = (a, b) => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(o[k], v) : v; return o; };
  let listeners = [];
  const emit = () => { const d = load(); const snap = { metadata: { fromCache: false }, docs: Object.keys(d).map(id => ({ id, data: () => JSON.parse(JSON.stringify(d[id])) })) }; listeners.forEach(f => setTimeout(() => f(snap), 0)); };
  const write = (id, fn) => { if (localStorage.getItem("__fakedb_fail") === "1") return Promise.reject({ code: "unavailable" });
    if (localStorage.getItem("__fakedb_hang") === "1") return new Promise(() => {});   // 返事が来ない（オフライン・送信中に閉じた）
    const ms = +localStorage.getItem("__fakedb_delay");   // 通信の時間。書き込みの返事より先に、変更の通知が届く
    if (ms) return new Promise(r => setTimeout(() => { put(id, fn); setTimeout(r, ms); }, ms));
    put(id, fn); return Promise.resolve(); };
  const put = (id, fn) => { const d = load(); fn(d); save(d); localStorage.setItem(W, String(+(localStorage.getItem(W) || 0) + 1)); emit(); };
  const col = {
    doc: id => ({ set: v => write(id, d => { d[id] = merge(d[id], v); }), update: v => write(id, d => { d[id] = merge(d[id], v); }), delete: () => write(id, d => { delete d[id]; }) }),
    onSnapshot: (next) => { listeners.push(next); emit(); return () => { listeners = listeners.filter(f => f !== next); }; },
  };
  window.claude = { use: async n => n === "db" ? { collection: () => col } : n === "user" ? { id: async () => "u1" } : null };
}

let browser, failed = 0, passed = 0;
const only = process.argv.slice(2);
/* PWA 版でログイン済みの状態をまねる（firebase-config.js の代わりに読み込ませる。保存先は fakeClaude と同じ偽サーバー） */
const fakeFirebase = () => `(${fakeClaude})();
  const fakeCol = window.claude.use("db").then(d => d.collection("x")); delete window.claude;
  window.FP1_FIREBASE = {};
  FB.start = async () => { FB.user = { email: "test" }; const col = await fakeCol;
    if (localStorage.getItem("__fakedb_readfail") === "1") col.onSnapshot = (next, err) => { setTimeout(() => err({ code: "unavailable" }), 0); };
    return { user: FB.user, col }; };`;
async function newPage({ db = false, init, fb = false, slow = [], broken = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  if (db) await ctx.addInitScript(fakeClaude);
  if (init) await ctx.addInitScript(init);
  await ctx.route("https://fp1.test/**", async r => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\//, "") || "index.html";
    if (broken.includes(p)) return r.fulfill({ status: 500, body: "" });
    if (slow.includes(p)) await new Promise(s => setTimeout(s, 700));
    if (p === "firebase-config.js") return r.fulfill({ body: fb ? fakeFirebase() : "window.FP1_FIREBASE=null;", contentType: "text/javascript" });   // Firebase 同期は使わない
    const f = path.join(SITE, p);
    if (f.startsWith(SITE) && fs.existsSync(f) && fs.statSync(f).isFile()) r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[f.split(".").pop()] || "application/octet-stream" });
    else r.fulfill({ status: 404, body: "" });
  });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await page.goto("https://fp1.test/index.html");
  await page.waitForFunction(() => document.querySelector("#main .panel") || document.querySelector("#main .view"));
  page.ctx = ctx;
  return page;
}
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const txt = (page, sel) => page.$eval(sel, e => e.textContent);
const texts = (page, sel) => page.$$eval(sel, es => es.map(e => e.textContent));
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); }
function ok(c, msg) { if (!c) throw new Error(msg); }
async function setF(page, f) { await ev(page, f => { Object.assign(F, f); saveF(); render(); }, f); }
async function start(page) { await page.click(".start-bar button.primary"); await page.waitForSelector(".q-head"); }
const tests = [];
const test = (name, fn, opts) => tests.push({ name, fn, opts });

/* ---------- 起動・出題設定 ---------- */
test("起動と件数表示", async page => {
  eq(await txt(page, "h1"), "FP1級 過去問ドリル", "タイトル");
  eq(await texts(page, "#tabs a"), ["出題", "成績", "使い方・収録情報"], "タブ");
  ok((await txt(page, "#main")).includes(`一問一答 ${Q.length}肢・基礎編 ${P.length}問・応用編 ${O.length * 3}問`), "出題モードの件数");
  ok((await txt(page, "#storeNote")).includes("このブラウザにのみ保存"), "保存先の表示（端末）");
  ok((await txt(page, ".start-bar .avail")).includes(`${Q.length} / ${Q.length}`), "条件に合う肢");
});
test("絞り込み（試験回・分類・計算・フラグ）", async page => {
  await setF(page, { type: "calc" });
  ok((await txt(page, ".start-bar .avail")).includes(`${NCALC} / ${Q.length}`), "計算問題の件数");
  await setF(page, { type: "text" });
  ok((await txt(page, ".start-bar .avail")).includes(`${Q.length - NCALC} /`), "計算以外の件数");
  await setF(page, { type: "", exams: ["202601"], subs: ["C3"] });
  const n = Q.filter(x => x.id.startsWith("202601") && x.sub === "C3").length;
  ok((await txt(page, ".start-bar .avail")).includes(`${n} /`), "試験回＋分類");
  await setF(page, { exams: [], subs: [], lv: ["0"] });
  ok((await txt(page, ".start-bar .avail")).includes(`0 /`), "フラグ0（初期は全部3）");
  await setF(page, { lv: [] });
  await page.click('.radio button:has-text("過去問（基礎編")');
  ok((await txt(page, ".start-bar .avail")).includes(`${P.length} / ${P.length}`), "過去問の件数");
  ok(await page.$('h2:has-text("1回分を通して解く")'), "1回分の欄");
  eq(page.errors, [], "エラー");
});

/* ---------- 一問一答 ---------- */
test("一問一答：解答・解説・パス・フラグ・結果", async page => {
  await setF(page, { count: "10" });
  await start(page);
  ok((await txt(page, ".q-head")).includes("1 / 10"), "進捗");
  const id0 = await ev(page, () => quiz.list[0]);
  await page.keyboard.press("1");
  await page.waitForSelector(".verdict");
  const it = Q.find(x => x.id === id0);
  ok((await txt(page, ".verdict")).startsWith(it.answer ? "正解" : "不正解"), "判定");
  ok(await page.$(".explain"), "解説");
  ok(await page.$(".ox button.correct"), "正解側が緑");
  eq((await ev(page, id => Hist.get(id), id0)).length, 1, "履歴に記録");
  await page.keyboard.press("Enter");
  ok((await txt(page, ".q-head")).includes("2 / 10"), "次へ");
  // フラグ：2個目を押す→2、F キーで1つ減る
  const id1 = await ev(page, () => quiz.list[1]);
  await page.click(".flaggrp button:nth-child(2)");
  eq(await ev(page, id => Hist.level(id), id1), 2, "フラグ2");
  await page.keyboard.press("f");
  eq(await ev(page, id => Hist.level(id), id1), 1, "Fキーで1");
  await page.keyboard.press("p");   // パス
  ok((await txt(page, ".score")).includes("パス 1"), "パス数");
  eq((await ev(page, id => Hist.get(id), id1)).length, 0, "パスは履歴に残らない");
  for (let i = 0; i < 8; i++) { await page.keyboard.press("0"); await page.keyboard.press("Enter"); }
  await page.waitForSelector('h2:has-text("結果")');
  const big = await txt(page, ".big");
  ok(/9\s*\/?/.test(big) || big.includes("/9"), "結果の解答数9");
  ok(await page.$(`button:has-text("パスした1肢を解く")`), "パスした肢を解くボタン");
  const day = await ev(page, () => Hist.daily[dayKey(new Date())]);
  eq(day.l, 9, "日ごとの解答数");
  eq(await ev(page, () => JSON.parse(localStorage.getItem("fp1.sessions") || "[]").length), 0, "完了で中断データ削除");
  eq(page.errors, [], "エラー");
});
test("一問一答：前の問題の読み返し・元の過去問", async page => {
  await start(page);
  await ev(page, () => { quiz.list = ["202401-k12-4", "202401-k01-2", "202402-k10-3"]; render(); });
  await page.click(".qidbtn");
  ok((await txt(page, ".orig .oh")).includes("正解は肢を解答した後"), "解答前は正解を出さない");
  eq(await texts(page, ".orig .curtag"), ["この肢"], "この肢の印");
  await page.keyboard.press("1");
  ok((await txt(page, ".orig .oh")).includes("正解は 1"), "解答後に正解");
  await page.keyboard.press("Enter");
  ok(!(await page.$(".orig")), "次の肢で閉じる");
  await page.click('button:has-text("前の問題")');
  ok(await page.$(".rvnote"), "読み返し表示");
  ok(await page.$(".explain"), "読み返しで解説");
  await page.keyboard.press("Escape");
  ok(!(await page.$(".rvnote")), "戻る");
  await page.keyboard.press("1"); await page.keyboard.press("Enter");
  ok(!(await page.$(".qidbtn")), "past.json に無い問題はボタンなし");
  eq(page.errors, [], "エラー");
});

test("読み返し：「前の問題」と同じ場所に「次の問題」", async page => {
  await start(page); await page.setViewportSize({ width: 390, height: 844 });
  for (let i = 0; i < 2; i++) { await page.keyboard.press("1"); await page.keyboard.press("Enter"); }
  const B = ".q-head .qhb:first-of-type", box = () => page.$eval(B, e => { const r = e.getBoundingClientRect(); return [e.textContent, r.x, r.y + scrollY, r.width, r.height].map(v => typeof v === "number" ? Math.round(v) : v); });
  const rv = () => ev(page, () => quiz.rv), sess = () => ev(page, () => [quiz.i, quiz.results.length, localStorage.getItem("fp1.sessions")]);
  const a = await box(), s0 = await sess(); eq(a[0], "前の問題", "はじめ");
  await page.click(B); const b = await box(); eq(b[0], "次の問題", "読み返し中"); eq(b.slice(1), a.slice(1), "同じ場所・大きさ");
  await page.click('.rvnav button:has-text("前の")'); eq(await rv(), 0, "さらに前へ"); eq((await box()).slice(1), a.slice(1), "同じ場所");
  await page.click(B); eq(await rv(), 1, "1つ次へ"); await page.click(B); eq(await rv(), null, "今の問題に戻る");
  eq(await box(), a, "「前の問題」に戻る"); eq(await sess(), s0, "解答・中断データは変わらない"); eq(page.errors, [], "エラー");
});

test("一問一答：キーボードは 1 で○、0 で×、2 は割り当てなし", async page => {
  await start(page); const picked = () => ev(page, () => quiz.picked);
  await page.keyboard.press("2"); eq(await picked(), null, "2 では解答しない");
  await page.keyboard.press("0"); eq(await picked(), false, "0 は×"); await page.keyboard.press("Enter");
  await page.keyboard.press("1"); eq(await picked(), true, "1 は○"); eq(page.errors, [], "エラー");
});

test("矢印キーでフラグの増減（↑→で＋1、↓←で−1）", async page => {
  await start(page); const lv = () => ev(page, () => Hist.level(document.querySelector(".panel .flaggrp").dataset.id)), press = async k => { await page.keyboard.press(k); return lv(); };
  eq([await lv(), await press("ArrowUp")], [3, 3], "3 で止まる");
  eq([await press("ArrowDown"), await press("ArrowLeft"), await press("ArrowDown"), await press("ArrowLeft")], [2, 1, 0, 0], "減らす・0 で止まる");
  eq([await press("ArrowUp"), await press("ArrowRight")], [1, 2], "増やす"); eq(await ev(page, () => quiz.picked), null, "解答はしない");
  await page.keyboard.press("1"); eq(await press("ArrowLeft"), 1, "解答後"); await page.keyboard.press("Enter");
  await page.click('button:has-text("前の問題")'); eq(await press("ArrowRight"), 2, "読み返し中"); eq(await ev(page, () => quiz.rv), 0, "読み返しのまま");
  await page.goto("about:blank"); await page.goto("https://fp1.test/"); await setF(page, { mode: "oyo" }); await start(page);
  const i = page.locator(".panel input").first(); await i.fill("123"); await i.press("ArrowLeft"); eq(await lv(), 3, "入力中はフラグを変えない");
  eq(await i.evaluate(e => e.selectionStart), 2, "入力中はカーソル移動"); await i.evaluate(e => e.blur()); eq(await press("ArrowDown"), 2, "応用編"); eq(page.errors, [], "エラー");
});

test("オフライン用の処理（sw.js）：ほかのアプリのキャッシュに触らない", async () => {
  const src = fs.readFileSync(path.join(__dirname, "../app/sw.js"), "utf8"), on = {}, names = new Set(["fp1-v1", "fp1-v21", "takken-v1", "other"]), asked = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: "https://x.test" } };
  const caches = { open: async n => { names.add(n); return { addAll: async () => {}, put: async () => {} }; }, keys: async () => [...names], delete: async n => names.delete(n), match: async (r, o) => { asked.push(o && o.cacheName); } };
  new Function("self", "caches", "fetch", "Request", src)(self, caches, async () => { throw new Error("offline"); }, class { constructor(u) { this.url = u; } });
  const run = async (k, e = {}) => { let p; on[k]({ ...e, waitUntil: x => { p = x; }, respondWith: x => { p = x; } }); await p; };
  await run("install"); await run("activate");
  const left = [...names].sort(), cur = left.find(n => n.startsWith("fp1-")); eq(left, [cur, "other", "takken-v1"], "残るキャッシュ"); ok(!["fp1-v1", "fp1-v21"].includes(cur), "今の版");
  await run("fetch", { request: { method: "GET", url: "https://x.test/fp1/a.js" } }); eq(asked, [cur, cur], "オフライン時は自分のキャッシュだけを見る");
});

/* ---------- PWA 版：未ログインのときの履歴を、ログイン後に取り込む ---------- */
const preLogin = () => { if (localStorage.getItem("__init")) return; localStorage.setItem("__init", "1");
  localStorage.setItem("fp1.hist", JSON.stringify({ "202601": { "202601-k01-1": [[1, 2000]], "202601-k01": [[0, 2100]] }, "202602": { "202602-o51": [[1, 2200]] } }));
  localStorage.setItem("__fakedb", JSON.stringify({ "h-202601": { h: { "202601-k01-1": [[0, 1000]] } } })); };
const loginState = page => ev(page, () => ({ local: JSON.parse(localStorage.getItem("fp1.hist")), db: JSON.parse(localStorage.getItem("__fakedb")), pend: Object.keys((JSON.parse(localStorage.getItem("fp1.pending")) || {}).h || {}) }));
const kept = (s, msg) => { eq(Object.keys(s.local || {}), ["202601", "202602"], msg + "：端末の履歴が残る"); eq([s.db["h-202601"].h, s.pend], [{ "202601-k01-1": [[0, 1000]] }, []], msg + "：サーバーは変えない"); };
for (const f of ["questions.json", "past.json", "oyo.json"])
  test(`PWA：${f} が遅くても、端末の履歴を消さずに取り込む`, async page => {
    await page.waitForFunction(() => dataState === "ok" && OITEMS.length); await page.waitForTimeout(500);
    const s = await loginState(page);
    eq([s.local, s.db["h-202601"].h, s.db["h-202602"]?.h], [null, { "202601-k01-1": [[0, 1000], [1, 2000]], "202601-k01": [[0, 2100]] }, { "202602-o51": [[1, 2200]] }], "取り込み後");
  }, { fb: true, init: preLogin, slow: [f] });
for (const f of ["questions.json", "past.json", "oyo.json"])
  test(`PWA：${f} が読めないときは取り込まず、端末の履歴を残す`, async page => {
    await page.waitForTimeout(1200); kept(await loginState(page), f);
  }, { fb: true, init: preLogin, broken: [f] });
const setLocal = (local, db) => `if (!localStorage.getItem("__init")) { localStorage.setItem("__init", "1");
  for (const [k, v] of Object.entries(${JSON.stringify(local)})) localStorage.setItem("fp1." + k, JSON.stringify(v));
  localStorage.setItem("__fakedb", ${JSON.stringify(JSON.stringify(db))}); }`;
const A = "202601-k01-1", B = "202601-k02-1", C = "202601-k03-1", sc = (c, t) => ({ c, n: 50, t });
const LOCAL = { levels: { [A]: 0, [B]: 1, [C]: 0 }, scores: { "202601": [sc(30, 1000), sc(40, 3000)], "202602": [sc(25, 1500)] },
  daily: { "2026-12-01": { l: 20, lo: 10, p: 5, po: 4, fl: 100 }, "2026-12-02": { l: 7, lo: 6, fl: 90 } } };
test("PWA：ログイン前のフラグ・得点・日ごとの記録は、同期側に無い分だけ取り込む", async page => {
  await page.waitForTimeout(600);
  const r = await ev(page, () => { const d = JSON.parse(localStorage.getItem("__fakedb")); return { d, left: ["hist", "flags", "levels", "scores", "daily"].filter(k => localStorage.getItem("fp1." + k)), bak: JSON.parse(localStorage.getItem("fp1.preLogin")) }; });
  eq([r.d.levels.l[A], r.d.levels.l[B], r.d.levels.l[C] ?? null], [2, 1, null], "フラグ：理解度か旧フラグがある肢は変えない");
  eq(await ev(page, id => Hist.level(id), C), 2, "旧フラグの値のまま");
  eq(r.d.scores.s, { "202601": [sc(30, 1000), sc(35, 2000), sc(40, 3000)], "202602": [sc(25, 1500)] }, "得点は時刻で合わせる");
  eq([r.d.daily.d["2026-12-01"], r.d.daily.d["2026-12-02"]], [{ l: 3, lo: 2, fl: 200, p: 5, po: 4 }, { l: 7, lo: 6 }], "日ごとの記録");
  eq([r.left, r.bak.levels], [[], LOCAL.levels], "端末から消し、控えを残す");
  await page.reload(); await page.waitForTimeout(500);
  eq(await ev(page, () => JSON.parse(localStorage.getItem("__fakedb")).scores.s["202601"].length), 3, "2回目の起動で増えない"); eq(page.errors, [], "エラー");
}, { fb: true, init: setLocal(LOCAL, { levels: { l: { [A]: 2 } }, flags: { f: { [C]: 0 } }, scores: { s: { "202601": [sc(35, 2000)] } }, daily: { d: { "2026-12-01": { l: 3, lo: 2, fl: 200 } } } }) });
test("PWA：初めて同期するときは、ログイン前の記録をすべて取り込む", async page => {
  await page.waitForTimeout(600);
  const d = await ev(page, () => JSON.parse(localStorage.getItem("__fakedb")));
  eq([d.levels.l, d.scores.s, d.daily.d["2026-12-01"], d.daily.d["2026-12-02"]], [LOCAL.levels, LOCAL.scores, LOCAL.daily["2026-12-01"], LOCAL.daily["2026-12-02"]], "すべて入る");
}, { fb: true, init: setLocal(LOCAL, {}) });
test("PWA：サーバーの履歴が読めないときは取り込まず、端末の履歴を残す", async page => {
  await page.waitForTimeout(1200); kept(await loginState(page), "読み込みエラー");
}, { fb: true, init: () => { localStorage.setItem("__fakedb_readfail", "1");
  localStorage.setItem("fp1.hist", JSON.stringify({ "202601": { "202601-k01-1": [[1, 2000]] }, "202602": { "202602-o51": [[1, 2200]] } }));
  localStorage.setItem("__fakedb", JSON.stringify({ "h-202601": { h: { "202601-k01-1": [[0, 1000]] } } })); } });

/* ---------- 過去問 ---------- */
test("過去問：4択・解説の出し分け", async page => {
  await setF(page, { mode: "past" });
  await start(page);
  await ev(page, () => { quiz.list = ["202402-k21", "202402-k20", "202401-k46", "202401-k02"]; render(); });
  await page.keyboard.press("1");
  ok((await txt(page, ".verdict")).includes("正解は"), "判定");
  eq((await texts(page, "span.label")).filter(t => t === "解説").length, 1, "計算問題は解説1つ");
  await page.keyboard.press("Enter"); await page.keyboard.press("4");
  eq((await page.$$(".lexp")).length, 4, "不適切を選ぶ計算問題（202402-k20）は肢別");
  await page.keyboard.press("Enter"); await page.keyboard.press("1");
  ok((await texts(page, "span.label")).includes("解説（空欄ごと）"), "空欄の語句問題");
  await page.keyboard.press("Enter"); await page.keyboard.press("2");
  eq((await page.$$(".lexp .lh")).length, 4, "文章問題は肢別");
  eq(page.errors, [], "エラー");
});
test("過去問：1回分を通して解くと得点を記録", async page => {
  await page.click('.radio button:has-text("過去問（基礎編")');
  await page.click('.qitem:has-text("2024年度 第1回") button:has-text("解く")');
  const n = await ev(page, () => quiz.list.length);
  eq(n, P.filter(x => x.id.startsWith("202401")).length, "全問");
  const ans = await ev(page, () => quiz.list.map(id => getItem(id).answer));
  for (let i = 0; i < n; i++) { await page.keyboard.press(String(i < 10 ? ans[i] : (ans[i] % 4) + 1)); await page.keyboard.press("Enter"); }
  await page.waitForSelector('h2:has-text("の得点")');
  eq(await ev(page, () => Hist.scores["202401"].map(x => [x.c, x.n])), [[10, n]], "得点");
  eq(page.errors, [], "エラー");
});

/* ---------- 中断 ---------- */
test("中断と続きから（3つまで・条件の復元）", async page => {
  const runOne = async f => { await setF(page, f); await start(page); await page.keyboard.press("1"); await page.keyboard.press("Enter"); await page.click('button:has-text("中断")'); await page.click('button:has-text("出題設定に戻る")'); };
  await runOne({ exams: ["202601"], subs: [], count: "10" });
  await page.waitForTimeout(5);
  await runOne({ exams: ["202602"], subs: [], count: "10" });
  await runOne({ exams: ["202501"], subs: ["C3"], count: "10" });
  eq((await page.$$(".resume .rsm")).length, 3, "3つ");
  ok((await txt(page, ".start-bar")).includes("いちばん古い中断"), "4つ目の注意");
  eq((await texts(page, ".rsm-n"))[0], "一問一答／25年度1回／C 株式", "名前");
  await runOne({ exams: ["202402"], subs: [], count: "10" });
  const names = await texts(page, ".rsm-n");
  eq(names.length, 3, "3つまで");
  ok(!names.some(x => x.includes("26年度1回")), "いちばん古いものを破棄");
  await setF(page, { exams: [], subs: ["A1"] });
  await page.reload(); await page.waitForSelector(".resume");
  const nm1 = (await texts(page, ".rsm-n"))[1];
  await page.click(".resume .rsm >> nth=1 >> button:has-text(\"続きから\")");
  eq(await txt(page, ".qname"), nm1, "出題中も同じ名前"); await ev(page, () => { quiz.name = ""; render(); }); eq(await txt(page, ".qname"), "一問一答", "名前の無い古いデータ"); await ev(page, n => { quiz.name = n; render(); }, nm1);
  ok((await txt(page, ".q-head")).includes("2 / "), "2問目から");
  eq(await ev(page, () => [F.exams, F.subs]), [["202501"], ["C3"]], "条件の復元");
  // 破棄
  await page.click('button:has-text("中断")'); await page.click('button:has-text("出題設定に戻る")');
  await page.click(".resume .rsm >> nth=0 >> button:has-text(\"破棄する\")");
  await page.click('.resume button.danger:has-text("破棄する")');
  eq((await page.$$(".resume .rsm")).length, 2, "破棄");
  eq(page.errors, [], "エラー");
});
test("旧形式の中断データ（fp1.session）を移す", async page => {
  const sess = await ev(page, () => JSON.parse(localStorage.getItem("fp1.sessions") || "null"));
  eq(sess && sess.length, 1, "移行された");
  ok((await txt(page, ".resume")).includes("一問一答"), "表示");
}, { init: () => { if (!localStorage.getItem("__init")) { localStorage.setItem("__init", "1"); localStorage.setItem("fp1.session", JSON.stringify({ mode: "limb", list: ["202601-k01-1", "202601-k01-2", "202601-k01-3"], i: 1, picked: null, results: [{ id: "202601-k01-1", ok: true }], savedAt: Date.now() })); } } });

test("廃止した絞り込みが保存されていても読み込める", async page => {
  ok((await txt(page, ".start-bar .avail")).includes(`${Q.length} / ${Q.length}`), "全件が対象");
  await setF(page, { count: "10" });
  const f = await ev(page, () => JSON.parse(localStorage.getItem("fp1.filter2")));
  ok(!("rate" in f) && !("last" in f) && !("flag" in f), "廃止したキーは消える " + JSON.stringify(f));
  eq([f.count, f.pick], ["10", "random"], "ほかの条件は残る");
}, { init: () => { if (!localStorage.getItem("__init")) { localStorage.setItem("__init", "1"); localStorage.setItem("fp1.filter2", JSON.stringify({ mode: "limb", rate: "0", last: "ng", flag: "1", pick: "x", count: "20" })); } } });

test("中断データの名前（分類の書き方）", async page => {
  const names = await ev(page, () => {
    const all = CATS.flatMap(c => c.subs.map(x => x[0])), out = [];
    const nm = f => { Object.assign(F, { mode: "limb", exams: [], type: "", lv: [], pick: "random" }, f); return filterName(); };
    out.push(nm({ subs: all }));
    out.push(nm({ subs: all, exams: ["202601"] }));
    out.push(nm({ subs: all.filter(x => x[0] === "A" || x[0] === "C") }));
    out.push(nm({ subs: all.slice(1) }));
    out.push(nm({ subs: all.filter(x => x[0] === "C") }));
    out.push(nm({ subs: ["C3"] }));
    out.push(nm({ subs: ["C3", "C4"] }));
    out.push(nm({ subs: [] }));
    return out;
  });
  eq(names, ["一問一答／全科目", "一問一答／26年度1回／全科目", "一問一答／A ライフ・C 金融", `一問一答／${await ev(page, () => CATS.flatMap(c => c.subs).length - 1)}分類`, "一問一答／C 金融", "一問一答／C 株式", "一問一答／C 金融の2分類", "一問一答／全範囲"], "名前");
});

/* ---------- 応用編 ---------- */
test("応用編：全問の正解を入れると全問正解・記録・得点", async page => {
  await setF(page, { mode: "oyo", ocount: "all", exams: [], subs: [], pick: "seq" });
  ok((await txt(page, ".start-bar")).includes(`${O.length}題（${O.length * 3}問）を解く`), "開始ボタン");
  await page.click('.panel:has(h2:text("1回分を通して解く")) .qitem:first-child button:has-text("解く")');
  const ek = await ev(page, () => quiz.exam); ok(/^\d{6}o$/.test(ek), "得点の記録名 " + ek);
  const sets = O.filter(s => s.id.startsWith(ek.slice(0, 6))), qs = sets.flatMap(s => s.qs);
  for (const [i, q] of qs.entries()) {
    eq(await txt(page, ".qid"), q.id, "問の順"); eq(!!(await page.$(".ocase .otext")), i % 3 === 0, "設例は最初の問だけ開く");
    for (const [k, b] of q.blanks.entries()) await page.fill("#ob" + k, b.a[0]);
    await page.click('button:has-text("答え合わせをする")');
    ok((await txt(page, ".verdict")).includes("正解　" + q.blanks.length + "か所中 " + q.blanks.length + "か所正解"), q.id + " の判定 " + await txt(page, ".verdict"));
    await page.click(".nextrow .btn.primary");
  }
  const nb = qs.reduce((a, q) => a + q.blanks.length, 0);
  ok((await txt(page, "#main")).includes(`${nb}/${nb}`), "結果の欄数");
  const r = await ev(page, k => [Hist.scores[k].at(-1), Hist.daily[dayKey(new Date())]], ek);
  eq([r[0].c, r[0].n, r[0].b, r[0].bn], [15, 15, nb, nb], "得点の記録"); eq([r[1].o, r[1].oo, r[1].l || 0, r[1].p || 0], [15, 15, 0, 0], "日ごとの記録は別");
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".cal"); await page.click('button:has-text("過去問（応用編）")');
  ok((await txt(page, '.panel:has(h2:text("1回分の得点"))')).includes("100%"), "得点の表"); ok((await txt(page, ".sum")).includes("15"), "成績のサマリ");
});
test("応用編：誤答・○×の直し・パス・下書きと中断・読み返し", async page => {
  await setF(page, { mode: "oyo", ocount: "1", pick: "seq" }); await start(page);
  const q = O[0].qs[0], n = q.blanks.length;
  await page.click('button:has-text("答え合わせをする")'); ok(!(await page.$(".verdict")), "空のままでは採点しない");
  await page.fill("#ob0", "9999"); for (let k = 1; k < n; k++) await page.fill("#ob" + k, q.blanks[k].a[0]);
  await page.keyboard.press("p"); ok(await page.$("#ob0"), "入力中の P でパスしない"); await page.fill("#ob" + (n - 1), q.blanks[n - 1].a[0]);
  await page.click(".flaggrp button:nth-child(1)"); eq(await page.inputValue("#ob0"), "9999", "フラグを押しても入力が残る");
  await page.reload(); await page.waitForSelector(".resume"); await page.click('button:has-text("続きから出題する")');
  eq(await page.inputValue("#ob0"), "9999", "中断しても入力が残る");
  await page.click('button:has-text("答え合わせをする")');
  ok((await txt(page, ".verdict")).startsWith("不正解"), "不正解"); eq(await ev(page, id => Hist.get(id).map(x => x[0]), q.id), [0], "履歴は誤答");
  await page.click('.ob:first-child button:has-text("○に直す")');
  ok((await txt(page, ".verdict")).startsWith("正解"), "直すと正解"); eq(await ev(page, id => [Hist.get(id).map(x => x[0]), Hist.daily[dayKey(new Date())].oo], q.id), [[1], 1], "履歴と日ごとの記録も直る");
  await page.click('.ob:first-child button:has-text("×に直す")'); eq(await ev(page, id => [Hist.get(id).map(x => x[0]), Hist.daily[dayKey(new Date())].oo], q.id), [[0], 0], "戻せる");
  await page.click(".nextrow .btn.primary"); ok(!(await page.$(".ocase .otext")), "2問目は設例を閉じている"); await page.click(".ocase-h"); ok(await page.$(".ocase .otext"), "開ける");
  await page.click('button:has-text("前の問題")'); ok(await page.$(".verdict") && !(await page.$('button:has-text("○に直す")')), "読み返しでは直せない"); await page.click('button:has-text("今の問題に戻る")');
  await page.click('button:has-text("パス")'); await page.click('button:has-text("パス")');
  ok((await txt(page, "#main")).includes("パスした2問を解く"), "結果"); await page.click('button:has-text("間違えた1問をもう一度")'); eq(await txt(page, ".qid"), q.id, "やり直し");
});
test("応用編：入力の判定（書き方の違い）", async page => {
  const r = await ev(page, () => {
    const g = (a, u, v, n) => gradeBlank({ a: [a], u, ...(n ? { n: 1 } : {}) }, v);
    return { ok: [g("65", "万円", "６５", 1), g("65", "万円", "65万円", 1), g("65", "万円", "650,000円", 1), g("797874", "円", "797,874", 1), g("1億6000", "万円", "16000", 1), g("1億6000", "万円", "１億6,000万円", 1), g("1億", "円", "100000000", 1), g("2.10", "％", "2.1%", 1), g("1", "カ月", "1か月", 1), g("234", "㎡", "234㎡", 1),
      g("マクロ経済", "スライド", "マクロ経済スライド"), g("3分の2", "", "2/3"), g("1年6カ月", "", "１年６ヶ月"), g("入院時生活", "療養費", "入院時生活（療養費）"), g("ZEH", "", "ＺＥＨ")],
      ng: [g("65", "万円", "65円", 1), g("65", "万円", "", 1), g("5.41", "％", "5.4", 1), g("1272", "円", "1272万", 1), g("勧告", "", "命令"), g("65", "万円", "abc", 1), g("譲渡", "所得", "所得")] };
  });
  ok(r.ok.every(x => x === true), "正解にする " + JSON.stringify(r.ok)); ok(r.ng.every(x => x === false), "不正解にする " + JSON.stringify(r.ng));
});
/* ---------- 正誤の記録は8回 ---------- */
test("正誤の記録：8回分（以前の10回分は新しい8回を使う）", async page => {
  const r = await ev(page, () => {
    const id = ITEMS[0].id, a = Array.from({ length: 10 }, (_, i) => [i < 2 ? 0 : 1, 1000 + i]); Hist.docs[id.slice(0, 6)] = { [id]: a };
    const s = statOf(id); Hist.record(id, false); return [s.n, s.ok, Hist.docs[id.slice(0, 6)][id].length, Hist.get(id).at(-1)[0], Hist.get(id)[0][1]]; });
  eq(r, [8, 8, 8, 0, 1003], "8回");
});
test("1回分の得点の記録：8回分", async page => {
  await ev(page, () => { Hist.scores["202601"] = Array.from({ length: 10 }, (_, i) => ({ c: 20 + i, n: 50, t: 1000 + i })); lsSet("fp1.statMode", "past"); statMode = "past"; location.hash = "#stats"; });
  const row = '.panel:has(h2:text("1回分の得点（直近8回）")) tbody tr:has-text("56・58")'; await page.waitForSelector(row);
  eq(await page.$eval(row + " td:nth-child(2)", e => e.textContent), "8", "古い10回分が残っていても8回を表示"); ok(!(await txt(page, row)).includes("42・"), "古い2回は出さない");
  eq(await ev(page, () => { Hist.addScore("202601", { c: 40, n: 50 }); return Hist.scores["202601"].map(x => x.c); }), [23, 24, 25, 26, 27, 28, 29, 40], "記録後は8回");
});
test("成績：正答率の棒の色（70・80・90%で4色）", async page => {
  eq(await ev(page, () => [null, 0, 69, 70, 79, 80, 89, 90, 100].map(rateColor)), ["--line", "--r0", "--r0", "--r70", "--r70", "--r80", "--r80", "--r90", "--r90"].map(x => `var(${x})`), "境目");
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".rkey");
  eq(await texts(page, ".rkey span"), ["90%以上", "80%以上", "70%以上", "70%未満"], "凡例");
  eq(new Set(await page.$$eval(".rkey i", e => e.map(x => getComputedStyle(x).backgroundColor))).size, 4, "4色とも違う");
});
test("成績：カレンダーは月曜始まり", async page => {
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".cal");
  eq(await texts(page, ".cal-w"), ["月", "火", "水", "木", "金", "土", "日"], "曜日の見出し");
  for (const [y, m, lead, days] of [[2026, 10, 6, 30], [2026, 5, 0, 30], [2026, 7, 5, 31], [2026, 1, 6, 28]]) {   // 11月＝日曜、6月＝月曜、8月＝土曜、2月＝日曜で始まる
    await ev(page, a => { calYM = a; render(); }, [y, m]);
    const c = await page.$$eval(".cal > *", e => e.slice(7).map(x => [x.className, x.querySelector(".cd")?.textContent || ""]));
    eq([c.filter(x => x[0] === "cal-e").length >= lead, c.findIndex(x => x[1] === "1"), c.filter(x => x[1]).length], [true, lead, days], `${y}年${m + 1}月`);
    ok(c.every((x, i) => !x[1] || (/ sat/.test(x[0]) === (i % 7 === 5) && / sun/.test(x[0]) === (i % 7 === 6))), `${m + 1}月：土日の色の列`); }
  eq(page.errors, [], "エラー");
});
test("成績：サマリの並びと、グラフの数・割合", async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ev(page, () => { for (const L of [ITEMS, PITEMS, OITEMS]) L.slice(0, 40).forEach((x, i) => { Hist.setLevel(x.id, i % 4); if (i < 20) Hist.setHist(x.id, i < 5 ? [[1, 1000], [0, 2000]] : [[1, 1000]]); }); });
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".sum");
  for (const [m, U] of [["過去問（基礎編）", "問"], ["過去問（応用編）", "問"], ["一問一答", "肢"]]) {
    await page.click(`button:has-text("${m}")`);
    const N = await ev(page, () => MODES[statMode].list().length);
    eq(await txt(page, ".sum h2"), "サマリ", m + "：見出し");
    eq(await texts(page, ".sh > span:first-child, .sl"), ["解いたことのある" + U, "正答率", "フラグの内訳", "フラグ総数"], m + "：並び");
    eq(await texts(page, ".sum b"), ["20", "15", "5", N - 20, "80%", "10", "10", "10", N - 30, 60 + (N - 40) * 3].map(String), m + "：数");
    eq(await page.$$eval(".band", b => b.map(x => [...x.children].map(i => +i.style.flexGrow))), [[15, 5, N - 20], [10, 10, 10, N - 30]], m + "：帯の割合");
    eq(await page.$eval(".ring", e => e.style.getPropertyValue("--p") + e.style.getPropertyValue("--c")), "80var(--r80)", m + "：円");
    const w = await page.$eval(".flbar", e => e.firstChild.getBoundingClientRect().width / e.getBoundingClientRect().width); ok(Math.abs(w - (60 + (N - 40) * 3) / (N * 3)) < 0.01, m + "：フラグ総数の棒");
    ok(await ev(page, () => document.documentElement.scrollWidth <= innerWidth), m + "：横にはみ出さない"); }
  await ev(page, () => { Hist.docs = {}; render(); });
  eq([(await texts(page, ".sum b"))[4], await page.$eval(".ring", e => e.style.getPropertyValue("--p"))], ["–", "0"], "未解答のとき"); eq(page.errors, [], "エラー");
});
test("成績：フラグの数ごとの問題数", async page => {
  await ev(page, () => { ITEMS.filter(x => x.cat === "C").slice(0, 6).forEach((x, i) => Hist.setLevel(x.id, i < 3 ? 0 : i < 5 ? 1 : 2)); });
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".flt");
  const rows = () => page.$$eval(".flt tbody tr", r => r.map(x => [...x.cells].map(c => c.textContent)));
  const n = await ev(page, () => [ITEMS.length, ITEMS.filter(x => x.cat === "C").length]);
  let r = await rows(); eq(r.length, 7, "全体と6科目"); eq(r[0], ["全体", "3", "2", "1", String(n[0] - 6), String(n[0])], "全体"); eq(r[3], ["C 金融", "3", "2", "1", String(n[1] - 6), String(n[1])], "金融");
  for (const m of ["過去問（基礎編）", "過去問（応用編）"]) {
    await page.click(`button:has-text("${m}")`); r = await rows();
    ok(r.every(x => +x[1] + +x[2] + +x[3] + +x[4] === +x[5]), m + "：行の合計"); ok([1, 2, 3, 4, 5].every(k => r.slice(1).reduce((a, x) => a + +x[k], 0) === +r[0][k]), m + "：科目の合計＝全体");
    eq(+r[0][5], await ev(page, () => MODES[statMode].list().length), m + "：件数"); }
  eq(page.errors, [], "エラー");
});
test("成績：科目ごとにたためる", async page => {
  await page.click('#tabs a:has-text("成績")'); await page.waitForSelector(".cal");
  const P2 = '.panel:has(h2:text("科目・分類別"))', rows = () => page.$$eval(P2 + " tbody tr", r => r.length);
  eq(await rows(), 46, "はじめは全部開く"); await page.click(P2 + " tbody tr:first-child button.fold"); eq(await rows(), 40, "A をたたむ");
  await page.reload(); await page.waitForSelector(".cal"); eq(await rows(), 40, "開き直しても残る");
  await page.click(P2 + ' button:has-text("すべてたたむ")'); eq(await rows(), 6, "すべてたたむ"); await page.click(P2 + ' button:has-text("すべて開く")'); eq(await rows(), 46, "すべて開く");
});

test("苦手優先：最近正解した問題は出にくい", async page => {
  const r = await ev(page, () => {
    const now = nowSec(), D = 86400, ids = ITEMS.slice(0, 6).map(x => x.id), docs = {}, put = (id, a) => { (docs[id.slice(0, 6)] = docs[id.slice(0, 6)] || {})[id] = a; };
    put(ids[0], [[1, now]]); put(ids[1], [[1, now - 3.5 * D]]); put(ids[2], [[1, now - 30 * D]]); put(ids[3], [[1, now - D], [0, now]]);
    Hist.docs = docs; const f = ids.map(id => Math.round(restFactor(id, now) * 100) / 100);
    const A = ITEMS.slice(100, 120), B = ITEMS.slice(200, 220); for (const it of A) put(it.id, [[1, now]]); for (const it of B) put(it.id, [[1, now - 30 * D]]);
    let a = 0, b = 0; for (let k = 0; k < 400; k++) for (const it of weakPick([...A, ...B], 4)) A.includes(it) ? a++ : b++; return { f, ratio: b / a }; });
  eq(r.f, [0.1, 0.55, 1, 1, 1, 1], "直後・3.5日後・30日後・最後が誤答・未解答"); ok(r.ratio > 5, "出にくさ " + r.ratio);
});

/* ---------- 出題順 ---------- */
test("出題順：1つの欄で選べる・番号順・旧設定の引き継ぎ", async page => {
  const P = '.panel:has(h2:text-is("出題順"))';
  for (const mode of ["past", "limb"]) {
    await ev(page, m => { Object.assign(F, { mode: m, pick: "random", count: "10", exams: ["202503", "202401"], subs: [], type: "", lv: [] }); render(); }, mode);
    for (const t of ["苦手問題を優先", "試験回・問題番号順"]) {
      await page.click(`${P} button:has-text("${t}")`);
      eq(await page.$$eval(P + " .chips button, " + P + " button", bs => [...new Set(bs.map(b => b.textContent))]), ["ランダム", "苦手問題を優先", "試験回・問題番号順"], mode + " 選択肢はいつも3つ");
    }
    ok(!(await txt(page, '.panel:has(h2:text-is("出題数"))')).includes("出題順"), "出題数の欄に出題順は出さない");
    await page.click(".start-bar .btn.primary");
    const got = await ev(page, () => quiz.list);
    const want = await ev(page, m => (m === "past" ? PITEMS : ITEMS).filter(x => x.id.startsWith("202401-")).map(x => x.id).slice(0, 10), mode);
    eq(got, want, mode + " 番号順");
    await ev(page, () => { quiz = null; render(); });
  }
  const mig = f => ev(page, f => { const r = migrateOrder(f); return [r.pick, "order" in r]; }, f);
  eq(await mig({ mode: "past", order: "seq", pick: "random" }), ["seq", false], "旧：番号順");
  eq(await mig({ mode: "past", order: "seq", pick: "weak" }), ["weak", false], "旧：苦手優先が勝つ");
  eq(await mig({ mode: "limb", order: "seq", pick: "random" }), ["random", false], "旧：一問一答はランダム");
  eq(await ev(page, () => { restoreF({ mode: "past", order: "seq", pick: "random" }); return [F.mode, F.pick]; }), ["past", "seq"], "旧い中断データの条件");
});

/* ---------- 苦手度 ---------- */
test("苦手度と優先出題", async page => {
  const r = await ev(page, () => {
    const id = "202601-k01-1", t = 1700000000;
    const set = a => { Hist.docs["202601"] = { [id]: a }; };
    const out = {};
    set([]); Hist.levels[id] = 3; out.unans3 = weakness(id);
    Hist.levels[id] = 0; out.unans0 = weakness(id);
    Hist.levels[id] = 3; set([[0, t], [0, t + 1], [0, t + 2]]); out.allWrong = weakness(id);
    Hist.levels[id] = 0; set([[1, t], [1, t + 1], [1, t + 2]]); out.allRight = weakness(id);
    Hist.levels[id] = 3; set([[0, t]]); out.oneWrong = weakness(id);
    Hist.docs = {}; Hist.levels = {};
    const list = ITEMS.slice(0, 200); list.forEach((it, i) => { Hist.levels[it.id] = i < 20 ? 3 : 0; });
    let hi = 0, lo = 0; for (let k = 0; k < 300; k++) for (const it of weakPick(list, 10)) { if (+Hist.levels[it.id] === 3) hi++; else lo++; }
    return { ...out, ratio: (hi / 20) / (lo / 180) };
  });
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  ok(near(r.unans3, 0.7) && near(r.unans0, 0.3) && near(r.allWrong, 1) && near(r.allRight, 0) && near(r.oneWrong, 0.8), "苦手度 " + JSON.stringify(r));
  ok(r.ratio > 3, "苦手度の高い肢が選ばれやすい " + r.ratio);
});

/* ---------- 成績 ---------- */
test("成績：全体・カレンダー・フラグ+1・リセット", async page => {
  await setF(page, { count: "10" }); await start(page);
  for (let i = 0; i < 10; i++) { await page.keyboard.press("1"); await page.keyboard.press("Enter"); }
  await page.click('button:has-text("出題設定に戻る")');
  await page.click('#tabs a[data-v="stats"]'); await page.waitForSelector(".cal");
  const big = await texts(page, ".sum b");   // 解いた数・前回正解・前回不正解・未解答・正答率・フラグ0〜3・フラグ総数
  ok((await txt(page, ".sum")).includes(`/ ${Q.length}肢`), "収録肢数");
  eq(big[0], "10", "解いたことのある肢");
  eq(big[9], String(Q.length * 3), "フラグ総数");
  ok(await page.$(".cal-d.today .cn"), "今日のマスに数");
  ok((await txt(page, ".cal-d.today")).includes("10"), "今日10肢");
  ok(await page.$(".cal-d.today .cf"), "フラグ総数の旗");
  await page.click('button:has-text("フラグをすべて +1")'); await page.click('button:has-text("+1 する")');
  eq((await texts(page, ".sum b"))[9], String(Q.length * 3), "3は3のまま");
  await ev(page, () => { Hist.setLevel("202601-k01-1", 1); render(); });
  await page.click('button:has-text("フラグをすべて +1")'); await page.click('button:has-text("+1 する")');
  eq(await ev(page, () => Hist.level("202601-k01-1")), 2, "+1");
  await page.click('button:has-text("解答履歴とフラグをリセット")'); 
  const b1 = await (await page.$('.confirm button:has-text("次へ")')).boundingBox();
  await page.click('.confirm button:has-text("次へ")');
  ok((await txt(page, ".confirm")).includes("最後の確認"), "2回目の確認");
  const b2 = await (await page.$('button:has-text("本当に消去する")')).boundingBox();
  ok(b2.x >= b1.x + b1.width, "連打で消えないよう、実行ボタンは1回目のボタンと重ならない");
  eq((await texts(page, ".sum b"))[0], "10", "2回目の確認まではまだ消えない");
  await page.click('.confirm button:has-text("やめる")');
  ok(!(await page.$(".confirm")), "やめると確認を閉じる");
  eq((await texts(page, ".sum b"))[0], "10", "やめたら消えない");
  await page.click('button:has-text("解答履歴とフラグをリセット")'); await page.click('.confirm button:has-text("次へ")');
  await page.click('button:has-text("本当に消去する")');
  eq((await texts(page, ".sum b"))[0], "0", "履歴が消える");
  eq(await ev(page, () => Hist.level("202601-k01-1")), 3, "フラグは3に");
  await page.click('.radio button:has-text("過去問（基礎編")');
  ok(await page.$('h2:has-text("1回分の得点")'), "過去問の得点表");
  eq(page.errors, [], "エラー");
});
test("成績：科目・分類別のフラグの残り／総数", async page => {
  await ev(page, () => { for (const it of ITEMS.filter(x => x.sub === "C3")) Hist.setLevel(it.id, 1); });
  await page.click('#tabs a[data-v="stats"]'); await page.waitForSelector(".cal");
  const n = Q.filter(x => x.sub === "C3").length, nc = Q.filter(x => x.cat === "C").length;
  const rows = await page.$$eval('.panel:has(h2:text("科目・分類別")) tbody tr', rs => rs.map(r => [r.cells[0].textContent.replace(/^[▼▶]/, ""), r.querySelector(".tfl")?.textContent]));
  eq(rows.find(r => r[0] === "株式")[1], `${n}/${n * 3}`, "株式（全部フラグ1）");
  eq(rows.find(r => r[0] === "C 金融資産運用")[1], `${nc * 3 - n * 2}/${nc * 3}`, "金融の合計");
  eq(rows.length, 46, "6科目＋40分類すべてに表示");
  ok(rows.every(r => r[1]), "全行にフラグ");
  eq(await texts(page, '.panel:has(h2:text("科目・分類別")) th'), ["科目・分類", "肢数", "正答率", "", "フラグ", "残り"], "科目・分類別の列");
  const cells = await page.$$eval('.panel:has(h2:text("科目・分類別")) tbody tr', rs => rs.map(r => [r.cells[0].textContent.replace(/^[▼▶]/, ""), r.cells.length, r.cells[5].textContent]));
  eq(cells.find(r => r[0] === "株式"), ["株式", 6, "33%"], "残りの割合");
  eq(await ev(page, () => [restPct(0, 9), restPct(1, 900), restPct(899, 900), restPct(9, 9)]), ["0%", "1%", "99%", "100%"], "割合の端の値");
  ok((await txt(page, '.panel:has(h2:text("試験回別")) thead')).includes("前回×"), "試験回別は前回×のまま");
  ok(await page.$(".cal-det"), "選んだ日の詳細は残す");
  ok(!(await txt(page, "#main")).includes("マスの数字は"), "カレンダーの説明文は出さない");
  eq(page.errors, [], "エラー");
});
test("書き出しと取り込み", async page => {
  const data = await ev(page, () => {
    Hist.record("202601-k01-1", true); Hist.record("202601-k01-1", false); Hist.setLevel("202601-k01-1", 1); Hist.addScore("202601", { c: 30, n: 50 });
    return Hist.exportData();
  });
  eq(data.h["202601"]["202601-k01-1"].length, 2, "書き出しに履歴");
  const n = await ev(page, async d => { Hist.docs = {}; Hist.levels = {}; Hist.scores = {}; return Hist.importData(d); }, data);
  eq(n, 1, "取り込み件数");
  eq(await ev(page, () => [Hist.get("202601-k01-1").length, Hist.level("202601-k01-1"), Hist.scores["202601"].length]), [2, 1, 1], "取り込み後");
  const n2 = await ev(page, d => Hist.importData(d), data);
  eq(await ev(page, () => Hist.get("202601-k01-1").length), 2, "重複は除く");
  let err = await ev(page, () => Hist.importData({ app: "x" }).then(() => null, e => e.message));
  ok(err, "形式違いはエラー");
});
test("使い方・収録情報", async page => {
  await page.click('#tabs a[data-v="about"]'); await page.waitForSelector('h2:has-text("問題番号の読み方")');
  ok((await txt(page, "#appUrl")) === "https://ssmomonga.github.io/fp1/" && !/claude/i.test(await txt(page, "#main")), "URL は GitHub Pages だけ");
  await page.click('button:has-text("URLをコピー")'); await page.waitForTimeout(50);
  ok((await txt(page, "#main")).includes("問題番号の読み方"), "読み方");
  eq((await page.$$("#main table tbody tr")).length, 8, "8回分");
  eq(page.errors, [], "エラー");
});

/* ---------- 偽サーバー（claude.ai の db）での保存と同期 ---------- */
test("db：まとめて送信・再読み込みで復元", async page => {
  ok((await txt(page, "#storeNote")).includes("あなた専用の領域"), "保存先の表示（サーバー）");
  await setF(page, { count: "10" }); await start(page);
  const id0 = await ev(page, () => quiz.list[0]);
  const w0 = await ev(page, () => +localStorage.getItem("__fakedb_writes") || 0);
  await page.keyboard.press("1");
  await page.click(".flaggrp button:nth-child(1)");
  await page.waitForTimeout(50);
  eq(await ev(page, () => +localStorage.getItem("__fakedb_writes") || 0), w0, "解答・フラグでは送信しない");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  const w1 = await ev(page, () => +localStorage.getItem("__fakedb_writes") || 0);
  ok(w1 > w0 && w1 - w0 <= 3, `次へでまとめて送信（${w1 - w0}回）`);
  const db = await ev(page, () => JSON.parse(localStorage.getItem("__fakedb")));
  eq(db["h-" + id0.slice(0, 6)].h[id0].length, 1, "履歴の記録");
  eq(db.levels.l[id0], 1, "フラグの記録");
  ok(db.daily, "日ごとの記録");
  await page.reload(); await page.waitForSelector(".resume");
  eq(await ev(page, id => [Hist.get(id).length, Hist.level(id)], id0), [1, 1], "再読み込み後に復元");
  eq(page.errors, [], "エラー");
}, { db: true });
test("db：送信に失敗したら端末に残して再送", async page => {
  await setF(page, { count: "10" }); await start(page);
  const id0 = await ev(page, () => quiz.list[0]);
  await ev(page, () => localStorage.setItem("__fakedb_fail", "1"));
  await page.keyboard.press("1"); await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  const pend = await ev(page, () => JSON.parse(localStorage.getItem("fp1.pending")));
  ok(pend.h[id0.slice(0, 6)][id0], "未送信分が残る");
  await ev(page, () => localStorage.setItem("__fakedb_fail", "0"));
  await page.reload(); await page.waitForTimeout(300);
  const db = await ev(page, () => JSON.parse(localStorage.getItem("__fakedb")));
  eq(db["h-" + id0.slice(0, 6)].h[id0].length, 1, "次回起動時に送信");
  eq(Object.keys((await ev(page, () => JSON.parse(localStorage.getItem("fp1.pending")))).h).length, 0, "pending が空に");
}, { db: true });
test("db：ほかの肢の履歴を消さない（入れ子の更新）", async page => {
  await ev(page, () => { Hist.record("202601-k01-1", true); }); await ev(page, () => Hist.flush());
  await ev(page, () => { Hist.record("202601-k02-1", false); }); await ev(page, () => Hist.flush());
  await page.waitForTimeout(50);
  const db = await ev(page, () => JSON.parse(localStorage.getItem("__fakedb")));
  eq(Object.keys(db["h-202601"].h).sort(), ["202601-k01-1", "202601-k02-1"], "両方残る");
}, { db: true });
const slowDb = () => localStorage.setItem("__fakedb_delay", "40");
const doc = page => ev(page, () => JSON.parse(localStorage.getItem("__fakedb")) || {});
test("db：初めての同期で、続けて送っても得点などが空にならない", async page => {
  await ev(page, async () => { Hist.record("202601-k01-1", true); Hist.record("202602-k01-1", false); Hist.setLevel("202601-k01-1", 1); Hist.addScore("202601", { c: 30, n: 50 }); await Hist.flush(); });
  await page.waitForTimeout(100); const d = await doc(page), day = Object.values(d.daily.d)[0];
  eq([d["h-202601"].h["202601-k01-1"]?.length, d["h-202602"].h["202602-k01-1"]?.length, d.levels.l["202601-k01-1"], d.scores.s["202601"]?.[0].c, day?.l], [1, 1, 1, 30, 2], "すべて保存");
}, { db: true, init: slowDb });
test("db：送信中に次の問題を解いても、日ごとの数と画面の記録が減らない", async page => {
  const r = await ev(page, async () => {
    Hist.record("202601-k01-1", true); await Hist.flush(); await new Promise(r => setTimeout(r, 100));
    Hist.record("202601-k02-1", true); Hist.addScore("202601", { c: 30, n: 50 }); const p = Hist.flush();
    await new Promise(r => setTimeout(r, 60));   // 履歴の書き込みの通知だけが届いた時点
    const mid = [Hist.get("202601-k02-1").length, (Hist.scores["202601"] || []).length];
    Hist.record("202601-k03-1", true); await p; await Hist.flush(); await new Promise(r => setTimeout(r, 100)); return mid; });
  eq(r, [1, 1], "送信中の画面側の記録"); eq(Object.values((await doc(page)).daily.d)[0].l, 3, "日ごとの解答数");
}, { db: true, init: slowDb });
test("db：送信中に閉じても、次に開いたときに送り直す", async page => {
  await ev(page, () => { localStorage.setItem("__fakedb_hang", "1"); Hist.record("202601-k01-1", true); Hist.addScore("202601", { c: 30, n: 50 }); Hist.flush(); });
  await page.waitForTimeout(50); await ev(page, () => localStorage.setItem("__fakedb_hang", "0"));
  await page.reload(); await page.waitForTimeout(500); const d = await doc(page);
  eq([d["h-202601"]?.h["202601-k01-1"]?.length, d.scores?.s["202601"]?.length], [1, 1], "送り直し");
  eq(await ev(page, () => Object.values(JSON.parse(localStorage.getItem("fp1.pending"))).map(m => Object.keys(m).length)), [0, 0, 0, 0, 0], "送信待ちが空に");
}, { db: true });
test("db：送信中にリセットしても、消した履歴が戻らない", async page => {
  await ev(page, async () => { Hist.record("202601-k01-1", true); Hist.record("202602-k01-1", true); const p = Hist.flush(); await new Promise(r => setTimeout(r, 50)); await Hist.clearAll(); await p; await Hist.flush(); });
  await page.waitForTimeout(200); const d = await doc(page);
  eq([Object.keys(d).filter(k => k.startsWith("h-")), await ev(page, () => Hist.get("202601-k01-1").length + Hist.get("202602-k01-1").length)], [[], 0], "履歴なし");
}, { db: true, init: slowDb });

(async () => {
  if (only[0] === "--list") return console.log(tests.map(t => t.name).join("\n"));   // テスト名の一覧だけを出す
  browser = await chromium.launch();
  for (const t of tests) {
    if (only.length && !only.some(o => t.name.includes(o))) continue;
    let page;
    try { page = await newPage(t.opts || {}); await t.fn(page); passed++; console.log("ok   " + t.name); }
    catch (e) { failed++; console.log("FAIL " + t.name + "\n     " + String(e.message || e).split("\n")[0]); if (page) await page.screenshot({ path: path.join(SITE, "fail-" + t.name.replace(/[^\w]/g, "_") + ".png"), fullPage: true }).catch(() => {}); }
    finally { if (page) await page.ctx.close(); }
  }
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed${failed ? "（失敗時のスクリーンショット: " + SITE + "）" : ""}`);
  if (!failed) fs.rmSync(SITE, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
