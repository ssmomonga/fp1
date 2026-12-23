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
  const write = (id, fn) => { if (localStorage.getItem("__fakedb_fail") === "1") return Promise.reject({ code: "unavailable" }); const d = load(); fn(d); save(d); localStorage.setItem(W, String(+(localStorage.getItem(W) || 0) + 1)); emit(); return Promise.resolve(); };
  const col = {
    doc: id => ({ set: v => write(id, d => { d[id] = merge(d[id], v); }), update: v => write(id, d => { d[id] = merge(d[id], v); }), delete: () => write(id, d => { delete d[id]; }) }),
    onSnapshot: (next) => { listeners.push(next); emit(); return () => { listeners = listeners.filter(f => f !== next); }; },
  };
  window.claude = { use: async n => n === "db" ? { collection: () => col } : n === "user" ? { id: async () => "u1" } : null };
}

let browser, failed = 0, passed = 0;
const only = process.argv.slice(2);
async function newPage({ db = false, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  if (db) await ctx.addInitScript(fakeClaude);
  if (init) await ctx.addInitScript(init);
  await ctx.route("https://fp1.test/**", r => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\//, "") || "index.html";
    if (p === "firebase-config.js") return r.fulfill({ body: "window.FP1_FIREBASE=null;", contentType: "text/javascript" });   // Firebase 同期は使わない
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
  ok((await txt(page, "#main")).includes(`一問一答 ${Q.length}肢・過去問 ${P.length}問`), "出題モードの件数");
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
  await page.click('.radio button:has-text("過去問（4択）")');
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
  for (let i = 0; i < 8; i++) { await page.keyboard.press("2"); await page.keyboard.press("Enter"); }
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
  await page.click('.radio button:has-text("過去問（4択）")');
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
  eq((await texts(page, ".rsm-n"))[0], "一問一答／25年度1回／株式", "名前");
  await runOne({ exams: ["202402"], subs: [], count: "10" });
  const names = await texts(page, ".rsm-n");
  eq(names.length, 3, "3つまで");
  ok(!names.some(x => x.includes("26年度1回")), "いちばん古いものを破棄");
  await setF(page, { exams: [], subs: ["A1"] });
  await page.reload(); await page.waitForSelector(".resume");
  await page.click(".resume .rsm >> nth=1 >> button:has-text(\"続きから\")");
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
    out.push(nm({ subs: [] }));
    return out;
  });
  eq(names, ["一問一答／全科目", "一問一答／26年度1回／全科目", "一問一答／ライフ・金融", `一問一答／${await ev(page, () => CATS.flatMap(c => c.subs).length - 1)}分類`, "一問一答／金融", "一問一答／株式", "一問一答／全範囲"], "名前");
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
  const big = await texts(page, ".big b");
  eq(big[0], String(Q.length), "収録肢数");
  eq(big[1], "10", "解いたことのある肢");
  eq(big[4], String(Q.length * 3), "フラグ総数");
  ok(await page.$(".cal-d.today .cn"), "今日のマスに数");
  ok((await txt(page, ".cal-d.today")).includes("10"), "今日10肢");
  ok(await page.$(".cal-d.today .cf"), "フラグ総数の旗");
  await page.click('button:has-text("フラグをすべて +1")'); await page.click('button:has-text("+1 する")');
  eq((await texts(page, ".big b"))[4], String(Q.length * 3), "3は3のまま");
  await ev(page, () => { Hist.setLevel("202601-k01-1", 1); render(); });
  await page.click('button:has-text("フラグをすべて +1")'); await page.click('button:has-text("+1 する")');
  eq(await ev(page, () => Hist.level("202601-k01-1")), 2, "+1");
  await page.click('button:has-text("解答履歴とフラグをリセット")'); 
  const b1 = await (await page.$('.confirm button:has-text("次へ")')).boundingBox();
  await page.click('.confirm button:has-text("次へ")');
  ok((await txt(page, ".confirm")).includes("最後の確認"), "2回目の確認");
  const b2 = await (await page.$('button:has-text("本当に消去する")')).boundingBox();
  ok(b2.x >= b1.x + b1.width, "連打で消えないよう、実行ボタンは1回目のボタンと重ならない");
  eq((await texts(page, ".big b"))[1], "10", "2回目の確認まではまだ消えない");
  await page.click('.confirm button:has-text("やめる")');
  ok(!(await page.$(".confirm")), "やめると確認を閉じる");
  eq((await texts(page, ".big b"))[1], "10", "やめたら消えない");
  await page.click('button:has-text("解答履歴とフラグをリセット")'); await page.click('.confirm button:has-text("次へ")');
  await page.click('button:has-text("本当に消去する")');
  eq((await texts(page, ".big b"))[1], "0", "履歴が消える");
  eq(await ev(page, () => Hist.level("202601-k01-1")), 3, "フラグは3に");
  await page.click('.radio button:has-text("過去問（4択）")');
  ok(await page.$('h2:has-text("1回分の得点")'), "過去問の得点表");
  eq(page.errors, [], "エラー");
});
test("成績：科目・分類別のフラグの残り／総数", async page => {
  await ev(page, () => { for (const it of ITEMS.filter(x => x.sub === "C3")) Hist.setLevel(it.id, 1); });
  await page.click('#tabs a[data-v="stats"]'); await page.waitForSelector(".cal");
  const n = Q.filter(x => x.sub === "C3").length, nc = Q.filter(x => x.cat === "C").length;
  const rows = await page.$$eval('.panel:has(h2:text("科目・分類別")) tbody tr', rs => rs.map(r => [r.cells[0].textContent, r.querySelector(".tfl")?.textContent]));
  eq(rows.find(r => r[0] === "株式")[1], `${n}/${n * 3}`, "株式（全部フラグ1）");
  eq(rows.find(r => r[0] === "C 金融資産運用")[1], `${nc * 3 - n * 2}/${nc * 3}`, "金融の合計");
  eq(rows.length, 46, "6科目＋40分類すべてに表示");
  ok(rows.every(r => r[1]), "全行にフラグ");
  eq(await texts(page, '.panel:has(h2:text("科目・分類別")) th'), ["科目・分類", "肢数", "正答率", "", "フラグ", "残り"], "科目・分類別の列");
  const cells = await page.$$eval('.panel:has(h2:text("科目・分類別")) tbody tr', rs => rs.map(r => [r.cells[0].textContent, r.cells.length, r.cells[5].textContent]));
  eq(cells.find(r => r[0] === "株式"), ["株式", 6, "33%"], "残りの割合");
  eq(await ev(page, () => [restPct(0, 9), restPct(1, 900), restPct(899, 900), restPct(9, 9)]), ["0%", "1%", "99%", "100%"], "割合の端の値");
  ok((await txt(page, '.panel:has(h2:text("試験回別")) thead')).includes("前回×"), "試験回別は前回×のまま");
  ok(await page.$(".cal-det"), "選んだ日の詳細は残す");
  ok(!(await txt(page, "#main")).includes("マスの数字は"), "カレンダーの説明文は出さない");
  eq(page.errors, [], "エラー");
});
test("書き出しと取り込み", async page => {
  const data = await ev(page, () => {
    Hist.record("202601-k01-1", true); Hist.record("202601-k01-1", false); Hist.setLevel("202601-k01-1", 1); Hist.addScore("202601", 30, 50);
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

(async () => {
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
