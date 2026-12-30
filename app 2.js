(() => {
"use strict";
const CFG = Object.assign({apiKey: "", baseUrl: "https://www.freeai.com/api/v1", model: "auto/coding:free", proxy: ""}, window.OPENAGENT_CONFIG || {});
const $ = id => document.getElementById(id);
const LS_STATE = "openagent.state.v2", LS_SET = "openagent.settings.v2", LS_CRED = "openagent.creds";
const REQ_TIMEOUT = 90000, MAX_RESULT = 6000;

const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
let SET = Object.assign({model: CFG.model, maxSteps: 0, stepDelay: 300, maxCtx: 40, proxy: CFG.proxy, theme: "light"}, jget(LS_SET, {}));
let S = Object.assign({messages: [], memory: {}, running: false, goal: "", ui: [], steps: 0, tokens: 0, calls: 0}, jget(LS_STATE, {}));
const saveState = () => { try { localStorage.setItem(LS_STATE, JSON.stringify(S)); } catch (e) {} };
const saveSet = () => localStorage.setItem(LS_SET, JSON.stringify(SET));
const allCreds = () => jget(LS_CRED, {});
const creds = id => allCreds()[id] || {};

let token = 0, looping = false, abortCtl = null, wakeLock = null, pendingAsk = null, statusText = "idle";
const sleep = (ms, tok) => new Promise(r => { const t0 = Date.now(); const iv = setInterval(() => { if (tok !== token || Date.now() - t0 >= ms) { clearInterval(iv); r(); } }, 200); });
const trunc = (s, n) => { n = n || MAX_RESULT; s = typeof s === "string" ? s : JSON.stringify(s); if (s === undefined) s = "undefined"; return s.length > n ? s.slice(0, n) + "... [truncated " + (s.length - n) + " chars]" : s; };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

// ---------- markdown-lite ----------
function md(t) {
  const blocks = [];
  t = String(t).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => { blocks.push("<pre><code>" + esc(c.replace(/\n$/, "")) + "</code></pre>"); return "\u0000" + (blocks.length - 1) + "\u0000"; });
  const inl = x => esc(x).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push("</" + list + ">"); list = null; } };
  t.split("\n").forEach(line => {
    let m;
    if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inl(m[1]) + "</li>"); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push("<li>" + inl(m[1]) + "</li>"); }
    else if (!line.trim()) close();
    else { close(); out.push("<p>" + inl(line) + "</p>"); }
  });
  close();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}

// ---------- UI rendering ----------
let work = null, workSteps = 0;
const scrollDown = () => { const s = $("scroll"); s.scrollTop = s.scrollHeight; };
function ensureWork() {
  if (work) return work;
  const d = el("details", "work live");
  d.open = true;
  d.innerHTML = '<summary><span class="wspark">✦</span><span class="wt">Working</span><span class="wc"></span><span class="chev">›</span></summary><div class="steps"></div>';
  $("log").appendChild(d); work = d; workSteps = 0; return d;
}
function endWork() {
  if (!work) return;
  if (workSteps === 0 && !work.querySelector(".th")) work.remove();
  else { work.open = false; work.classList.remove("live"); work.querySelector(".wt").textContent = "Worked"; }
  work = null;
}
function bumpWork() { workSteps++; work.querySelector(".wc").textContent = "· " + workSteps + " step" + (workSteps === 1 ? "" : "s"); }

