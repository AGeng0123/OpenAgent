OpenAgent.rest({
  id: "supabase",
  description: "Supabase PostgREST: select/insert/update/delete rows, call RPC",
  auth: [{key: "url", label: "Project URL (https://xxx.supabase.co)"}, {key: "key", label: "anon or service_role key"}],
  base: c => c.url.replace(/\/$/, "") + "/rest/v1",
  headers: c => ({apikey: c.key, Authorization: "Bearer " + c.key, Prefer: "return=representation"}),
  actions: {
    select: {description: "Select rows. q is a PostgREST query string, e.g. 'select=*&id=eq.5&limit=10'", args: {table: "", q: "select=*"}, path: "/{table}?{q}", raw: ["q"]},
    insert: {description: "Insert rows (array of objects)", args: {table: "", rows: []}, method: "POST", path: "/{table}", body: a => a.rows},
    update: {description: "Update rows matching q (e.g. 'id=eq.1')", args: {table: "", q: "id=eq.1", values: {}}, method: "PATCH", path: "/{table}?{q}", raw: ["q"], body: a => a.values},
    upsert: {description: "Upsert rows", args: {table: "", rows: []}, method: "POST", path: "/{table}", body: a => a.rows},
    delete: {description: "Delete rows matching q", args: {table: "", q: "id=eq.1"}, method: "DELETE", path: "/{table}?{q}", raw: ["q"]},
    rpc:    {description: "Call a Postgres function", args: {fn: "", params: {}}, method: "POST", path: "/rpc/{fn}", body: a => a.params || {}}
  }
});
