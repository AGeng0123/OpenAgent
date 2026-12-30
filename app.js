(() => {
"use strict";
const CFG = Object.assign({apiKey: "", baseUrl: "https://www.freeai.com/api/v1", model: "auto/coding:free", proxy: ""}, window.OPENAGENT_CONFIG || {});
const $ = id => document.getElementById(id);
const I = (n, s) => OAIcon.svg(n, s);
const A = window.OAArt;
const LS_OLD = "openagent.state.v2", LS_DB = "openagent.sessions.v3", LS_SET = "openagent.settings.v2", LS_CRED = "openagent.creds";
const REQ_TIMEOUT = 90000, MAX_RESULT = 6000;

const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
let SET = Object.assign({model: CFG.model, maxSteps: 0, stepDelay: 300, maxCtx: 40, ctxBudget: 32000, proxy: CFG.proxy, theme: "light", vision: true, autoOpen: true}, jget(LS_SET, {}));
const saveSet = () => localStorage.setItem(LS_SET, JSON.stringify(SET));
const allCreds = () => jget(LS_CRED, {});
const creds = id => allCreds()[id] || {};
const sleep = (ms, r, tok) => new Promise(res => { const t0 = Date.now(); const iv = setInterval(() => { if (r.token !== tok || Date.now() - t0 >= ms) { clearInterval(iv); res(); } }, 200); });
const trunc = (s, n) => { n = n || MAX_RESULT; s = typeof s === "string" ? s : JSON.stringify(s); if (s === undefined) s = "undefined"; return s.length > n ? s.slice(0, n) + "... [truncated " + (s.length - n) + " chars]" : s; };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = A.esc;
const tok4 = n => Math.ceil(n / 4);

// ---------- sessions ----------
function blank(base) {
  return Object.assign({id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: "New task", messages: [], memory: {}, running: false, goal: "", ui: [], steps: 0, tokens: 0, calls: 0,
    plan: [], summary: "", reminders: [], remSeq: 0, artifacts: {}, ctx: null, sumStep: 0, nudgedPlan: false, recent: []}, base || {});
}
let DB = jget(LS_DB, null);
if (!DB || !DB.order || !DB.order.length) {
  const old = jget(LS_OLD, null); const s = blank(old && old.messages ? old : null);
  if (s.goal) s.title = s.goal.slice(0, 40);
  DB = {order: [s.id], active: s.id, items: {}}; DB.items[s.id] = s;
}
DB.order = DB.order.filter(id => DB.items[id]); DB.order.forEach(id => { const o = DB.items[id]; DB.items[id] = blank(o); DB.items[id].id = id; });
if (!DB.items[DB.active]) DB.active = DB.order[0];
const RT = {};
const rt = s => RT[s.id] || (RT[s.id] = {token: 0, looping: false, abortCtl: null, pendingAsk: null, status: "idle"});
const cur = () => DB.items[DB.active];
const isActive = s => s.id === DB.active;
function saveAll() {
  DB.order.forEach(id => { const s = DB.items[id]; if (s.messages.length > 200) s.messages.splice(0, s.messages.length - 200); if (s.ui.length > 400) s.ui.splice(0, s.ui.length - 400); });
  try { localStorage.setItem(LS_DB, JSON.stringify(DB)); } catch (e) { console.warn("save failed", e); }
}
const UI = {right: false, tab: "plan", art: null, artTab: "preview", file: null, rendered: "", logs: [], att: [], entry: null, entryFor: null, device: "fit"};
let stick = true;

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
    if ((m = line.match(/^\s*#{1,4}\s+(.*)/))) { close(); out.push("<p><b>" + inl(m[1]) + "</b></p>"); }
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inl(m[1]) + "</li>"); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push("<li>" + inl(m[1]) + "</li>"); }
    else if (!line.trim()) close();
    else { close(); out.push("<p>" + inl(line) + "</p>"); }
  });
  close();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}

// ---------- chat rendering (active session) ----------
let work = null, workSteps = 0;
const scrollDown = force => { const s = $("scroll"); if (force || stick) s.scrollTop = s.scrollHeight; };
function ensureWork() {
  if (work) return work;
  const d = el("details", "work live"); d.open = true;
  d.innerHTML = '<summary><span class="wi">' + I("spark", 16) + '</span><span class="wt">Working</span><span class="wc"></span><span class="chev">' + I("chev", 16) + '</span></summary><div class="steps"></div>';
  $("log").appendChild(d); work = d; workSteps = 0; return d;
}
function endWork() {
  if (!work) return;
  if (workSteps === 0 && !work.querySelector(".th, .artchip")) work.remove();
  else { work.open = false; work.classList.remove("live"); work.querySelector(".wt").textContent = "Worked"; }
  work = null;
}
function bumpWork() { workSteps++; work.querySelector(".wc").textContent = "· " + workSteps + " step" + (workSteps === 1 ? "" : "s"); }
function artChip(s, id, title) {
  const a = s.artifacts[id], k = a ? A.kind(a) : ["Artifact", "box"];
  const d = el("div", "artchip", '<span class="ai">' + I(k[1], 20) + '</span><div><div class="at"></div><div class="am"></div></div><span class="go">' + I("chev", 18) + "</span>");
  d.querySelector(".at").textContent = (a && a.title) || title; d.querySelector(".am").textContent = a ? k[0] + " · " + Object.keys(a.files).length + " file" + (Object.keys(a.files).length === 1 ? "" : "s") : "Artifact";
  d.onclick = () => openArtifact(id); return d;
}
function renderCard(e) {
  const log = $("log");
  if (e.cls === "user") {
    endWork(); const d = el("div", "msg-user");
    if (e.files && e.files.length) { const fr = el("div", "afiles"); e.files.forEach(f => { const c = el("div", "afile", (f.thumb ? '<img alt="">' : '<span class="fi">' + I("file", 14) + "</span>") + '<span class="n"></span>'); if (f.thumb) c.querySelector("img").src = f.thumb; c.querySelector(".n").textContent = f.name; fr.appendChild(c); }); d.appendChild(fr); }
    const b = el("div", "bubble"); b.textContent = e.text || ""; d.appendChild(b); log.appendChild(d);
  }
  else if (e.cls === "thought") { const t = el("div", "th"); t.textContent = e.text; ensureWork().querySelector(".steps").appendChild(t); }
  else if (e.cls === "action") {
    ensureWork(); bumpWork();
    const name = e.text.split("  ")[0], args = e.text.slice(name.length).trim();
    const det = el("details", "step" + (e.fail ? " fail" : ""));
    det.innerHTML = '<summary><span class="ico">' + I(e.fail ? "x" : "check", 12) + '</span><span class="nm"></span><span class="ar"></span><span class="ch">' + I("chev", 14) + "</span></summary><pre></pre>";
    det.querySelector(".nm").textContent = name; det.querySelector(".ar").textContent = args; det.querySelector("pre").textContent = e.detail || "";
    work.querySelector(".steps").appendChild(det);
  } else if (e.cls === "artifact") {
    const chip = artChip(cur(), e.aid, e.text);
    if (work) work.querySelector(".steps").appendChild(chip); else log.appendChild(chip);
  } else if (e.cls === "sys") {
    if (work) { const t = el("div", "th s"); t.textContent = e.text; work.querySelector(".steps").appendChild(t); }
    else { const t = el("div", "sys"); t.textContent = e.text; log.appendChild(t); }
  } else {
    endWork();
    const d = el("div", "answer " + e.cls);
    const lab = e.cls === "err" ? (e.tag || "Error") : (e.tag && e.tag !== "done" ? e.tag : "OpenAgent");
    d.innerHTML = '<div class="who">' + I("spark", 14) + '<span></span></div><div class="body"></div>' + (e.cls === "final" ? '<div class="tools"><button data-copy>' + I("copy", 15) + "<span>Copy</span></button></div>" : "");
    d.querySelector(".who span").textContent = lab; d.querySelector(".body").innerHTML = md(e.text);
    const cb = d.querySelector("[data-copy]");
    if (cb) cb.onclick = () => { try { navigator.clipboard.writeText(e.text); cb.querySelector("span").textContent = "Copied"; setTimeout(() => { cb.querySelector("span").textContent = "Copy"; }, 1400); } catch (x) {} };
    log.appendChild(d);
  }
  scrollDown(e.cls === "user");
}
function add(s, cls, text, extra) {
  const e = Object.assign({cls, text}, extra || {});
  s.ui.push(e); saveAll();
  if (isActive(s)) { renderCard(e); renderRight(); }
  paint(); renderSessions(); return e;
}
function renderSessions() {
  const box = $("slist"); box.innerHTML = "";
  DB.order.forEach(id => {
    const s = DB.items[id], r = rt(s), waiting = s.running && r.status.indexOf("waiting") === 0;
    const row = el("div", "srow" + (id === DB.active ? " on" : ""), (s.running ? (waiting ? '<span class="sdot w"></span>' : '<span class="sspin">' + I("loader", 12) + "</span>") : '<span class="sdot"></span>') + '<span class="t"></span><button class="x" title="Delete task">' + I("x", 15) + "</button>");
    row.querySelector(".t").textContent = s.title;
    row.onclick = () => switchTo(id);
    row.querySelector(".x").onclick = ev => { ev.stopPropagation(); deleteSession(id); };
    box.appendChild(row);
  });
}
function renderPlugs() {
  const pl = $("plist"); pl.innerHTML = "";
  const ids = Object.keys(PLUGINS);
  if (!ids.length) pl.innerHTML = '<div class="prow muted">None loaded</div>';
  ids.forEach(id => {
    const p = PLUGINS[id], need = (p.auth || []).some(f => !f.optional && !creds(id)[f.key]);
    const r = el("div", "prow", '<span class="dot ' + (need ? "off" : "") + '"></span><span class="pn"></span><span class="n"></span>');
    r.title = need ? "Needs setup" : "Ready"; r.querySelector(".pn").textContent = id; r.querySelector(".n").textContent = Object.keys(p.actions).length;
    pl.appendChild(r);
  });
}
function updateSend() {
  const s = cur(), b = $("btnSend"), has = $("input").value.trim().length > 0 || UI.att.length > 0;
  if (s.running && !has) { b.innerHTML = I("stop", 16); b.className = "send stop"; b.title = "Stop"; }
  else { b.innerHTML = I("up", 18); b.className = "send" + (has ? "" : " idle"); b.title = "Send"; }
}
function paint() {
  const s = cur(), r = rt(s), t = r.status;
  const pill = $("status"); pill.textContent = t; pill.dataset.s = t.indexOf("waiting") === 0 ? "waiting" : t;
  $("ttl").textContent = s.title; renderStrip(s);
  $("btnResume").classList.toggle("hidden", s.running || !s.messages.length);
  $("stats").textContent = s.calls + " calls · ~" + s.tokens + " tokens";
  $("main").classList.toggle("chatting", s.ui.length > 0);
  const busy = s.running && t.indexOf("waiting") !== 0;
  if (busy && s.ui.length) ensureWork();
  if (work) work.classList.toggle("live", busy);
  updateSend();
}
function renderStrip(s) {
  const st = $("strip");
  if (!s.plan.length || !s.ui.length) { st.classList.add("hidden"); return; }
  const {t, d} = planStats(s), all = flat(s), act = all.filter(x => x.status === "active").pop() || all.filter(x => x.status === "pending")[0];
  st.classList.remove("hidden");
  st.querySelector(".scount").textContent = d + "/" + t;
  st.querySelector(".sbar i").style.width = Math.round(t ? d / t * 100 : 0) + "%";
  st.querySelector(".stxt").textContent = d === t ? "All steps complete" : (act ? act.id + "  " + act.title : "");
}
function toast(msg, kind) {
  const t = el("div", "toast " + (kind || "")); t.textContent = msg; $("toasts").appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 280); }, 2600);
}
function setStatus(s, t) { rt(s).status = t; if (isActive(s)) paint(); renderSessions(); }
function switchTo(id) {
  DB.active = id; const s = cur();
  $("log").innerHTML = ""; work = null; workSteps = 0; UI.art = null; UI.rendered = ""; UI.tab = "plan";
  UI.entry = null; stick = true; s.ui.forEach(renderCard); scrollDown(true); paint(); renderPlugs(); renderSessions(); renderRight(); saveAll();
  if (window.innerWidth <= 820) setLeft(false);
}
function newSession() {
  const c = cur(); if (!c.ui.length && !c.running) { if (window.innerWidth <= 820) setLeft(false); $("input").focus(); return; }
  const s = blank(); DB.items[s.id] = s; DB.order.unshift(s.id); switchTo(s.id); $("input").focus();
}
function deleteSession(id) {
  const s = DB.items[id]; if (!s) return;
  if ((s.ui.length || s.running) && !confirm("Delete task \"" + s.title + "\"?")) return;
  const r = rt(s); r.token++; r.looping = false; if (r.abortCtl) r.abortCtl.abort(); if (r.pendingAsk) r.pendingAsk("(deleted)");
  s.running = false; delete DB.items[id]; delete RT[id]; DB.order = DB.order.filter(x => x !== id);
  if (!DB.order.length) { const n = blank(); DB.items[n.id] = n; DB.order.push(n.id); }
  if (DB.active === id) switchTo(DB.order[0]); else { renderSessions(); saveAll(); }
  syncAwake();
}

