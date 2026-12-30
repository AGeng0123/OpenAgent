(() => {
"use strict";
const CFG = Object.assign({apiKey:"",baseUrl:"https://www.freeai.com/api/v1",model:"auto/coding:free",proxy:""}, window.OPENAGENT_CONFIG || {});
const $ = id => document.getElementById(id);
const LS_STATE = "openagent.state.v2", LS_SET = "openagent.settings.v2", LS_CRED = "openagent.creds";
const REQ_TIMEOUT = 90000, MAX_RESULT = 6000;

const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
let SET = Object.assign({model: CFG.model, maxSteps: 0, stepDelay: 300, maxCtx: 40, proxy: CFG.proxy, theme: "light"}, jget(LS_SET, {}));
let S = Object.assign({messages: [], memory: {}, running: false, goal: "", ui: [], steps: 0, tokens: 0, calls: 0}, jget(LS_STATE, {}));
const saveState = () => { try { localStorage.setItem(LS_STATE, JSON.stringify(S)); } catch {} };
const saveSet = () => localStorage.setItem(LS_SET, JSON.stringify(SET));
const allCreds = () => jget(LS_CRED, {});
const creds = id => allCreds()[id] || {};

let token = 0, looping = false, abortCtl = null, wakeLock = null, pendingAsk = null;
const sleep = (ms, tok) => new Promise(r => { const t0 = Date.now(); const iv = setInterval(() => { if (tok !== token || Date.now() - t0 >= ms) { clearInterval(iv); r(); } }, 200); });
const trunc = (s, n = MAX_RESULT) => { s = typeof s === "string" ? s : JSON.stringify(s); return s.length > n ? s.slice(0, n) + `... [truncated ${s.length - n} chars]` : s; };

// ---------- UI ----------
function md(t) {
  const e = x => String(x).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const blocks = []; t = String(t).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => { blocks.push("<pre><code>" + e(c.replace(/\n$/, "")) + "</code></pre>"); return "\u0000" + (blocks.length - 1) + "\u0000"; });
  const inline = x => e(x).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push("</" + list + ">"); list = null; } };
  for (const line of t.split("\n")) {
    let m;
    if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inline(m[1]) + "</li>"); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push("<li>" + inline(m[1]) + "</li>"); }
    else if (!line.trim()) close();
    else { close(); out.push("<p>" + inline(line) + "</p>"); }
  }
  close(); return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}
function setStatus(t) {
  const el = $("status"); el.textContent = t;
  el.className = "pill " + (t.startsWith("waiting") ? "waiting" : t);
  $("steps").textContent = "step " + S.steps;
  $("btnResume").classList.toggle("hidden", S.running || !S.messages.length);
  $("btnStop").classList.toggle("hidden", !S.running);
  $("stats").textContent = `${S.calls} API calls · ~${S.tokens} tokens`;
  document.querySelector("main").classList.toggle("chatting", S.ui.length > 0);
  const busy = S.running && !t.startsWith("waiting"); const ty = $("typing");
  if (ty) { ty.classList.toggle("on", busy); $("log").appendChild(ty); if (busy) $("log").scrollTop = $("log").scrollHeight; }
}
function renderCard(e) {
  const d = document.createElement("div");
  if (e.cls === "user") { d.className = "row user-msg"; const b = document.createElement("div"); b.className = "bubble"; b.textContent = e.text; d.appendChild(b); }
  else if (e.cls === "sys") { d.className = "sys-msg"; d.textContent = e.text; }
  else if (e.cls === "action") {
    d.className = "row";
    const det = document.createElement("details"); det.className = "step" + (e.fail ? " fail" : "");
    const name = e.text.split("  ")[0], args = e.text.slice(name.length).trim();
    det.innerHTML = '<summary><span class="ic">' + (e.fail ? "✕" : "✓") + '</span><span class="nm"></span><span class="ar"></span><span class="chev">›</span></summary><pre></pre>';
    det.querySelector(".nm").textContent = name; det.querySelector(".ar").textContent = args; det.querySelector("pre").textContent = e.detail || "";
    d.appendChild(det);
  } else {
    d.className = "row agent-msg " + e.cls;
    const lab = {thought: "Thinking", final: "Done", err: "Error"}[e.cls];
    const l = document.createElement("div"); l.className = "label"; l.innerHTML = "<i>◈</i>"; l.append(e.tag || lab || "OpenAgent");
    const b = document.createElement("div"); b.className = "body"; b.innerHTML = md(e.text);
    d.append(l, b);
  }
  $("log").appendChild(d); const ty = $("typing"); if (ty) $("log").appendChild(ty);
  $("log").scrollTop = $("log").scrollHeight; return d;
}
function add(cls, text, extra = {}) {
  const e = Object.assign({cls, text}, extra);
  S.ui.push(e); if (S.ui.length > 500) S.ui.shift();
  renderCard(e); saveState(); renderSide(); return e;
}
function renderSide() {
  $("mem").textContent = Object.keys(S.memory).length ? JSON.stringify(S.memory, null, 2) : "(empty)";
  $("plist").innerHTML = "";
  for (const p of Object.values(PLUGINS)) {
    const need = (p.auth || []).some(f => !f.optional && !creds(p.id)[f.key]);
    const r = document.createElement("div"); r.className = "prow";
    r.innerHTML = `<span class="dot ${need ? "off" : ""}"></span><span class="pn"></span><span class="n"></span>`;
    r.querySelector(".pn").textContent = p.id; r.querySelector(".n").textContent = Object.keys(p.actions).length;
    $("plist").appendChild(r);
  }
}

