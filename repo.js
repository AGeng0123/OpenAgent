// Coding workspace (GitHub repo -> edit -> diff -> pull request), web search with sources,
// syntax highlighting and the isolated JavaScript runner. Loaded before app.js.
window.OARepo = (() => {
  "use strict";
  const API = "https://api.github.com";
  const MAX_FILE = 400000, MAX_GREP_FILES = 300, MAX_READ = 4500;
  const TREES = new Map(), BLOBS = new Map();
  const token = () => { try { return ((JSON.parse(localStorage.getItem("openagent.creds")) || {}).github || {}).token || ""; } catch (e) { return ""; } };
  const encPath = p => String(p).split("/").map(encodeURIComponent).join("/");

  async function gh(path, opts) {
    opts = opts || {};
    const h = {Accept: "application/vnd.github+json"}; if (token()) h.Authorization = "Bearer " + token();
    const r = await fetch(API + path, {cache: "no-store", method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const hint = r.status === 403 || r.status === 429 ? " (rate limit or missing permission; add a GitHub token in Plugins)" : r.status === 404 ? " (not found, or private and no token in Plugins)" : "";
      const err = new Error("GitHub " + r.status + ": " + (j.message || "request failed") + hint); err.status = r.status; throw err;
    }
    return j;
  }

  // ---------- diff ----------
  function diffLines(a, b) {
    const x = a == null || a === "" ? [] : a.split("\n"), y = b == null || b === "" ? [] : b.split("\n");
    let s = 0; while (s < x.length && s < y.length && x[s] === y[s]) s++;
    let e = 0; while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
    const m = x.slice(s, x.length - e), n = y.slice(s, y.length - e), ops = x.slice(0, s).map(l => [" ", l]);
    if (m.length * n.length > 4e6) { m.forEach(l => ops.push(["-", l])); n.forEach(l => ops.push(["+", l])); }
    else {
      const w = n.length + 1, t = new Int32Array((m.length + 1) * w);
      for (let i = m.length - 1; i >= 0; i--) for (let j = n.length - 1; j >= 0; j--) t[i * w + j] = m[i] === n[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
      let i = 0, j = 0;
      while (i < m.length || j < n.length) {
        if (i < m.length && j < n.length && m[i] === n[j]) { ops.push([" ", m[i]]); i++; j++; }
        else if (i < m.length && (j >= n.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) ops.push(["-", m[i++]]);
        else ops.push(["+", n[j++]]);
      }
    }
    x.slice(x.length - e).forEach(l => ops.push([" ", l]));
    return ops;
  }
  function hunks(ops) {
    const keep = new Array(ops.length).fill(false);
    ops.forEach((o, i) => { if (o[0] !== " ") for (let k = Math.max(0, i - 3); k <= Math.min(ops.length - 1, i + 3); k++) keep[k] = true; });
    const out = []; let oldN = 1, newN = 1, open = false;
    ops.forEach((o, i) => {
      if (keep[i]) { if (!open) { out.push(["@", "@@ -" + oldN + " +" + newN + " @@"]); open = true; } out.push(o); } else open = false;
      if (o[0] !== "+") oldN++; if (o[0] !== "-") newN++;
    });
    return out;
  }
  const counts = ops => ({add: ops.filter(o => o[0] === "+").length, del: ops.filter(o => o[0] === "-").length});

  // ---------- repo state (kept on the session) ----------
  const changed = s => s && s.repo ? Object.keys(s.repo.changes).sort() : [];
  function need(s) { if (!s.repo) throw new Error("No repository open. Call repo.open {\"repo\":\"owner/name\"} first."); return s.repo; }
  async function tree(R) {
    const key = R.owner + "/" + R.name + "@" + R.sha;
    if (!TREES.has(key)) {
      const c = await gh(`/repos/${R.owner}/${R.name}/git/commits/${R.sha}`);
      const t = await gh(`/repos/${R.owner}/${R.name}/git/trees/${c.tree.sha}?recursive=1`);
      const files = {}; t.tree.forEach(e => { if (e.type === "blob") files[e.path] = {sha: e.sha, size: e.size, mode: e.mode}; });
      TREES.set(key, {files, treeSha: c.tree.sha, truncated: !!t.truncated});
    }
    return TREES.get(key);
  }
  async function original(R, path) {
    const t = await tree(R), f = t.files[path];
    if (!f) { if (t.truncated) throw new Error("This repository is too large to list completely, so " + path + " cannot be safely read or created here."); return null; }
    if (f.size > MAX_FILE) throw new Error(path + " is too large to edit here (" + f.size + " bytes)");
    if (!BLOBS.has(f.sha)) {
      let bytes;
      if (token()) { const b = await gh(`/repos/${R.owner}/${R.name}/git/blobs/${f.sha}`); bytes = Uint8Array.from(atob(b.content.replace(/\s/g, "")), c => c.charCodeAt(0)); }
      else { const r = await fetch(`https://raw.githubusercontent.com/${R.owner}/${R.name}/${R.sha}/${encPath(path)}`); if (!r.ok) throw new Error("Could not download " + path + " (" + r.status + ")"); bytes = new Uint8Array(await r.arrayBuffer()); }
      if (bytes.indexOf(0) >= 0) throw new Error(path + " is a binary file");
      let text; try { text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes); } catch (e) { throw new Error(path + " is a binary file or not UTF-8"); }
      BLOBS.set(f.sha, text);
    }
    return BLOBS.get(f.sha);
  }
  async function content(R, path) {
    if (Object.prototype.hasOwnProperty.call(R.changes, path)) { if (R.changes[path] == null) throw new Error(path + " was deleted in this workspace"); return R.changes[path]; }
    const t = await original(R, path); if (t == null) throw new Error("No file \"" + path + "\". Use repo.tree to list files.");
    return t;
  }
  const clean = p => { const v = String(p || "").trim().replace(/^\.?\/+/, ""); if (!v || v.split("/").some(x => x === ".." || x === ".git" || x === "")) throw new Error("Invalid path: " + p); return v; };
  const BUSY = new WeakSet();
  async function change(R, path, text) {
    if (BUSY.has(R)) throw new Error("A commit is in progress; try again when it finishes");
    const before = Object.prototype.hasOwnProperty.call(R.orig, path) ? R.orig[path] : await original(R, path);
    if (text === before || (text == null && before == null)) { delete R.changes[path]; delete R.orig[path]; return; }
    R.orig[path] = before; R.changes[path] = text;
  }
  function diffText(R, only) {
    const list = Object.keys(R.changes).sort().filter(p => !only || p === only);
    if (!list.length) return "No changes.";
    return list.map(p => "--- " + (R.orig[p] == null ? "/dev/null" : p) + "\n+++ " + (R.changes[p] == null ? "/dev/null" : p) + "\n" + hunks(diffLines(R.orig[p], R.changes[p])).map(o => o[0] === "@" ? o[1] : o[0] + o[1]).join("\n")).join("\n");
  }

  async function open(s, a) {
    const m = String(a.repo || "").replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").match(/^([\w.-]+)\/([\w.-]+)/);
    if (!m) throw new Error("repo must be \"owner/name\"");
    const owner = m[1], name = m[2], R = s.repo;
    const same = R && R.owner.toLowerCase() === owner.toLowerCase() && R.name.toLowerCase() === name.toLowerCase() && (!a.branch || a.branch === R.branch);
    if (R && !same && changed(s).length) throw new Error("The workspace has uncommitted changes in " + R.owner + "/" + R.name + ". Commit them (repo.commit) or ask the user before repo.revert.");
    if (!same || !changed(s).length) {
      const info = await gh(`/repos/${owner}/${name}`), branch = a.branch || (same ? R.branch : info.default_branch);
      const ref = await gh(`/repos/${owner}/${name}/git/ref/heads/${encPath(branch)}`);
      const keep = same && R.branch === branch;
      s.repo = {owner, name, branch, base: keep ? R.base : branch, pr: keep ? R.pr : null, sha: ref.object.sha, changes: {}, orig: {}};
    }
    const t = await tree(s.repo), paths = Object.keys(t.files);
    return {repo: owner + "/" + name, branch: s.repo.branch, files: paths.length, truncated: t.truncated, top: [...new Set(paths.map(p => p.split("/")[0] + (p.indexOf("/") >= 0 ? "/" : "")))].slice(0, 80), changed: changed(s)};
  }

  async function commit(s, a) {
    const R = need(s);
    if (BUSY.has(R)) throw new Error("A commit is already in progress");
    BUSY.add(R);
    try { return await doCommit(s, a, R); } finally { BUSY.delete(R); }
  }
  async function openPr(R, a, out) {
    try { const pr = await gh(`/repos/${R.owner}/${R.name}/pulls`, {method: "POST", body: {title: a.title || String(a.message).split("\n")[0], head: R.branch, base: R.base, body: a.body || ""}}); R.pr = out.pr = pr.html_url; }
    catch (e) { out.warning = "The commit is on " + R.branch + ", but the pull request failed: " + e.message; }
    return out;
  }
  async function doCommit(s, a, R) {
    const paths = changed(s), retryPr = !paths.length && R.branch !== R.base && !R.pr;
    if (!paths.length && !retryPr) throw new Error("Nothing to commit");
    if (!token()) throw new Error("Committing needs a GitHub token (Plugins > github) with Contents and Pull requests write access");
    if (!a.message) throw new Error("message required");
    const root = `/repos/${R.owner}/${R.name}`;
    if (retryPr) return openPr(R, a, {branch: R.branch, commit: R.sha.slice(0, 7), files: [], pr: null});
    if (R.pr) { const state = (await gh(root + "/pulls/" + R.pr.split("/").pop())).state; if (state === "closed") R.pr = null; }
    const branch = String(a.branch || (R.branch !== R.base ? R.branch : "openagent/" + Date.now().toString(36))).trim();
    if (branch === R.base) throw new Error("Refusing to commit straight to " + R.base + ". Use a new branch name; a pull request is opened for review.");
    const t = await tree(R);
    const sent = Object.assign({}, R.changes);
    const entries = paths.map(p => {
      const mode = t.files[p] ? t.files[p].mode : "100644";
      return sent[p] == null ? {path: p, mode, type: "blob", sha: null} : {path: p, mode, type: "blob", content: sent[p]};
    });
    const nt = await gh(root + "/git/trees", {method: "POST", body: {base_tree: t.treeSha, tree: entries}});
    const c = await gh(root + "/git/commits", {method: "POST", body: {message: String(a.message), tree: nt.sha, parents: [R.sha]}});
    if (branch === R.branch) await gh(root + "/git/refs/heads/" + encPath(branch), {method: "PATCH", body: {sha: c.sha, force: false}});
    else await gh(root + "/git/refs", {method: "POST", body: {ref: "refs/heads/" + branch, sha: c.sha}});
    if (branch !== R.branch) R.pr = null;
    R.branch = branch; R.sha = c.sha;
    paths.forEach(p => { if (R.changes[p] === sent[p]) { delete R.changes[p]; delete R.orig[p]; } else R.orig[p] = sent[p]; });
    const out = {branch, commit: c.sha.slice(0, 7), files: paths, pr: R.pr};
    return R.pr ? out : openPr(R, a, out);
  }

  function registerRepo(save) {
    const act = (description, args, run) => ({description, args, allowed: Object.keys(args), run: async (a, ctx) => { const out = await run(ctx.session, a); save(ctx.session); return out; }});
    OpenAgent.register({
      id: "repo", description: "Work on a GitHub repository: explore, search, edit, review the diff, open a pull request",
      actions: {
        open: act("Open a repository", {repo: "owner/name", branch: ""}, open),
        tree: act("List files", {path: "", filter: ""}, async (s, a) => {
          const R = need(s), t = await tree(R), dir = a.path ? clean(a.path).replace(/\/$/, "") + "/" : "";
          const all = [...new Set(Object.keys(t.files).concat(changed(s)))].filter(p => R.changes[p] !== null && p.startsWith(dir) && (!a.filter || p.toLowerCase().includes(String(a.filter).toLowerCase()))).sort();
          return {count: all.length, files: all.slice(0, 250), more: Math.max(0, all.length - 250), truncated: t.truncated};
        }),
        grep: act("Search file contents with a regular expression", {pattern: "", path: "", ignore_case: false}, async (s, a) => {
          const R = need(s), t = await tree(R), re = new RegExp(a.pattern, a.ignore_case ? "i" : "");
          const all = [...new Set(Object.keys(t.files).concat(changed(s)))].filter(p => R.changes[p] !== null && (!a.path || p.includes(a.path)) && !/(^|\/)(node_modules|dist|build|vendor)\/|\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|mp4|lock)$|\.min\./i.test(p) && (!t.files[p] || t.files[p].size <= MAX_FILE));
          const list = all.slice(0, MAX_GREP_FILES), hits = []; let i = 0, failed = 0, lastError = "";
          await Promise.all(Array.from({length: 6}, async () => {
            while (i < list.length && hits.length < 60) {
              const p = list[i++];
              try { (await content(R, p)).split("\n").forEach((l, n) => { if (hits.length < 60 && re.test(l)) hits.push(p + ":" + (n + 1) + ": " + l.trim().slice(0, 160)); }); }
              catch (e) { if (!/binary file/.test(e.message)) { failed++; lastError = e.message; } }
            }
          }));
          return {matches: hits.sort(), files_searched: i - failed, files_not_searched: all.length - i + failed, error: lastError || undefined};
        }),
        read: act("Read a file with line numbers", {path: "", start: 1, lines: 200}, async (s, a) => {
          const R = need(s), p = clean(a.path), all = (await content(R, p)).split("\n"), start = Math.max(1, +a.start || 1), want = Math.max(1, +a.lines || 200);
          let out = "", n = start;
          for (; n <= all.length && n < start + want; n++) { const line = n + "\t" + all[n - 1] + "\n"; if (out.length + line.length > MAX_READ) { if (!out) { out = line.slice(0, MAX_READ) + "… [line cut]\n"; n++; } break; } out += line; }
          return p + " (" + all.length + " lines)\n" + out + (n <= all.length ? "[more: repo.read with start " + n + "]" : "");
        }),
        edit: act("Replace exact text in a file; the match must be unique unless all is true", {path: "", find: "", replace: "", all: false}, async (s, a) => {
          const R = need(s), p = clean(a.path), src = await content(R, p); let find = String(a.find || ""), rep = String(a.replace == null ? "" : a.replace);
          if (!find) throw new Error("find required");
          if (src.indexOf(find) < 0 && src.indexOf("\r\n") >= 0) { find = find.replace(/\r?\n/g, "\r\n"); rep = rep.replace(/\r?\n/g, "\r\n"); }
          const n = src.split(find).length - 1;
          if (!n) throw new Error("`find` text not found in " + p + ". Use repo.read to see the exact current text (without line numbers).");
          if (n > 1 && a.all !== true) throw new Error("`find` matches " + n + " places in " + p + ". Include more surrounding lines, or set all:true.");
          await change(R, p, src.split(find).join(rep));
          return {path: p, replaced: n, changed: changed(s)};
        }),
        write: act("Create or overwrite a file", {path: "", content: ""}, async (s, a) => { const R = need(s), p = clean(a.path); if (typeof a.content !== "string") throw new Error("content required"); await change(R, p, a.content); return {path: p, changed: changed(s)}; }),
        delete: act("Delete a file", {path: ""}, async (s, a) => { const R = need(s), p = clean(a.path); await content(R, p); await change(R, p, null); return {deleted: p, changed: changed(s)}; }),
        diff: act("Show uncommitted changes", {path: ""}, async (s, a) => diffText(need(s), a.path ? clean(a.path) : "")),
        status: act("Repository, branch and changed files", {}, async s => { const R = need(s); return {repo: R.owner + "/" + R.name, branch: R.branch, base: R.base, pr: R.pr, changed: changed(s)}; }),
        revert: act("Discard changes to one file, or all if path is omitted", {path: ""}, async (s, a) => { const R = need(s); if (BUSY.has(R)) throw new Error("A commit is in progress"); const p = a.path ? clean(a.path) : ""; if (p) { delete R.changes[p]; delete R.orig[p]; } else { R.changes = {}; R.orig = {}; } return {changed: changed(s)}; }),
        commit: act("Commit changes to a new branch and open a pull request", {message: "", branch: "", title: "", body: ""}, commit)
      }
    });
  }

  // ---------- web search + numbered sources ----------
  function addSource(s, url, title) {
    if (!/^https?:\/\//i.test(url)) return 0;
    s.sources = s.sources || [];
    let x = s.sources.find(v => v.url === url);
    if (!x) { x = {n: s.sources.length + 1, url, title: String(title || url).slice(0, 160)}; s.sources.push(x); }
    return x.n;
  }
  function registerSearch(baseUrl, save) {
    OpenAgent.register({
      id: "search", description: "Search the web; every result gets a citation number",
      actions: {web: {description: "Web search", args: {query: "", count: 6}, allowed: ["query", "count"], async run(a, ctx) {
        const r = await fetch(baseUrl.replace(/\/$/, "") + "/search?q=" + encodeURIComponent(a.query || "") + "&n=" + Math.min(+a.count || 6, 10));
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || !Array.isArray(j.results)) throw new Error("Web search unavailable (" + r.status + "): " + ((j && j.error) || "the backend has no /search route. Deploy worker/ from the repo.") + " Use wikipedia.search or fetch_text instead, and tell the user.");
        const results = j.results.map(x => ({cite: addSource(ctx.session, x.url, x.title), title: x.title, url: x.url, snippet: String(x.snippet || "").slice(0, 400)})).filter(x => x.cite);
        save(ctx.session); return {results, note: "Cite as [n] after each claim that uses a result."};
      }}}
    });
  }

  // ---------- isolated JavaScript: opaque origin, so no access to this page or its saved credentials ----------
  function runJs(code, memory) {
    return new Promise((res, rej) => {
      const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.style.display = "none";
      const done = (fn, v) => { clearTimeout(timer); window.removeEventListener("message", h); f.remove(); fn(v); };
      const h = e => {
        if (e.source !== f.contentWindow || !e.data) return;
        if (e.data.ready) f.contentWindow.postMessage({code, memory}, "*");
        else if (e.data.error) done(rej, new Error(e.data.error));
        else { if (e.data.memory) { Object.keys(memory).forEach(k => delete memory[k]); Object.assign(memory, e.data.memory); } done(res, e.data.result); }
      };
      const timer = setTimeout(() => done(rej, new Error("js timed out after 15s")), 15000);
      window.addEventListener("message", h);
      f.srcdoc = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'\"><script>addEventListener('message',async function(e){try{var F=Object.getPrototypeOf(async function(){}).constructor,m=e.data.memory,r=await new F('memory',e.data.code)(m);" +
        "parent.postMessage(JSON.parse(JSON.stringify({result:r===undefined?null:r,memory:m})),'*')}catch(x){parent.postMessage({error:String(x&&x.message||x)},'*')}});parent.postMessage({ready:1},'*')<\/script>";
      document.body.appendChild(f);
    });
  }

  // ---------- syntax highlighting ----------
  const KW = "abstract|as|async|await|break|case|catch|class|const|continue|def|default|del|do|elif|else|enum|except|export|extends|false|False|finally|fn|for|from|func|function|if|impl|implements|import|in|interface|is|let|match|mod|mut|new|nil|None|not|null|or|and|package|pass|private|protected|pub|public|raise|return|self|static|struct|super|switch|this|throw|trait|true|True|try|type|typeof|undefined|use|var|void|while|with|yield";
  function highlight(code, lang, esc) {
    const l = String(lang || "").toLowerCase();
    if (!/^(js|jsx|ts|tsx|javascript|typescript|json|py|python|go|rust|rs|java|c|cpp|c\+\+|cs|php|rb|ruby|sh|bash|shell|yaml|yml|toml|sql|css)$/.test(l) || code.length > 20000) return esc(code);
    const comment = /^(py|python|rb|ruby|sh|bash|shell|yaml|yml|toml)$/.test(l) ? "#[^\\n]*" : l === "sql" ? "--[^\\n]*" : "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/";
    const re = new RegExp("(" + comment + ")|(\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])*'|`(?:\\\\.|[^`\\\\])*`)|\\b(" + KW + ")\\b|\\b(\\d+(?:\\.\\d+)?)\\b", "g");
    let out = "", last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index)) + '<span class="tk-' + (m[1] ? "c" : m[2] ? "s" : m[3] ? "k" : "n") + '">' + esc(m[0]) + "</span>"; last = re.lastIndex;
    }
    return out + esc(code.slice(last));
  }

  return {registerRepo, registerSearch, addSource, runJs, highlight, diffLines, hunks, counts, changed, commit, diffText};
})();
