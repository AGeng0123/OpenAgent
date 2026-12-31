// OpenAgent backend (Cloudflare Worker). Secrets stay here, never in the public site.
//   POST /chat/completions   forwards to the model provider with the secret key (streams through)
//   GET  /search?q=&n=       web search (Tavily or Brave if a key is set, else DuckDuckGo HTML, best effort)
//   ANY  /?u=https://...     CORS proxy for plugins, only to hosts in PROXY_HOSTS
const PRIVATE = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i;
const FORWARD = ["content-type", "accept", "authorization", "notion-version"];
const MAX_BODY = 8 * 1024 * 1024;

const list = v => String(v || "").split(",").map(x => x.trim()).filter(Boolean);
function cors(origin) {
  return {"Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "Access-Control-Allow-Headers": FORWARD.join(","), "Access-Control-Max-Age": "86400"};
}
const json = (data, status, origin) => new Response(JSON.stringify(data), {status, headers: Object.assign({"Content-Type": "application/json"}, origin ? cors(origin) : {})});
const decode = s => String(s).replace(/<[^>]*>/g, "").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();

export function parseDdg(html) {
  const out = [], re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]*class="result__a"|$)/g;
  let m;
  while ((m = re.exec(html))) {
    let url = decode(m[1]); const u = url.match(/[?&]uddg=([^&]+)/);
    if (u) url = decodeURIComponent(u[1]); else if (url.startsWith("//")) url = "https:" + url;
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
    const sn = m[3].match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    out.push({title: decode(m[2]), url, snippet: sn ? decode(sn[1]) : ""});
  }
  return out;
}

async function search(q, n, env) {
  if (env.TAVILY_API_KEY) {
    const r = await fetch("https://api.tavily.com/search", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + env.TAVILY_API_KEY}, body: JSON.stringify({query: q, max_results: n})});
    if (!r.ok) throw new Error("Tavily returned " + r.status);
    return (await r.json()).results.map(x => ({title: x.title, url: x.url, snippet: x.content || ""}));
  }
  if (env.BRAVE_API_KEY) {
    const r = await fetch("https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(q) + "&count=" + n, {headers: {Accept: "application/json", "X-Subscription-Token": env.BRAVE_API_KEY}});
    if (!r.ok) throw new Error("Brave returned " + r.status);
    return (((await r.json()).web || {}).results || []).map(x => ({title: decode(x.title), url: x.url, snippet: decode(x.description || "")}));
  }
  const r = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), {headers: {"User-Agent": "Mozilla/5.0 (compatible; OpenAgent/1.0)"}});
  const found = r.ok ? parseDdg(await r.text()) : [];
  if (!found.length) throw new Error("Keyless search was blocked or returned nothing. Set TAVILY_API_KEY or BRAVE_API_KEY.");
  return found;
}

export function allowedTarget(raw, hosts) {
  let u; try { u = new URL(raw); } catch (e) { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || PRIVATE.test(h)) return null;
  return hosts.some(a => h === a || (a.startsWith("*.") && h.endsWith(a.slice(1)))) ? u : null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get("Origin") || "";
    // Browsers always send Origin cross-site. This stops other websites using your key; it cannot stop scripts that fake the header.
    if (!list(env.ALLOWED_ORIGINS).includes(origin)) return json({error: "Origin not allowed. Set ALLOWED_ORIGINS on the Worker."}, 403);
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors(origin)});
    if (env.RATE) { const {success} = await env.RATE.limit({key: req.headers.get("CF-Connecting-IP") || "anon"}); if (!success) return json({error: "Rate limited, try again shortly"}, 429, origin); }
    try {
      if (req.method === "POST" && /\/chat\/completions$/.test(url.pathname)) {
        if (!env.UPSTREAM_BASE_URL || !env.UPSTREAM_API_KEY) return json({error: "Set UPSTREAM_BASE_URL and UPSTREAM_API_KEY on the Worker"}, 500, origin);
        const body = await req.text();
        if (body.length > MAX_BODY) return json({error: "Request too large"}, 413, origin);
        const models = list(env.ALLOWED_MODELS);
        if (models.length) { let m; try { m = JSON.parse(body).model; } catch (e) {} if (!models.includes(m)) return json({error: "Model not allowed"}, 400, origin); }
        const r = await fetch(env.UPSTREAM_BASE_URL.replace(/\/$/, "") + "/chat/completions", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + env.UPSTREAM_API_KEY}, body});
        return new Response(r.body, {status: r.status, headers: Object.assign({"Content-Type": r.headers.get("Content-Type") || "application/json", "Cache-Control": "no-store"}, cors(origin))});
      }
      if (req.method === "GET" && url.pathname === "/search") {
        const q = (url.searchParams.get("q") || "").trim().slice(0, 400), n = Math.min(Math.max(+url.searchParams.get("n") || 6, 1), 10);
        if (!q) return json({error: "q required"}, 400, origin);
        return json({results: (await search(q, n, env)).slice(0, n)}, 200, origin);
      }
      if (url.searchParams.has("u")) {
        const target = allowedTarget(url.searchParams.get("u"), list(env.PROXY_HOSTS));
        if (!target) return json({error: "Proxy target not allowed. Add its host to PROXY_HOSTS."}, 403, origin);
        const headers = {}; FORWARD.forEach(k => { const v = req.headers.get(k); if (v) headers[k] = v; });
        const r = await fetch(target.toString(), {method: req.method, headers, redirect: "manual", body: /^(GET|HEAD)$/.test(req.method) ? undefined : await req.arrayBuffer()});
        if (r.status >= 300 && r.status < 400) return json({error: "Redirects are not followed", location: r.headers.get("Location")}, 502, origin);
        return new Response(r.body, {status: r.status, headers: Object.assign({"Content-Type": r.headers.get("Content-Type") || "application/octet-stream"}, cors(origin))});
      }
      return json({error: "Not found"}, 404, origin);
    } catch (e) { return json({error: String(e.message || e)}, 502, origin); }
  }
};
