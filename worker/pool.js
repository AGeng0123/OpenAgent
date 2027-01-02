// Model catalog, shared-key pool and routing for "openrouter/..." and "unorouter/..." model ids.
// Shared keys are stored in D1, encrypted with AES-GCM under the KEY_SECRET secret. They are never sent back.
export const PROVIDERS = {
  openrouter: {chat: "https://openrouter.ai/api/v1/chat/completions", check: "https://openrouter.ai/api/v1/key", catalog: "https://openrouter.ai/api/v1/models", env: "OPENROUTER_API_KEY"},
  unorouter: {chat: "https://api.unorouter.com/v1/chat/completions", check: "https://api.unorouter.com/v1/models", catalog: "https://api.unorouter.com/api/pricing/catalog", env: "UNOROUTER_API_KEY"}
};
const NOT_CHAT = /embed|image|audio|video|tts|speech|whisper|transcri|rerank|moderation|guard/i;
const SCHEMA = "CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, owner TEXT, provider TEXT, hint TEXT, iv TEXT, ct TEXT, free_only INT, mine_first INT, filter INT, daily INT, rpm INT, from_h INT, to_h INT, expires INT, paused INT DEFAULT 0, day TEXT DEFAULT '', used_day INT DEFAULT 0, minute INT DEFAULT 0, used_min INT DEFAULT 0, owner_at INT DEFAULT 0)";
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {status, headers: {"Content-Type": "application/json", ...extra}});
const fail = (status, error, extra) => json({error}, status, extra);
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const enc = s => new TextEncoder().encode(s);
const sha = async s => b64(await crypto.subtle.digest("SHA-256", enc(s)));
const aes = async env => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc(env.KEY_SECRET)), "AES-GCM", false, ["encrypt", "decrypt"]);
const sharing = env => !!(env.DB && env.KEY_SECRET && env.KEY_SECRET.length >= 16);
const ready = new WeakSet();
async function db(env) { if (!ready.has(env.DB)) { await env.DB.prepare(SCHEMA).run(); ready.add(env.DB); } return env.DB; }
const clamp = (v, lo, hi, d) => { const n = Math.floor(Number(v)); return v === "" || v == null || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n)); };

// ---------- catalog ----------
export function catalogRows(provider, raw) {
  const list = Array.isArray(raw) ? raw : Object.values(raw || {}).find(v => Array.isArray(v) && v.some(m => m && (m.model_name || m.id))) || [];
  const num = v => (Number.isFinite(+v) && +v >= 0 ? Math.round(+v * 1000) / 1000 : null);
  return list.map(m => {
    const id = String((m && (m.model_name || m.id)) || "");
    if (!id || m.online === false || NOT_CHAT.test((m.type || "") + " " + id)) return null;
    const p = m.pricing || {}, free = /:free$/.test(id);
    return {id: provider + "/" + id, provider, free, ctx: m.context_length || null,
      in: free ? 0 : provider === "openrouter" ? num(p.prompt * 1e6) : num(m.input_price), out: free ? 0 : provider === "openrouter" ? num(p.completion * 1e6) : num(m.output_price)};
  }).filter(Boolean);
}
const cache = {};
async function providerModels(name) {
  const c = cache[name];
  if (c && Date.now() - c.at < 600000) return c.rows;
  try { const r = await fetch(PROVIDERS[name].catalog); if (r.ok) { const rows = catalogRows(name, await r.json()); if (rows.length) cache[name] = {at: Date.now(), rows}; } } catch (e) {}
  return cache[name] ? cache[name].rows : [];
}
const live = (x, now) => !x.paused && (!x.expires || now < x.expires) && inHours(x, new Date(now).getUTCHours());
export const inHours = (x, h) => x.from_h == null || x.to_h == null || x.from_h === x.to_h || (x.from_h < x.to_h ? h >= x.from_h && h < x.to_h : h >= x.from_h || h < x.to_h);
export async function catalog(env) {
  const names = Object.keys(PROVIDERS), models = (await Promise.all(names.map(providerModels))).flat();
  const keys = {}, paid = {};
  const rows = sharing(env) ? (await (await db(env)).prepare("SELECT * FROM shares").all()).results : [];
  names.forEach(n => { const l = rows.filter(x => x.provider === n && live(x, Date.now())); keys[n] = l.length + (env[PROVIDERS[n].env] ? 1 : 0); paid[n] = l.filter(x => !x.free_only).length; });
  return json({models, keys, paid, sharing: sharing(env)});
}

