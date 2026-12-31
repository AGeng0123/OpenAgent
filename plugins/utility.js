(() => {
  const act = (description, args, run) => ({description, args, allowed: Object.keys(args), run});
  // arithmetic parser (no eval)
  function calc(src) {
    const t = String(src).match(/\d+\.?\d*(e[+-]?\d+)?|\.\d+|\*\*|[a-z]+\d*|\S/gi) || []; let i = 0;
    const F = {sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, log: Math.log, log10: Math.log10, log2: Math.log2, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp};
    const sum = () => { let v = term(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + term() : v - term(); return v; };
    const term = () => { let v = unary(); while (t[i] === "*" || t[i] === "/" || t[i] === "%") { const op = t[i++], r = unary(); v = op === "*" ? v * r : op === "/" ? v / r : v % r; } return v; };
    const unary = () => t[i] === "-" ? (i++, -unary()) : power();
    const power = () => { const v = atom(); return t[i] === "**" || t[i] === "^" ? (i++, v ** unary()) : v; };
    const atom = () => {
      const x = t[i++];
      if (x === "(") { const v = sum(); if (t[i++] !== ")") throw new Error("missing )"); return v; }
      if (x === "pi") return Math.PI; if (x === "e") return Math.E;
      if (Object.prototype.hasOwnProperty.call(F, x)) return F[x](atom());
      const n = Number(x); if (Number.isNaN(n)) throw new Error("unexpected " + x); return n;
    };
    const v = sum(); if (i < t.length) throw new Error("unexpected " + t[i]); return v;
  }
  const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  OpenAgent.register({id: "tools", description: "Calculator, hashing, encoding, UUIDs, JSON and regex helpers", actions: {
    calc: act("Exact arithmetic, e.g. (3+4)*2^10", {expression: ""}, a => calc(a.expression)),
    hash: act("SHA-256 (or SHA-1, SHA-512) hex digest", {text: "", algorithm: "SHA-256"}, async a => [...new Uint8Array(await crypto.subtle.digest(a.algorithm || "SHA-256", new TextEncoder().encode(a.text)))].map(x => x.toString(16).padStart(2, "0")).join("")),
    base64: act("Encode, or decode with decode:true", {text: "", decode: false}, a => a.decode ? unb64(a.text) : b64(a.text)),
    uuid: act("Random UUIDs", {count: 1}, a => Array.from({length: Math.min(+a.count || 1, 50)}, () => crypto.randomUUID())),
    json: act("Validate and pretty-print JSON", {text: ""}, a => JSON.stringify(JSON.parse(a.text), null, 2)),
    date: act("Days between two dates", {from: "", to: ""}, a => ({days: Math.round((new Date(a.to) - new Date(a.from)) / 864e5)}))
  }});

  const KEY = "openagent.todos";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const save = v => localStorage.setItem(KEY, JSON.stringify(v));
  OpenAgent.register({id: "todos", description: "A to-do list kept in this browser across threads", actions: {
    add: act("Add a to-do", {text: "", due: ""}, a => { const v = load(); v.push({id: Date.now().toString(36), text: String(a.text), due: a.due || "", done: false}); save(v); return v; }),
    list: act("List to-dos", {}, () => load()),
    done: act("Mark done", {id: ""}, a => { const v = load(), x = v.find(t => t.id === a.id); if (!x) throw new Error("no such id"); x.done = true; save(v); return v; }),
    remove: act("Remove", {id: ""}, a => { save(load().filter(t => t.id !== a.id)); return load(); })
  }});

  // Python in a throwaway sandboxed frame (Pyodide from jsDelivr; first run downloads several MB)
  const CDN = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
  const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; connect-src https://cdn.jsdelivr.net";
  OpenAgent.register({id: "python", description: "Run Python in the browser (standard library; numpy and pandas load on import)", actions: {
    run: act("Run code; returns printed output and the last value", {code: ""}, a => new Promise((res, rej) => {
      const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.style.display = "none";
      const end = (fn, v) => { clearTimeout(timer); removeEventListener("message", on); f.remove(); fn(v); };
      const on = e => { if (e.source !== f.contentWindow || !e.data) return; if (e.data.ready) f.contentWindow.postMessage({code: String(a.code)}, "*"); else if (e.data.error) end(rej, new Error(e.data.error)); else end(res, e.data.result); };
      const timer = setTimeout(() => end(rej, new Error("Python timed out after 90s")), 90000);
      addEventListener("message", on);
      f.srcdoc = '<meta http-equiv="Content-Security-Policy" content="' + CSP + '"><script src="' + CDN + 'pyodide.js"><\/script><script>' +
        "addEventListener('message',async function(e){var out='';try{var p=await loadPyodide({indexURL:'" + CDN + "'});p.setStdout({batched:function(s){out+=s+'\\n'}});p.setStderr({batched:function(s){out+=s+'\\n'}});await p.loadPackagesFromImports(e.data.code);var v=await p.runPythonAsync(e.data.code);parent.postMessage({result:{output:out.slice(0,5000),value:v===undefined?null:String(v).slice(0,2000)}},'*')}catch(x){parent.postMessage({error:(out+String(x.message||x)).slice(-3000)},'*')}});" +
        "if(window.loadPyodide)parent.postMessage({ready:1},'*');else parent.postMessage({error:'Could not load Python from the CDN'},'*')<\/script>";
      document.body.appendChild(f);
    }))
  }});
})();