// ---------- panels ----------
function setLeft(open) { document.body.classList.toggle("l-open", open); }
function setRight(open) {
  UI.right = open; document.body.classList.toggle("r-open", open);
  if (open) { $("dotR").classList.add("hidden"); if (window.innerWidth < 1320) setLeft(false); renderRight(); }
}
function ping() { if (!UI.right) $("dotR").classList.remove("hidden"); }
function openArtifact(id) { UI.tab = "art"; UI.art = id; UI.artTab = "preview"; UI.file = null; UI.entry = null; UI.entryFor = id; UI.rendered = ""; setRight(true); renderRight(); }

// ---------- workspace: plan ----------
const flat = s => { const o = []; s.plan.forEach(st => { o.push(st); st.subs.forEach(x => o.push(x)); }); return o; };
const findStep = (s, id) => flat(s).find(x => x.id === String(id));
function planStats(s) { const t = s.plan.length, d = s.plan.filter(x => x.status === "done" || x.status === "skipped").length; return {t, d}; }
function stIcon(st) {
  if (st === "active") return '<span class="st active">' + I("loader", 16) + "</span>";
  if (st === "done") return '<span class="st done">' + I("check", 13) + "</span>";
  if (st === "failed") return '<span class="st failed">' + I("x", 13) + "</span>";
  if (st === "skipped") return '<span class="st skipped">' + I("minus", 13) + "</span>";
  return '<span class="st pending"></span>';
}
function emptyState(icon, t, d) { return '<div class="empty"><div class="eico">' + I(icon, 24) + '</div><div class="et">' + esc(t) + '</div><div class="ed">' + esc(d) + "</div></div>"; }
function itemHtml(x, sub) {
  const id = esc(x.id);
  return '<div class="pi ' + x.status + '"><button class="stb" data-pa="cycle" data-id="' + id + '" title="Click to change status">' + stIcon(x.status) + '</button><div class="pc"><div class="pt"><span class="num">' + id + "</span>" + esc(x.title) + "</div>" +
    (x.description ? '<div class="pd">' + esc(x.description) + "</div>" : "") + (x.note ? '<div class="pn2">' + esc(x.note) + "</div>" : "") +
    '<div class="pact">' + (!sub ? '<button data-pa="addsub" data-id="' + id + '">' + I("plus", 13) + "<span>Substep</span></button>" : "") + '<button data-pa="rm" data-id="' + id + '" title="Remove">' + I("trash", 13) + "<span>Remove</span></button></div>" +
    (!sub && x.subs && x.subs.length ? '<div class="subs">' + x.subs.map(y => itemHtml(y, true)).join("") + "</div>" : "") + "</div></div>";
}
const maxNum = arr => arr.reduce((n, x) => Math.max(n, parseInt(String(x.id).split(".").pop(), 10) || 0), 0);
function removeStep(s, id) {
  const top = s.plan.findIndex(x => x.id === String(id));
  if (top >= 0) { s.plan.splice(top, 1); return true; }
  for (const p of s.plan) { const i = p.subs.findIndex(x => x.id === String(id)); if (i >= 0) { p.subs.splice(i, 1); return true; } }
  return false;
}
function addStep(s, a) {
  if (!a.title) throw new Error("title required");
  if (a.parent) {
    const p = findStep(s, a.parent); if (!p || p.id.indexOf(".") >= 0) throw new Error("parent must be a top-level step id");
    const sub = mkStep(a, p.id + "." + (maxNum(p.subs) + 1), true), at = a.after ? p.subs.findIndex(x => x.id === String(a.after)) : -1;
    if (at >= 0) p.subs.splice(at + 1, 0, sub); else p.subs.push(sub);
  } else {
    const st = mkStep(a, String(maxNum(s.plan) + 1), false), at = a.after ? s.plan.findIndex(x => x.id === String(a.after)) : -1;
    if (at >= 0) s.plan.splice(at + 1, 0, st); else s.plan.push(st);
  }
}
function renderPlan(s) {
  const p = $("pane-plan");
  const adder = '<div class="card"><h5>Add a step</h5><div class="addstep"><input id="stepIn" placeholder="e.g. Write tests" enterkeyhint="done"><button class="btn sm" data-pa="addtop">Add</button></div></div>';
  if (!s.plan.length) { p.innerHTML = emptyState("list", "No plan yet", "For multi-step requests the agent first outlines its steps here, then ticks them off as it works. You can add your own steps too.") + adder; bindPlan(p, s); return; }
  const {t, d} = planStats(s), pct = Math.round(t ? d / t * 100 : 0), all = flat(s), cnt = k => all.filter(x => x.status === k).length;
  const keepVal = (document.activeElement && document.activeElement.id === "stepIn") ? document.activeElement.value : "";
  p.innerHTML = '<div class="card"><h5>Progress</h5><div class="pbar"><i style="width:' + pct + '%"></i></div><div class="pstat"><span>' + d + " of " + t + " steps</span><span>" + pct + '%</span></div><div class="pcount"><span><b>' + cnt("active") + "</b> active</span><span><b>" + cnt("pending") + "</b> pending</span><span><b>" + cnt("failed") + "</b> failed</span></div></div>" +
    '<div class="card" style="padding-top:6px;padding-bottom:6px">' + s.plan.map(x => itemHtml(x, false)).join("") + "</div>" + adder;
  if (keepVal) { $("stepIn").value = keepVal; $("stepIn").focus(); }
  bindPlan(p, s);
}
function bindPlan(p, s) {
  const addTop = () => { const i = $("stepIn"), v = i.value.trim(); if (!v) return; addStep(s, {title: v}); saveAll(); renderRight(); toast("Step added"); };
  p.onclick = ev => {
    const b = ev.target.closest("[data-pa]"); if (!b) return; const a = b.dataset.pa, id = b.dataset.id;
    if (a === "addtop") addTop();
    else if (a === "cycle") { const x = findStep(s, id); if (!x) return; x.status = {pending: "active", active: "done", done: "pending"}[x.status] || "pending"; saveAll(); renderRight(); paint(); }
    else if (a === "addsub") { const v = prompt("New substep for step " + id); if (v && v.trim()) { addStep(s, {title: v.trim(), parent: id}); saveAll(); renderRight(); toast("Substep added"); } }
    else if (a === "rm") { if (confirm("Remove step " + id + "?")) { removeStep(s, id); saveAll(); renderRight(); paint(); } }
  };
  const si = $("stepIn"); if (si) si.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addTop(); } };
}

