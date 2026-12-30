OpenAgent.rest({
  id: "notion", description: "Notion API (needs a CORS proxy in Settings)", proxy: true,
  auth: [{key: "token", label: "Integration token"}],
  base: "https://api.notion.com/v1",
  headers: c => ({Authorization: "Bearer " + c.token, "Notion-Version": "2022-06-28"}),
  actions: {
    search:     {description: "Search pages/databases", args: {query: ""}, method: "POST", path: "/search", body: a => ({query: a.query})},
    get_page:   {description: "Get a page", args: {id: ""}, path: "/pages/{id}"},
    query_db:   {description: "Query a database", args: {id: "", filter: {}}, method: "POST", path: "/databases/{id}/query", body: a => (a.filter ? {filter: a.filter} : {})},
    create_page:{description: "Create a page (raw Notion body)", args: {body: {}}, method: "POST", path: "/pages", body: a => a.body}
  }
});