// ---------- managing shared keys ----------
const publicRow = x => ({id: x.id, provider: x.provider, hint: x.hint, freeOnly: !!x.free_only, mineFirst: !!x.mine_first, filter: !!x.filter, daily: x.daily, rpm: x.rpm, from: x.from_h, to: x.to_h, expires: x.expires, paused: !!x.paused, usedToday: x.day === today() ? x.used_day : 0});
const today = () => new Date().toISOString().slice(0, 10);
export function limits(b) {
  const freeOnly = b.freeOnly !== false;
  let daily = clamp(b.daily, 0, 10000, 50); if (!freeOnly) daily = Math.min(200, daily || 50); // paid sharing is always capped
  const days = clamp(b.days, 0, 365, 0);
  return {free_only: +freeOnly, mine_first: +(b.mineFirst !== false), filter: +(b.filter !== false), daily, rpm: clamp(b.rpm, 0, 60, 0),
    from_h: clamp(b.from, 0, 23, null), to_h: clamp(b.to, 0, 23, null), expires: days ? Date.now() + days * 86400000 : 0};
}
export async function shares(req, env, id) {
  if (!sharing(env)) return fail(503, "Key sharing is not set up on this server.");
  const token = req.headers.get("x-oa-owner") || "";
  if (token.length < 32) return fail(401, "missing owner token");
  const owner = await sha(token), D = await db(env);
  if (req.method === "GET") return json({data: (await D.prepare("SELECT * FROM shares WHERE owner=?").bind(owner).all()).results.map(publicRow)});
  if (req.method === "DELETE" && id) { await D.prepare("DELETE FROM shares WHERE id=? AND owner=?").bind(id, owner).run(); return json({ok: true}); }
  let b; try { b = await req.json(); } catch (e) { return fail(400, "invalid JSON body"); }
  if (req.method === "PATCH" && id) { await D.prepare("UPDATE shares SET paused=? WHERE id=? AND owner=?").bind(b.paused ? 1 : 0, id, owner).run(); return json({ok: true}); }
  if (req.method !== "POST" || id) return fail(404, "not found");
  const P = PROVIDERS[b.provider], key = String(b.key || "").trim();
  if (!P || !/^[\x21-\x7e]{16,256}$/.test(key)) return fail(400, "Choose OpenRouter or UnoRouter and paste a valid key.");
  const count = await D.prepare("SELECT COUNT(*) AS all_n, SUM(owner=?) AS mine FROM shares").bind(owner).first();
  if (count && (count.all_n >= 500 || count.mine >= 10)) return fail(400, "Share limit reached.");
  const check = await fetch(P.check, {headers: {Authorization: "Bearer " + key}});
  if (!check.ok) return fail(400, "The provider rejected this key (HTTP " + check.status + ").");
  const sid = crypto.randomUUID(), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: "AES-GCM", iv, additionalData: enc(sid + b.provider)}, await aes(env), enc(key));
  const l = limits(b);
  await D.prepare("INSERT INTO shares (id,owner,provider,hint,iv,ct,free_only,mine_first,filter,daily,rpm,from_h,to_h,expires) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(sid, owner, b.provider, "…" + key.slice(-4), b64(iv), b64(ct), l.free_only, l.mine_first, l.filter, l.daily, l.rpm, l.from_h, l.to_h, l.expires).run();
  return json({ok: true, id: sid}, 201);
}

