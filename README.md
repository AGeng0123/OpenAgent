# OpenAgent

A static web app (GitHub Pages) that turns a chat-completions API into a long-running agent with plans, artifacts, connectors, projects and custom agents. Everything is stored in your browser.

## Deploy
1. Upload everything (keep `plugins/`, `skills/`) to a repository.
2. Edit `config.js`: `baseUrl` is your Worker URL (see `worker/`), or use Settings > Account and keys to bring your own key.
3. Settings > Pages > deploy from `main`, root.

Run the smoke test (no browser needed): `node tests/smoke.js`. Browser test of the preview bridge (needs Playwright): `python tests/e2e_preview.py`. It drives the real app code with a fake model: prose replies, multi-step plans, JSON repair, parallel reads, repeated-call blocking, edit-and-resend, agents, projects and permissions.

## Models and keys
The model picker has three columns: category (Suggested, Your models, Free unlimited, Limited, Paid), family, and model with its limit or price.

- **Your keys** (Settings > Account and keys): add several, from different providers. They stay in your browser.
- **Site keys** (Worker secrets `UNOROUTER_API_KEY`, `OPENROUTER_API_KEY`, optional): serve free models only.
- **Shared keys** ("Support OpenAgent"): off until the Worker has a D1 database bound as `DB` and a `KEY_SECRET` secret (see `worker/wrangler.toml`). Keys are encrypted at rest. Sharers choose free-only, priority, content filter, daily and per-minute limits, hours and expiry.

**Accounts** use Supabase Auth. Sharing a key, and using other people's, needs sign-in; each account gets `USER_DAILY` (default 100) supporter-key requests a day. Supabase's built-in email only reaches your own team, so either turn **Confirm email** off (Authentication > Sign In / Providers) or set up custom SMTP.

Before enabling sharing, read the providers' terms. OpenRouter's forbid reselling or transferring access.

## Using it
- **Modes** (the button next to + in the message box): tick any of Search, Research, Code, Build (none = Auto). Each active mode loads `skills/mode-*.md` into the instructions and its checklist is re-shown every turn; the agent must review the checklists once before it may finish.
- **Every turn** the model gets a STATE block: step counter, goal, plan with the NOW step, overall summary, a raw log of the current request, artifacts, memory, reminders, new user messages sent mid-run, the active agent and project, then `skills/turn.md` ("you write the next reply now").
- **Projects** (`#/projects`): shared instructions, a default agent, threads, agents and an artifact library (`project_files`, `project_read`, `project_load`, `project_save`).
- **Agents** (`#/agents`): persistent custom agents with name, description, optional model, tone of voice, `agent.md`, `skill.md`, `turn.md`. Start from a template, write one by hand, or ask OpenAgent (`agent_save`, `agent_get`, `agent_list`, `agent_delete`, `agent_use`; changes ask for approval). Switch a thread's agent from + in the message box. Export and import as JSON.
- **Connectors** (`#/connectors`): details for each connector, credentials, and a switch per action plus "Ask first" for write actions (`plugins/details.json`).
- **Settings** (`#/settings/...`): General (model, theme, approvals), Account and keys, Advanced (temperature, limits, network), and Data (backup and restore). Rename, export or delete a thread from its title.
- **Workspace** (right panel): Plan, Artifacts, Changes, Notes, Context.

## Seeing and using pages
- **Languages:** HTML, Markdown, SVG, JavaScript, React (`.jsx`/`.tsx`), TypeScript, Python and Mermaid diagrams. The React, TypeScript, Mermaid and Python runtimes load from jsDelivr when first used.
- **Web access:** signed-in users can have the agent search the web and open any public page; artifacts can read the web with `webFetch(url)`. Search needs a Tavily key (`TAVILY_API_KEY`) in the Worker.
- **Versions:** changes to an artifact are saved as the next version (one per request). Older versions can be viewed and restored.
- **Agent:** `artifact_look` opens an html, svg or markdown artifact in a hidden browser frame and returns a screenshot (attached as an image for vision models), the visible text and a numbered list of clickable or typeable elements. `artifact_interact` runs steps (click, type, key, scroll, hover, select, eval, wait) in one live page, then returns the same view. Screenshots are shown in the thread.
- **You:** the preview toolbar has a target button (click an element and its selector and position go into your message, with a screenshot) and a camera button (attach a screenshot; Shift-click saves it). Preview sizes cycle through fit, phone and tablet.
- Previews allow forms, modals, popups, downloads and pointer lock, and localStorage works in memory.
- Screenshots are drawn from the page's DOM and styles, so cross-origin images and some effects may be missing.

## Reliability
- Replies are repaired before they are rejected (code fences, smart quotes, trailing commas, raw newlines, truncated JSON). A plain-prose reply to a simple question becomes the answer.
- Independent read-only calls (fetch and plugin lookups) run in parallel; an identical call made a third time with no change in between is blocked with a hint.
- Simple questions skip the plan and the heavy state block; long runs get the full STATE every turn.
- Hover a sent message to copy it or edit and resend it (the thread rewinds to that point; files and notes are kept).

## Files
- `index.html`, `style.css`, `app.js`, `repo.js`, `artifacts.js`, `icons.js`, `config.js`
- `plugins/*.js` + `plugins/index.json` + `plugins/details.json`: connectors. Use `OpenAgent.rest({...})` or `OpenAgent.register({...})`.
- `skills/`: `turn.md`, `mode-*.md` (always applied), and optional playbooks the agent can read with `skill_get` (listed in `skills/index.json`).
- `worker/`: Cloudflare Worker that holds the free API keys and proxies requests.
- `tests/smoke.js`: logic smoke test.

## Core actions
plan_set, plan_update, plan_add, plan_remove, progress_get, summary_set/get, remind_set/clear, memory_set/get/delete/raw, artifact_create/write_file/patch/read/list/delete/open/run, fetch, fetch_text, js, now, wait, notify, log, ask_user, plugin_help, skill_list, skill_get, agent_*, project_*.

## Notes
- Artifact previews run in a sandboxed iframe without same-origin access, so they cannot read your credentials.
- Browser storage is limited (about 5 MB). Settings > Data shows usage and exports backups.
- Anything in `config.js` is public once deployed. Keys you type in the UI stay in your browser.
