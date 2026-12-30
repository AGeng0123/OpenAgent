OpenAgent.rest({
  id: "github",
  description: "GitHub REST API: repos, files, issues, PRs, code search",
  auth: [{key: "token", label: "GitHub personal access token"}],
  base: "https://api.github.com",
  headers: c => ({Authorization: "Bearer " + c.token, Accept: "application/vnd.github+json"}),
  actions: {
    me:           {description: "Authenticated user", path: "/user"},
    list_repos:   {description: "List your repos", args: {per_page: 30}, path: "/user/repos", query: ["per_page", "sort"]},
    get_repo:     {description: "Repo info", args: {owner: "", repo: ""}, path: "/repos/{owner}/{repo}"},
    list_issues:  {description: "List issues", args: {owner: "", repo: "", state: "open|closed|all"}, path: "/repos/{owner}/{repo}/issues", query: ["state", "per_page"]},
    create_issue: {description: "Create issue", args: {owner: "", repo: "", title: "", body: ""}, method: "POST", path: "/repos/{owner}/{repo}/issues", body: a => ({title: a.title, body: a.body})},
    comment:      {description: "Comment on issue/PR", args: {owner: "", repo: "", number: 1, body: ""}, method: "POST", path: "/repos/{owner}/{repo}/issues/{number}/comments", body: a => ({body: a.body})},
    list_prs:     {description: "List pull requests", args: {owner: "", repo: "", state: "open"}, path: "/repos/{owner}/{repo}/pulls", query: ["state"]},
    get_contents: {description: "Read a file or directory (content is base64)", args: {owner: "", repo: "", path: "", ref: ""}, path: "/repos/{owner}/{repo}/contents/{path}", raw: ["path"], query: ["ref"]},
    search_code:  {description: "Search code", args: {q: ""}, path: "/search/code", query: ["q"]},
    search_repos: {description: "Search repositories", args: {q: ""}, path: "/search/repositories", query: ["q"]},
    list_commits: {description: "List commits", args: {owner: "", repo: ""}, path: "/repos/{owner}/{repo}/commits", query: ["sha", "per_page"]}
  }
});

OpenAgent.register({
  id: "github_write",
  description: "GitHub: create or update a file via commit (decoded text in, auto base64)",
  auth: [{key: "token", label: "GitHub personal access token"}],
  actions: {
    put_file: {
      description: "Create/update a file", args: {owner: "", repo: "", path: "", content: "", message: "", branch: ""},
      async run(a, ctx) {
        const h = {Authorization: "Bearer " + ctx.creds().token, Accept: "application/vnd.github+json"};
        const url = `https://api.github.com/repos/${a.owner}/${a.repo}/contents/${a.path}`;
        const ex = await fetch(url + (a.branch ? "?ref=" + encodeURIComponent(a.branch) : ""), {headers: h});
        const sha = ex.ok ? (await ex.json()).sha : undefined;
        const r = await fetch(url, {method: "PUT", headers: h, body: JSON.stringify({
          message: a.message || "update via OpenAgent", content: btoa(unescape(encodeURIComponent(a.content))), sha, branch: a.branch || undefined})});
        return {status: r.status, data: await r.json()};
      }
    },
    read_file: {
      description: "Read a file as decoded text", args: {owner: "", repo: "", path: "", ref: ""},
      async run(a, ctx) {
        const h = {Authorization: "Bearer " + ctx.creds().token, Accept: "application/vnd.github+json"};
        const r = await fetch(`https://api.github.com/repos/${a.owner}/${a.repo}/contents/${a.path}` + (a.ref ? "?ref=" + encodeURIComponent(a.ref) : ""), {headers: h});
        const j = await r.json(); if (!r.ok) return {status: r.status, data: j};
        return {status: 200, content: decodeURIComponent(escape(atob(j.content.replace(/\n/g, "")))), sha: j.sha};
      }
    }
  }
});
