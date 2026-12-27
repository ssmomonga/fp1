/* FP1級 過去問ドリル サービスワーカー
   同じサイトのファイルは「ネットワーク優先・失敗したらキャッシュ」。オフラインでも前回取得した版で動く。
   Firebase や Google Fonts など他サイトへの通信には関与しない。 */
// 同じ ssmomonga.github.io にほかのアプリ（takken など）も置くので、触ってよいのは名前が "fp1-" で始まるキャッシュだけ
const PREFIX = "fp1-", CACHE = PREFIX + "v25";
const CORE = ["./", "./index.html", "./style.css",
  "./js/core.js", "./js/store.js", "./js/drill.js", "./js/quiz.js", "./js/oyo.js", "./js/stats.js", "./js/about.js",
  "./questions.json", "./past.json", "./oyo.json", "./manifest.webmanifest", "./firebase-config.js",
  "./icons/icon-192x192.png", "./icons/icon-512x512.png", "./icons/icon-maskable-512x512.png", "./icons/apple-touch-icon.png",
  "./figs/202403-k46.png", "./figs/202503-k48.png", "./figs/202401-o4.png", "./figs/202401-o5.png", "./figs/202402-o4.png", "./figs/202403-o4.png", "./figs/202403-o5.png",
  "./figs/202501-o4.png", "./figs/202502-o4.png", "./figs/202502-o5.png", "./figs/202503-o4.png", "./figs/202601-o4.png",
  "./figs/202601-o5.png", "./figs/202602-o4.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, {cache: "reload"})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  // GitHub Pages はファイルを10分間ブラウザに覚えさせるので、毎回サーバーに更新を確かめる（変わっていなければ再ダウンロードしない）
  e.respondWith(fetch(req, {cache: "no-cache"}).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, {ignoreSearch: true, cacheName: CACHE}).then(r => r || caches.match("./index.html", {cacheName: CACHE}))));
});