// ---------- workspace: artifacts ----------
function renderArtifacts(s) {
  const p = $("pane-art"), arts = Object.keys(s.artifacts).map(k => s.artifacts[k]);
  if (UI.art && s.artifacts[UI.art]) { renderArtDetail(s, s.artifacts[UI.art]); return; }
  UI.art = null; if (UI.rendered === "list:" + arts.map(a => a.id + a.version).join(",")) return;
  UI.rendered = "list:" + arts.map(a => a.id + a.version).join(",");
  p.classList.remove("flush");
  if (!arts.length) { p.innerHTML = emptyState("box", "No artifacts yet", "Code, pages, documents and other files the agent builds appear here, ready to preview, run and download."); return; }
  p.innerHTML = '<div class="alist"></div>';
  arts.sort((a, b) => b.updated - a.updated).forEach(a => {
    const k = A.kind(a), n = Object.keys(a.files).length;
    const b = el("button", "acard", '<span class="ai">' + I(k[1], 22) + '</span><div style="min-width:0"><div class="at"></div><div class="am"></div><div class="ad"></div></div><span class="go">' + I("chev", 18) + "</span>");
    b.querySelector(".at").textContent = a.title; b.querySelector(".am").textContent = k[0] + " · " + n + " file" + (n === 1 ? "" : "s") + " · " + A.fmtSize(A.size(a.files)) + " · v" + a.version;
    b.querySelector(".ad").textContent = a.description || ""; if (!a.description) b.querySelector(".ad").remove();
    b.onclick = () => openArtifact(a.id); p.firstChild.appendChild(b);
  });
}
const pagesOf = a => Object.keys(a.files).filter(n => /\.html?$/i.test(n));
const artView = a => Object.assign({}, a, {entry: UI.entry && a.files[UI.entry] != null ? UI.entry : a.entry});
function renderArtDetail(s, a) {
  if (UI.entryFor !== a.id) { UI.entryFor = a.id; UI.entry = null; }
  const p = $("pane-art"), key = [s.id, a.id, a.version, UI.artTab, UI.file || "", UI.entry || "", UI.device].join(":");
  if (UI.rendered === key) return;
  UI.rendered = key; p.classList.add("flush");
  const names = Object.keys(a.files), file = UI.file && a.files[UI.file] != null ? UI.file : (a.entry || names[0]);
  const pages = pagesOf(a), curPage = UI.entry && a.files[UI.entry] != null ? UI.entry : a.entry;
  p.innerHTML = '<div class="avh"><button class="ib" data-a="back" title="Back">' + I("back") + '</button><span class="t"></span><span class="v">v' + a.version + "</span></div>" +
    '<div class="avt"><div class="seg"><button data-a="tp" class="' + (UI.artTab === "preview" ? "on" : "") + '">' + I("eye", 15) + "Preview</button><button data-a=\"tc\" class=\"" + (UI.artTab === "code" ? "on" : "") + '">' + I("code", 15) + "Code</button></div><div class=\"grow\"></div>" +
    (pages.length > 1 && UI.artTab === "preview" ? '<select data-a="page" title="Page">' + pages.map(n => '<option value="' + esc(n) + '"' + (n === curPage ? " selected" : "") + ">" + esc(n) + "</option>").join("") + "</select>" : "") +
    (UI.artTab === "preview" ? '<button class="ib" data-a="dev" title="' + (UI.device === "phone" ? "Desktop width" : "Phone width") + '">' + I(UI.device === "phone" ? "monitor" : "phone", 17) + '</button><button class="ib" data-a="full" title="Full screen">' + I("expand", 17) + "</button>" : "") +
    '<button class="ib" data-a="reload" title="Reload">' + I("refresh", 17) + '</button><button class="ib" data-a="tab" title="Open in new tab">' + I("ext", 17) + '</button><button class="ib" data-a="dl" title="Download">' + I("download", 17) + '</button><button class="ib" data-a="del" title="Delete">' + I("trash", 17) + "</button></div>" +
    '<div class="abody ' + (UI.device === "phone" ? "phone" : "") + '"></div>';
  p.querySelector(".avh .t").textContent = a.title;
  const body = p.querySelector(".abody");
  if (UI.artTab === "preview") {
    UI.logs = [];
    const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups"); f.title = a.title;
    f.srcdoc = A.build(artView(a), "view-" + a.id + "-" + a.version, md); body.appendChild(f);
    const c = el("div", "cons", '<div class="ch2"><span>Console</span><button class="ib" data-a="clr" style="width:26px;height:26px" title="Clear">' + I("trash", 14) + '</button></div><div class="cl"></div>');
    body.appendChild(c); renderCons();
  } else {
    const fl = el("div", "files"); names.forEach(n => { const b = el("button", n === file ? "on" : ""); b.textContent = n; b.onclick = () => { UI.file = n; UI.rendered = ""; renderRight(); }; fl.appendChild(b); });
    body.appendChild(fl);
    const pre = el("pre", "codeview"); pre.textContent = a.files[file] == null ? "" : a.files[file]; body.appendChild(pre);
    const cp = el("button", "btn ghost sm", I("copy", 14) + "<span>Copy file</span>"); cp.style.margin = "8px 0 0"; cp.style.alignSelf = "flex-start";
    cp.onclick = () => { try { navigator.clipboard.writeText(a.files[file]); toast("Copied " + file); } catch (x) {} };
    body.appendChild(cp);
  }
  p.onchange = ev => { const b = ev.target.closest("[data-a=page]"); if (b) { UI.entry = b.value; UI.rendered = ""; renderRight(); } };
  p.onclick = ev => {
    const b = ev.target.closest("button[data-a]"); if (!b) return; const act = b.dataset.a;
    if (act === "back") { UI.art = null; UI.rendered = ""; renderRight(); }
    else if (act === "tp") { UI.artTab = "preview"; UI.rendered = ""; renderRight(); }
    else if (act === "tc") { UI.artTab = "code"; UI.rendered = ""; renderRight(); }
    else if (act === "reload") { UI.rendered = ""; renderRight(); }
    else if (act === "dev") { UI.device = UI.device === "phone" ? "fit" : "phone"; UI.rendered = ""; renderRight(); }
    else if (act === "full") openFullscreen(a);
    else if (act === "tab") { const u = URL.createObjectURL(new Blob([A.build(artView(a), "tab", md)], {type: "text/html"})); window.open(u, "_blank"); }
    else if (act === "dl") downloadArt(a);
    else if (act === "del") { if (confirm("Delete artifact \"" + a.title + "\"?")) { delete s.artifacts[a.id]; UI.art = null; UI.rendered = ""; saveAll(); renderRight(); } }
    else if (act === "clr") { UI.logs = []; renderCons(); }
  };
}
function openFullscreen(a) {
  const o = el("div", "fsov", '<div class="fsh"><span class="t"></span><button class="ib" data-x title="Close (Esc)">' + I("x") + "</button></div>");
  o.querySelector(".t").textContent = a.title;
  const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups"); f.srcdoc = A.build(artView(a), "fs-" + a.id + "-" + a.version, md);
  o.appendChild(f); o.querySelector("[data-x]").onclick = () => o.remove(); document.body.appendChild(o);
}
function renderCons() {
  const c = document.querySelector("#pane-art .cons .cl"); if (!c) return;
  if (!UI.logs.length) { c.innerHTML = '<span class="none">No console output.</span>'; return; }
  c.innerHTML = UI.logs.slice(-80).map(l => '<div class="l-' + esc(l.t) + '">' + esc(l.m) + "</div>").join(""); c.scrollTop = c.scrollHeight;
}
window.addEventListener("message", e => {
  const d = e.data; if (!d || !d.oa || !UI.art) return; const a = cur().artifacts[UI.art]; if (!a) return;
  if (d.id !== "view-" + a.id + "-" + a.version) return;
  if (d.t === "nav") {
    const f = A.norm(String(d.m).split("#")[0].split("?")[0]);
    if (a.files[f] != null) { UI.entry = f; UI.rendered = ""; renderRight(); }
    else { UI.logs.push({t: "warn", m: "Link to a missing file: " + d.m}); renderCons(); }
    return;
  }
  UI.logs.push({t: d.t, m: String(d.m).slice(0, 800)}); renderCons();
});
function downloadArt(a) {
  const names = Object.keys(a.files); let blob, name;
  if (names.length === 1) { blob = new Blob([a.files[names[0]]], {type: "text/plain"}); name = names[0].split("/").pop(); }
  else { blob = A.zip(a.files); name = A.slug(a.title) + ".zip"; }
  const l = document.createElement("a"); l.href = URL.createObjectURL(blob); l.download = name; document.body.appendChild(l); l.click(); l.remove();
}

