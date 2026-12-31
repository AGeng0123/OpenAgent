import assert from "node:assert";
import worker, {parseDdg, allowedTarget} from "./worker.js";
const env = {ALLOWED_ORIGINS: "https://a.test", UPSTREAM_BASE_URL: "https://up.test/v1", UPSTREAM_API_KEY: "secret", PROXY_HOSTS: "api.notion.com,*.example.com"};
const calls = [];
globalThis.fetch = async (u, o) => { calls.push([String(u), o]); return String(u).includes("duckduckgo")
  ? new Response('<a rel="x" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fex.org%2Fa&amp;rut=1">A &amp; B</a><a class="result__snippet" href="#">snip <b>here</b></a>')
  : new Response("ok", {headers: {"Content-Type": "text/plain"}}); };
const call = (path, init = {}, origin = "https://a.test") => worker.fetch(new Request("https://w.test" + path, {...init, headers: {Origin: origin, ...init.headers}}), env);
assert.equal((await call("/search?q=x", {}, "https://evil.test")).status, 403);
const s = await (await call("/search?q=x")).json();
assert.deepEqual(s.results, [{title: "A & B", url: "https://ex.org/a", snippet: "snip here"}]);
const c = await call("/chat/completions", {method: "POST", body: '{"model":"m"}', headers: {Authorization: "Bearer unused"}});
assert.equal(c.status, 200); assert.equal(calls.at(-1)[0], "https://up.test/v1/chat/completions"); assert.equal(calls.at(-1)[1].headers.Authorization, "Bearer secret");
for (const bad of ["http://api.notion.com/", "https://127.0.0.1/", "https://[::1]/", "https://localhost/", "https://evil.com/", "https://api.notion.com.evil.com/"]) assert.equal(allowedTarget(bad, ["api.notion.com"]), null, bad);
assert.ok(allowedTarget("https://a.example.com/x", ["*.example.com"]));
assert.equal((await call("/?u=" + encodeURIComponent("https://evil.com"))).status, 403);
assert.equal(parseDdg("").length, 0);
console.log("worker tests passed");
