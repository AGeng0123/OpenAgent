(() => {
  const R = OpenAgent.rest.bind(OpenAgent), bearer = c => ({Authorization: "Bearer " + c.token});
  R({id: "gitlab", description: "GitLab projects, issues and merge requests", auth: [{key: "token", label: "Personal access token"}], base: "https://gitlab.com/api/v4", headers: bearer, actions: {
    projects: {description: "Your projects", path: "/projects", defaults: {membership: true, per_page: 10, simple: true}},
    issues: {description: "Issues of a project id", args: {id: 0}, path: "/projects/{id}/issues", defaults: {state: "opened", per_page: 10}},
    merge_requests: {description: "Open merge requests", args: {id: 0}, path: "/projects/{id}/merge_requests", defaults: {state: "opened"}}}});
  R({id: "linear", description: "Linear issues", auth: [{key: "token", label: "API key"}], base: "https://api.linear.app", headers: c => ({Authorization: c.token}), actions: {
    my_issues: {description: "Issues assigned to you", method: "POST", path: "/graphql", body: () => ({query: "{viewer{assignedIssues(first:20){nodes{identifier title state{name} url}}}}"})},
    create_issue: {description: "Create an issue", args: {teamId: "", title: "", description: ""}, method: "POST", path: "/graphql", body: a => ({query: "mutation($i:IssueCreateInput!){issueCreate(input:$i){issue{identifier url}}}", variables: {i: {teamId: a.teamId, title: a.title, description: a.description}}})},
    teams: {description: "Teams and their ids", method: "POST", path: "/graphql", body: () => ({query: "{teams{nodes{id name}}}"})}}});
  R({id: "airtable", description: "Airtable records", auth: [{key: "token", label: "Personal access token"}], base: "https://api.airtable.com/v0", headers: bearer, actions: {
    list: {description: "List records", args: {baseId: "", table: ""}, path: "/{baseId}/{table}", defaults: {maxRecords: 20}},
    create: {description: "Create a record", args: {baseId: "", table: "", fields: {}}, method: "POST", path: "/{baseId}/{table}", body: a => ({fields: a.fields})}}});
  R({id: "telegram", description: "Send Telegram messages with your bot", auth: [{key: "bot", label: "Bot token"}, {key: "chat", label: "Chat id"}], base: "https://api.telegram.org", actions: {
    send: {description: "Send a message", args: {text: ""}, path: "/bot{bot}/sendMessage?chat_id={chat}", raw: ["bot"], query: ["text"], map: d => ({ok: d.ok, error: d.description})}}});
})();