function renderCard(e) {
  const log = $("log");
  if (e.cls === "user") {
    endWork(); const d = el("div", "msg-user"); const b = el("div", "bubble"); b.textContent = e.text; d.appendChild(b); log.appendChild(d);
  } else if (e.cls === "thought") {
    ensureWork().querySelector(".steps").appendChild(el("div", "th")).textContent = e.text;
  } else if (e.cls === "action") {
    ensureWork(); bumpWork();
    const name = e.text.split("  ")[0], args = e.text.slice(name.length).trim();
    const det = el("details", "step" + (e.fail ? " fail" : ""));
    det.innerHTML = '<summary><span class="ic">' + (e.fail ? "✕" : "✓") + '</span><span class="nm"></span><span class="ar"></span><span class="ch">›</span></summary><pre></pre>';
    det.querySelector(".nm").textContent = name; det.querySelector(".ar").textContent = args; det.querySelector("pre").textContent = e.detail || "";
    work.querySelector(".steps").appendChild(det);
  } else if (e.cls === "sys") {
    if (work) { const t = el("div", "th s"); t.textContent = e.text; work.querySelector(".steps").appendChild(t); }
    else { const t = el("div", "sys"); t.textContent = e.text; log.appendChild(t); }
  } else {
    endWork();
    const d = el("div", "answer " + e.cls);
    const lab = e.tag === "done" || e.cls === "final" ? "OpenAgent" : (e.tag || (e.cls === "err" ? "Error" : "OpenAgent"));
    d.innerHTML = '<div class="who"><i>✦</i><span></span></div><div class="body"></div>';
    d.querySelector(".who span").textContent = lab; d.querySelector(".body").innerHTML = md(e.text);
    log.appendChild(d);
  }
  scrollDown();
}
function add(cls, text, extra) {
  const e = Object.assign({cls, text}, extra || {});
  S.ui.push(e); if (S.ui.length > 500) S.ui.shift();
  renderCard(e); saveState(); renderSide(); setStatus(statusText); return e;
}
function renderSide() {
  $("mem").textContent = Object.keys(S.memory).length ? JSON.stringify(S.memory, null, 2) : "(empty)";
  const pl = $("plist"); pl.innerHTML = "";
  Object.keys(PLUGINS).forEach(id => {
    const p = PLUGINS[id], need = (p.auth || []).some(f => !f.optional && !creds(id)[f.key]);
    const r = el("div", "prow", '<span class="dot ' + (need ? "off" : "") + '"></span><span class="pn"></span><span class="n"></span>');
    r.querySelector(".pn").textContent = id; r.querySelector(".n").textContent = Object.keys(p.actions).length;
    pl.appendChild(r);
  });
}
function updateSend() {
  const b = $("btnSend"), has = $("input").value.trim().length > 0;
  if (S.running && !has) { b.textContent = "■"; b.className = "send stop"; b.title = "Stop"; }
  else { b.textContent = "↑"; b.className = "send" + (has ? "" : " idle"); b.title = "Send"; }
}
function setStatus(t) {
  statusText = t;
  const pill = $("status"); pill.textContent = t; pill.dataset.s = t.indexOf("waiting") === 0 ? "waiting" : t;
  $("steps").textContent = S.steps ? "step " + S.steps : "";
  $("btnResume").classList.toggle("hidden", S.running || !S.messages.length);
  $("stats").textContent = S.calls + " API calls · ~" + S.tokens + " tokens";
  $("main").classList.toggle("chatting", S.ui.length > 0);
  const busy = S.running && t.indexOf("waiting") !== 0;
  if (busy && S.ui.length) ensureWork();
  if (work) work.classList.toggle("live", busy);
  updateSend();
}

