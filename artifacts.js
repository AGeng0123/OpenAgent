window.OAArt = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const norm = p => String(p).trim().replace(/\\/g, "/").replace(/^\.?\/+/, "");
  const slug = s => String(s || "artifact").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "artifact";
  const extOf = p => (String(p).split(".").pop() || "").toLowerCase();
  const size = f => Object.keys(f).reduce((n, k) => n + String(f[k]).length, 0);
  const fmtSize = n => n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB";
  function pickEntry(files) {
    const k = Object.keys(files);
    return k.find(x => x.toLowerCase() === "index.html") || k.find(x => /\.html?$/i.test(x)) || k.find(x => /(^|\/)(app|main|index)\.(jsx|tsx|ts|py)$/i.test(x)) || k.find(x => /\.(jsx|tsx)$/i.test(x)) || k.find(x => /\.(m?js|ts|py|mmd|mermaid)$/i.test(x)) || k.find(x => /\.(md|svg)$/i.test(x)) || k[0];
  }
  function detect(art) {
    const e = extOf(art.entry || pickEntry(art.files));
    if (e === "html" || e === "htm") return "html";
    if (e === "md" || e === "markdown") return "markdown";
    if (e === "svg") return "svg";
    if (e === "js" || e === "mjs") return "javascript";
    if (e === "jsx" || e === "tsx") return "react";
    if (e === "ts") return "typescript";
    if (e === "py") return "python";
    if (e === "mmd" || e === "mermaid") return "mermaid";
    if (e === "csv" || e === "json" || e === "txt") return "data";
    return "code";
  }
  const KIND = {html: ["Web page", "globe"], markdown: ["Document", "doc"], svg: ["Image", "image"], javascript: ["Script", "term"], data: ["Data", "file"], code: ["Code", "code"], react: ["React app", "globe"], typescript: ["TypeScript", "term"], python: ["Python", "term"], mermaid: ["Diagram", "image"]};
  const kind = art => KIND[art.type] || KIND.code;
  const runnable = art => ["html", "svg", "javascript", "markdown", "react", "typescript", "python", "mermaid"].indexOf(art.type) >= 0;
  const visual = art => ["html", "svg", "markdown", "react", "mermaid"].indexOf(art.type) >= 0;
  // these load a runtime first and say when they are done
  const slow = art => ["react", "typescript", "python", "mermaid"].indexOf(art.type) >= 0;
  const CDN = {
    react: "https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.development.js",
    reactDom: "https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.development.js",
    ts: "https://cdn.jsdelivr.net/npm/typescript@5.6.3/lib/typescript.js",
    mermaid: "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js",
    pyodide: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/"
  };

  const HOOK = '<script>(function(){var P=function(t,a){try{parent.postMessage({oa:1,id:window.__oaid,t:t,m:a.map(function(x){try{return typeof x==="string"?x:JSON.stringify(x)}catch(e){return String(x)}}).join(" ")},"*")}catch(e){}};["log","info","warn","error"].forEach(function(k){var o=console[k];console[k]=function(){P(k,[].slice.call(arguments));try{o.apply(console,arguments)}catch(e){}}});window.__oaready=function(){P("ready",[])};var W={},wn=0;window.webFetch=function(u){if(parent===window)return fetch(u);return new Promise(function(res,rej){var k=++wn;W[k]=[res,rej];parent.postMessage({oa:1,id:window.__oaid,t:"web",n:k,url:String(u),m:[]},"*");setTimeout(function(){if(W[k]){delete W[k];rej(new Error("webFetch timed out"))}},30000)})};window.addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||!d.oaWeb||!W[d.oaWeb])return;var p=W[d.oaWeb];delete W[d.oaWeb];if(d.error)return p[1](new Error(d.error));var t=d.text;p[0]({ok:d.status>=200&&d.status<300,status:d.status,url:d.url,text:function(){return Promise.resolve(t)},json:function(){return Promise.resolve().then(function(){return JSON.parse(t)})}})});window.addEventListener("error",function(e){P("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")])});window.addEventListener("unhandledrejection",function(e){P("error",["Unhandled: "+(e.reason&&e.reason.message||e.reason)])});document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(!h||/^(https?:|mailto:|tel:|#|javascript:|data:|blob:)/i.test(h))return;e.preventDefault();P("nav",[h])},true)})();<\/script>';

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
  // Runs INSIDE the page: JSX, TSX and TypeScript with imports between the artifact's files.
  function bootModules(files, entry, isReact) {
    var cache = {}, rendered = false, has = function (k) { return Object.prototype.hasOwnProperty.call(files, k); };
    function done() { setTimeout(window.__oaready, 150); }
    try {
      if (!window.ts || (isReact && (!window.React || !window.ReactDOM))) throw new Error("Couldn't load the " + (isReact ? "React" : "TypeScript") + " runtime. Check the connection and reload.");
      var RD = isReact ? Object.assign({}, window.ReactDOM) : null;
      if (RD) ["createRoot", "hydrateRoot", "render"].forEach(function (n) { var f = window.ReactDOM[n]; if (f) RD[n] = function () { rendered = true; return f.apply(window.ReactDOM, arguments); }; });
      var find = function (from, spec) {
        var parts = spec.charAt(0) === "/" ? [] : from.split("/").slice(0, -1);
        spec.split("/").forEach(function (p) { if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p); });
        var base = parts.join("/"), tries = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
        for (var i = 0; i < tries.length; i++) if (has(base + tries[i])) return base + tries[i];
        throw new Error("No file \"" + spec + "\" (imported by " + from + ")");
      };
      var load = function (k) {
        if (cache[k]) return cache[k].exports;
        var mod = cache[k] = { exports: {} }, src = files[k];
        if (/\.css$/i.test(k)) { var st = document.createElement("style"); st.textContent = src; document.head.appendChild(st); return mod.exports; }
        if (/\.json$/i.test(k)) { mod.exports = JSON.parse(src); return mod.exports; }
        var out = window.ts.transpileModule(src, { fileName: k, reportDiagnostics: true, compilerOptions: { module: window.ts.ModuleKind.CommonJS, target: window.ts.ScriptTarget.ES2020, jsx: window.ts.JsxEmit.React, esModuleInterop: true, allowJs: true } });
        var bad = (out.diagnostics || [])[0];
        if (bad) throw new Error(k + ": " + window.ts.flattenDiagnosticMessageText(bad.messageText, " ") + (bad.file && bad.start != null ? " (line " + (bad.file.getLineAndCharacterOfPosition(bad.start).line + 1) + ")" : ""));
        var req = function (spec) {
          if (isReact && spec === "react") return window.React;
          if (isReact && (spec === "react-dom" || spec === "react-dom/client")) return RD;
          if (spec.charAt(0) !== "." && spec.charAt(0) !== "/") throw new Error("Package \"" + spec + "\" isn't available. Only react, react-dom and files in this artifact can be imported.");
          return load(find(k, spec));
        };
        new Function("require", "module", "exports", "React", out.outputText)(req, mod, mod.exports, window.React);
        return mod.exports;
      };
      Object.keys(files).filter(function (k) { return /\.css$/i.test(k); }).forEach(load);
      var ex = load(entry);
      if (isReact && !rendered) {
        var C = ex && (ex.default || ex.App) || (typeof App === "function" ? App : null);
        if (C) window.ReactDOM.createRoot(document.getElementById("root")).render(window.React.createElement(C));
        else console.warn("Nothing was rendered: export default a component from " + entry + ".");
      }
    } catch (e) { console.error(e && e.message || String(e)); }
    done();
  }
  function bootPython(files, entry, url) {
    (async function () {
      try {
        if (!window.loadPyodide) throw new Error("Couldn't load the Python runtime. Check the connection and reload.");
        var py = await window.loadPyodide({ indexURL: url, stdout: function (m) { console.log(m); }, stderr: function (m) { console.warn(m); } });
        Object.keys(files).forEach(function (k) { var dir = k.split("/").slice(0, -1).join("/"); if (dir) py.FS.mkdirTree(dir); py.FS.writeFile(k, files[k]); });
        document.getElementById("out").textContent = "";
        await py.loadPackagesFromImports(files[entry]);
        await py.runPythonAsync(files[entry]);
      } catch (e) { console.error(e && e.message || String(e)); }
      window.__oaready();
    })();
  }
  function bootMermaid(src) {
    (async function () {
      try {
        if (!window.mermaid) throw new Error("Couldn't load the diagram runtime. Check the connection and reload.");
        window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false } });
        var r = await window.mermaid.render("oadiagram", src);
        document.getElementById("d").innerHTML = r.svg;
      } catch (e) { document.getElementById("d").textContent = e && e.message || String(e); console.error(e && e.message || String(e)); }
      window.__oaready();
    })();
  }
  const data = v => JSON.stringify(v).replace(/</g, "\\u003c");
  const lib = u => '<script src="' + u + '" crossorigin="anonymous"><\/script>';
  const MIRROR = 'var __o=document.getElementById("out");["log","info","warn","error"].forEach(function(k){var f=console[k];console[k]=function(){try{__o.textContent+=[].slice.call(arguments).map(function(x){return typeof x==="string"?x:JSON.stringify(x)}).join(" ")+"\\n"}catch(e){}f.apply(console,arguments)}});';
  function build(art, id, mdfn) {
    const files = art.files, entry = art.entry && files[art.entry] != null ? art.entry : pickEntry(files), ext = extOf(entry), src = String(files[entry] == null ? "" : files[entry]);
    const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    let pre = "<script>window.__oaid=" + JSON.stringify(String(id)) + ";<\/script>" + HOOK + BRIDGE;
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
    if (ext === "jsx" || ext === "tsx" || ext === "ts") {
      const isReact = ext !== "ts";
      return "<!doctype html><html><head>" + head + BASE_CSS + pre + "</head><body>" + (isReact ? '<div id="root"></div>' : '<pre id="out"></pre><script>' + MIRROR + "<\/script>") + (isReact ? lib(CDN.react) + lib(CDN.reactDom) : "") + lib(CDN.ts) + "<script>(" + bootModules.toString() + ")(" + data(files) + "," + data(entry) + "," + isReact + ");<\/script></body></html>";
    }
    if (ext === "py") return "<!doctype html><html><head>" + head + BASE_CSS + pre + '</head><body><pre id="out">Starting Python…</pre><script>' + MIRROR + "<\/script>" + lib(CDN.pyodide + "pyodide.js") + "<script>(" + bootPython.toString() + ")(" + data(files) + "," + data(entry) + "," + data(CDN.pyodide) + ");<\/script></body></html>";
    if (ext === "mmd" || ext === "mermaid") return "<!doctype html><html><head>" + head + BASE_CSS + pre + '<style>#d{display:grid;place-items:center}#d svg{max-width:100%;height:auto}</style></head><body><div id="d"></div>' + lib(CDN.mermaid) + "<script>(" + bootMermaid.toString() + ")(" + data(src) + ");<\/script></body></html>";
    if (ext === "js" || ext === "mjs") {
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
      f.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px;border:0;opacity:.002;pointer-events:none;z-index:-1";
      const logs = [], wait = slow(art); let timer, over = false;
      const end = () => { if (over) return; over = true; clearTimeout(timer); window.removeEventListener("message", h); f.remove(); res(logs); };
      const h = e => { const d = e.data; if (d && d.oa && d.id === id) { if (d.t === "ready") { if (wait) { clearTimeout(timer); timer = setTimeout(end, Math.min(ms || 600, 5000)); } } else if (d.t !== "nav" && d.t !== "rpc" && d.t !== "web") logs.push({t: d.t, m: String(d.m).slice(0, 500)}); } };
      window.addEventListener("message", h); f.srcdoc = build(art, id, mdfn); document.body.appendChild(f);
      timer = setTimeout(() => { if (wait) logs.push({t: "error", m: "Still running after 45 seconds"}); end(); }, wait ? 45000 : Math.min(Math.max(ms || 2500, 500), 15000));
    });
  }

  // Runs INSIDE the artifact page (serialized with toString): lets the app look at and drive the page.
  function bridge() {
    var ID = window.__oaid, els = [], H = {}, XH = "http://www.w3.org/1999/xhtml";
    try { void window.localStorage; } catch (e) {
      var mk = function () { var d = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, clear: function () { d = {}; }, key: function (i) { return Object.keys(d)[i] || null; }, get length() { return Object.keys(d).length; } }; };
      try { Object.defineProperty(window, "localStorage", { value: mk(), configurable: true }); Object.defineProperty(window, "sessionStorage", { value: mk(), configurable: true }); } catch (x) {}
    }
    // WebGL canvases are blank in captures unless the drawing buffer is kept
    var gc = window.HTMLCanvasElement && HTMLCanvasElement.prototype.getContext;
    if (gc) HTMLCanvasElement.prototype.getContext = function (type, opts) { return gc.call(this, type, /webgl/.test(type) ? Object.assign({}, opts, { preserveDrawingBuffer: true }) : opts); };
    function post(m) { try { var o = { oa: 1, id: ID, t: "rpc" }; for (var k in m) o[k] = m[k]; parent.postMessage(o, "*"); } catch (e) {} }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function vis(e) { var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; var cs = getComputedStyle(e); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0; }
    function esc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&"); }
    function sel(e) {
      if (e.id && document.querySelectorAll("#" + esc(e.id)).length === 1) return "#" + esc(e.id);
      var p = [], n = e;
      while (n && n.nodeType === 1 && n !== document.body && p.length < 5) {
        var s = n.tagName.toLowerCase();
        if (n.id) { p.unshift("#" + esc(n.id)); break; }
        var par = n.parentElement;
        if (par) { var sib = [].filter.call(par.children, function (c) { return c.tagName === n.tagName; }); if (sib.length > 1) s += ":nth-of-type(" + (sib.indexOf(n) + 1) + ")"; }
        p.unshift(s); n = n.parentElement;
      }
      return p.join(" > ");
    }
    function label(e) { return String(e.getAttribute("aria-label") || e.innerText || e.value || e.placeholder || e.title || e.alt || e.name || "").replace(/\s+/g, " ").trim().slice(0, 60); }
    function rect(e) { var r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }
    function desc(e) { return { tag: e.tagName.toLowerCase(), label: label(e), selector: sel(e), rect: rect(e) }; }
    var INTER = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=menuitem],[onclick],[tabindex]:not([tabindex="-1"]),[contenteditable=""],[contenteditable=true],canvas';
    H.outline = function () {
      els = []; var out = [];
      [].forEach.call(document.querySelectorAll(INTER), function (e) {
        if (out.length >= 60 || !vis(e)) return;
        var i = els.push(e) - 1, o = { i: i, tag: e.tagName.toLowerCase(), label: label(e), selector: sel(e), rect: rect(e) };
        if (e.type && e.tagName !== "BUTTON") o.type = e.type;
        if (e.tagName === "INPUT" || e.tagName === "TEXTAREA" || e.tagName === "SELECT") { if (e.type !== "password") o.value = String(e.value).slice(0, 60); }
        if (e.checked) o.checked = true; if (e.disabled) o.disabled = true;
        if (e.tagName === "A") o.href = e.getAttribute("href");
        out.push(o);
      });
      var de = document.documentElement;
      return { title: document.title, viewport: { w: innerWidth, h: innerHeight, scrollY: Math.round(scrollY), pageH: de.scrollHeight }, text: (document.body ? document.body.innerText : "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1500), elements: out };
    };
    function find(a) {
      if (a.i != null && els[a.i]) return els[a.i];
      if (a.selector) { try { var e = document.querySelector(a.selector); if (e) return e; } catch (x) {} }
      if (a.text) {
        var t = String(a.text).toLowerCase().trim(), best = null, loose = null;
        [].forEach.call(document.querySelectorAll(INTER + ",h1,h2,h3,h4,label,li,p,span,div,td,th"), function (e) {
          if (!vis(e)) return; var l = String(e.innerText || e.value || e.getAttribute("aria-label") || e.placeholder || "").toLowerCase().replace(/\s+/g, " ").trim();
          if (l === t) { if (!best || e.matches(INTER)) best = e; } else if (!loose && l.indexOf(t) >= 0 && l.length < t.length + 40) loose = e;
        });
        if (best || loose) return best || loose;
      }
      if (a.x != null && a.y != null) return document.elementFromPoint(a.x, a.y);
      return null;
    }
    function need(a) { var e = find(a); if (!e) throw new Error("No element found for " + JSON.stringify(a) + ". Call artifact_look to get current element indexes and selectors."); return e; }
    function fire(e, type, x, y, extra) {
      var o = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons: (type === "mouseup" || type === "pointerup" || type === "click") ? 0 : 1 }; for (var k in extra || {}) o[k] = extra[k];
      var C = (type.indexOf("pointer") === 0 && window.PointerEvent) ? PointerEvent : MouseEvent; return e.dispatchEvent(new C(type, o));
    }
    H.click = function (a) {
      var e = need(a), byPoint = a.x != null && a.y != null && a.i == null && !a.selector && !a.text;
      if (!byPoint && e.scrollIntoView) e.scrollIntoView({ block: "center", inline: "center" });
      var r = e.getBoundingClientRect(), x = byPoint ? a.x : r.left + r.width / 2, y = byPoint ? a.y : r.top + r.height / 2, t = byPoint ? e : (document.elementFromPoint(x, y) || e);
      if (!byPoint && t !== e && !e.contains(t)) t = e;
      ["pointerover", "mouseover", "pointermove", "mousemove", "pointerdown", "mousedown"].forEach(function (n) { fire(t, n, x, y); });
      try { if (t.focus) t.focus(); } catch (x2) {}
      ["pointerup", "mouseup"].forEach(function (n) { fire(t, n, x, y); });
      fire(t, "click", x, y); if (a.double) { fire(t, "click", x, y); fire(t, "dblclick", x, y); }
      return { clicked: desc(t) };
    };
    H.hover = function (a) { var e = need(a), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; ["pointerover", "mouseover", "mouseenter", "pointermove", "mousemove"].forEach(function (n) { fire(e, n, x, y); }); return { hovered: desc(e) }; };
    function setVal(e, v) {
      if (e.isContentEditable) { e.textContent = v; return; }
      var proto = e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, d = Object.getOwnPropertyDescriptor(proto, "value");
      if (d && d.set) d.set.call(e, v); else e.value = v;
    }
    var KC = { Enter: 13, Escape: 27, " ": 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9, Backspace: 8, Delete: 46 };
    function keyInit(k, a) { var kc = KC[k] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0), code = a && a.code || (k.length === 1 ? (/[a-z]/i.test(k) ? "Key" + k.toUpperCase() : /\d/.test(k) ? "Digit" + k : k === " " ? "Space" : "") : k); return { key: k, code: code, keyCode: kc, which: kc, bubbles: true, cancelable: true, shiftKey: !!(a && a.shift), ctrlKey: !!(a && a.ctrl), altKey: !!(a && a.alt), metaKey: !!(a && a.meta) }; }
    H.type = function (a) {
      var e = need(a); if (e.focus) e.focus();
      if (a.clear) { setVal(e, ""); e.dispatchEvent(new Event("input", { bubbles: true })); }
      var s = String(a.text == null ? "" : a.text);
      for (var i = 0; i < s.length; i++) {
        var ch = s[i], ki = keyInit(ch, null); e.dispatchEvent(new KeyboardEvent("keydown", ki)); e.dispatchEvent(new KeyboardEvent("keypress", ki));
        setVal(e, (e.isContentEditable ? e.textContent : e.value) + ch);
        try { e.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: ch })); } catch (x) { e.dispatchEvent(new Event("input", { bubbles: true })); }
        e.dispatchEvent(new KeyboardEvent("keyup", ki));
      }
      e.dispatchEvent(new Event("change", { bubbles: true }));
      if (a.submit) { var d = e.dispatchEvent(new KeyboardEvent("keydown", keyInit("Enter"))); e.dispatchEvent(new KeyboardEvent("keyup", keyInit("Enter"))); if (d && e.form && e.form.requestSubmit) e.form.requestSubmit(); }
      return { typed: s.length + " characters", into: desc(e), value: e.isContentEditable ? e.textContent.slice(0, 80) : String(e.value).slice(0, 80) };
    };
    H.select = function (a) {
      var e = need(a); if (e.tagName !== "SELECT") throw new Error("Not a <select>"); var hit = null;
      [].forEach.call(e.options, function (o) { if (String(o.value) === String(a.value) || o.text.trim() === String(a.value)) hit = o; });
      if (!hit) throw new Error("No option " + JSON.stringify(a.value) + ". Options: " + [].map.call(e.options, function (o) { return o.text.trim(); }).join(", "));
      setVal(e, hit.value); e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); return { selected: hit.text.trim() };
    };
    H.key = function (a) {
      var k = String(a.key || ""); if (!k) throw new Error("key is required, e.g. \"Enter\" or \"ArrowLeft\"");
      var t = (a.i != null || a.selector) ? need(a) : (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body);
      t.dispatchEvent(new KeyboardEvent("keydown", keyInit(k, a))); if (k.length === 1 || k === "Enter") t.dispatchEvent(new KeyboardEvent("keypress", keyInit(k, a)));
      return sleep(Math.min(+a.hold || 0, 3000)).then(function () { t.dispatchEvent(new KeyboardEvent("keyup", keyInit(k, a))); return { pressed: k }; });
    };
    H.scroll = function (a) {
      if (a.i != null || a.selector) { var e = need(a); e.scrollIntoView({ block: "center" }); }
      else if (a.to === "top") scrollTo(0, 0); else if (a.to === "bottom") scrollTo(0, document.documentElement.scrollHeight);
      else if (a.y != null) scrollTo(0, +a.y); else scrollBy(0, +a.dy || innerHeight * 0.8);
      return { scrollY: Math.round(scrollY), pageH: document.documentElement.scrollHeight };
    };
    H.eval = function (a) {
      var code = String(a.code || ""), r; try { r = (0, eval)("(" + code + "\n)"); } catch (e) { r = (0, eval)(code); }
      return Promise.resolve(r).then(function (v) { var s; try { s = typeof v === "string" ? v : JSON.stringify(v); } catch (e) { s = String(v); } return { value: s === undefined ? "undefined" : s.slice(0, 2000) }; });
    };
    H.pick = function () {
      return new Promise(function (resolve, reject) {
        var box = document.createElement("div"); box.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #0f6e6e;background:rgba(15,110,110,.18);border-radius:3px;transition:all .05s;display:none"; document.documentElement.appendChild(box);
        var old = document.documentElement.style.cursor; document.documentElement.style.cursor = "crosshair";
        function stop() { document.removeEventListener("mousemove", mv, true); document.removeEventListener("click", ck, true); document.removeEventListener("keydown", kd, true); box.remove(); document.documentElement.style.cursor = old; clearTimeout(to); }
        function mv(ev) { var e = ev.target; if (!e || e === box) return; var r = e.getBoundingClientRect(); box.style.display = "block"; box.style.left = r.left + "px"; box.style.top = r.top + "px"; box.style.width = r.width + "px"; box.style.height = r.height + "px"; }
        function ck(ev) { ev.preventDefault(); ev.stopPropagation(); var e = ev.target; stop(); var d = desc(e); d.html = e.outerHTML.slice(0, 300); resolve(d); }
        function kd(ev) { if (ev.key === "Escape") { stop(); reject(new Error("Cancelled")); } }
        var to = setTimeout(function () { stop(); reject(new Error("Timed out waiting for a click")); }, 55000);
        document.addEventListener("mousemove", mv, true); document.addEventListener("click", ck, true); document.addEventListener("keydown", kd, true);
      });
    };
    H.screenshot = function (a) {
      return new Promise(function (resolve, reject) {
        try {
          var de = document.documentElement, W = Math.max(1, innerWidth), vh = innerHeight, total = Math.max(de.scrollHeight, vh), full = !!a.full_page, hh = full ? Math.min(total, 5000) : vh, sy = full ? 0 : Math.round(scrollY);
          var src = [].slice.call(de.querySelectorAll("*")), clone = de.cloneNode(true), dst = [].slice.call(clone.querySelectorAll("*"));
          var pinned = [], scrolled = [], missing = 0;
          for (var i = 0; i < src.length && i < dst.length && i < 2500; i++) {
            var s = src[i], d = dst[i], tn = s.tagName;
            if (tn === "SCRIPT" || tn === "NOSCRIPT") { d.textContent = ""; continue; }
            if (tn === "STYLE" || tn === "LINK" || tn === "META" || tn === "TITLE" || tn === "HEAD") continue;
            var cs = getComputedStyle(s), t = ""; for (var j = 0; j < cs.length; j++) { if (cs[j] === "-webkit-text-fill-color") continue; t += cs[j] + ":" + cs.getPropertyValue(cs[j]) + ";"; }
            // the capture is a still frame: animations must not restart from their first frame
            t += "animation:none;transition:none;scrollbar-width:none;";
            if (cs.position === "fixed" && cs.display !== "none") { var pr = s.getBoundingClientRect(); t += "position:absolute;left:" + pr.left + "px;top:" + (pr.top + scrollY) + "px;width:" + pr.width + "px;height:" + pr.height + "px;margin:0;right:auto;bottom:auto;transform:none;box-sizing:border-box;"; pinned.push(d); }
            d.setAttribute("style", t);
            if (s !== document.body && s !== de && (s.scrollTop || s.scrollLeft)) scrolled.push([d, s.scrollLeft, s.scrollTop]);
            if (tn === "IMG") { try { if (!s.complete || !s.naturalWidth) throw 0; var ic = document.createElement("canvas"); ic.width = s.naturalWidth; ic.height = s.naturalHeight; ic.getContext("2d").drawImage(s, 0, 0); d.setAttribute("src", ic.toDataURL()); d.removeAttribute("srcset"); } catch (e) { if (String(s.getAttribute("src") || "").indexOf("data:") !== 0) missing++; } }
            else if (tn === "CANVAS") { try { var im = document.createElement("img"); im.src = s.toDataURL(); im.setAttribute("style", t); d.parentNode.replaceChild(im, d); } catch (e) {} }
            else if (tn === "TEXTAREA") d.textContent = s.value;
            else if (tn === "INPUT") { d.setAttribute("value", s.value); if (s.checked) d.setAttribute("checked", ""); else d.removeAttribute("checked"); }
            else if (tn === "SELECT") { [].forEach.call(d.options, function (o, k) { if (s.options[k] && s.options[k].selected) o.setAttribute("selected", ""); else o.removeAttribute("selected"); }); }
          }
          scrolled.forEach(function (x) { [].forEach.call(x[0].children, function (c) { c.setAttribute("style", (c.getAttribute("style") || "") + ";translate:" + -x[1] + "px " + -x[2] + "px;"); }); });
          var wrap = document.createElement("div"); wrap.setAttribute("xmlns", XH);
          var bcs = getComputedStyle(document.body), bimg = bcs.backgroundImage !== "none" ? bcs.backgroundImage : getComputedStyle(de).backgroundImage;
          wrap.setAttribute("style", "position:relative;width:" + W + "px;height:" + total + "px;overflow:hidden;" + (bimg && bimg !== "none" ? "background-image:" + bimg + ";" : ""));
          [].forEach.call(clone.querySelectorAll("head style"), function (st) { wrap.appendChild(st); });
          var body = clone.querySelector("body"); if (body) wrap.appendChild(body);
          pinned.forEach(function (p) { wrap.appendChild(p); });
          var bg = getComputedStyle(document.body).backgroundColor, dbg = getComputedStyle(de).backgroundColor, tr = "rgba(0, 0, 0, 0)", base = (dbg && dbg !== tr) ? dbg : ((bg && bg !== tr) ? bg : "#fff");
          var xml = new XMLSerializer().serializeToString(wrap);
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + hh + '" viewBox="0 ' + sy + " " + W + " " + hh + '"><rect x="0" y="' + sy + '" width="' + W + '" height="' + hh + '" fill="' + base + '"/><foreignObject x="0" y="0" width="' + W + '" height="' + total + '">' + xml + "</foreignObject></svg>";
          var img = new Image();
          img.onload = function () {
            try {
              var sc = Math.min(1, (a.max_width || 1100) / W), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(W * sc)); c.height = Math.max(1, Math.round(hh * sc));
              var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
              resolve({ data: c.toDataURL("image/jpeg", a.quality || 0.78), w: c.width, h: c.height, missing: missing });
            } catch (e) { reject(new Error("This browser blocked reading the screenshot (" + e.name + "). Use the text and element list instead.")); }
          };
          img.onerror = function () { reject(new Error("Could not render a screenshot of this page")); };
          img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        } catch (e) { reject(e); }
      });
    };
    window.addEventListener("message", function (ev) {
      var d = ev.data; if (!d || !d.oa || d.cmd == null || ev.source !== parent) return;
      Promise.resolve().then(function () { if (!H[d.cmd]) throw new Error("Unknown command " + d.cmd); return H[d.cmd](d.args || {}); }).then(function (r) { post({ rid: d.rid, ok: true, result: r }); }, function (e) { post({ rid: d.rid, ok: false, error: String(e && e.message || e) }); });
    });
  }
  const BRIDGE = "<script>(" + bridge.toString() + ")();<\/script>";
  function rpc(win, id, cmd, args, timeout) {
    return new Promise((res, rej) => {
      const rid = "r" + Math.random().toString(36).slice(2); let t;
      const h = e => { const d = e.data; if (d && d.oa && d.t === "rpc" && d.id === id && d.rid === rid) { clearTimeout(t); window.removeEventListener("message", h); d.ok ? res(d.result) : rej(new Error(d.error || "failed")); } };
      t = setTimeout(() => { window.removeEventListener("message", h); rej(new Error("The page did not respond (" + cmd + ")")); }, timeout || 8000);
      window.addEventListener("message", h); win.postMessage({oa: 1, cmd, args: args || {}, rid}, "*");
    });
  }
  function session(art, o, mdfn) {
    o = o || {};
    return new Promise((res, rej) => {
      const id = "s" + Date.now() + Math.random().toString(36).slice(2, 5), f = document.createElement("iframe"), w = o.width || 1024, h = o.height || 720, logs = [];
      f.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock");
      f.style.cssText = "position:fixed;left:0;top:0;width:" + w + "px;height:" + h + "px;border:0;background:#fff;opacity:.002;pointer-events:none;z-index:-1";
      let done = false, loaded = false, ready = !slow(art), timer;
      const fail = () => { if (done) return; done = true; window.removeEventListener("message", lh); f.remove(); rej(new Error("The page did not finish loading")); };
      const go = () => { if (done || !loaded || !ready) return; done = true; clearTimeout(timer); setTimeout(() => res({id, logs, call: (c, a, t) => rpc(f.contentWindow, id, c, a, t), close: () => { window.removeEventListener("message", lh); f.remove(); }}), o.settle || 700); };
      const lh = e => { const d = e.data; if (d && d.oa && d.id === id) { if (d.t === "ready") { ready = true; go(); } else if (d.t !== "rpc" && d.t !== "nav" && d.t !== "web") logs.push({t: d.t, m: String(d.m).slice(0, 500)}); } };
      window.addEventListener("message", lh);
      f.onload = () => { loaded = true; go(); };
      f.srcdoc = build(art, id, mdfn); document.body.appendChild(f);
      timer = setTimeout(() => { if (loaded) { ready = true; go(); } else fail(); }, slow(art) ? 45000 : 10000);
    });
  }
  // webFetch() from inside an artifact: only frames of this page, GET only, and a cap per frame.
  // The account token stays here; the frame only gets the page back.
  const webUse = new WeakMap(); let webHandler = null;
  const setWeb = fn => { webHandler = fn; };
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("message", e => {
    const d = e.data; if (!d || !d.oa || d.t !== "web" || !webHandler) return;
    const f = [].find.call(document.querySelectorAll("iframe"), x => x.contentWindow === e.source); if (!f) return;
    const n = (webUse.get(f) || 0) + 1, back = m => { try { e.source.postMessage(Object.assign({oaWeb: d.n}, m), "*"); } catch (x) {} };
    webUse.set(f, n);
    if (n > 60) return back({error: "Too many web requests from this page"});
    webHandler(String(d.url)).then(r => back({status: r.status, url: r.url, text: r.text}), x => back({error: x.message}));
  });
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
  return {setWeb, norm, slug, extOf, size, fmtSize, pickEntry, detect, kind, runnable, visual, slow, CDN, build, run, zip, esc, rpc, session};
})();
