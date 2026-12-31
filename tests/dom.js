// Browser-free DOM test: node tests/dom.js
// Needs jsdom:  npm i jsdom     (run from the repository root)
// It loads the real index.html, the real app.js and a fake model, then checks what a user actually sees:
// boot, the greeting and footer, the About page, identity answers, answer hygiene (no checklist talk, no repeats)
// and Retry regenerating in place.
const fs = require("fs"), path = require("path"), assert = require("assert");
const {JSDOM, VirtualConsole} = require("jsdom");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
const errors = [], vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push(String((e && e.stack) || e)));
vc.on("error", (...a) => errors.push(a.join(" ")));

const fileFetch = async u => {
  const f = path.join(root, String(u).split("?")[0]);
  if (!fs.existsSync(f)) return {ok: false, status: 404, text: async () => "", json: async () => ({})};
  const t = fs.readFileSync(f, "utf8");
  return {ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t), headers: {get: () => "text/plain"}};
};
let REPLIES = [];
const dom = new JSDOM(html, {url: "https://openagent.test/", runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.fetch = async (u, o) => {
      if (/chat\/completions/.test(String(u))) {
        const content = REPLIES.shift() || '{"thought":"","actions":[],"done":true,"final":"fallback"}';
        return {ok: true, status: 200, json: async () => ({choices: [{message: {content}}]}), text: async () => "{}", headers: {get: () => "application/json"}};
      }
      return fileFetch(u);
    };
    w.OPENAGENT_TEST = true;
  }});
const w = dom.window, $ = id => w.document.getElementById(id);
for (const f of ["config.js", "icons.js", "artifacts.js", "repo.js", "app.js"]) w.eval(fs.readFileSync(path.join(root, f), "utf8"));

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log("  ok " + m); };
const reply = o => JSON.stringify(o);
const esc = t => t.replace(/"/g, '\\"').replace(/\n/g, "\\n");

setTimeout(async () => {
  const T = w.__OA;
  T.SET.stream = false; T.SET.jsonMode = false; T.SET.stepDelay = 0;
  const waitDone = async s => { for (let i = 0; i < 300 && (s.running || T.rt(s).looping); i++) await new Promise(r => setTimeout(r, 20)); };
  const fresh = () => { T.newSession(); const s = T.cur(); s.ui.length = 0; s.messages.length = 0; return s; };
  const answers = () => [...w.document.querySelectorAll("#log .answer .body")].map(e => e.textContent);

  // ---- boot ----
  ok(!!T && !!T.buildSystem, "the app boots");
  ok(/Good |Still up/.test($("greet").textContent), "greeting is filled in");
  ok(/2\.1\.0/.test($("disclaimerTxt").textContent) && /Andy Geng/.test($("disclaimerTxt").textContent), "footer names the version and the creator");
  ok(w.document.querySelector(".hero-sub") && w.document.querySelector(".hero-mark svg"), "the hero explains what OpenAgent is");
  ok(!!$("btnAbout"), "the sidebar has an About entry");

  // ---- About page ----
  $("btnAbout").click(); await new Promise(r => setTimeout(r, 80));
  const page = $("page"), txt = page.textContent;
  ok(!page.classList.contains("hidden") && txt.includes("About"), "About opens");
  ok(txt.includes("2.1.0") && txt.includes("Andy Geng") && txt.includes("AGeng0123/OpenAgent"), "About shows version, creator and repository");
  ok(/browser/.test(txt) && /data/i.test(txt), "About says what the app is and where data lives");
  ok(page.querySelector('a[href*="github.com/AGeng0123"]') && page.querySelector("#abCopy"), "About links to the repo and can copy details");

  // ---- the identity the model gets ----
  const sys = T.buildSystem(T.cur()).text;
  ok(/WHO AND WHAT YOU ARE/.test(sys) && /Andy Geng/.test(sys) && /not ChatGPT/.test(sys), "the system prompt carries identity, creator and model facts");
  ok(!/undefined/.test(sys), "no undefined leaks into the system prompt");

  // ---- identity answer, with a paragraph the model repeated twice ----
  let s = fresh();
  const about = "I am **OpenAgent** 2.1.0, an autonomous agent created by Andy Geng (@AGeng0123) and open-sourced at github.com/AGeng0123/OpenAgent.\n\nI run on whichever model is picked in the menu.";
  REPLIES = [reply({thought: "", actions: [], done: true, final: about + "\n\n" + about})];
  T.send("who are you and who made you?"); await waitDone(s);
  let seen = answers();
  ok(seen.length === 1 && /OpenAgent/.test(seen[0]) && /Andy Geng/.test(seen[0]), "identity is answered in the thread");
  ok((seen[0].match(/autonomous agent created by/g) || []).length === 1, "a repeated paragraph is shown once");

  // ---- compliance chatter and a doubled answer are cleaned ----
  s = fresh();
  const ans = "The timer is ready in **Artifacts**.\n\nPress Start to run a 25 minute block, Reset to clear it.";
  REPLIES = [reply({thought: "", actions: [], done: true, final: ans + "\n\n## Checklist\n- artifact_run: no errors\n- works at 390px\n\n" + ans + "\n\nI have reviewed the mode checklists and everything is met."})];
  T.send("build a pomodoro timer"); await waitDone(s);
  seen = answers();
  ok(seen.length === 1 && !/checklist/i.test(seen[0]), "no checklist talk reaches the user: " + JSON.stringify(seen[0]));
  ok((seen[0].match(/Press Start/g) || []).length === 1, "the answer is shown once");

  // ---- Retry rewinds instead of stacking a second answer ----
  REPLIES = [reply({thought: "", actions: [], done: true, final: "Second take, same shape."})];
  const retry = w.document.querySelector('#log .answer [data-t="retry"]');
  ok(!!retry, "the answer has a retry button");
  retry.click(); await waitDone(s);
  ok(w.document.querySelectorAll("#log .msg-user").length === 1 && w.document.querySelectorAll("#log .answer").length === 1, "retry keeps one question and one answer");
  ok(/Second take/.test(w.document.querySelector("#log .answer .body").textContent), "the new answer replaces the old one");

  // ---- done:true with no answer asks once instead of printing Done. ----
  s = fresh();
  REPLIES = [reply({thought: "", actions: [], done: true}), reply({thought: "", actions: [], done: true, final: "Here it is."})];
  T.send("say hi"); await waitDone(s);
  ok(answers().some(t => t === "Here it is."), "an empty final is asked for once");

  ok(errors.length === 0, "no runtime errors: " + errors.slice(0, 2).join(" | "));
  console.log("dom ok (" + n + " checks)");
  process.exit(0);
}, 1500);