// ---------- Plugin core ----------
const PLUGINS = {};
async function http(url, opts = {}, useProxy = false) {
  if (useProxy && SET.proxy) url = SET.proxy.replace("{url}", encodeURIComponent(url));
  const r = await fetch(url, opts); const t = await r.text(); let data; try { data = JSON.parse(t) } catch { data = trunc(t) }
  return {status: r.status, data};
}
window.OpenAgent = {
  register(p) { PLUGINS[p.id] = p; },
  rest({id, description, base, auth = [], headers = () => ({}), proxy = false, actions}) {
    const acts = {};
    for (const [name, a] of Object.entries(actions)) {
      acts[name] = {
        description: a.description, args: a.args || {},
        run: (args, ctx) => {
          const c = ctx.creds(), raw = a.raw || [];
          const fill = s => s.replace(/\{(\w+)\}/g, (_, k) => { const v = args[k] ?? c[k] ?? ""; return raw.includes(k) ? String(v) : encodeURIComponent(v); });
          const b = typeof base === "function" ? base(c) : base;
          const q = Object.assign({}, a.defaults || {}); (a.query || []).forEach(k => { if (args[k] != null) q[k] = args[k]; });
          const qs = Object.keys(q).length ? (a.path.includes("?") ? "&" : "?") + new URLSearchParams(q) : "";
          const hasBody = !!a.body;
          return ctx.http(b + fill(a.path) + qs, {
            method: a.method || "GET",
            headers: Object.assign(hasBody ? {"Content-Type": "application/json"} : {}, headers(c)),
            body: hasBody ? JSON.stringify(a.body(args)) : undefined
          }, proxy);
        }
      };
    }
    this.register({id, description, auth, actions: acts});
  }
};
async function loadPlugins() {
  try {
    const list = await (await fetch("plugins/index.json")).json();
    await Promise.all(list.map(f => new Promise(res => {
      const s = document.createElement("script"); s.src = "plugins/" + f; s.onload = res;
      s.onerror = () => { add("err", "Failed to load plugin " + f, {tag: "plugin"}); res(); }; document.head.appendChild(s);
    })));
  } catch (e) { console.warn("plugins", e); }
  renderSide();
}