// ---------- Plugin core ----------
const PLUGINS = {};
async function http(url, opts, useProxy) {
  opts = opts || {};
  if (useProxy && SET.proxy) url = SET.proxy.replace("{url}", encodeURIComponent(url));
  const r = await fetch(url, opts); const t = await r.text(); let data; try { data = JSON.parse(t); } catch (e) { data = trunc(t); }
  return {status: r.status, data};
}
window.OpenAgent = {
  register(p) { PLUGINS[p.id] = p; },
  rest(o) {
    const acts = {};
    Object.keys(o.actions).forEach(name => {
      const a = o.actions[name];
      acts[name] = {
        description: a.description, args: a.args || {},
        run: (args, ctx) => {
          const c = ctx.creds(), raw = a.raw || [];
          const fill = s => s.replace(/\{(\w+)\}/g, (_, k) => { const v = args[k] != null ? args[k] : (c[k] != null ? c[k] : ""); return raw.indexOf(k) >= 0 ? String(v) : encodeURIComponent(v); });
          const b = typeof o.base === "function" ? o.base(c) : o.base;
          const q = Object.assign({}, a.defaults || {}); (a.query || []).forEach(k => { if (args[k] != null) q[k] = args[k]; });
          const qs = Object.keys(q).length ? (a.path.indexOf("?") >= 0 ? "&" : "?") + new URLSearchParams(q) : "";
          const hasBody = !!a.body;
          return ctx.http(b + fill(a.path) + qs, {
            method: a.method || "GET",
            headers: Object.assign(hasBody ? {"Content-Type": "application/json"} : {}, (o.headers || (() => ({})))(c)),
            body: hasBody ? JSON.stringify(a.body(args)) : undefined
          }, !!o.proxy);
        }
      };
    });
    this.register({id: o.id, description: o.description, auth: o.auth || [], actions: acts});
  }
};
async function loadPlugins() {
  try {
    const list = await (await fetch("plugins/index.json")).json();
    await Promise.all(list.map(f => new Promise(res => {
      const s = document.createElement("script"); s.src = "plugins/" + f + "?v=4"; s.onload = res;
      s.onerror = () => { add("err", "Failed to load plugin " + f, {tag: "plugin"}); res(); }; document.head.appendChild(s);
    })));
  } catch (e) { console.warn("plugins", e); }
  renderSide();
}