// ---------- workspace: notes + context ----------
function remMeta(r, s) {
  const w = r.dueStep > s.steps ? "starts in " + (r.dueStep - s.steps) + " action" + (r.dueStep - s.steps === 1 ? "" : "s") + " · " : "";
  return w + (r.mode === "once" ? "shown once" : "always shown") + (r.by === "you" ? " · from you" : "");
}
function renderNotes(s) {
  const p = $("pane-notes"), mk = Object.keys(s.memory);
  p.innerHTML =
    '<div class="card"><h5>' + I("note", 14) + '<span>Saved summary</span><span class="grow"></span><button class="btn ghost sm" data-n="sum">Ask to update</button></h5>' +
    (s.summary ? '<div class="srt body">' + md(s.summary) + "</div>" : '<div class="muted" style="font-size:14px">Nothing saved yet. The agent writes a running summary here so it can pick up after interruptions.</div>') + "</div>" +
    '<div class="card"><h5>' + I("bell", 14) + '<span>Reminders</span><span class="grow"></span><span class="cnt">' + s.reminders.length + "</span></h5>" +
    (s.reminders.length ? s.reminders.map(r => '<div class="rem"><span class="bi">' + I("bell", 15) + '</span><div class="rt"><div></div><div class="rm"></div></div><button class="x" data-n="rr" data-id="' + esc(r.id) + '" title="Remove">' + I("x", 15) + "</button></div>").join("") : '<div class="muted" style="font-size:14px">No reminders. The agent can leave notes for its future self, and you can too.</div>') +
    '<div class="addrow"><input id="remIn" placeholder="Leave a note for the agent..." enterkeyhint="done"><button class="btn sm" data-n="ra">Add</button></div></div>' +
    '<div class="card"><h5>' + I("brain", 14) + '<span>Memory</span><span class="grow"></span><span class="cnt">' + mk.length + "</span></h5>" +
    (mk.length ? mk.map(k => '<div class="kv"><span class="k"></span><span class="v"></span><button class="x" data-n="rm" data-k="' + esc(k) + '" title="Delete">' + I("x", 14) + "</button></div>").join("") : '<div class="muted" style="font-size:14px">Empty. Raw key-value facts the agent stores appear here.</div>') + "</div>";
  const rems = p.querySelectorAll(".rem"); s.reminders.forEach((r, i) => { rems[i].querySelector(".rt > div").textContent = r.text; rems[i].querySelector(".rm").textContent = remMeta(r, s); });
  const kvs = p.querySelectorAll(".kv"); mk.forEach((k, i) => { kvs[i].querySelector(".k").textContent = k; const v = s.memory[k]; kvs[i].querySelector(".v").textContent = typeof v === "string" ? v : JSON.stringify(v); });
  p.onclick = ev => {
    const b = ev.target.closest("[data-n]"); if (!b) return; const a = b.dataset.n;
    if (a === "rr") { s.reminders = s.reminders.filter(r => r.id !== b.dataset.id); saveAll(); renderRight(); }
    else if (a === "rm") { delete s.memory[b.dataset.k]; saveAll(); renderRight(); }
    else if (a === "ra") { const i = $("remIn"), t = i.value.trim(); if (!t) return; s.reminders.push({id: "r" + (++s.remSeq), text: t, mode: "always", dueStep: 0, by: "you"}); saveAll(); renderRight(); }
    else if (a === "sum") { setRight(window.innerWidth > 1100); send("Please save a concise progress summary now using summary_set, then continue."); }
  };
}
const CTXCOL = {rules: "#c6613f", plugins: "#1f7a8c", plan: "#2e8f5f", summary: "#a8710f", reminders: "#8a5cc2", memory: "#5b7fd1", artifacts: "#d1568f", convo: "#8b8a82"};
const CTXNAME = {rules: "Instructions & actions", plugins: "Plugin catalog", plan: "Plan", summary: "Saved summary", reminders: "Reminders", memory: "Memory", artifacts: "Artifact index", convo: "Conversation window"};
function renderContext(s) {
  const p = $("pane-ctx"), c = s.ctx;
  if (!c) { p.innerHTML = emptyState("gauge", "No request yet", "After the first model call this shows exactly what the agent is given each turn and how much of the context budget it uses."); return; }
  const total = Math.max(1, c.total), pct = Math.min(100, Math.round(total / SET.ctxBudget * 100));
  const keys = Object.keys(CTXNAME);
  p.innerHTML = '<div class="card"><h5>Last request</h5><div class="big">~' + total.toLocaleString() + ' <span style="font-size:15px;font-family:var(--sans);color:var(--muted)">tokens</span></div><div class="bigsub">' + pct + "% of the " + SET.ctxBudget.toLocaleString() + "-token budget (estimated at 4 characters per token)</div>" +
    '<div class="meter">' + keys.map(k => '<i style="width:' + (c.parts[k] / total * 100) + "%;background:" + CTXCOL[k] + '"></i>').join("") + "</div></div>" +
    '<div class="card"><h5>Breakdown</h5><div class="legend">' + keys.map(k => '<div class="lg"><span class="sw" style="background:' + CTXCOL[k] + '"></span><span>' + CTXNAME[k] + '</span><span class="n">~' + c.parts[k].toLocaleString() + "</span></div>").join("") + "</div></div>" +
    '<div class="card"><h5>Window</h5><div class="lg"><span>Messages sent</span><span class="n">' + c.msgs + " of " + c.allMsgs + '</span></div><div class="lg"><span>Older messages trimmed</span><span class="n">' + Math.max(0, c.allMsgs - c.msgs) + '</span></div><div class="lg"><span>Model calls this task</span><span class="n">' + s.calls + '</span></div><div class="lg"><span>Actions run</span><span class="n">' + s.steps + "</span></div></div>" +
    '<p class="muted" style="font-size:12.5px;margin:0 4px">Trimmed messages are not lost: the plan, summary, reminders, memory and artifacts above are always re-sent.</p>';
}
function renderRight() {
  const s = cur();
  const {t, d} = planStats(s); $("bd-plan").textContent = t ? d + "/" + t : "";
  const na = Object.keys(s.artifacts).length; $("bd-art").textContent = na || "";
  const nn = s.reminders.length + (s.summary ? 1 : 0); $("bd-notes").textContent = nn || "";
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === UI.tab));
  ["plan", "art", "notes", "ctx"].forEach(k => $("pane-" + k).classList.toggle("hidden", k !== UI.tab));
  if (!UI.right) return;
  if (UI.tab === "plan") renderPlan(s); else if (UI.tab === "art") renderArtifacts(s); else if (UI.tab === "notes") { const a = document.activeElement; if (!(a && a.id === "remIn")) renderNotes(s); } else renderContext(s);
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
      const sc = document.createElement("script"); sc.src = "plugins/" + f + "?v=7"; sc.onload = res;
      sc.onerror = () => { add(cur(), "err", "Failed to load plugin " + f, {tag: "plugin"}); res(); }; document.head.appendChild(sc);
    })));
  } catch (e) { console.warn("plugins", e); }
  renderPlugs();
}

