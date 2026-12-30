window.OAArt = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const norm = p => String(p).trim().replace(/\\/g, "/").replace(/^\.?\/+/, "");
  const slug = s => String(s || "artifact").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "artifact";
  const extOf = p => (String(p).split(".").pop() || "").toLowerCase();
  const size = f => Object.keys(f).reduce((n, k) => n + String(f[k]).length, 0);
  const fmtSize = n => n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB";
  function pickEntry(files) {
    const k = Object.keys(files);
    return k.find(x => x.toLowerCase() === "index.html") || k.find(x => /\.html?$/i.test(x)) || k.find(x => /\.(m?js)$/i.test(x)) || k.find(x => /\.(md|svg)$/i.test(x)) || k[0];
  }
  function detect(art) {
    const e = extOf(art.entry || pickEntry(art.files));
    if (e === "html" || e === "htm") return "html";
    if (e === "md" || e === "markdown") return "markdown";
    if (e === "svg") return "svg";
    if (e === "js" || e === "mjs") return "javascript";
    if (e === "csv" || e === "json" || e === "txt") return "data";
    return "code";
  }
  const KIND = {html: ["Web page", "globe"], markdown: ["Document", "doc"], svg: ["Image", "image"], javascript: ["Script", "term"], data: ["Data", "file"], code: ["Code", "code"]};
  const kind = art => KIND[art.type] || KIND.code;
  const runnable = art => ["html", "svg", "javascript", "markdown"].indexOf(art.type) >= 0;

  const HOOK = '<script>(function(){var P=function(t,a){try{parent.postMessage({oa:1,id:window.__oaid,t:t,m:a.map(function(x){try{return typeof x==="string"?x:JSON.stringify(x)}catch(e){return String(x)}}).join(" ")},"*")}catch(e){}};["log","info","warn","error"].forEach(function(k){var o=console[k];console[k]=function(){P(k,[].slice.call(arguments));try{o.apply(console,arguments)}catch(e){}}});window.addEventListener("error",function(e){P("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")])});window.addEventListener("unhandledrejection",function(e){P("error",["Unhandled: "+(e.reason&&e.reason.message||e.reason)])});document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(!h||/^(https?:|mailto:|tel:|#|javascript:|data:|blob:)/i.test(h))return;e.preventDefault();P("nav",[h])},true)})();<\/script>';

  const isHtml = k => /\.html?$/i.test(k);
  const isModule = src => /^\s*(import\s[^(]|export\s)/m.test(String(src));
  const noScript = s => String(s).replace(/<\/script/gi, "<\\/script");
  function inlineHtml(doc, files, used) {
    const get = h => { const k = norm(String(h).split("?")[0].split("#")[0]); if (Object.prototype.hasOwnProperty.call(files, k)) { used[k] = 1; return files[k]; } return null; };
    doc = doc.replace(/<link\b[^>]*>/gi, m => {
      if (!/rel\s*=\s*["']?stylesheet/i.test(m)) return m;
      const h = m.match(/href\s*=\s*["']([^"']+)["']/i); const c = h && get(h[1]);
      return c == null ? m : "<style>" + String(c).replace(/<\/style/gi, "<\\/style") + "</style>";
    });
    doc = doc.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (m, a, src, b) => {
      const c = get(src); if (c == null) return m;
      const attrs = (a + " " + b).replace(/\s+/g, " ").trim();
      return "<script" + (attrs ? " " + attrs : "") + ">" + noScript(c) + "<\/script>";
    });
    return doc;
  }
  // files never referenced by any html page in the bundle: they are loaded together with the entry
  function orphans(files, entry) {
    const hay = Object.keys(files).filter(isHtml).map(k => files[k]).join("\n");
    return Object.keys(files).filter(k => /\.(css|m?js)$/i.test(k) && k !== entry && hay.indexOf(k) < 0 && hay.indexOf(k.split("/").pop()) < 0);
  }
  const BASE_CSS = "<style>body{font:15px/1.6 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;margin:0;padding:18px;color:#1f1e1d;background:#fff}pre{background:#f4f2ea;padding:12px;border-radius:10px;overflow:auto;font:13px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}code{background:#f4f2ea;padding:1px 5px;border-radius:5px}pre code{background:none;padding:0}img,svg{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}</style>";
  function build(art, id, mdfn) {
    const files = art.files, entry = art.entry && files[art.entry] != null ? art.entry : pickEntry(files), ext = extOf(entry), src = String(files[entry] == null ? "" : files[entry]);
    const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    let pre = "<script>window.__oaid=" + JSON.stringify(String(id)) + ";<\/script>" + HOOK;
    const extra = {css: "", js: "", warn: ""};
    const addOrphans = used => {
      orphans(files, entry).forEach(k => {
        if (used[k]) return;
        if (/\.css$/i.test(k)) extra.css += "<style>/* " + k + " */" + String(files[k]).replace(/<\/style/gi, "<\\/style") + "</style>";
        else if (isModule(files[k])) extra.warn += "console.warn(" + JSON.stringify("OpenAgent: skipped " + k + " because it uses import/export. Files can't import each other here; use classic scripts that share globals.") + ");";
        else extra.js += "<script>/* " + k + " */\n" + noScript(files[k]) + "<\/script>";
      });
    };
    if (isHtml(entry)) {
      const used = {}; used[entry] = 1;
      let d = inlineHtml(src, files, used); addOrphans(used);
      pre += extra.css; const tailJs = (extra.warn ? "<script>" + extra.warn + "<\/script>" : "") + extra.js;
      if (/<head[^>]*>/i.test(d)) d = d.replace(/<head[^>]*>/i, m => m + pre);
      else if (/<html[^>]*>/i.test(d)) d = d.replace(/<html[^>]*>/i, m => m + "<head>" + head + pre + "</head>");
      else d = "<!doctype html><html><head>" + head + pre + "</head><body>" + d + "</body></html>";
      if (tailJs) { if (/<\/body>/i.test(d)) d = d.replace(/<\/body>/i, m => tailJs + m); else d += tailJs; }
      return d;
    }
    if (ext === "js" || ext === "mjs") {
      const mirror = 'var __o=document.getElementById("out");["log","info","warn","error"].forEach(function(k){var f=console[k];console[k]=function(){try{__o.textContent+=[].slice.call(arguments).map(function(x){return typeof x==="string"?x:JSON.stringify(x)}).join(" ")+"\\n"}catch(e){}f.apply(console,arguments)}});';
      const order = Object.keys(files).filter(k => /\.m?js$/i.test(k) && k !== entry).concat([entry]);
      let scripts = "";
      order.forEach(k => { if (k !== entry && isModule(files[k])) extra.warn += "console.warn(" + JSON.stringify("OpenAgent: skipped " + k + " (uses import/export)") + ");"; else scripts += "<script>/* " + k + " */\n" + noScript(files[k]) + "<\/script>"; });
      const css = Object.keys(files).filter(k => /\.css$/i.test(k)).map(k => "<style>" + files[k] + "</style>").join("");
      return "<!doctype html><html><head>" + head + BASE_CSS + css + pre + '</head><body><pre id="out"></pre><script>' + mirror + extra.warn + "<\/script>" + scripts + "</body></html>";
    }
    if (ext === "svg") return "<!doctype html><html><head>" + head + pre + "<style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#fff}svg{max-width:100%;height:auto}</style></head><body>" + src + "</body></html>";
    if (ext === "md" || ext === "markdown") return "<!doctype html><html><head>" + head + BASE_CSS + pre + "</head><body>" + (mdfn ? mdfn(src) : "<pre>" + esc(src) + "</pre>") + "</body></html>";
    return "<!doctype html><html><head>" + head + BASE_CSS + pre + "</head><body><pre>" + esc(src) + "</pre></body></html>";
  }
  function run(art, id, ms, mdfn) {
    return new Promise(res => {
      const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
      f.style.cssText = "position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;visibility:hidden";
      const logs = []; const h = e => { const d = e.data; if (d && d.oa && d.id === id) { if (d.t !== "nav") logs.push({t: d.t, m: String(d.m).slice(0, 500)}); }; };
      window.addEventListener("message", h); f.srcdoc = build(art, id, mdfn); document.body.appendChild(f);
      setTimeout(() => { window.removeEventListener("message", h); f.remove(); res(logs); }, Math.min(Math.max(ms || 2500, 500), 15000));
    });
  }
  const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder(), chunks = [], cen = []; let off = 0;
    const now = new Date(), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const names = Object.keys(files);
    names.forEach(p => {
      const name = enc.encode(p), data = enc.encode(String(files[p])), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, tm, true); lh.setUint16(12, dt, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, tm, true); ch.setUint16(14, dt, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, off, true);
      cen.push(new Uint8Array(ch.buffer), name); off += 30 + name.length + data.length;
    });
    let cs = 0; cen.forEach(c => { cs += c.length; });
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, names.length, true); end.setUint16(10, names.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
    return new Blob(chunks.concat(cen, [new Uint8Array(end.buffer)]), {type: "application/zip"});
  }
  return {norm, slug, extOf, size, fmtSize, pickEntry, detect, kind, runnable, build, run, zip, esc};
})();
