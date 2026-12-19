// Only handle top-level app navigation. Never cache accounts, API results or media.
self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.mode !== "navigate" || req.method !== "GET" ||
      url.origin !== self.location.origin || !["/", "/index.html", "/admin.html"].includes(url.pathname)) return;
  event.respondWith(fetch(req).catch(() => new Response(
    `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PKH-KU</title>
    <body style="margin:15vh 8%;font:1rem system-ui;background:#fffdf2;color:#00543e">
    <h1>PKH-KU</h1><p>Periksa koneksi internet untuk membuka aplikasi.</p>
    <button style="padding:12px 20px;border:none;border-radius:10px;background:#00543e;color:white;font:inherit" onclick="location.reload()">Coba lagi</button></body></html>`,
    {headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
});