// ---------- Core actions ----------
const STATUSES = ["pending", "active", "done", "failed", "skipped"];
function mkStep(x, id, deep) {
  const o = typeof x === "string" ? {title: x} : (x || {});
  const subsRaw = Array.isArray(o.substeps) ? o.substeps : (Array.isArray(o.subs) ? o.subs : []);
  return {id, title: String(o.title || o.name || "Untitled").slice(0, 200), description: o.description ? String(o.description).slice(0, 600) : "", status: STATUSES.indexOf(o.status) >= 0 ? o.status : "pending", note: "",
    subs: deep ? [] : subsRaw.map((y, j) => mkStep(y, id + "." + (j + 1), true))};
}
function planText(s) { return flat(s).map(x => (x.id.indexOf(".") >= 0 ? "  " : "") + x.id + " [" + x.status + "] " + x.title).join("\n") || "(no plan)"; }
function slugId(s, a) { return A.slug(a.id || a.title || "artifact"); }
const CORE = [
  ["plan_set", "steps:[{title, description?, substeps?:[{title, description?}]}] | strings — create or replace the plan"],
  ["plan_update", "id (\"2\" or \"2.1\"), status (pending|active|done|failed|skipped), note?, title?, description?"],
  ["plan_add", "title, description?, parent? (top-level step id, to add a substep), after? (id to insert after), substeps? — add a step or substep at any time; ids never renumber"],
  ["plan_remove", "id"],
  ["progress_get", "— full plan with statuses, notes and counts"],
  ["summary_get", "— the full saved summary"],
  ["memory_raw", "— ALL memory with complete, untruncated values"],
  ["summary_set", "text, append? — save a progress summary that is re-shown to you every turn"],
  ["remind_set", "text, mode? (\"once\" = next turn only | \"always\"), after_steps? (delay by N actions) — leave a note for your future self"],
  ["remind_clear", "id? (omit to clear all)"],
  ["memory_set", "key, value"], ["memory_get", "key? (omit for all)"], ["memory_delete", "key"],
  ["artifact_create", "id, title, files:{\"path\":\"content\"}, type?, entry?, description? — create or fully replace an artifact"],
  ["artifact_write_file", "id, path, content — add or overwrite one file"],
  ["artifact_patch", "id, path, find, replace — replace the first exact match in a file"],
  ["artifact_read", "id, path? — read a file, or list files if no path"],
  ["artifact_list", ""], ["artifact_delete", "id"],
  ["artifact_open", "id — show it to the user in the Artifacts tab"],
  ["artifact_run", "id, wait_ms? — run it headlessly in a sandbox and return console output and errors"],
  ["fetch", "url, method?, headers?, body?, proxy?"],
  ["fetch_text", "url, max_chars?, proxy? — readable text of a web page"],
  ["js", "code — async browser JavaScript, use return"], ["now", ""], ["wait", "seconds"],
  ["notify", "message — show the user a message without stopping"], ["log", "message"], ["ask_user", "question — pause and wait for the user"],
  ["plugin_help", "plugin? — list plugins, or one plugin's actions and args"]
];
function getArt(s, a) { const id = A.slug(a.id); const x = s.artifacts[id] || s.artifacts[a.id]; if (!x) throw new Error("No artifact \"" + a.id + "\". Existing: " + (Object.keys(s.artifacts).join(", ") || "none")); return x; }
function touchArt(s, art) { art.updated = Date.now(); art.version++; art.type = art.type_fixed ? art.type : A.detect(art); saveAll(); if (isActive(s)) { UI.rendered = ""; ping(); } }
const ACTIONS = {
  async plan_set(a, c) {
    const st = Array.isArray(a.steps) ? a.steps : []; if (!st.length) throw new Error("steps must be a non-empty array");
    c.s.plan = st.slice(0, 40).map((x, i) => mkStep(x, String(i + 1))); saveAll(); ping(); return planText(c.s);
  },
  async plan_update(a, c) {
    const x = findStep(c.s, a.id); if (!x) throw new Error("No step \"" + a.id + "\". Steps: " + flat(c.s).map(y => y.id).join(", "));
    if (a.status) { if (STATUSES.indexOf(a.status) < 0) throw new Error("status must be one of " + STATUSES.join(", ")); x.status = a.status; if (a.status === "active" && x.id.indexOf(".") > 0) { const par = findStep(c.s, x.id.split(".")[0]); if (par && par.status === "pending") par.status = "active"; } }
    if (a.note != null) x.note = String(a.note).slice(0, 400); if (a.title) x.title = String(a.title); if (a.description != null) x.description = String(a.description);
    saveAll(); return planText(c.s);
  },
  async plan_add(a, c) { addStep(c.s, a); saveAll(); ping(); return planText(c.s); },
  async plan_remove(a, c) { if (!removeStep(c.s, a.id)) throw new Error("No step \"" + a.id + "\". Steps: " + flat(c.s).map(y => y.id).join(", ")); saveAll(); return planText(c.s); },
  async progress_get(a, c) {
    const st = planStats(c.s), all = flat(c.s);
    return {done: st.d, total: st.t, percent: st.t ? Math.round(st.d / st.t * 100) : 0, active: all.filter(x => x.status === "active").map(x => x.id + " " + x.title), failed: all.filter(x => x.status === "failed").map(x => x.id + " " + x.title + (x.note ? " (" + x.note + ")" : "")), plan: all.map(x => ({id: x.id, status: x.status, title: x.title, description: x.description || undefined, note: x.note || undefined}))};
  },
  async summary_get(a, c) { return c.s.summary || "(no summary saved yet)"; },
  async memory_raw(a, c) { return c.s.memory; },
  async summary_set(a, c) { const t = String(a.text == null ? "" : a.text).slice(0, 4000); c.s.summary = a.append && c.s.summary ? (c.s.summary + "\n" + t).slice(-4000) : t; c.s.sumStep = c.s.steps; saveAll(); ping(); return "summary saved (" + c.s.summary.length + " chars)"; },
  async remind_set(a, c) {
    if (!a.text) throw new Error("text required");
    const r = {id: "r" + (++c.s.remSeq), text: String(a.text).slice(0, 500), mode: a.mode === "once" ? "once" : "always", dueStep: c.s.steps + Math.max(0, +a.after_steps || 0) + (a.after_steps ? 1 : 0), by: "agent"};
    c.s.reminders.push(r); saveAll(); ping(); return "reminder " + r.id + " saved (" + r.mode + ")";
  },
  async remind_clear(a, c) { const n = c.s.reminders.length; c.s.reminders = a.id ? c.s.reminders.filter(r => r.id !== a.id) : []; saveAll(); return "cleared " + (n - c.s.reminders.length); },
  async memory_set(a, c) { c.s.memory[a.key] = a.value; saveAll(); return "saved"; },
  async memory_get(a, c) { return a.key ? (c.s.memory[a.key] == null ? null : c.s.memory[a.key]) : c.s.memory; },
  async memory_delete(a, c) { delete c.s.memory[a.key]; saveAll(); return "deleted"; },
  async artifact_create(a, c) {
    const s = c.s; let files = a.files; if (!files && a.content != null) { const o = {}; o[a.path || a.name || "index.html"] = a.content; files = o; }
    if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("files must be an object like {\"index.html\":\"<!doctype html>...\"}");
    const clean = {}; Object.keys(files).forEach(k => { clean[A.norm(k)] = typeof files[k] === "string" ? files[k] : JSON.stringify(files[k], null, 2); });
    if (!Object.keys(clean).length) throw new Error("files is empty"); if (A.size(clean) > 700000) throw new Error("artifact too large (limit ~700 KB)");
    const id = slugId(s, a), ex = s.artifacts[id];
    const art = {id, title: String(a.title || (ex && ex.title) || id).slice(0, 120), description: a.description != null ? String(a.description).slice(0, 300) : (ex ? ex.description : ""), files: clean,
      entry: a.entry && clean[A.norm(a.entry)] != null ? A.norm(a.entry) : A.pickEntry(clean), version: ex ? ex.version : 0, created: ex ? ex.created : Date.now(), updated: Date.now()};
    art.type = a.type && ["html", "markdown", "svg", "javascript", "data", "code"].indexOf(a.type) >= 0 ? a.type : A.detect(art); art.type_fixed = !!(a.type && art.type === a.type);
    s.artifacts[id] = art; touchArt(s, art);
    if (!ex) add(s, "artifact", art.title, {aid: id});
    if (isActive(s) && SET.autoOpen && !UI.right && window.innerWidth > 1100) { UI.tab = "art"; UI.art = id; UI.artTab = "preview"; setRight(true); }
    return {id, version: art.version, entry: art.entry, files: Object.keys(clean), hint: "Call artifact_run to test it, or artifact_open to show the user."};
  },
  async artifact_write_file(a, c) {
    const art = getArt(c.s, a); if (!a.path) throw new Error("path required"); art.files[A.norm(a.path)] = String(a.content == null ? "" : a.content);
    if (!art.entry || art.files[art.entry] == null) art.entry = A.pickEntry(art.files); touchArt(c.s, art); return {id: art.id, version: art.version, files: Object.keys(art.files)};
  },
  async artifact_patch(a, c) {
    const art = getArt(c.s, a), p = A.norm(a.path || ""), src = art.files[p]; if (src == null) throw new Error("No file \"" + p + "\". Files: " + Object.keys(art.files).join(", "));
    const i = src.indexOf(String(a.find)); if (i < 0) throw new Error("`find` text not found in " + p + ". Use artifact_read to see the current content.");
    art.files[p] = src.slice(0, i) + String(a.replace == null ? "" : a.replace) + src.slice(i + String(a.find).length); touchArt(c.s, art); return {id: art.id, version: art.version, patched: p};
  },
  async artifact_read(a, c) { const art = getArt(c.s, a); if (!a.path) return {id: art.id, title: art.title, entry: art.entry, files: Object.keys(art.files).map(n => ({path: n, bytes: art.files[n].length}))}; const p = A.norm(a.path); if (art.files[p] == null) throw new Error("No file \"" + p + "\""); return art.files[p]; },
  async artifact_list(a, c) { return Object.keys(c.s.artifacts).map(k => { const x = c.s.artifacts[k]; return {id: x.id, title: x.title, type: x.type, version: x.version, files: Object.keys(x.files)}; }); },
  async artifact_delete(a, c) { const art = getArt(c.s, a); delete c.s.artifacts[art.id]; if (UI.art === art.id) { UI.art = null; } UI.rendered = ""; saveAll(); return "deleted"; },
  async artifact_open(a, c) { const art = getArt(c.s, a); if (isActive(c.s)) openArtifact(art.id); return "opened for the user"; },
  async artifact_run(a, c) {
    const art = getArt(c.s, a); if (!A.runnable(art)) return "This artifact type is not runnable; use artifact_read to inspect it.";
    const logs = await A.run(art, "run" + Date.now(), +a.wait_ms || 2500, md);
    return {errors: logs.filter(l => l.t === "error").length, console: logs.slice(0, 60), note: logs.length ? "" : "No console output. If the page should log or error, check your code."};
  },
  async fetch(a) { return http(a.url, {method: a.method || "GET", headers: a.headers || {}, body: a.body == null ? undefined : (typeof a.body === "string" ? a.body : JSON.stringify(a.body))}, !!a.proxy); },
  async fetch_text(a) {
    let url = a.url; if (a.proxy && SET.proxy) url = SET.proxy.replace("{url}", encodeURIComponent(url));
    const r = await fetch(url); const t = await r.text(); let out = t;
    if (/<html|<body|<!doctype/i.test(t)) { const d = new DOMParser().parseFromString(t, "text/html"); d.querySelectorAll("script,style,noscript,svg,nav,footer").forEach(x => x.remove()); out = (d.body ? d.body.textContent : t); }
    out = out.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
    const n = Math.min(+a.max_chars || 6000, 20000); return {status: r.status, text: out.slice(0, n), truncated: out.length > n};
  },
  async js(a, c) { const AF = Object.getPrototypeOf(async function () {}).constructor; return await new AF("memory", a.code)(c.s.memory); },
  async now() { const d = new Date(); return {iso: d.toISOString(), local: d.toString()}; },
  async wait(a, c) { const n = Math.min(+a.seconds || 1, 300); await sleep(n * 1000, c.r, c.tok); return "waited " + n + "s"; },
  async notify(a, c) { add(c.s, "final", String(a.message), {tag: "OpenAgent"}); return "shown to user"; },
  async log(a, c) { add(c.s, "sys", String(a.message)); return "logged"; },
  async ask_user(a, c) {
    add(c.s, "final", String(a.question), {tag: "OpenAgent asks"}); setStatus(c.s, "waiting for you");
    const ans = await new Promise(res => { c.r.pendingAsk = res; }); c.r.pendingAsk = null; return "User answered: " + ans;
  },
  async plugin_help(a) {
    if (!a.plugin) return Object.keys(PLUGINS).map(id => ({plugin: id, description: PLUGINS[id].description, actions: Object.keys(PLUGINS[id].actions)}));
    const p = PLUGINS[a.plugin]; if (!p) throw new Error("No such plugin \"" + a.plugin + "\". Available: " + Object.keys(PLUGINS).join(", "));
    return Object.keys(p.actions).map(n => ({action: p.id + "." + n, description: p.actions[n].description, args: p.actions[n].args}));
  }
};
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = []; for (let j = 0; j <= n; j++) p[j] = j;
  for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[n];
}
function allNames() { const n = Object.keys(ACTIONS); Object.keys(PLUGINS).forEach(id => Object.keys(PLUGINS[id].actions).forEach(a => n.push(id + "." + a))); return n; }
function suggestNames(name) { name = String(name); return allNames().map(c => ({c, d: Math.min(lev(name, c), c.indexOf(".") >= 0 ? lev(name, c.split(".")[1]) : 99)})).sort((x, y) => x.d - y.d).slice(0, 4).map(x => x.c); }
function lookup(name) {
  if (Object.prototype.hasOwnProperty.call(ACTIONS, name)) return {core: true};
  const parts = String(name).split("."), p = PLUGINS[parts[0]], a = p && p.actions[parts[1]];
  return a ? {p, a, pid: parts[0]} : null;
}
async function dispatch(s, r, tok, name, args) {
  const f = lookup(name);
  if (!f) {
    const parts = String(name).split("."), p = PLUGINS[parts[0]];
    if (p) throw new Error("Plugin \"" + parts[0] + "\" has no action \"" + parts[1] + "\". Its actions: " + Object.keys(p.actions).map(n => parts[0] + "." + n + "(" + Object.keys(p.actions[n].args || {}).join(",") + ")").join(", "));
    throw new Error("Unknown action \"" + name + "\". Closest valid actions: " + suggestNames(name).join(", ") + ". Do not invent action names; call plugin_help to list real ones.");
  }
  if (f.core) return ACTIONS[name](args, {s, r, tok});
  const c = creds(f.pid); const miss = (f.p.auth || []).filter(x => !x.optional && !c[x.key]).map(x => x.key);
  if (miss.length) throw new Error("Plugin " + f.pid + " is not configured (missing: " + miss.join(", ") + "). Use ask_user to tell the user to open Plugins and enter credentials, then continue.");
  s.recent = [name].concat((s.recent || []).filter(x => x !== name)).slice(0, 10);
  return f.a.run(args, {creds: () => c, http, tok, memory: s.memory});
}