// ---------- chat ----------
// Only these fields are forwarded: others (models, plugins, route) could switch to paid features.
export function clean(body, model, paid) {
  const out = {model};
  ["messages", "temperature", "stream", "response_format", "max_tokens"].forEach(k => { if (body[k] !== undefined) out[k] = body[k]; });
  if (paid) out.max_tokens = clamp(out.max_tokens, 1, 4096, 4096);
  return out;
}
async function isSafe(env, messages) {
  if (!env.AI) return false;
  const text = (messages || []).map(m => typeof m.content === "string" ? m.content : (m.content || []).map(p => p.text || "").join(" ")).join("\n").slice(-24000);
  try {
    const r = await env.AI.run("@cf/meta/llama-guard-3-8b", {messages: [{role: "user", content: text}]});
    const v = r && r.response;
    return typeof v === "string" ? /^\s*safe\b/i.test(v) : !!(v && v.safe === true);
  } catch (e) { return false; }
}
// Atomically takes one request from a community key's allowance.
async function claim(D, x, now) {
  const r = await D.prepare("UPDATE shares SET day=?1, used_day=CASE WHEN day=?1 THEN used_day+1 ELSE 1 END, minute=?2, used_min=CASE WHEN minute=?2 THEN used_min+1 ELSE 1 END WHERE id=?3 AND paused=0 AND (daily=0 OR day<>?1 OR used_day<daily) AND (rpm=0 OR minute<>?2 OR used_min<rpm)")
    .bind(today(), Math.floor(now / 60000), x.id).run();
  return r.meta.changes > 0;
}
export async function chat(body, req, env) {
  const full = String(body.model), provider = full.slice(0, full.indexOf("/")), model = full.slice(provider.length + 1), P = PROVIDERS[provider];
  if (!/^[\w.~\/:-]{1,160}$/.test(model)) return fail(400, "invalid model id");
  const free = /:free$/.test(model), now = Date.now();
  const token = req.headers.get("x-oa-owner") || "", owner = token.length >= 32 ? await sha(token) : "";
  let D = null, rows = [];
  if (sharing(env)) { D = await db(env); rows = (await D.prepare("SELECT * FROM shares WHERE provider=?").bind(provider).all()).results.filter(x => free || !x.free_only); }
  const mine = rows.filter(x => x.owner === owner && !x.paused);
  // "prioritise me": others leave this key alone for 10 minutes after its owner used it
  const others = rows.filter(x => x.owner !== owner && live(x, now) && !(x.mine_first && now - x.owner_at < 600000)).sort(() => Math.random() - 0.5);
  const site = free && env[P.env] ? [{site: true}] : [];
  const list = mine.concat(site, others);
  // a key exists but is resting (hours, owner priority): worth retrying, unlike having no key at all
  if (!list.length && rows.some(x => !x.paused)) return fail(429, "Shared keys are not available right now.", {"Retry-After": "600"});
  if (!list.length) return fail(404, free ? "No key is available for this model. Add your own key." : "Paid models need your own key, or a supporter who shares one for paid use.");
  let last = null, siteError = null, tried = 0, safe = null, blocked = false;
  for (const x of list) {
    if (tried >= 3) break;
    const own = !x.site && x.owner === owner, community = !x.site && !own;
    let key = x.site ? env[P.env] : null;
    if (community) {
      if (x.filter) { if (safe === null) safe = await isSafe(env, body.messages); if (!safe) { blocked = true; continue; } }
      if (!(await claim(D, x, now))) continue;
    } else if (own) await D.prepare("UPDATE shares SET owner_at=? WHERE id=?").bind(now, x.id).run();
    if (!x.site) {
      try { key = new TextDecoder().decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: unb64(x.iv), additionalData: enc(x.id + x.provider)}, await aes(env), unb64(x.ct))); }
      catch (e) { continue; }
    }
    tried++;
    const up = await fetch(P.chat, {method: "POST", headers: {"Content-Type": "application/json", "Authorization": "Bearer " + key}, body: JSON.stringify(clean(body, model, !free))});
    if (up.ok || own) return up;
    if (up.status === 400) return fail(400, (await up.text()).slice(0, 200).replace(/https?:\/\/\S+|\S+@\S+/g, ""));
    if (community && up.status === 401) await D.prepare("UPDATE shares SET paused=1 WHERE id=?").bind(x.id).run();
    last = up; if (x.site) siteError = up;
  }
  if (siteError && siteError === last && siteError.status === 403) return siteError;
  // upstream error text from someone else's key can hold account details, so it is not passed on
  if (last) { const st = [401, 402, 403].includes(last.status) ? 503 : last.status, ra = last.headers.get("retry-after"); return fail(st, "Upstream HTTP " + last.status + " for this model.", ra ? {"Retry-After": ra} : {}); }
  if (blocked) return fail(400, "Blocked by the content filter on the shared keys. Use your own key for this request.");
  return fail(429, "Shared keys are at their limit for now.", {"Retry-After": "60"});
}
