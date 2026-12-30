(() => {
  const K = "openagent.files";
  const get = () => { try { return JSON.parse(localStorage.getItem(K)) || {} } catch { return {} } };
  const put = o => localStorage.setItem(K, JSON.stringify(o));
  OpenAgent.register({
    id: "files",
    description: "Virtual file storage in the browser (persists across sessions)",
    actions: {
      write:  {description: "Write a file", args: {path: "", content: ""}, run: a => { const f = get(); f[a.path] = String(a.content); put(f); return "wrote " + a.path + " (" + String(a.content).length + " chars)"; }},
      append: {description: "Append to a file", args: {path: "", content: ""}, run: a => { const f = get(); f[a.path] = (f[a.path] || "") + String(a.content); put(f); return "appended"; }},
      read:   {description: "Read a file", args: {path: ""}, run: a => { const f = get(); if (!(a.path in f)) throw new Error("not found"); return f[a.path]; }},
      list:   {description: "List files", run: () => Object.entries(get()).map(([p, c]) => ({path: p, size: c.length}))},
      delete: {description: "Delete a file", args: {path: ""}, run: a => { const f = get(); delete f[a.path]; put(f); return "deleted"; }},
      download: {description: "Make the browser download a file", args: {path: ""}, run: a => {
        const f = get(); if (!(a.path in f)) throw new Error("not found");
        const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([f[a.path]])); l.download = a.path.split("/").pop(); l.click(); return "download started"; }}
    }
  });
})();
