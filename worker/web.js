// Web access for signed-in users.
//   GET /read?url=https://...     fetches a public page or API and returns its bytes (text types only)
//   GET /search?q=...&count=5     web search through Tavily (secret TAVILY_API_KEY)
// Daily caps per account (WEB_DAILY, SEARCH_DAILY) are counted in D1; without D1 both stay off.
import {userOf} from "./pool.js";

const MAX = 2 * 1024 * 1024;
const TEXT = /^(text\/|application\/(json|xml|xhtml|rss|atom|javascript|ld\+json|[\w.+-]+\+(json|xml))|image\/svg)/i;
const PRIVATE = /^(.*\.)?(localhost|local|internal|home\.arpa)$|^\d+\.\d+\.\d+\.\d+$|^\[/i;

export function publicUrl(raw, self) {
  let u; try { u = new URL(raw); } catch (e) { return null; }
  const h = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port || !h.includes(".") && !h.startsWith("[") || PRIVATE.test(h) || h === self) return null;
  return u;
}

async function spend(env, who, cap) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS usage (user TEXT, day TEXT, n INT, PRIMARY KEY (user, day))").run();
  const row = await env.DB.prepare("INSERT INTO usage (user, day, n) VALUES (?1, ?2, 1) ON CONFLICT (user, day) DO UPDATE SET n = n + 1 RETURNING n").bind(who, new Date().toISOString().slice(0, 10)).first();
  return row.n <= cap;
}

async function capped(res) {
  if (!res.body) return {bytes: new Uint8Array(0), cut: false};
  const reader = res.body.getReader(), parts = []; let size = 0, cut = false;
  for (;;) {
    const {done, value} = await reader.read(); if (done) break;
    parts.push(value.subarray(0, MAX - size)); size += parts.at(-1).length;
    if (size >= MAX) { cut = true; reader.cancel().catch(() => {}); break; }
  }
  const bytes = new Uint8Array(size); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; }
  return {bytes, cut};
}

export async function web(req, env, cors) {
  const url = new URL(req.url), fail = (status, error) => new Response(JSON.stringify({error}), {status, headers: {...cors, "Content-Type": "application/json"}});
  if (req.method !== "GET") return fail(405, "GET only");
  const user = await userOf(req, env);
  if (!user) return fail(401, "Sign in to use web access");
  if (!env.DB) return fail(503, "Web access is not set up");

  if (url.pathname.endsWith("/search")) {
    if (!env.TAVILY_API_KEY) return fail(503, "Web search is not set up: add the TAVILY_API_KEY secret");
    const q = String(url.searchParams.get("q") || "").trim().slice(0, 400);
    if (!q) return fail(400, "q required");
    if (!await spend(env, "search:" + user, +env.SEARCH_DAILY || 30) || !await spend(env, "search:*", +env.SEARCH_ALL_DAILY || 200)) return fail(429, "Daily search limit reached");
    const r = await fetch("https://api.tavily.com/search", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + env.TAVILY_API_KEY}, body: JSON.stringify({query: q, max_results: Math.min(Math.max(+url.searchParams.get("count") || 5, 1), 10)})});
    if (!r.ok) return fail(502, "Search service error " + r.status);
    const j = await r.json();
    return new Response(JSON.stringify({results: (j.results || []).map(x => ({title: String(x.title || ""), url: String(x.url || ""), snippet: String(x.content || "").slice(0, 600)}))}), {headers: {...cors, "Content-Type": "application/json"}});
  }

  let target = publicUrl(url.searchParams.get("url"), url.hostname);
  if (!target) return fail(400, "Only public http(s) addresses can be opened");
  if (!await spend(env, "read:" + user, +env.WEB_DAILY || 300)) return fail(429, "Daily web page limit reached");
  const signal = AbortSignal.timeout(15000);
  try {
    let res;
    for (let hop = 0; ; hop++) {
      res = await fetch(target.toString(), {redirect: "manual", signal, headers: {"User-Agent": "Mozilla/5.0 (compatible; OpenAgent/1.0)", Accept: "text/html,application/json,text/plain,*/*", "Accept-Language": "en,zh;q=0.8"}});
      const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
      if (!next) break;
      target = publicUrl(new URL(next, target).toString(), url.hostname);
      if (!target || hop >= 5) return fail(502, "The page redirects somewhere that can't be opened");
    }
    const type = res.headers.get("content-type") || "text/plain";
    if (!TEXT.test(type)) return fail(415, "Not a text page (" + type.split(";")[0] + ")");
    const {bytes, cut} = await capped(res);
    return new Response(bytes, {headers: {...cors, "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff", "X-Status": String(res.status), "X-Content-Type": type, "X-Final-URL": encodeURI(decodeURI(target.toString())), "X-Truncated": cut ? "1" : "0", "Cache-Control": "no-store"}});
  } catch (e) { return fail(502, e.name === "TimeoutError" ? "The page took too long to answer" : "Couldn't reach that address"); }
}
