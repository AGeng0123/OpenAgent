# OpenAgent

A static web app (GitHub Pages) that turns a chat-completions API into a long-running agent with plans, artifacts, connectors, projects and custom agents. Everything is stored in your browser.

**Version 2.1.0** · created by **Andy Geng** ([@AGeng0123](https://github.com/AGeng0123)) · source, issues and releases in this repository. The app tells the agent these facts every turn, so "what are you?" and "who made you?" are answered from them instead of from the model's training data. The same facts are on the in-app page **About** (`#/settings/about`, or type `/about`).

## Deploy
1. Upload everything (keep `plugins/`, `skills/`) to a repository.
2. Edit `config.js`: `baseUrl` is your Worker URL (see `worker/`), or use Settings > Provider to bring your own key.
3. Settings > Pages > deploy from `main`, root.

Run the smoke test (no browser needed): `node tests/smoke.js`. It drives the real app code with a fake model: prose replies, multi-step plans, JSON repair, parallel reads, repeated-call blocking, edit-and-resend, agents, projects, permissions, answer cleaning and the no-repeat rules.

`node tests/dom.js` (needs `npm i jsdom`) loads the real `index.html` in jsdom and checks what a user sees: boot, greeting, footer, the About page, an identity answer, compliance chatter being removed before display, Retry rewriting one answer instead of two, and an empty `final` being asked for.

Browser test of the preview bridge (needs Playwright): `python tests/e2e_preview.py`.

## UnoRouter free models
The model picker lists UnoRouter's `:free` models next to the built-in ones. The Worker holds the key and refuses any paid model.

1. `cd worker && npx wrangler secret put UNOROUTER_API_KEY`
2. `npx wrangler deploy`

Each free model allows about one request a minute. "auto-rotate free" (`unorouter/auto`) switches to another model when one is busy; a single chosen model waits its turn. Some providers keep or train on prompts, and UnoRouter asks for your consent before using them.

## Using it
- **Modes**: tick any of Search, Research, Code, Build (none = Auto). Each active mode loads `skills/mode-*.md` into the instructions and its checklist is re-shown every turn; the agent must review the checklists once before it may finish.
- **Every turn** the model gets a STATE block: step counter, goal, plan with the NOW step, overall summary, a raw log of the current request, artifacts, memory, reminders, new user messages sent mid-run, the active agent and project, then `skills/turn.md` ("you write the next reply now").
- **Projects** (`#/projects`): shared instructions, a default agent, threads, agents and an artifact library (`project_files`, `project_read`, `project_load`, `project_save`).
- **Agents** (`#/agents`): persistent custom agents with name, description, optional model, tone of voice, `agent.md`, `skill.md`, `turn.md`. Start from a template, write one by hand, or ask OpenAgent (`agent_save`, `agent_get`, `agent_list`, `agent_delete`, `agent_use`; changes ask for approval). Switch a thread's agent with the chip in the top bar. Export and import as JSON.
- **Connectors** (`#/connectors`): details for each connector, credentials, and a switch per action plus "Ask first" for write actions (`plugins/details.json`).
- **Settings** (`#/settings/...`): model, temperature (default / fixed / dynamic), BYOK provider, agent behaviour, network, data backup and restore, appearance, and **About** (version, creator, model, endpoint, storage, keyboard).
- **Workspace** (right panel): Plan, Artifacts, Changes, Notes, Context.

## Seeing and using pages
- **Agent:** `artifact_look` opens an html, svg or markdown artifact in a hidden browser frame and returns a screenshot (attached as an image for vision models), the visible text and a numbered list of clickable or typeable elements. `artifact_interact` runs steps (click, type, key, scroll, hover, select, eval, wait) in one live page, then returns the same view. Screenshots are shown in the thread.
- **You:** the preview toolbar has a target button (click an element and its selector and position go into your message, with a screenshot) and a camera button (attach a screenshot; Shift-click saves it). Preview sizes cycle through fit, phone and tablet.
- Previews allow forms, modals, popups, downloads and pointer lock, and localStorage works in memory.
- Screenshots are drawn from the page's DOM and styles, so cross-origin images and some effects may be missing.

## Answer quality
The agent never reports on its own instructions. Three things enforce that, because a weak model will happily write "Checklist: all items met ✅" into the answer:
- **Prompt**: an identity block (name, version, creator, repo, current model, where data lives) and a hard "never in `final`" list covering checklists, mode/skill files, STATE, JSON, compliance sections, self-checks, apologies for being an AI, and repeats.
- **Sanitizer**: before an answer is stored, meta sections and lines are removed (a heading such as Checklist/Compliance/Verification with its list, "as per skills/turn.md", "done:true", "I reviewed the mode checklists"). It does nothing when the user's own question is about skills, prompts or checklists, so real explanations survive.
- **Dedupe**: an answer written twice, repeated paragraphs, repeated long lines and a sentence stuck on repeat are collapsed. Code blocks are never touched.
- **No repeated work**: a read may be repeated twice, a write never (same action and arguments); creating an artifact with identical content, or rewriting a file with identical content, returns `unchanged` instead of a new version; `done:true` without a `final` asks once instead of printing "Done.".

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
- `tests/smoke.js`: logic smoke test. `tests/dom.js`: browser-free DOM test (jsdom). `tests/e2e_preview.py`: real-browser preview test.

## Core actions
plan_set, plan_update, plan_add, plan_remove, progress_get, summary_set/get, remind_set/clear, memory_set/get/delete/raw, artifact_create/write_file/patch/read/list/delete/open/run, fetch, fetch_text, js, now, wait, notify, log, ask_user, plugin_help, skill_list, skill_get, agent_*, project_*.

## Notes
- Errors are rewritten for the user: auth, network and rate-limit failures say what to change, and everything else points at Resume.
- Saves are coalesced (one `localStorage` write per burst, flushed when the tab hides or unloads), so long runs stay smooth.
- Artifact previews run in a sandboxed iframe without same-origin access, so they cannot read your credentials.
- Browser storage is limited (about 5 MB). Settings > Data shows usage and exports backups.
- Anything in `config.js` is public once deployed. Keys you type in the UI stay in your browser.