// ---------- Core actions ----------
const ACTIONS = {
  async fetch(a) { return http(a.url, {method: a.method || "GET", headers: a.headers || {}, body: a.body == null ? undefined : (typeof a.body === "string" ? a.body : JSON.stringify(a.body))}, !!a.proxy); },
  async js(a) { const AF = Object.getPrototypeOf(async function () {}).constructor; return await new AF("memory", a.code)(S.memory); },
  async wait(a, tok) { const s = Math.min(+a.seconds || 1, 300); await sleep(s * 1000, tok); return "waited " + s + "s"; },
  async memory_set(a) { S.memory[a.key] = a.value; saveState(); renderSide(); return "saved"; },
  async memory_get(a) { return a.key ? (S.memory[a.key] == null ? null : S.memory[a.key]) : S.memory; },
  async memory_delete(a) { delete S.memory[a.key]; saveState(); renderSide(); return "deleted"; },
  async notify(a) { add("final", a.message, {tag: "OpenAgent"}); return "shown"; },
  async log(a) { add("sys", a.message); return "logged"; },
  async ask_user(a) {
    add("final", a.question, {tag: "OpenAgent asks"}); setStatus("waiting for you");
    const ans = await new Promise(res => { pendingAsk = res; }); pendingAsk = null; return "User answered: " + ans;
  },
  async plugin_help(a) {
    const p = PLUGINS[a.plugin]; if (!p) throw new Error("No such plugin. Available: " + Object.keys(PLUGINS).join(", "));
    return Object.keys(p.actions).map(n => ({action: p.id + "." + n, description: p.actions[n].description, args: p.actions[n].args}));
  }
};
async function dispatch(name, args, tok) {
  if (ACTIONS[name]) return ACTIONS[name](args, tok);
  const parts = String(name).split("."), p = PLUGINS[parts[0]], a = p && p.actions[parts[1]];
  if (!a) throw new Error("Unknown action: " + name);
  const c = creds(parts[0]); const miss = (p.auth || []).filter(f => !f.optional && !c[f.key]).map(f => f.key);
  if (miss.length) throw new Error("Plugin " + parts[0] + " missing credentials: " + miss.join(", ") + ". Use ask_user to tell the user to open Plugins and configure it.");
  return a.run(args, {creds: () => c, http, tok, memory: S.memory});
}
function buildSystem() {
  const plist = Object.keys(PLUGINS).map(id => "- " + id + ": " + PLUGINS[id].description + ((PLUGINS[id].auth || []).some(f => !f.optional && !creds(id)[f.key]) ? " [NOT CONFIGURED]" : "")).join("\n") || "(none)";
  const mem = Object.keys(S.memory).length ? "\n\nPERSISTENT MEMORY:\n" + JSON.stringify(S.memory) : "";
  return "You are OpenAgent, an autonomous agent running in a browser. You work continuously toward the user's goal until it is done. Current time: " + new Date().toString() + `.

ALWAYS reply with ONE JSON object and nothing else:
{"thought":"short reasoning","actions":[{"action":"<name>","args":{...}}],"done":false}

You may put several actions in one reply; they run in order and ALL outputs return to you in the next message. Then you continue.
Set "done":true with a "final" string (markdown allowed) only when the goal is fully complete. If "done" is false you MUST include at least one action.

Core actions: fetch {url,method?,headers?,body?,proxy?}, js {code (use return)}, wait {seconds}, memory_set {key,value}, memory_get {key?}, memory_delete {key}, notify {message}, log {message}, ask_user {question}, plugin_help {plugin}.

Plugins are called "pluginId.actionName". Call plugin_help first to see a plugin's actions and args. If a plugin is [NOT CONFIGURED], use ask_user to ask the user to open Plugins and enter credentials.
Plugins:
` + plist + "\n\nUse memory_set to keep progress notes: context can be trimmed and the session can be interrupted and resumed." + mem;
}
function extractJSON(text) {
  text = text.replace(/```(?:json)?/gi, "");
  for (let s = text.indexOf("{"); s !== -1; s = text.indexOf("{", s + 1)) {
    let depth = 0, inStr = false, esc2 = false;
    for (let i = s; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (esc2) esc2 = false; else if (c === "\\") esc2 = true; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { try { return JSON.parse(text.slice(s, i + 1)); } catch (e) { break; } }
    }
  }
  return null;
}

// ---------- Model call ----------
async function callModel(tok) {
  let delay = 2000, fails = 0;
  while (tok === token) {
    abortCtl = new AbortController(); const timer = setTimeout(() => abortCtl.abort(), REQ_TIMEOUT);
    try {
      const msgs = [{role: "system", content: buildSystem()}];
      if (S.goal) msgs.push({role: "user", content: "ORIGINAL GOAL: " + S.goal});
      msgs.push(...S.messages.slice(-SET.maxCtx));
      const r = await fetch(CFG.baseUrl.replace(/\/$/, "") + "/chat/completions", {
        method: "POST", signal: abortCtl.signal,
        headers: {"Content-Type": "application/json", "Authorization": "Bearer " + CFG.apiKey},
        body: JSON.stringify({model: SET.model, messages: msgs})
      });
      if (r.status === 401 || r.status === 403) { const err = new Error("Auth failed (" + r.status + "). The API key or Worker origin may be wrong."); err.fatal = true; throw err; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 160));
      const j = await r.json(); const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!c) throw new Error("Empty response");
      S.calls++; S.tokens += (j.usage && j.usage.total_tokens) || Math.ceil((JSON.stringify(msgs).length + c.length) / 4);
      return c;
    } catch (e) {
      if (tok !== token) return null; if (e.fatal) throw e;
      fails++;
      const hint = /load failed|failed to fetch|networkerror/i.test(e.message) ? " (network or CORS: check baseUrl, your proxy and ALLOWED_ORIGIN)" : "";
      add("sys", "Interrupted: " + (e.name === "AbortError" ? "timeout" : e.message) + hint + ". Retrying in " + Math.round(delay / 1000) + "s");
      setStatus("reconnecting"); await sleep(delay, tok); delay = Math.min(delay * 1.7, 60000);
    } finally { clearTimeout(timer); }
  }
  return null;
}
async function runActions(list, tok) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (tok !== token) break;
    const a = list[i], name = a && a.action, args = (a && a.args) || {};
    let res, fail = false;
    try { res = await dispatch(name, args, tok); } catch (e) { res = {error: String(e.message || e)}; fail = true; }
    const t = trunc(res === undefined ? "ok" : res);
    S.steps++;
    add("action", name + "  " + trunc(args, 120), {fail, detail: t.slice(0, 2500)});
    out.push({index: i, action: name, output: t});
  }
  return out;
}

// ---------- Loop ----------
async function loop() {
  if (looping) { token++; await sleep(300, -1); }
  const tok = ++token; looping = true; S.running = true; saveState(); setStatus("running"); keepAwake();
  try {
    let n = 0;
    while (tok === token && S.running) {
      if (SET.maxSteps > 0 && n++ >= SET.maxSteps) { add("sys", "Reached the max steps limit (" + SET.maxSteps + "). Press Resume to continue."); S.running = false; break; }
      setStatus("thinking");
      const text = await callModel(tok); if (text == null) break;
      S.messages.push({role: "assistant", content: text}); saveState();
      const obj = extractJSON(text);
      if (!obj) { add("sys", "The model's reply wasn't valid JSON; asking it to fix."); S.messages.push({role: "user", content: "Your reply was not valid JSON. Reply with exactly one JSON object in the required format."}); continue; }
      if (obj.thought) add("thought", String(obj.thought));
      const actions = Array.isArray(obj.actions) ? obj.actions : [];
      if (!actions.length) {
        if (obj.done) { add("final", String(obj.final || "Done."), {tag: "done"}); S.running = false; break; }
        S.messages.push({role: "user", content: "No actions given and done is false. Provide actions or set done:true."}); continue;
      }
      setStatus("acting");
      const results = await runActions(actions, tok); if (tok !== token) break;
      S.messages.push({role: "user", content: "ACTION RESULTS:\n" + JSON.stringify(results)}); saveState();
      if (obj.done) { add("final", String(obj.final || "Done."), {tag: "done"}); S.running = false; break; }
      await sleep(SET.stepDelay, tok);
    }
  } catch (e) { add("err", "Stopped: " + e.message, {tag: "Error"}); S.running = false; }
  if (tok === token) { looping = false; saveState(); setStatus(S.running ? "running" : "idle"); releaseAwake(); }
}

async function keepAwake() { try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {} }
function releaseAwake() { try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null; }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.running) { keepAwake(); if (!looping) loop(); } });
window.addEventListener("online", () => { if (S.running && !looping) loop(); });
setInterval(() => { if (S.running && !looping && !pendingAsk) loop(); }, 15000);

// ---------- Actions from UI ----------
function send(text) {
  const inp = $("input"); text = (text || inp.value).trim(); if (!text) return;
  inp.value = ""; inp.style.height = "auto";
  add("user", text);
  if (pendingAsk) { pendingAsk(text); return; }
  if (!S.goal) S.goal = text;
  S.messages.push({role: "user", content: looping ? "USER INTERJECTION: " + text : text}); saveState();
  if (!looping) loop();
}
function stop() {
  token++; looping = false; S.running = false; if (abortCtl) abortCtl.abort(); if (pendingAsk) pendingAsk("(stopped)");
  saveState(); releaseAwake(); add("sys", "Stopped."); setStatus("idle");
}
function resume() { S.messages.push({role: "user", content: "Continue working on the goal."}); loop(); }
function reset() {
  if (S.ui.length && !confirm("Start a new task? This clears the conversation, log and memory.")) return;
  token++; looping = false; if (abortCtl) abortCtl.abort();
  S = {messages: [], memory: {}, running: false, goal: "", ui: [], steps: 0, tokens: 0, calls: 0};
  saveState(); $("log").innerHTML = ""; work = null; renderSide(); setStatus("idle");
}
function exportLog() {
  const blob = new Blob([JSON.stringify({goal: S.goal, memory: S.memory, ui: S.ui, messages: S.messages}, null, 2)], {type: "application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "openagent-session.json"; document.body.appendChild(a); a.click(); a.remove();
}

// ---------- Modal ----------
function modal(title, body, onSave) {
  const o = el("div", "overlay");
  o.innerHTML = '<div class="modal"><h3></h3><div class="mb"></div><div class="mf"><button class="ghost" data-c>Cancel</button><button class="primary" data-s>Save</button></div></div>';
  o.querySelector("h3").textContent = title; o.querySelector(".mb").innerHTML = body;
  const close = () => o.remove();
  o.addEventListener("click", e => { if (e.target === o) close(); });
  o.querySelector("[data-c]").onclick = close;
  o.querySelector("[data-s]").onclick = () => { onSave(o); close(); };
  document.body.appendChild(o);
}
function openSettings() {
  const opt = v => '<option value="' + v + '"' + (SET.theme === v ? " selected" : "") + ">" + v + "</option>";
  modal("Settings",
    '<label>Model</label><input name="model" value="' + esc(SET.model) + '">' +
    '<label>Max steps per run (0 = unlimited)</label><input name="maxSteps" type="number" min="0" value="' + SET.maxSteps + '">' +
    '<label>Delay between steps (ms)</label><input name="stepDelay" type="number" min="0" value="' + SET.stepDelay + '">' +
    '<label>Context messages kept</label><input name="maxCtx" type="number" min="6" value="' + SET.maxCtx + '">' +
    '<label>CORS proxy template for plugins (use {url})</label><input name="proxy" value="' + esc(SET.proxy) + '" placeholder="https://my-worker.example.com/?u={url}">' +
    '<label>Theme</label><select name="theme">' + opt("light") + opt("dark") + opt("auto") + "</select>",
    o => {
      const g = n => o.querySelector("[name=" + n + "]").value;
      SET = {model: g("model") || CFG.model, maxSteps: +g("maxSteps") || 0, stepDelay: +g("stepDelay") || 0, maxCtx: Math.max(6, +g("maxCtx") || 40), proxy: g("proxy"), theme: g("theme")};
      saveSet(); applyTheme(); $("modelchip").textContent = SET.model;
    });
}
function openPlugins() {
  const all = allCreds();
  const body = Object.keys(PLUGINS).map(id => {
    const p = PLUGINS[id];
    return "<details><summary><b>" + esc(id) + '</b> <span class="muted">' + esc(p.description) + "</span></summary>" +
      ((p.auth || []).map(f => "<label>" + esc(f.label || f.key) + (f.optional ? " (optional)" : "") + '</label><input type="password" autocomplete="off" data-p="' + esc(id) + '" data-k="' + esc(f.key) + '" value="' + esc((all[id] || {})[f.key]) + '">').join("") || '<p class="muted">No setup needed.</p>') + "</details>";
  }).join("");
  modal("Plugins", '<p class="muted">Credentials are stored only in this browser.</p>' + body, o => {
    const out = {}; o.querySelectorAll("input[data-p]").forEach(i => { if (i.value) { (out[i.dataset.p] = out[i.dataset.p] || {})[i.dataset.k] = i.value.trim(); } });
    localStorage.setItem(LS_CRED, JSON.stringify(out)); renderSide();
  });
}
function applyTheme() {
  let t = SET.theme; if (t === "auto") t = (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
}
function setSidebar(open) { document.body.classList.toggle("sb-open", open); }

// ---------- Init ----------
async function init() {
  applyTheme();
  const h = new Date().getHours();
  $("greet").textContent = h < 5 ? "Burning the midnight oil?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  $("modelchip").textContent = SET.model; $("modelchip").onclick = openSettings;
  setSidebar(window.innerWidth > 820);
  $("btnSide").onclick = () => setSidebar(!document.body.classList.contains("sb-open"));
  $("btnSideClose").onclick = () => setSidebar(false);
  $("scrim").onclick = () => setSidebar(false);
  $("btnSend").onclick = () => { if (S.running && !$("input").value.trim()) stop(); else send(); };
  $("btnResume").onclick = resume; $("btnReset").onclick = () => { reset(); if (window.innerWidth <= 820) setSidebar(false); };
  $("btnExport").onclick = exportLog; $("btnSettings").onclick = openSettings; $("btnPlugins").onclick = openPlugins;
  const inp = $("input");
  inp.addEventListener("input", () => { inp.style.height = "auto"; inp.style.height = Math.min(inp.scrollHeight, 200) + "px"; updateSend(); });
  inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  const sgText = ["Check the weather in Chicago and save a short summary to a file", "Summarize the top 5 Hacker News stories", "List the open issues in a GitHub repo (ask me which one)"];
  document.querySelectorAll(".sg").forEach((b, i) => b.onclick = () => send(sgText[i]));
  S.ui.forEach(renderCard);
  setStatus(S.running ? "running" : "idle"); renderSide();
  await loadPlugins();
  if (S.running) { add("sys", "Resuming after reload..."); loop(); }
}
init();
})();
