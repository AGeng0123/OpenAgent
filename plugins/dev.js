(() => {
  const R = OpenAgent.rest.bind(OpenAgent), pick = (list, fn) => (list || []).slice(0, 8).map(fn);
  R({id: "npm", description: "npm packages: info, search, downloads", base: "", actions: {
    info: {description: "Package metadata (latest version)", args: {name: ""}, path: "https://registry.npmjs.org/{name}/latest", map: d => ({name: d.name, version: d.version, description: d.description, license: d.license, dependencies: d.dependencies, peerDependencies: d.peerDependencies, engines: d.engines, deprecated: d.deprecated})},
    search: {description: "Search packages", args: {text: ""}, path: "https://registry.npmjs.org/-/v1/search", defaults: {size: 8}, query: ["text"], map: d => pick(d.objects, o => ({name: o.package.name, version: o.package.version, description: o.package.description}))},
    downloads: {description: "Downloads last week", args: {name: ""}, path: "https://api.npmjs.org/downloads/point/last-week/{name}", raw: ["name"]}}});
  R({id: "pypi", description: "Python packages on PyPI", base: "https://pypi.org/pypi", actions: {
    info: {description: "Package metadata", args: {name: ""}, path: "/{name}/json", map: d => ({name: d.info.name, version: d.info.version, summary: d.info.summary, requires_python: d.info.requires_python, requires: (d.info.requires_dist || []).slice(0, 30), license: d.info.license && d.info.license.slice(0, 80)})}}});
  R({id: "crates", description: "Rust crates", base: "https://crates.io/api/v1", actions: {
    search: {description: "Search crates", args: {q: ""}, path: "/crates", defaults: {per_page: 8}, query: ["q"], map: d => pick(d.crates, c => ({name: c.name, version: c.max_version, description: c.description, downloads: c.downloads}))}}});
  R({id: "security", description: "OSV.dev: known vulnerabilities in packages", base: "https://api.osv.dev/v1", actions: {
    check: {description: "ecosystem: npm, PyPI, crates.io, Go, Maven", args: {name: "", ecosystem: "npm", version: ""}, method: "POST", path: "/query", body: a => ({package: {name: a.name, ecosystem: a.ecosystem || "npm"}, version: a.version || undefined}), map: d => ({count: (d.vulns || []).length, vulnerabilities: pick(d.vulns, v => ({id: v.id, summary: v.summary, aliases: v.aliases}))})}}});
  R({id: "cdn", description: "jsDelivr: list versions and files of a package", base: "https://data.jsdelivr.com/v1/packages/npm", actions: {
    versions: {description: "Published versions", args: {name: ""}, path: "/{name}", raw: ["name"], map: d => ({tags: d.tags, versions: (d.versions || []).slice(0, 20).map(v => v.version)})}}});
  R({id: "stackoverflow", description: "Stack Overflow questions and answers", base: "https://api.stackexchange.com/2.3", actions: {
    search: {description: "Search questions", args: {q: ""}, path: "/search/advanced", defaults: {site: "stackoverflow", order: "desc", sort: "relevance", pagesize: 8}, query: ["q"], map: d => pick(d.items, q => ({id: q.question_id, title: q.title, score: q.score, answered: q.is_answered, url: q.link}))},
    answers: {description: "Top answers for a question id", args: {id: 1}, path: "/questions/{id}/answers", defaults: {site: "stackoverflow", order: "desc", sort: "votes", filter: "withbody", pagesize: 3}, map: d => pick(d.items, a => ({score: a.score, accepted: a.is_accepted, body: String(a.body).slice(0, 1800)}))}}});
  R({id: "hn_search", description: "Full-text search of Hacker News", base: "https://hn.algolia.com/api/v1", actions: {
    search: {description: "Search stories", args: {query: ""}, path: "/search", defaults: {tags: "story", hitsPerPage: 8}, query: ["query"], map: d => pick(d.hits, h => ({title: h.title, points: h.points, url: h.url || "https://news.ycombinator.com/item?id=" + h.objectID}))}}});
  R({id: "devto", description: "Articles on DEV", base: "https://dev.to/api", actions: {
    top: {description: "Popular articles for a tag", args: {tag: "javascript"}, path: "/articles", defaults: {per_page: 8, top: 7}, query: ["tag"], map: d => pick(d, a => ({title: a.title, url: a.url, reactions: a.public_reactions_count}))}}});

  // GitHub beyond files: history, pull requests and CI results
  const shared = () => { try { return JSON.parse(localStorage.getItem("openagent.creds")).github.token; } catch (e) { return ""; } };
  const gh = c => { const t = c.token || shared(); return Object.assign({Accept: "application/vnd.github+json"}, t ? {Authorization: "Bearer " + t} : {}); };
  const repo = "/repos/{owner}/{repo}", base = {owner: "", repo: ""};
  R({id: "ci", description: "GitHub Actions and pull requests: check whether builds and tests pass", auth: [{key: "token", label: "GitHub token (same as github; optional for public repos)", optional: true}], base: "https://api.github.com", headers: gh, actions: {
    runs: {description: "Recent workflow runs", args: Object.assign({branch: ""}, base), path: repo + "/actions/runs", defaults: {per_page: 8}, query: ["branch"], map: d => pick(d.workflow_runs, r => ({id: r.id, name: r.name, branch: r.head_branch, status: r.status, result: r.conclusion, url: r.html_url}))},
    jobs: {description: "Jobs and failed steps of a run", args: Object.assign({run_id: 0}, base), path: repo + "/actions/runs/{run_id}/jobs", map: d => (d.jobs || []).map(j => ({name: j.name, result: j.conclusion || j.status, failed_steps: (j.steps || []).filter(s => s.conclusion === "failure").map(s => s.name)}))},
    pr_files: {description: "Changed files and patches of a pull request", args: Object.assign({number: 1}, base), path: repo + "/pulls/{number}/files", map: d => d.map(f => ({file: f.filename, status: f.status, patch: String(f.patch || "").slice(0, 1200)}))},
    releases: {description: "Latest releases", args: base, path: repo + "/releases", defaults: {per_page: 5}, map: d => pick(d, r => ({tag: r.tag_name, date: r.published_at, notes: String(r.body || "").slice(0, 600)}))}}});
})();
