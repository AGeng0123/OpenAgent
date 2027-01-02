// OpenAgent backend. Same names as the deployed Worker (ALLOWED_ORIGIN, FREEAI_API_KEY), so it can replace it.
//   POST */chat/completions  forwards to FreeAI with the secret key (streams through).
//                            "openrouter/..." and "unorouter/..." model ids are routed by pool.js.
//   GET  */catalog           OpenRouter and UnoRouter models, with how many keys can serve them
//   */shares                 add, list, pause and remove shared keys (see pool.js)
//   GET  */read, */search     web pages and search for signed-in users (see web.js)
//   ANY  /?u=https://...     optional CORS proxy for plugins (Notion), only to hosts in PROXY_HOSTS
import {catalog, shares, chat} from "./pool.js";
import {web} from "./web.js";

const UPSTREAM = "https://www.freeai.com/api/v1/chat/completions";
const MAX_BODY = 8 * 1024 * 1024;
const FORWARD = ["content-type", "accept", "authorization", "notion-version", "x-oa-auth"];
const PRIVATE = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i;

export function allowedTarget(raw, hosts) {
  let u; try { u = new URL(raw); } catch (e) { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || PRIVATE.test(h)) return null;
  return hosts.includes(h) ? u : null;
}

export default {
  async fetch(req, env) {
    const allowed = env.ALLOWED_ORIGIN, origin = req.headers.get("Origin");
    // fails closed: without ALLOWED_ORIGIN nobody gets to use the key
    if (!allowed) return new Response("set ALLOWED_ORIGIN", {status: 500});
    const cors = {"Access-Control-Allow-Origin": allowed, "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS", "Access-Control-Allow-Headers": FORWARD.join(", "), "Access-Control-Expose-Headers": "Retry-After, X-Status, X-Content-Type, X-Final-URL, X-Truncated", "Vary": "Origin"};
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});
    if (allowed !== "*" && origin !== allowed) return new Response("forbidden", {status: 403, headers: cors});
    const url = new URL(req.url);
    const reply = async up => { const h = new Headers(up.headers); h.delete("set-cookie"); for (const [k, v] of Object.entries(cors)) h.set(k, v); return new Response(up.body, {status: up.status, headers: h}); };

    if (env.RATE) { const {success} = await env.RATE.limit({key: req.headers.get("CF-Connecting-IP") || "anon"}); if (!success) return new Response("rate limited", {status: 429, headers: cors}); }
    if (+req.headers.get("content-length") > MAX_BODY) return new Response("request too large", {status: 413, headers: cors});
    const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {...cors, "Content-Type": "application/json"}});

    const proxied = url.searchParams.has("u"), share = url.pathname.match(/\/shares(?:\/([\w-]+))?$/);
    if (!proxied && req.method === "GET" && url.pathname.endsWith("/catalog")) return reply(await catalog(env, req));
    if (!proxied && share) return reply(await shares(req, env, share[1]));
    if (!proxied && /\/(read|search)$/.test(url.pathname)) return web(req, env, cors);

    if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
      const text = await req.text();
      if (text.length > MAX_BODY) return json({error: "request too large"}, 413);
      let body; try { body = JSON.parse(text); } catch (e) { return json({error: "invalid JSON body"}, 400); }
      if (/^(openrouter|unorouter)\//.test(String(body && body.model))) return reply(await chat(body, req, env));
      return reply(await fetch(UPSTREAM, {method: "POST", headers: {"Content-Type": "application/json", "Authorization": "Bearer " + env.FREEAI_API_KEY}, body: text}));
    }

    if (url.searchParams.has("u")) {
      const target = allowedTarget(url.searchParams.get("u"), String(env.PROXY_HOSTS || "").split(",").map(x => x.trim()).filter(Boolean));
      if (!target) return new Response("proxy target not allowed", {status: 403, headers: cors});
      const headers = {}; FORWARD.filter(k => k !== "x-oa-auth").forEach(k => { const v = req.headers.get(k); if (v) headers[k] = v; });
      const up = await fetch(target.toString(), {method: req.method, headers, redirect: "manual", body: /^(GET|HEAD)$/.test(req.method) ? undefined : req.body});
      if (up.status >= 300 && up.status < 400) return new Response("redirects are not followed", {status: 502, headers: cors});
      return reply(up);
    }
    return new Response("not found", {status: 404, headers: cors});
  }
};
