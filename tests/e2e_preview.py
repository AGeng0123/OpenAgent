"""Browser end-to-end test of the artifact preview bridge (needs: pip install playwright && playwright install chromium).
Run from the repository root:  python tests/e2e_preview.py
"""
import base64, io, json, subprocess, sys, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "--bind", "127.0.0.1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
ART = {"id": "demo", "title": "Demo", "entry": "index.html", "version": 1, "type": "html", "files": {
  "index.html": '<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body><h1>Counter</h1><button id="inc" class="btn">Add one</button> <span id="n">0</span><br><input id="name" placeholder="Name"><button id="hi">Greet</button><p id="greet"></p><select id="s"><option>red</option><option>blue</option></select><canvas id="c" width="120" height="60"></canvas><script src="app.js"></script></body></html>',
  "style.css": "body{background:#eef6ff;padding:20px;font:16px sans-serif}.btn{background:#d9381e;color:#fff;border:0;padding:10px 18px;border-radius:8px}h1::after{content:' ABCDEFGH';color:#00f;font-weight:700}",
  "app.js": 'var n=0;document.getElementById("inc").onclick=function(){n++;document.getElementById("n").textContent=n;localStorage.setItem("n",n)};document.getElementById("hi").onclick=function(){document.getElementById("greet").textContent="Hello, "+document.getElementById("name").value+"!"};var x=document.getElementById("c").getContext("2d");x.fillStyle="#1f9d55";x.fillRect(10,10,60,30);document.addEventListener("keydown",function(e){if(e.key==="ArrowRight"){n+=10;document.getElementById("n").textContent=n}});'}}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(viewport={"width": 1400, "height": 900}).new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script("window.OPENAGENT_TEST=true")
        pg.goto("http://127.0.0.1:8765/index.html"); pg.wait_for_timeout(1500)
        out = pg.evaluate("""async art => { const T = window.__OA, s = T.cur(); s.artifacts.demo = art;
          const r = await T.ACTIONS.artifact_interact({id: 'demo', width: 420, height: 700, steps: [{type: 'click', text: 'Add one'}, {type: 'click', selector: '#inc'}, {type: 'type', selector: '#name', text: 'Ada'}, {type: 'click', text: 'Greet'}, {type: 'select', selector: '#s', value: 'blue'}, {type: 'key', key: 'ArrowRight'}, {type: 'eval', code: 'document.getElementById("n").textContent'}]}, {s});
          return {steps: JSON.parse(JSON.stringify(r.steps)), text: r.text, errors: r.errors, img: r.__image || null}; }""", ART)
        assert all(s["ok"] for s in out["steps"]), out["steps"]
        assert out["steps"][-1]["result"]["value"] == "12", "two clicks + ArrowRight should give 12"
        assert "Hello, Ada!" in out["text"] and out["errors"] == 0, out
        from PIL import Image
        im = Image.open(io.BytesIO(base64.b64decode(out["img"].split(",")[1]))).convert("RGB"); px = im.load()
        def count(f): return sum(1 for y in range(im.size[1]) for x in range(im.size[0]) if f(px[x, y]))
        assert count(lambda c: c[0] > 180 and c[1] < 90 and c[2] < 70) > 200, "red button visible in screenshot"
        assert count(lambda c: c[1] > 130 and c[0] < 70 and c[2] < 110) > 100, "canvas drawing visible in screenshot"
        assert count(lambda c: c[2] > 150 and c[0] < 110 and c[1] < 110) > 100, "::after text visible in screenshot"
        assert not errs, errs
        print("e2e preview ok")
        b.close()
finally:
    srv.terminate()
