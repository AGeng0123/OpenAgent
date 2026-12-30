# OpenAgent

A static GitHub Pages app that turns the FreeAI API (OpenAI-compatible chat completions) into a continuously running agent.

## Deploy
1. Create a repo and upload everything in this folder (keep the `plugins/` folder).
2. Edit `config.js` and set `apiKey`. It is public once deployed.
3. Settings > Pages > deploy from the `main` branch, root.

## How the agent works
The model replies with JSON: `{"thought":"...","actions":[{"action":"name","args":{}}],"done":false}`.
All actions in a reply run in order, outputs are sent back, and the loop continues until `done:true`.
State is saved in localStorage, so it auto-resumes after reloads, network drops and timeouts.

## Adding plugins
Create `plugins/myplugin.js`, add the filename to `plugins/index.json`.
Use `OpenAgent.rest({...})` for REST APIs (see `plugins/github.js`) or `OpenAgent.register({id, description, auth, actions:{name:{description,args,run(args,ctx)}}})` for custom code.
`ctx.creds()` returns the user's saved credentials; `ctx.http(url, opts, useProxy)` makes a request.

## Notes
- Browser CORS limits what APIs plugins can reach. Set a proxy template in Settings for those.
- The `js` action runs model-written code in the page. Use trusted goals only.