// ---------- Core actions ----------
const ACTIONS = {
  async fetch({url, method = "GET", headers = {}, body, proxy}) {
    const r = await http(url, {method, headers, body: body == null ? undefined : (typeof body === "string" ? body : JSON.stringify(body))}, !!proxy);
    return r;
  },
  async js({code}) { const AF = Object.getPrototypeOf(async function () {}).constructor; return await new AF("memory", code)(S.memory); },
  async wait({seconds}, tok) { const s = Math.min(+seconds || 1, 300); await sleep(s * 1000, tok); return "waited " + s + "s"; },
  async memory_set({key, value}) { S.memory[key] = value; saveState(); renderSide(); return "saved"; },
  async memory_get({key}) { return key ? (S.memory[key] ?? null) : S.memory; },
  async memory_delete({key}) { delete S.memory[key]; saveState(); renderSide(); return "deleted"; },
  async notify({message}) { add("final", message, {tag: "agent"}); return "shown"; },
  async log({message}) { add("sys", message); return "logged"; },
  async ask_user({question}) {
    add("thought", question, {tag: "agent asks"}); setStatus("waiting for you");
    const ans = await new Promise(res => pendingAsk = res); pendingAsk = null; return "User answered: " + ans;
  },
  async plugin_help({plugin}) {
    const p = PLUGINS[plugin]; if (!p) throw new Error("No such plugin. Available: " + Object.keys(PLUGINS).join(", "));
    return Object.entries(p.actions).map(([n, a]) => ({action: p.id + "." + n, description: a.description, args: a.args}));
  }
};
async function dispatch(name, args, tok) {
  if (ACTIONS[name]) return ACTIONS[name](args, tok);
  const [pid, an] = String(name).split("."); const p = PLUGINS[pid], a = p && p.actions[an];
  if (!a) throw new Error("Unknown action: " + name);
  const c = creds(pid); const miss = (p.auth || []).filter(f => !f.optional && !c[f.key]).map(f => f.key);
  if (miss.length) throw new Error(`Plugin ${pid} missing credentials: ${miss.join(", ")}. Use ask_user to tell the user to open Plugins and configure it.`);
  return a.run(args, {creds: () => c, http, tok, memory: S.memory});
}

function buildSystem() {
  const plist = Object.values(PLUGINS).map(p => `- ${p.id}: ${p.description}${(p.auth || []).some(f => !f.optional && !creds(p.id)[f.key]) ? " [NOT CONFIGURED]" : ""}`).join("\n") || "(none)";
  const mem = Object.keys(S.memory).length ? "\n\nPERSISTENT MEMORY:\n" + JSON.stringify(S.memory) : "";
  return `You are OpenAgent, an autonomous agent running in a browser. You work continuously toward the user's goal until it is done. Current time: ${new Date().toString()}.

ALWAYS reply with ONE JSON object and nothing else:
{"thought":"short reasoning","actions":[{"action":"<name>","args":{...}}],"done":false}

You may put several actions in one reply; they run in order and ALL outputs return to you in the next message. Then you continue.
Set "done":true with a "final" string only when the goal is fully complete. If "done" is false you MUST include at least one action.

Core actions: fetch {url,method?,headers?,body?,proxy?}, js {code (use return)}, wait {seconds}, memory_set {key,value}, memory_get {key?}, memory_delete {key}, notify {message}, log {message}, ask_user {question}, plugin_help {plugin}.

Plugins are called "pluginId.actionName". Call plugin_help first to see a plugin's actions and args. If a plugin is [NOT CONFIGURED], use ask_user to ask the user to open Plugins and enter credentials.
Plugins:
${plist}

Use memory_set to keep progress notes: context can be trimmed and the session can be interrupted and resumed.${mem}`;
}

