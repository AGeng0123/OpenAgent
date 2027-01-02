// Model picker (category, family, model), your own API keys, and sharing a key to support OpenAgent.
window.OAModels = function (X) {
  "use strict";
  const {SET, CFG, el, esc, toast, modal} = X;
  const LS_KEYS = "openagent.keys", LS_OWNER = "openagent.owner";
  const PRESETS = {openrouter: ["OpenRouter", "https://openrouter.ai/api/v1"], unorouter: ["UnoRouter", "https://api.unorouter.com/v1"], openai: ["OpenAI", "https://api.openai.com/v1"], groq: ["Groq", "https://api.groq.com/openai/v1"], gemini: ["Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai"], mistral: ["Mistral", "https://api.mistral.ai/v1"], deepseek: ["DeepSeek", "https://api.deepseek.com/v1"], custom: ["Other (OpenAI-compatible)", ""]};
  const BUILTIN = [["auto/coding:free", "Best for code"], ["auto/reasoning:free", "Slower, thinks more"], ["auto/free", "General"], ["nemotron-3.5-lightning-free", ""], ["glyph-cluster", ""], ["beam-contributor", ""], ["flint-v1.1", ""]];
  const AUTO = "unorouter/auto";
  const FAMILIES = [["Claude", /claude|anthropic/i], ["GPT", /gpt|openai\/|\/o\d/i], ["Gemini", /gemini|gemma/i], ["Qwen", /qwen/i], ["Llama", /llama/i], ["DeepSeek", /deepseek/i], ["GLM", /glm|z-ai/i], ["Kimi", /kimi|moonshot/i], ["Mistral", /mistral|mixtral|codestral|devstral/i], ["Grok", /grok/i], ["Nemotron", /nemotron/i], ["Auto", /(^|\/)auto\b/i]];
  const family = id => (FAMILIES.find(f => f[1].test(id)) || ["Other"])[0];
  const api = base => String(base).replace(/\/$/, "");

  const read = () => { try { return JSON.parse(localStorage.getItem(LS_KEYS)) || []; } catch (e) { return []; } };
  const write = k => localStorage.setItem(LS_KEYS, JSON.stringify(k));
  // carry over the single key from the old Provider settings
  if (SET.byokKey && SET.byokBaseUrl && !read().length) {
    write([{id: "k1", provider: "custom", label: "My key", base: SET.byokBaseUrl, key: SET.byokKey}]);
    if (SET.byok && !SET.model.startsWith("key:")) SET.model = "key:k1/" + SET.model;
    SET.byok = false; SET.byokKey = ""; X.saveSet();
  }
  function owner(create) {
    let t = localStorage.getItem(LS_OWNER) || "";
    if (!t && create) { t = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join(""); localStorage.setItem(LS_OWNER, t); }
    return t;
  }
  const ownerHeader = () => (owner() ? {"X-OA-Owner": owner()} : {});

  // where a model id is sent, and with which key
  function route(id) {
    const m = /^key:([^/]+)\/(.+)$/.exec(id);
    if (!m) return {model: id, own: false, url: api(CFG.baseUrl) + "/chat/completions", key: CFG.apiKey, headers: ownerHeader()};
    const k = read().find(x => x.id === m[1]);
    if (!k) { const e = new Error("The key for this model was removed. Pick another model."); e.fatal = true; throw e; }
    return {model: m[2], own: true, url: api(k.base) + "/chat/completions", key: k.key, headers: {}};
  }

  // ---------- catalog ----------
  let cat = {models: ["unorouter/gpt-oss-120b:free", "unorouter/qwen-sea-lion-v5-27b:free"].map(id => ({id, provider: "unorouter", free: true})), keys: {unorouter: 1}, paid: {}, sharing: false}, loaded = 0;
  const mine = {};
  async function load() {
    if (Date.now() - loaded < 600000) return false;
    try {
      const r = await fetch(api(CFG.baseUrl) + "/catalog", {signal: AbortSignal.timeout(8000)});
      const j = r.ok ? await r.json() : null;
      if (!j || !j.models || !j.models.length) return false;
      cat = j; loaded = Date.now(); return true;
    } catch (e) { return false; }
  }
  async function loadMine(force) {
    let changed = false;
    await Promise.all(read().map(async k => {
      if (mine[k.id] && !force) return;
      try {
        const r = await fetch(api(k.base) + "/models", {headers: {Authorization: "Bearer " + k.key}, signal: AbortSignal.timeout(8000)});
        if (!r.ok) return;
        const j = await r.json(); mine[k.id] = (j.data || j).filter(m => m && m.id).map(m => ({id: m.id, pricing: m.pricing})); changed = true;
      } catch (e) {}
    }));
    return changed;
  }
  const money = v => "$" + (+v.toFixed(3));
  const price = m => (m.in == null || m.out == null ? "Paid, price not listed" : money(m.in) + " in · " + money(m.out) + " out per 1M");
  function limit(m) {
    const n = (cat.keys || {})[m.provider] || 0, x = n > 1 ? " × " + n + " keys" : "";
    if (!n) return "Needs a key";
    return (m.provider === "openrouter" ? "20/min, 50/day" : "about 1 request/min") + x;
  }
  function rows() {
    const keys = read(), out = [];
    keys.forEach(k => {
      const list = mine[k.id] || [];
      list.forEach(m => {
        const p = m.pricing, free = /:free$/.test(m.id);
        out.push({id: "key:" + k.id + "/" + m.id, name: m.id, tab: "mine", via: k.label, note: free ? "Your key · free, provider limits" : p && p.prompt >= 0 ? "Your key · " + price({in: p.prompt * 1e6, out: p.completion * 1e6}) : "Your key · provider pricing"});
      });
    });
    BUILTIN.forEach(b => out.push({id: b[0], name: b[0], tab: "unlimited", note: "Built in · no published limit" + (b[1] ? " · " + b[1] : "")}));
    out.push({id: AUTO, name: "auto-rotate free", tab: "limited", note: "Switches model when one is busy"});
    cat.models.forEach(m => {
      const name = m.id.slice(m.provider.length + 1), label = PRESETS[m.provider][0], own = keys.find(k => k.provider === m.provider);
      const usable = own || (m.free ? (cat.keys || {})[m.provider] : (cat.paid || {})[m.provider]);
      out.push({id: own ? "key:" + own.id + "/" + name : m.id, name, provider: m.provider, free: m.free, tab: m.free ? "limited" : "paid", need: usable ? null : m.provider,
        note: label + " · " + (m.free ? (own ? "your key" : limit(m)) : price(m) + (own ? " · your key" : usable ? " · supporter key, capped" : " · needs a key"))});
    });
    if (SET.model && !out.some(r => r.id === SET.model)) out.push({id: SET.model, name: SET.model.replace(/^key:[^/]+\//, ""), tab: "mine", note: "Current"});
    return out;
  }
  function suggested(all) {
    const pick = ["auto/coding:free", "auto/reasoning:free", AUTO];
    const strong = all.filter(r => r.tab === "limited" && !r.need && /coder|gpt-oss-120b|glm|deepseek|kimi|qwen3/i.test(r.name)).slice(0, 5);
    const current = all.filter(r => r.id === SET.model && pick.indexOf(r.id) < 0);
    return [...new Set(current.concat(pick.map(id => all.find(r => r.id === id)).filter(Boolean), strong))];
  }

  // ---------- picker ----------
  const TABS = [["suggested", "Suggested"], ["mine", "Your models"], ["unlimited", "Free unlimited"], ["limited", "Limited"], ["paid", "Paid"]];
  function open() {
    if (document.querySelector(".picker")) return;
    const o = el("div", "overlay", '<div class="modal picker" role="dialog" aria-label="Choose a model"><div class="pkh"><input placeholder="Search models" aria-label="Search models"><button class="ib" data-x aria-label="Close">' + X.I("x", 18) + '</button></div><div class="pk3"><div class="pkc" data-c="tab"></div><div class="pkc" data-c="fam"></div><div class="pkc" data-c="list"></div></div><div class="mf"><button class="btn ghost" data-add>Add your key</button><button class="btn" data-share>Support OpenAgent</button></div></div>');
    const q = o.querySelector("input"), col = c => o.querySelector('[data-c="' + c + '"]');
    let tab = "suggested", fam = "All";
    const close = () => { o.remove(); document.removeEventListener("keydown", esckey); }, esckey = e => { if (e.key === "Escape") close(); };
    const button = (box, on, title, note, go) => { const b = el("button", on ? "on" : "", "<span></span>" + (note ? "<small></small>" : "")); b.querySelector("span").textContent = title; if (note) b.querySelector("small").textContent = note; b.onclick = go; box.appendChild(b); };
    const paint = () => {
      const all = rows(), text = q.value.trim().toLowerCase();
      const inTab = text ? all.filter(r => (r.name + " " + r.note).toLowerCase().includes(text)) : tab === "suggested" ? suggested(all) : all.filter(r => r.tab === tab);
      const fams = ["All"].concat([...new Set(inTab.map(r => family(r.name)))].sort());
      if (fams.indexOf(fam) < 0) fam = "All";
      const T = col("tab"), F = col("fam"), L = col("list"); T.innerHTML = F.innerHTML = L.innerHTML = "";
      TABS.forEach(t => button(T, !text && t[0] === tab, t[1], "", () => { tab = t[0]; fam = "All"; q.value = ""; paint(); L.scrollTop = 0; }));
      fams.forEach(f => button(F, f === fam, f, "", () => { fam = f; paint(); L.scrollTop = 0; }));
      const show = inTab.filter(r => fam === "All" || family(r.name) === fam).slice(0, 200);
      show.forEach(r => button(L, r.id === SET.model, r.name, r.via ? r.via + " · " + r.note : r.note, () => {
        if (r.need) { close(); addKey(r.need); return; }
        SET.model = r.id; X.saveSet(); X.paintModel(); close();
      }));
      if (!show.length) L.innerHTML = '<p class="muted sm">' + (tab === "mine" ? "Add a key to see your models here." : "No models here yet.") + "</p>";
    };
    q.oninput = paint;
    o.addEventListener("click", e => { if (e.target === o) close(); });
    o.querySelector("[data-x]").onclick = close;
    o.querySelector("[data-add]").onclick = () => { close(); addKey(); };
    o.querySelector("[data-share]").onclick = () => { close(); shareKey(); };
    document.addEventListener("keydown", esckey); document.body.appendChild(o); paint();
    Promise.all([load(), loadMine()]).then(c => { if (o.isConnected && (c[0] || c[1])) paint(); });
  }

  // ---------- keys ----------
  const options = (ids, on) => ids.map(p => '<option value="' + p + '"' + (p === on ? " selected" : "") + ">" + esc(PRESETS[p][0]) + "</option>").join("");
  const val = (o, n) => o.querySelector('[name="' + n + '"]').value.trim();
  function addKey(provider, done) {
    modal("Add your API key", '<label>Provider</label><select name="provider">' + options(Object.keys(PRESETS), provider || "openrouter") + '</select><label>API key</label><input name="key" type="password" autocomplete="off"><label>Name (optional)</label><input name="label"><label>Base URL (only for "Other")</label><input name="base" placeholder="https://example.com/v1" autocapitalize="off"><p class="muted">Kept only in this browser and sent only to that provider. Some providers block requests from browsers.</p>', o => {
      const p = val(o, "provider"), base = p === "custom" ? val(o, "base") : PRESETS[p][1], key = val(o, "key");
      if (!key || !/^https:\/\//.test(base)) { toast("Enter a key and an https base URL", "warn"); return; }
      const k = {id: "k" + Date.now().toString(36), provider: p, label: val(o, "label") || PRESETS[p][0], base, key};
      write(read().concat(k));
      loadMine().then(() => { toast(mine[k.id] ? "Key added, " + mine[k.id].length + " models" : "Key saved, but its model list could not be loaded", mine[k.id] ? "" : "warn"); if (done) done(); else open(); });
    }, {label: "Add key"});
  }
  async function server(path, opts) {
    const r = await fetch(api(CFG.baseUrl) + path, Object.assign({}, opts, {headers: {"Content-Type": "application/json", "X-OA-Owner": owner(true)}}));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    return j;
  }
  const check = (n, title, desc, on) => '<label class="swrow prow"><span><b>' + title + "</b><small>" + desc + '</small></span><input type="checkbox" name="' + n + '"' + (on ? " checked" : "") + '><i class="swi"></i></label>';
  const num = (n, title, v, max) => "<label>" + title + '</label><input name="' + n + '" type="number" inputmode="numeric" min="0" max="' + max + '" value="' + v + '">';
  function shareKey(done) {
    modal("Support OpenAgent", "<p>Share an OpenRouter or UnoRouter key so others can use models through it. It is stored encrypted on OpenAgent's server and is never shown again.</p><p class=\"muted\">Check your provider's terms first. OpenRouter's terms forbid transferring your access to others, and your account could be closed. Use a separate key with a spending limit.</p>" +
      '<label>Provider</label><select name="provider">' + options(["openrouter", "unorouter"]) + '</select><label>API key</label><input name="key" type="password" autocomplete="off">' +
      check("freeOnly", "Free models only", "Turn off to let others spend your credit (at most 200 requests a day).", true) +
      check("mineFirst", "Prioritise me", "Others leave your key alone for 10 minutes after you use it.", true) +
      check("filter", "Filter harmful content", "Screens others' requests with Llama Guard. Best effort, not a guarantee.", true) +
      num("daily", "Requests per day for others (0 = no limit)", 50, 10000) + num("rpm", "Requests per minute for others (0 = no limit)", 5, 60) +
      '<div class="two"><div>' + num("from", "Share from hour", "", 23) + "</div><div>" + num("to", "Until hour", "", 23) + "</div></div>" + num("days", "Stop sharing after days (0 = never)", 30, 365), o => {
      const on = n => o.querySelector('[name="' + n + '"]').checked;
      // hours are typed in local time and stored as UTC
      const utc = n => { const v = val(o, n); if (v === "") return ""; const d = new Date(); d.setHours(+v, 0, 0, 0); return d.getUTCHours(); };
      server("/shares", {method: "POST", body: JSON.stringify({provider: val(o, "provider"), key: val(o, "key"), freeOnly: on("freeOnly"), mineFirst: on("mineFirst"), filter: on("filter"), daily: val(o, "daily"), rpm: val(o, "rpm"), from: utc("from"), to: utc("to"), days: val(o, "days")})})
        .then(() => { loaded = 0; toast("Thank you. Your key is shared."); if (done) done(); }).catch(e => toast(e.message, "err"));
    }, {label: "Share key"});
  }
  function renderKeys(box) {
    const item = (title, sub, btns) => '<div class="prow"><span><b>' + esc(title) + "</b><small>" + esc(sub) + "</small></span>" + btns + "</div>";
    const btn = (a, id, t) => '<button class="btn ghost sm" data-' + a + '="' + esc(id) + '">' + t + "</button>";
    const keys = read(), again = () => renderKeys(box);
    box.innerHTML = '<p class="muted">Your keys stay in this browser.</p>' + (keys.map(k => item(k.label, PRESETS[k.provider][0] + " · …" + k.key.slice(-4), btn("rm", k.id, "Remove"))).join("") || item("No keys yet", "Add one to use your provider's models.", "")) +
      '<div class="prow"><span><b>Add a key</b><small>You can add several, from different providers.</small></span><button class="btn sm" data-add>Add key</button></div>' +
      '<h3>Shared with OpenAgent</h3><div data-shares></div><div class="prow"><span><b>Support OpenAgent</b><small>Share an OpenRouter or UnoRouter key with limits you choose.</small></span><button class="btn sm" data-share>Share a key</button></div>';
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { write(read().filter(k => k.id !== b.dataset.rm)); delete mine[b.dataset.rm]; if (SET.model.startsWith("key:" + b.dataset.rm + "/")) { SET.model = CFG.model; X.saveSet(); X.paintModel(); } again(); });
    box.querySelector("[data-add]").onclick = () => addKey(null, again);
    box.querySelector("[data-share]").onclick = () => shareKey(again);
    const list = box.querySelector("[data-shares]");
    if (!owner()) { list.innerHTML = item("Nothing shared", "Keys you share from this browser are listed here.", ""); return; }
    server("/shares").then(j => {
      list.innerHTML = j.data.map(s => item(PRESETS[s.provider][0] + " " + s.hint + (s.paused ? " (paused)" : ""), (s.freeOnly ? "Free models only" : "Free and paid") + " · " + s.usedToday + " of " + (s.daily || "unlimited") + " used today" + (s.filter ? " · filtered" : "") + (s.expires ? " · until " + new Date(s.expires).toLocaleDateString() : ""), btn("pause", s.id, s.paused ? "Resume" : "Pause") + btn("del", s.id, "Delete"))).join("") || item("Nothing shared", "Keys you share from this browser are listed here.", "");
      const act = p => p.then(() => { loaded = 0; again(); }).catch(e => toast(e.message, "err"));
      list.querySelectorAll("[data-pause]").forEach(b => b.onclick = () => act(server("/shares/" + b.dataset.pause, {method: "PATCH", body: JSON.stringify({paused: b.textContent === "Pause"})})));
      list.querySelectorAll("[data-del]").forEach(b => b.onclick = () => act(server("/shares/" + b.dataset.del, {method: "DELETE"})));
    }).catch(e => { list.innerHTML = item("Sharing unavailable", e.message, ""); });
  }
  // free rate-limited models that can be reached right now, for auto-rotate
  const rotation = () => cat.models.filter(m => m.free && (cat.keys || {})[m.provider]).map(m => m.id);
  return {open, route, load, rotation, renderKeys, family, rows};
};