// ---------- system prompt ----------
function buildSystem(s) {
  const P = {};
  const ids = Object.keys(PLUGINS);
  const needs = id => (PLUGINS[id].auth || []).some(f => !f.optional && !creds(id)[f.key]);
  let plist = ids.map(id => "- " + id + ": " + PLUGINS[id].description + (needs(id) ? " [NOT CONFIGURED]" : "") + " (" + Object.keys(PLUGINS[id].actions).length + " actions)").join("\n");
  if (plist.length > 5000) plist = ids.map(id => id + (needs(id) ? "*" : "")).join(", ") + "  (* = not configured)";
  const recent = (s.recent || []).map(n => ({n, f: lookup(n)})).filter(x => x.f && !x.f.core).slice(0, 8);
  const recentTxt = recent.length ? recent.map(x => "- " + x.n + "(" + Object.keys(x.f.a.args || {}).join(",") + ")" + (x.f.a.description ? " " + x.f.a.description : "")).join("\n") : "(none used yet)";
  const core = CORE.map(x => "- " + x[0] + (x[1] ? "(" + x[1] + ")" : "()")).join("\n");
  const rules = "You are OpenAgent, an autonomous agent running inside a web page. You work step by step toward the user's goal until it is done. Current time: " + new Date().toString() + `.

# OUTPUT FORMAT
Reply with exactly ONE JSON object and nothing else:
{"thought":"<one short private planning sentence>","actions":[{"action":"<name>","args":{...}}],"done":false}

- "thought" is private scratch space. NEVER put answers, results or summaries in it.
- You may list several actions; they run in order and ALL their outputs come back to you in the next message.
- When the goal is complete reply with "done":true, "actions":[] and the full user-facing answer (markdown allowed) in "final". The final answer must be self-contained and should mention any artifacts you built.
- If "done" is false you MUST include at least one action.

# HOW TO WORK
1. PLAN FIRST. For any request that needs more than one step, your very first reply must call plan_set with clear steps (add substeps and short descriptions when they help). Skip planning only for trivial questions you can answer immediately.
2. Keep the plan honest: plan_update a step to "active" when you start it and "done" (or "failed"/"skipped", with a note) when finished. You can add steps or substeps at ANY time with plan_add, and remove them with plan_remove. Step ids never renumber. The user may also edit the plan.
3. Your context window is limited and sessions can be interrupted and resumed. Save progress with summary_set after milestones, store raw facts with memory_set, and use remind_set to leave instructions for your future self. Below you only see a PREVIEW of the summary and memory: call summary_get, memory_raw or progress_get when you need the full version.
4. Build deliverables as ARTIFACTS: web pages, apps, games, scripts, documents, data. Use MULTIPLE FILES when sensible (index.html + style.css + app.js). When an artifact is opened, ALL its files load together: files referenced from the html are inlined, and css/js files nothing references are loaded automatically too. Use classic scripts that share globals; ES module import/export between files is NOT supported. Pages can link to each other with relative links (about.html). Previews run in a sandbox: no localStorage, avoid external CDNs. Test with artifact_run, fix with artifact_patch / artifact_write_file, then mention the artifact in "final".
5. Files the user attaches: text files are saved as artifacts (the message tells you the id; use artifact_read for the full text). Images appear inline if the model supports vision.
6. Never invent actions, plugins or arguments. Use only names from the CORE list, the recently used plugin actions below, or what plugin_help returns. Never claim something happened unless an action result confirms it, and never fabricate data, URLs or file contents. If an action fails, read the error and correct your call.
7. If a plugin is [NOT CONFIGURED], call ask_user so the user can enter credentials in the Plugins dialog.

# CORE ACTIONS (complete list)
` + core + `

# PLUGINS
Call plugin actions as "pluginId.actionName". Available plugins:
` + plist + `

Recently used plugin actions (exact signatures):
` + recentTxt + `

For ANY other plugin action, first call plugin_help {"plugin":"<id>"} to get exact action names and arguments. Do not guess.

# EXAMPLES
First turn: {"thought":"Outline the work.","actions":[{"action":"plan_set","args":{"steps":[{"title":"Research","description":"Find the data","substeps":["Fetch source","Extract numbers"]},{"title":"Build page"},{"title":"Test and deliver"}]}},{"action":"plan_update","args":{"id":"1","status":"active"}}],"done":false}
Finished: {"thought":"","actions":[],"done":true,"final":"I built the dashboard (see the **Artifacts** tab). It shows ..."}`;
  P.rules = rules.length; P.plugins = plist.length + recentTxt.length;
  const st = planStats(s), all = flat(s), actv = all.filter(x => x.status === "active");
  const planBlock = s.plan.length ? "PROGRESS: " + st.d + "/" + st.t + " steps done (" + Math.round(st.d / st.t * 100) + "%)" + (actv.length ? ". Active: " + actv.map(x => x.id).join(", ") : "") + "  (details: progress_get)\nPLAN:\n" + all.map(x => (x.id.indexOf(".") >= 0 ? "  " : "") + x.id + " [" + x.status + "] " + x.title + (x.description ? " - " + x.description : "") + (x.note ? " (note: " + x.note + ")" : "")).join("\n") : "PROGRESS/PLAN: none yet (call plan_set for multi-step work)";
  const sumBlock = "SAVED SUMMARY" + (s.summary.length > 1500 ? " (preview; full text: summary_get)" : "") + ":\n" + (s.summary ? s.summary.slice(0, 1500) + (s.summary.length > 1500 ? " ..." : "") : "(none yet)");
  const due = s.reminders.filter(r => r.dueStep <= s.steps); s._due = due.map(r => r.id);
  const remBlock = due.length ? "REMINDERS FOR YOU (written earlier by you or the user):\n" + due.map(r => "- (" + r.id + (r.by === "you" ? ", from user" : "") + ") " + r.text).join("\n") : "REMINDERS: none";
  const mk = Object.keys(s.memory);
  const memBlock = mk.length ? "MEMORY (" + mk.length + " keys, values shortened; full values: memory_raw):\n" + mk.slice(0, 30).map(k => "- " + k + ": " + trunc(s.memory[k], 160)).join("\n") : "MEMORY: empty";
  const ak = Object.keys(s.artifacts);
  const artBlock = ak.length ? "ARTIFACTS:\n" + ak.map(k => { const a = s.artifacts[k]; return "- " + a.id + " \"" + a.title + "\" (" + a.type + ", v" + a.version + ", entry " + a.entry + "): " + Object.keys(a.files).map(n => n + " " + A.fmtSize(a.files[n].length)).join(", "); }).join("\n") : "ARTIFACTS: none yet";
  P.plan = planBlock.length; P.summary = sumBlock.length; P.reminders = remBlock.length; P.memory = memBlock.length; P.artifacts = artBlock.length;
  return rules + "\n\n# CURRENT STATE (re-sent every turn)\n" + planBlock + "\n\n" + sumBlock + "\n\n" + remBlock + "\n\n" + memBlock + "\n\n" + artBlock + "\nTask id: " + s.id + "\n" + "\u0000PARTS" + JSON.stringify(P);
}
function extractJSON(text) {
  text = text.replace(/```(?:json)?/gi, "");
  for (let s = text.indexOf("{"); s !== -1; s = text.indexOf("{", s + 1)) {
    let depth = 0, inStr = false, e2 = false;
    for (let i = s; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (e2) e2 = false; else if (c === "\\") e2 = true; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { try { return JSON.parse(text.slice(s, i + 1)); } catch (e) { break; } }
    }
  }
  return null;
}

// ---------- Model call ----------
function toApi(tail, vision) {
  const idx = []; tail.forEach((m, i) => { if (m.images && m.images.length) idx.push(i); });
  const show = idx.slice(-2); let sent = 0;
  const msgs = tail.map((m, i) => {
    if (!m.images || !m.images.length) return {role: m.role, content: m.content};
    if (vision && show.indexOf(i) >= 0) { sent += m.images.length; return {role: m.role, content: [{type: "text", text: m.content}].concat(m.images.map(u => ({type: "image_url", image_url: {url: u}})))}; }
    return {role: m.role, content: m.content + (vision ? "\n[image omitted from context to save space]" : "\n[The user attached image(s), but the current model cannot view images.]")};
  });
  return {msgs, sent};
}
function pruneImages(s) { let n = 0; for (let i = s.messages.length - 1; i >= 0; i--) { const m = s.messages[i]; if (m.images && m.images.length) { if (++n > 2) delete m.images; } } }
async function callModel(s, r, tok) {
  let delay = 2000;
  while (tok === r.token) {
    r.abortCtl = new AbortController(); const ctl = r.abortCtl; const timer = setTimeout(() => ctl.abort(), REQ_TIMEOUT);
    try {
      let sys = buildSystem(s); const pi = sys.indexOf("\u0000PARTS"); const P = JSON.parse(sys.slice(pi + 6)); sys = sys.slice(0, pi);
      const msgs = [{role: "system", content: sys}];
      if (s.goal) msgs.push({role: "user", content: "ORIGINAL GOAL: " + s.goal});
      let tail = s.messages.slice(-SET.maxCtx); while (tail.length && tail[0].role !== "user") tail = tail.slice(1);
      const api = toApi(tail, SET.vision); msgs.push(...api.msgs);
      const convo = JSON.stringify(msgs.slice(1).map(m => typeof m.content === "string" ? m.content : m.content[0].text)).length + api.sent * 4000;
      const parts = {}; Object.keys(P).forEach(k => { parts[k] = tok4(P[k]); }); parts.convo = tok4(convo);
      s.ctx = {parts, total: Object.keys(parts).reduce((n, k) => n + parts[k], 0), msgs: tail.length, allMsgs: s.messages.length};
      const res = await fetch(CFG.baseUrl.replace(/\/$/, "") + "/chat/completions", {
        method: "POST", signal: ctl.signal,
        headers: {"Content-Type": "application/json", "Authorization": "Bearer " + CFG.apiKey},
        body: JSON.stringify({model: SET.model, messages: msgs})
      });
      if (res.status === 401 || res.status === 403) { const err = new Error("Auth failed (" + res.status + "). The API key or Worker origin may be wrong."); err.fatal = true; throw err; }
      if (!res.ok) { const bt = await res.text(); if (res.status === 400 && /image_input_unsupported/.test(bt) && api.sent) { SET.vision = false; saveSet(); add(s, "sys", "This model can't read images, so I'll continue without them."); continue; } throw new Error("HTTP " + res.status + " " + bt.slice(0, 160)); }
      const j = await res.json(); const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!c) throw new Error("Empty response");
      s.calls++; s.tokens += (j.usage && j.usage.total_tokens) || s.ctx.total + tok4(c.length);
      const gone = s._due || []; s.reminders = s.reminders.filter(x => !(x.mode === "once" && gone.indexOf(x.id) >= 0));
      if (isActive(s)) renderRight();
      return c;
    } catch (e) {
      if (tok !== r.token) return null; if (e.fatal) throw e;
      const hint = /load failed|failed to fetch|networkerror/i.test(e.message) ? " (network or CORS: check baseUrl, your proxy and ALLOWED_ORIGIN)" : "";
      add(s, "sys", "Interrupted: " + (e.name === "AbortError" ? "timeout" : e.message) + hint + ". Retrying in " + Math.round(delay / 1000) + "s");
      setStatus(s, "reconnecting"); await sleep(delay, r, tok); delay = Math.min(delay * 1.7, 60000);
    } finally { clearTimeout(timer); }
  }
  return null;
}
async function runActions(s, r, tok, list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (tok !== r.token) break;
    const a = list[i] || {}, name = a.action, args = (a.args && typeof a.args === "object") ? a.args : {};
    let res, fail = false;
    try { res = await dispatch(s, r, tok, name, args); }
    catch (e) {
      fail = true; res = {error: String(e.message || e)};
      const f = lookup(name); if (f && !f.core) res.usage = {action: name, args: f.a.args || {}};
      else if (f && f.core) { const d = CORE.filter(x => x[0] === name)[0]; if (d) res.usage = name + "(" + d[1] + ")"; }
    }
    const t = trunc(res === undefined ? "ok" : res);
    s.steps++;
    const shown = name === "artifact_create" || name === "artifact_write_file" ? trunc({id: args.id, title: args.title, path: args.path, files: args.files ? Object.keys(args.files) : undefined}, 120) : trunc(args, 120);
    add(s, "action", String(name) + "  " + shown, {fail, detail: t.slice(0, 2500)});
    out.push({index: i, action: name, ok: !fail, output: t});
  }
  return out;
}

// ---------- Loop ----------
async function loop(s) {
  const r = rt(s);
  if (r.looping) { r.token++; await new Promise(x => setTimeout(x, 300)); }
  const tok = ++r.token; r.looping = true; s.running = true; saveAll(); setStatus(s, "running"); syncAwake();
  try {
    let n = 0, bad = 0;
    while (tok === r.token && s.running) {
      if (SET.maxSteps > 0 && n++ >= SET.maxSteps) { add(s, "sys", "Reached the max steps limit (" + SET.maxSteps + "). Press Resume to continue."); s.running = false; break; }
      setStatus(s, "thinking");
      const text = await callModel(s, r, tok); if (text == null) break;
      s.messages.push({role: "assistant", content: text}); saveAll();
      const obj = extractJSON(text);
      if (!obj) {
        bad++;
        if (bad >= 2 && text.indexOf("{") < 0) { add(s, "final", text.trim(), {tag: "done"}); s.running = false; break; }
        add(s, "sys", "The model's reply wasn't valid JSON; asking it to fix.");
        s.messages.push({role: "user", content: "Your reply was not valid JSON. Reply with exactly one JSON object in the required format."}); continue;
      }
      bad = 0;
      const actions = Array.isArray(obj.actions) ? obj.actions : [];
      const finalText = (obj.final != null && String(obj.final).trim()) ? String(obj.final) : (obj.thought ? String(obj.thought) : "Done.");
      if (obj.done && !actions.length) { add(s, "final", finalText, {tag: "done"}); s.running = false; break; }
      if (obj.thought && String(obj.thought).trim() && !obj.done) add(s, "thought", String(obj.thought));
      if (!actions.length) { s.messages.push({role: "user", content: "No actions given and done is false. Provide actions, or set done:true with the answer in final."}); continue; }
      setStatus(s, "acting");
      const results = await runActions(s, r, tok, actions); if (tok !== r.token) break;
      const notes = [];
      if (!s.plan.length && !s.nudgedPlan && s.steps > 1) { s.nudgedPlan = true; notes.push("You have no plan yet. For multi-step work call plan_set now."); }
      if (s.ctx && s.ctx.total > SET.ctxBudget * 0.6 && s.steps - s.sumStep >= 6) notes.push("Context is getting large. Call summary_set now to save your progress.");
      s.messages.push({role: "user", content: "ACTION RESULTS:\n" + JSON.stringify(results) + (notes.length ? "\n\nSYSTEM NOTES:\n- " + notes.join("\n- ") : "")}); saveAll();
      if (obj.done) { add(s, "final", finalText, {tag: "done"}); s.running = false; break; }
      await sleep(SET.stepDelay, r, tok);
    }
  } catch (e) { add(s, "err", "Stopped: " + e.message, {tag: "Error"}); s.running = false; }
  if (tok === r.token) { r.looping = false; saveAll(); setStatus(s, s.running ? "running" : "idle"); syncAwake(); }
}
let wakeLock = null;
async function syncAwake() {
  const any = DB.order.some(id => DB.items[id].running);
  if (any && !wakeLock) { try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {} }
  else if (!any && wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
}
function kick() { DB.order.forEach(id => { const s = DB.items[id], r = rt(s); if (s.running && !r.looping && !r.pendingAsk) loop(s); }); }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { wakeLock = null; syncAwake(); kick(); } });
window.addEventListener("online", kick);
setInterval(kick, 15000);

// ---------- UI actions ----------
const MAX_TEXT = 300000;
function readImage(f) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const sc = (max, q) => { const r = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * r)); c.height = Math.max(1, Math.round(im.height * r)); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", q); };
      const out = {data: sc(1280, 0.82), thumb: sc(96, 0.7)}; URL.revokeObjectURL(url); res(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bad image")); }; im.src = url;
  });
}
async function addFiles(list) {
  for (const f of Array.from(list)) {
    if (UI.att.length >= 8) { toast("Up to 8 attachments per message", "warn"); break; }
    try {
      if (/^image\//.test(f.type)) { const im = await readImage(f); UI.att.push({kind: "image", name: f.name || "image.jpg", size: f.size, data: im.data, thumb: im.thumb}); }
      else {
        if (f.size > MAX_TEXT) { toast(f.name + " is too large (text files up to 300 KB)", "err"); continue; }
        const u8 = new Uint8Array(await f.arrayBuffer());
        if (u8.slice(0, 2000).indexOf(0) >= 0) { toast(f.name + ": only images and text files are supported", "err"); continue; }
        UI.att.push({kind: "text", name: f.name, size: f.size, text: new TextDecoder("utf-8").decode(u8)});
      }
    } catch (e) { toast("Couldn't read " + (f.name || "file"), "err"); }
  }
  renderTray(); updateSend();
}
function renderTray() {
  const t = $("tray"); t.innerHTML = ""; t.classList.toggle("hidden", !UI.att.length);
  UI.att.forEach((a, i) => {
    const c = el("div", "achip", (a.kind === "image" ? '<img alt="">' : '<span class="fi">' + I("file", 16) + "</span>") + '<span class="an"></span><span class="as"></span><button class="ax" title="Remove">' + I("x", 13) + "</button>");
    if (a.kind === "image") c.querySelector("img").src = a.thumb;
    c.querySelector(".an").textContent = a.name; c.querySelector(".as").textContent = A.fmtSize(a.size || 0);
    c.querySelector(".ax").onclick = () => { UI.att.splice(i, 1); renderTray(); updateSend(); };
    t.appendChild(c);
  });
}
function uploadArtifact(s, a) {
  let id = A.slug(a.name), n = 1; while (s.artifacts[id] && !s.artifacts[id].uploaded) id = A.slug(a.name) + "-" + (++n);
  const path = A.norm(a.name) || "file.txt", files = {}; files[path] = a.text;
  const art = {id, title: a.name, description: "Uploaded by the user", files, entry: path, version: 1, created: Date.now(), updated: Date.now(), uploaded: true};
  art.type = A.detect(art); s.artifacts[id] = art; ping(); return id;
}
function send(text) {
  const inp = $("input"), s = cur(), r = rt(s); const typed = (text || inp.value).trim(), att = UI.att.slice();
  if (!typed && !att.length) return;
  if (inp.value.trim() === typed) { inp.value = ""; inp.style.height = "auto"; }
  UI.att = []; renderTray();
  let content = typed || "(see attached files)"; const images = [], meta = [];
  att.forEach(a => {
    if (a.kind === "image") { images.push(a.data); meta.push({name: a.name, kind: "image", thumb: a.thumb}); content += "\n[Attached image: " + a.name + "]"; }
    else {
      const id = uploadArtifact(s, a); meta.push({name: a.name, kind: "text"});
      content += "\n\n[Attached file: " + a.name + " (" + a.text.length + " chars), saved as artifact \"" + id + "\"]\n```\n" + a.text.slice(0, 12000) + (a.text.length > 12000 ? "\n... [truncated; use artifact_read to get the rest]" : "") + "\n```";
    }
  });
  if (!s.goal) { s.goal = typed || (att[0] && att[0].name) || "Task"; s.title = String(s.goal).slice(0, 40); }
  add(s, "user", typed, {files: meta});
  if (r.pendingAsk) { r.pendingAsk(content); return; }
  s.messages.push({role: "user", content: r.looping ? "USER INTERJECTION: " + content : content, images: images.length ? images : undefined});
  pruneImages(s); saveAll();
  if (!r.looping) loop(s);
}
function stop(s) {
  const r = rt(s); r.token++; r.looping = false; s.running = false; if (r.abortCtl) r.abortCtl.abort(); if (r.pendingAsk) r.pendingAsk("(stopped)");
  saveAll(); add(s, "sys", "Stopped."); setStatus(s, "idle"); syncAwake();
}
function resume(s) { s.messages.push({role: "user", content: "Continue working on the goal."}); loop(s); }
function exportLog() {
  const s = cur(), blob = new Blob([JSON.stringify(s, null, 2)], {type: "application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "openagent-" + s.id + ".json"; document.body.appendChild(a); a.click(); a.remove();
}

// ---------- modals ----------
function modal(title, body, onSave) {
  const o = el("div", "overlay");
  o.innerHTML = '<div class="modal" role="dialog"><h3></h3><div class="mb"></div><div class="mf"><button class="btn ghost" data-c>Cancel</button><button class="btn" data-s>Save</button></div></div>';
  o.querySelector("h3").textContent = title; o.querySelector(".mb").innerHTML = body;
  const close = () => { o.remove(); document.removeEventListener("keydown", kd); };
  const kd = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", kd);
  o.addEventListener("click", e => { if (e.target === o) close(); });
  o.addEventListener("click", e => { const b = e.target.closest(".segc button"); if (b) { b.parentNode.querySelectorAll("button").forEach(x => x.classList.remove("on")); b.classList.add("on"); } });
  o.querySelector("[data-c]").onclick = close;
  o.querySelector("[data-s]").onclick = () => { onSave(o); close(); };
  document.body.appendChild(o);
}
function openSettings() {
  const seg = (name, vals, curv) => '<div class="segc" data-seg="' + name + '">' + vals.map(v => '<button type="button" data-v="' + v + '" class="' + (v === curv ? "on" : "") + '">' + v[0].toUpperCase() + v.slice(1) + "</button>").join("") + "</div>";
  const sw = (name, label, desc, on) => '<label class="swrow"><span><b>' + label + "</b><small>" + desc + '</small></span><input type="checkbox" name="' + name + '"' + (on ? " checked" : "") + '><i class="swi"></i></label>';
  modal("Settings",
    '<div class="sgrp">Model</div><label>Model ID</label><input name="model" value="' + esc(SET.model) + '" autocapitalize="off" autocorrect="off">' +
    sw("vision", "Send images to the model", "Turns itself off if the model rejects images.", SET.vision) +
    '<div class="sgrp">Agent</div><div class="two"><div><label>Max steps per run</label><input name="maxSteps" type="number" inputmode="numeric" min="0" value="' + SET.maxSteps + '"></div><div><label>Step delay (ms)</label><input name="stepDelay" type="number" inputmode="numeric" min="0" value="' + SET.stepDelay + '"></div>' +
    '<div><label>Messages per request</label><input name="maxCtx" type="number" inputmode="numeric" min="6" value="' + SET.maxCtx + '"></div><div><label>Context budget (tokens)</label><input name="ctxBudget" type="number" inputmode="numeric" min="2000" value="' + SET.ctxBudget + '"></div></div>' +
    sw("autoOpen", "Open Workspace for new artifacts", "Slides the panel open when the agent builds something (wide screens).", SET.autoOpen) +
    '<div class="sgrp">Network</div><label>CORS proxy for plugins (use {url})</label><input name="proxy" value="' + esc(SET.proxy) + '" placeholder="https://my-worker.example.com/?u={url}" autocapitalize="off" autocorrect="off">' +
    '<div class="sgrp">Appearance</div>' + seg("theme", ["light", "dark", "auto"], SET.theme),
    o => {
      const g = n => o.querySelector("[name=" + n + "]").value, ck = n => o.querySelector("[name=" + n + "]").checked;
      SET = {model: g("model") || CFG.model, maxSteps: +g("maxSteps") || 0, stepDelay: +g("stepDelay") || 0, maxCtx: Math.max(6, +g("maxCtx") || 40), ctxBudget: Math.max(2000, +g("ctxBudget") || 32000), proxy: g("proxy"),
        theme: o.querySelector("[data-seg=theme] .on").dataset.v, vision: ck("vision"), autoOpen: ck("autoOpen")};
      saveSet(); applyTheme(); $("modelname").textContent = SET.model; renderRight(); toast("Settings saved");
    });
}
function openPlugins() {
  const all = allCreds();
  const body = Object.keys(PLUGINS).map(id => {
    const p = PLUGINS[id];
    return "<details><summary><b>" + esc(id) + '</b><span class="muted" style="font-size:13px"> ' + esc(p.description) + "</span></summary>" +
      ((p.auth || []).map(f => "<label>" + esc(f.label || f.key) + (f.optional ? " (optional)" : "") + '</label><input type="password" autocomplete="off" autocapitalize="off" data-p="' + esc(id) + '" data-k="' + esc(f.key) + '" value="' + esc((all[id] || {})[f.key]) + '">').join("") || '<p class="muted">No setup needed.</p>') + "</details>";
  }).join("");
  modal("Plugins", '<p class="muted">Credentials are stored only in this browser and shared by all tasks.</p>' + body, o => {
    const out = {}; o.querySelectorAll("input[data-p]").forEach(i => { if (i.value) { (out[i.dataset.p] = out[i.dataset.p] || {})[i.dataset.k] = i.value.trim(); } });
    localStorage.setItem(LS_CRED, JSON.stringify(out)); renderPlugs();
  });
}
function applyTheme() {
  let t = SET.theme; if (t === "auto") t = (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#262624" : "#faf9f5";
  const tb = $("btnTheme"); if (tb) tb.innerHTML = I(t === "dark" ? "sun" : "moon", 19);
}

// ---------- init ----------
async function init() {
  OAIcon.hydrate(document);
  applyTheme();
  const h = new Date().getHours();
  $("greet").textContent = h < 5 ? "Burning the midnight oil?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  $("modelname").textContent = SET.model; $("modelchip").onclick = openSettings;
  setLeft(window.innerWidth > 820);
  $("btnLeft").onclick = () => setLeft(true); $("btnLeftClose").onclick = () => setLeft(false); $("scrimL").onclick = () => setLeft(false);
  $("btnRight").onclick = () => setRight(!UI.right); $("btnRightClose").onclick = () => setRight(false); $("scrimR").onclick = () => setRight(false);
  $("btnWide").onclick = () => { document.body.style.removeProperty("--rw"); document.body.classList.toggle("wide"); };
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { UI.tab = b.dataset.tab; renderRight(); });
  $("btnSend").onclick = () => { if (cur().running && !$("input").value.trim() && !UI.att.length) stop(cur()); else send(); };
  $("btnResume").onclick = () => resume(cur()); $("btnReset").onclick = newSession;
  $("btnExport").onclick = exportLog; $("btnSettings").onclick = openSettings; $("btnPlugins").onclick = openPlugins;
  const inp = $("input");
  inp.addEventListener("input", () => { inp.style.height = "auto"; inp.style.height = Math.min(inp.scrollHeight, 200) + "px"; updateSend(); });
  inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  const sg = ["Build a small, polished web app (for example a pomodoro timer) as a multi-file artifact I can run in the preview.", "Summarize the top 5 Hacker News stories and save the summary as a markdown artifact.", "Get the current weather for Chicago and present it as a small HTML artifact.", null];
  document.querySelectorAll(".sg").forEach((b, i) => b.onclick = () => { if (sg[i]) send(sg[i]); else $("file").click(); });
  // attachments
  $("btnAttach").onclick = () => $("file").click();
  $("file").onchange = e => { addFiles(e.target.files); e.target.value = ""; };
  inp.addEventListener("paste", e => { const fs = Array.from((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); addFiles(fs); } });
  const cp = $("composer");
  ["dragenter", "dragover"].forEach(n => cp.addEventListener(n, e => { e.preventDefault(); cp.classList.add("drag"); }));
  ["dragleave", "drop"].forEach(n => cp.addEventListener(n, e => { e.preventDefault(); cp.classList.remove("drag"); }));
  cp.addEventListener("drop", e => { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
  // misc UX
  $("strip").onclick = () => { UI.tab = "plan"; setRight(true); };
  $("ttl").onclick = () => { const s = cur(), n = prompt("Rename task", s.title); if (n && n.trim()) { s.title = n.trim().slice(0, 60); saveAll(); paint(); renderSessions(); } };
  $("btnTheme").onclick = () => { const dark = document.documentElement.getAttribute("data-theme") === "dark"; SET.theme = dark ? "light" : "dark"; saveSet(); applyTheme(); };
  const sc = $("scroll");
  sc.addEventListener("scroll", () => { const near = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140; stick = near; $("toBottom").classList.toggle("hidden", near); });
  $("toBottom").onclick = () => { stick = true; sc.scrollTop = sc.scrollHeight; };
  document.addEventListener("keydown", e => {
    const m = e.metaKey || e.ctrlKey;
    if (m && e.key.toLowerCase() === "k") { e.preventDefault(); newSession(); }
    else if (m && e.key === ".") { e.preventDefault(); setRight(!UI.right); }
    else if (e.key === "Escape") { const f = document.querySelector(".fsov"); if (f) f.remove(); }
  });
  (() => {
    const h = $("rsz"); let drag = false;
    h.addEventListener("pointerdown", e => { if (window.innerWidth <= 1100) return; drag = true; h.setPointerCapture(e.pointerId); document.body.classList.add("resizing"); });
    h.addEventListener("pointermove", e => { if (!drag) return; const w = Math.min(Math.max(window.innerWidth - e.clientX, 320), Math.round(window.innerWidth * 0.7)); document.body.style.setProperty("--rw", w + "px"); });
    const end = () => { drag = false; document.body.classList.remove("resizing"); };
    h.addEventListener("pointerup", end); h.addEventListener("pointercancel", end);
  })();
  cur().ui.forEach(renderCard);
  DB.order.forEach(id => { rt(DB.items[id]).status = DB.items[id].running ? "running" : "idle"; });
  paint(); renderSessions(); renderRight();
  await loadPlugins();
  DB.order.forEach(id => { const s = DB.items[id]; if (s.running) { add(s, "sys", "Resuming after reload..."); loop(s); } });
}
init();
})();