// ---------- JSON extraction ----------
function extractJSON(text) {
  text = text.replace(/```(?:json)?/gi, "");
  for (let s = text.indexOf("{"); s !== -1; s = text.indexOf("{", s + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let i = s; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { try { return JSON.parse(text.slice(s, i + 1)); } catch { break; } }
    }
  }
  return null;
}

// ---------- Model call with retry ----------
async function callModel(tok) {
  let delay = 2000;
  while (tok === token) {
    abortCtl = new AbortController(); const timer = setTimeout(() => abortCtl.abort(), REQ_TIMEOUT);
    try {
      const tail = S.messages.slice(-SET.maxCtx);
      const msgs = [{role: "system", content: buildSystem()}];
      if (S.goal) msgs.push({role: "user", content: "ORIGINAL GOAL: " + S.goal});
      msgs.push(...tail);
      const r = await fetch(CFG.baseUrl.replace(/\/$/, "") + "/chat/completions", {
        method: "POST", signal: abortCtl.signal,
        headers: {"Content-Type": "application/json", "Authorization": "Bearer " + CFG.apiKey},
        body: JSON.stringify({model: SET.model, messages: msgs})
      });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error("Auth failed (" + r.status + "). The site's API key may be invalid or revoked."), {fatal: true});
      if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 160));
      const j = await r.json(); const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!c) throw new Error("Empty response");
      S.calls++; S.tokens += (j.usage && j.usage.total_tokens) || Math.ceil((JSON.stringify(msgs).length + c.length) / 4);
      return c;
    } catch (e) {
      if (tok !== token) return null; if (e.fatal) throw e;
      add("sys", `Interrupted (${e.name === "AbortError" ? "timeout" : e.message}). Retrying in ${Math.round(delay / 1000)}s...`);
      setStatus("reconnecting"); await sleep(delay, tok); delay = Math.min(delay * 1.7, 60000);
    } finally { clearTimeout(timer); }
  }
  return null;
}

async function runActions(list, tok) {
  const out = [];
  for (const [i, a] of list.entries()) {
    if (tok !== token) break;
    const name = a && a.action, args = (a && a.args) || {};
    let res, fail = false;
    try { res = await dispatch(name, args, tok); } catch (e) { res = {error: String(e.message || e)}; fail = true; }
    const t = trunc(res === undefined ? "ok" : res);
    add("action", `${name}  ${trunc(args, 120)}`, {fail, detail: t.slice(0, 2500)});
    out.push({index: i, action: name, output: t});
    S.steps++; setStatus("acting");
  }
  return out;
}

// ---------- Main loop ----------
async function loop() {
  if (looping) { token++; await sleep(300, -1); }
  const tok = ++token; looping = true; S.running = true; saveState(); setStatus("running"); keepAwake();
  try {
    let n = 0;
    while (tok === token && S.running) {
      if (SET.maxSteps > 0 && n++ >= SET.maxSteps) { add("sys", `Reached the max steps limit (${SET.maxSteps}). Press Resume to continue.`); S.running = false; break; }
      setStatus("thinking");
      const text = await callModel(tok); if (text == null) break;
      S.messages.push({role: "assistant", content: text}); saveState();
      const obj = extractJSON(text);
      if (!obj) { add("err", "Model reply wasn't valid JSON, asking it to fix.", {tag: "parse"}); S.messages.push({role: "user", content: "Your reply was not valid JSON. Reply with exactly one JSON object in the required format."}); continue; }
      if (obj.thought) add("thought", String(obj.thought), {tag: "thought"});
      const actions = Array.isArray(obj.actions) ? obj.actions : [];
      if (!actions.length) {
        if (obj.done) { add("final", String(obj.final || "Done."), {tag: "done"}); S.running = false; break; }
        S.messages.push({role: "user", content: "No actions given and done is false. Provide actions or set done:true."}); continue;
      }
      const results = await runActions(actions, tok); if (tok !== token) break;
      S.messages.push({role: "user", content: "ACTION RESULTS:\n" + JSON.stringify(results)}); saveState();
      if (obj.done) { add("final", String(obj.final || "Done."), {tag: "done"}); S.running = false; break; }
      await sleep(SET.stepDelay, tok);
    }
  } catch (e) { add("err", "Stopped: " + e.message, {tag: "error"}); S.running = false; }
  if (tok === token) { looping = false; saveState(); setStatus(S.running ? "running" : "idle"); releaseAwake(); }
}

// ---------- Keep alive ----------
async function keepAwake() { try { wakeLock = await navigator.wakeLock.request("screen"); } catch {} }
function releaseAwake() { try { wakeLock && wakeLock.release(); } catch {} wakeLock = null; }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.running) { keepAwake(); if (!looping) loop(); } });
window.addEventListener("online", () => { if (S.running && !looping) loop(); });
setInterval(() => { if (S.running && !looping && !pendingAsk) loop(); }, 15000);

// ---------- Actions from the UI ----------
function send(text) {
  text = (text || $("input").value).trim(); if (!text) return; $("input").value = ""; $("input").style.height = "auto";
  add("user", text);
  if (pendingAsk) { pendingAsk(text); return; }
  if (!S.goal) S.goal = text;
  S.messages.push({role: "user", content: looping ? "USER INTERJECTION: " + text : text}); saveState();
  if (!looping) loop();
}
function stop() { token++; looping = false; S.running = false; abortCtl && abortCtl.abort(); if (pendingAsk) pendingAsk("(stopped)"); saveState(); setStatus("idle"); releaseAwake(); add("sys", "Stopped."); }
function resume() { S.messages.push({role: "user", content: "Continue working on the goal."}); loop(); }
function reset() {
  if (!confirm("Clear conversation, log and memory?")) return; token++; looping = false;
  S = {messages: [], memory: {}, running: false, goal: "", ui: [], steps: 0, tokens: 0, calls: 0}; saveState(); [...$("log").children].forEach(c => { if (c.id !== "typing") c.remove(); }); setStatus("idle"); renderSide();
}
function exportLog() {
  const blob = new Blob([JSON.stringify({goal: S.goal, memory: S.memory, ui: S.ui, messages: S.messages}, null, 2)], {type: "application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "openagent-session.json"; a.click();
}

// ---------- Dialogs ----------
function dialog(html, onSave) {
  const d = document.createElement("dialog"); d.innerHTML = html + `<div class="row"><button data-c>Cancel</button><button class="primary" data-s>Save</button></div>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.querySelector("[data-c]").onclick = close; d.querySelector("[data-s]").onclick = () => { onSave(d); close(); };
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c])); }
function openSettings() {
  dialog(`<h3>Settings</h3>
    <label>Model</label><input name="model" value="${esc(SET.model)}">
    <label>Max steps per run (0 = unlimited)</label><input name="maxSteps" type="number" min="0" value="${SET.maxSteps}">
    <label>Delay between steps (ms)</label><input name="stepDelay" type="number" min="0" value="${SET.stepDelay}">
    <label>Context messages kept</label><input name="maxCtx" type="number" min="6" value="${SET.maxCtx}">
    <label>CORS proxy template (use {url}), optional</label><input name="proxy" value="${esc(SET.proxy)}" placeholder="https://my-worker.workers.dev/?u={url}">
    <label>Theme</label><select name="theme"><option ${SET.theme === "dark" ? "selected" : ""}>dark</option><option ${SET.theme === "light" ? "selected" : ""}>light</option></select>`,
    d => { const g = n => d.querySelector(`[name=${n}]`).value; SET = {model: g("model"), maxSteps: +g("maxSteps") || 0, stepDelay: +g("stepDelay") || 0, maxCtx: Math.max(6, +g("maxCtx") || 40), proxy: g("proxy"), theme: g("theme")}; saveSet(); applyTheme(); });
}
function openPlugins() {
  const all = allCreds();
  const body = Object.values(PLUGINS).map(p => `<details><summary><b>${esc(p.id)}</b> <span class="muted">${esc(p.description)}</span></summary>` +
    ((p.auth || []).map(f => `<label>${esc(f.label || f.key)}${f.optional ? " (optional)" : ""}</label><input type="password" data-p="${esc(p.id)}" data-k="${esc(f.key)}" value="${esc((all[p.id] || {})[f.key])}">`).join("") || "<p class='muted'>No setup needed.</p>") + `</details>`).join("");
  dialog(`<h3>Plugins</h3><p class="muted">Credentials stay in this browser only (localStorage).</p>${body}`, d => {
    const out = {}; d.querySelectorAll("input[data-p]").forEach(i => { if (i.value) (out[i.dataset.p] = out[i.dataset.p] || {})[i.dataset.k] = i.value.trim(); });
    localStorage.setItem(LS_CRED, JSON.stringify(out)); renderSide();
  });
}
function applyTheme() { document.documentElement.dataset.theme = SET.theme; }

// ---------- Init ----------
async function init() {
  applyTheme();
  $("btnSend").onclick = () => send(); $("btnStop").onclick = stop; $("btnResume").onclick = resume; $("btnReset").onclick = reset;
  $("btnExport").onclick = exportLog; $("btnSettings").onclick = openSettings; $("btnPlugins").onclick = openPlugins;
  $("btnSide").onclick = () => { $("side").classList.toggle("open"); document.body.classList.toggle("side-hidden"); };
  const ty = document.createElement("div"); ty.id = "typing"; ty.innerHTML = "<span></span><span></span><span></span>"; $("log").appendChild(ty);
  const h = new Date().getHours(); $("greet").textContent = h < 5 ? "Burning the midnight oil?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  $("input").addEventListener("input", () => { const i = $("input"); i.style.height = "auto"; i.style.height = Math.min(i.scrollHeight, 220) + "px"; });
  $("input").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  document.querySelectorAll(".chip").forEach(c => c.onclick = () => send(c.textContent));
  if (innerWidth <= 800) document.body.classList.add("side-hidden");
  S.ui.forEach(renderCard); setStatus(S.running ? "running" : "idle");
  await loadPlugins();
  if (S.running) { add("sys", "Resuming after reload..."); loop(); }
}
init();
})();
