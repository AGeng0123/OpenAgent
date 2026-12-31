// OpenAgent backend. Same names as the deployed Worker (ALLOWED_ORIGIN, FREEAI_API_KEY), so it can replace it.
//   POST */chat/completions  forwards to FreeAI with the secret key (streams through).
//                            A model id "unorouter/<id>:free" goes to UnoRouter with UNOROUTER_API_KEY instead.
//   GET  */models            UnoRouter's free chat models (public catalog, cached 10 minutes)
//   ANY  /?u=https://...     optional CORS proxy for plugins (Notion), only to hosts in PROXY_HOSTS
const UPSTREAM = "https://www.freeai.com/api/v1/chat/completions";
const UNO = "https://api.unorouter.com/v1/chat/completions";
const UNO_CATALOG = "https://api.unorouter.com/api/pricing/catalog";
const MAX_BODY = 8 * 1024 * 1024;
const NOT_CHAT = /embed|image|audio|video|tts|speech|whisper|transcri|rerank|moderation|guard/i;
const FORWARD = ["content-type", "accept", "authorization", "notion-version"];
const PRIVATE = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i;

export function allowedTarget(raw, hosts) {
  let u; try { u = new URL(raw); } catch (e) { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || PRIVATE.test(h)) return null;
  return hosts.includes(h) ? u : null;
}

// The catalog arrives as a bare object; accept a list at the top level or under any key.
export function freeModels(catalog) {
  const list = Array.isArray(catalog) ? catalog : Object.values(catalog || {}).find(v => Array.isArray(v) && v.some(m => m && m.model_name)) || [];
  return [...new Set(list.filter(m => m && /:free$/.test(m.model_name) && m.online !== false && m.is_free !== false && !NOT_CHAT.test(m.type + " " + m.model_name)).map(m => m.model_name))].sort();
}
let cache = {at: 0, ids: []};

export default {
  async fetch(req, env) {
    const allowed = env.ALLOWED_ORIGIN, origin = req.headers.get("Origin");
    // fails closed: without ALLOWED_ORIGIN nobody gets to use the key
    if (!allowed) return new Response("set ALLOWED_ORIGIN", {status: 500});
    const cors = {"Access-Control-Allow-Origin": allowed, "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS", "Access-Control-Allow-Headers": FORWARD.join(", "), "Access-Control-Expose-Headers": "Retry-After", "Vary": "Origin"};
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});
    if (allowed !== "*" && origin !== allowed) return new Response("forbidden", {status: 403, headers: cors});
    const url = new URL(req.url);
    const reply = async up => { const h = new Headers(up.headers); h.delete("set-cookie"); for (const [k, v] of Object.entries(cors)) h.set(k, v); return new Response(up.body, {status: up.status, headers: h}); };

    if (env.RATE) { const {success} = await env.RATE.limit({key: req.headers.get("CF-Connecting-IP") || "anon"}); if (!success) return new Response("rate limited", {status: 429, headers: cors}); }
    if (+req.headers.get("content-length") > MAX_BODY) return new Response("request too large", {status: 413, headers: cors});
    const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {...cors, "Content-Type": "application/json"}});

    if (req.method === "GET" && url.pathname.endsWith("/models") && !url.searchParams.has("u")) {
      if (Date.now() - cache.at > 600000) {
        try { const r = await fetch(UNO_CATALOG); if (r.ok) { const ids = freeModels(await r.json()); if (ids.length) cache = {at: Date.now(), ids}; } } catch (e) {}
      }
      return json({data: cache.ids.map(id => ({id: "unorouter/" + id}))});
    }

    if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
      const text = await req.text();
      if (text.length > MAX_BODY) return json({error: "request too large"}, 413);
      let body; try { body = JSON.parse(text); } catch (e) { return json({error: "invalid JSON body"}, 400); }
      let target = UPSTREAM, key = env.FREEAI_API_KEY, out = text;
      const model = String((body && body.model) || "");
      if (model.startsWith("unorouter/")) {
        const id = model.slice(10);
        // free models only: this endpoint is public, so it must never be able to spend the account balance
        if (!/^[^,\s]+:free$/.test(id)) return json({error: "only UnoRouter :free models are allowed"}, 400);
        if (!env.UNOROUTER_API_KEY) return json({error: "set the UNOROUTER_API_KEY secret on the Worker"}, 500);
        target = UNO; key = env.UNOROUTER_API_KEY; out = JSON.stringify({...body, model: id});
      }
      return reply(await fetch(target, {method: "POST", headers: {"Content-Type": "application/json", "Authorization": "Bearer " + key}, body: out}));
    }

    if (url.searchParams.has("u")) {
      const target = allowedTarget(url.searchParams.get("u"), String(env.PROXY_HOSTS || "").split(",").map(x => x.trim()).filter(Boolean));
      if (!target) return new Response("proxy target not allowed", {status: 403, headers: cors});
      const headers = {}; FORWARD.forEach(k => { const v = req.headers.get(k); if (v) headers[k] = v; });
      const up = await fetch(target.toString(), {method: req.method, headers, redirect: "manual", body: /^(GET|HEAD)$/.test(req.method) ? undefined : req.body});
      if (up.status >= 300 && up.status < 400) return new Response("redirects are not followed", {status: 502, headers: cors});
      return reply(up);
    }
    return new Response("not found", {status: 404, headers: cors});
  }
};
