# OpenAgent

Static GitHub Pages app that turns the FreeAI chat-completions API into a continuously running agent.

Files: index.html, style.css, app.js, repo.js, icons.js, artifacts.js, config.js, plugins/, skills/, worker/ (backend)

## Deploy
1. Upload everything (keep `plugins/`) to a repo.
2. Edit `config.js` (`baseUrl` = your Worker URL if you use the CORS proxy, `apiKey` if calling directly).
3. Settings > Pages > deploy from `main`, root.

## Workspace (right panel)
- Plan: steps, substeps and descriptions the agent writes first and updates as it works.
- Artifacts: files the agent builds (pages, apps, scripts, docs). Preview and run in a sandbox, view code, open in a tab, download (.zip for bundles).
- Notes: saved summary, reminders for its future self (you can add some too), raw memory.
- Context: what is sent every turn and an estimated token breakdown.

## Core actions
plan_set, plan_update, plan_add, summary_set, remind_set, remind_clear, memory_set/get/delete,
artifact_create, artifact_write_file, artifact_patch, artifact_read, artifact_list, artifact_delete, artifact_open, artifact_run,
fetch, fetch_text, js, now, wait, notify, log, ask_user, plugin_help.

## Plugins
Add `plugins/yours.js` and list it in `plugins/index.json`. Use `OpenAgent.rest({...})` or `OpenAgent.register({...})`.

## Notes
- Artifact previews run in a sandboxed iframe without same-origin access, so they cannot read your credentials, and localStorage is unavailable inside them.

## v7 additions
- Attachments: images (sent inline to vision models, auto-disabled if rejected) and text files (saved as artifacts).
- Multi-file artifacts: all files load together when opened; unreferenced css/js are auto-included; pages can link to each other.
- New actions: plan_remove, progress_get, summary_get, memory_raw. plan_add accepts parent/after/substeps; ids never renumber.
- System prompt lists only recently used plugin actions; others via plugin_help.
- UI: progress strip, editable plan, toasts, fullscreen/phone-width preview, resizable workspace, shortcuts (Cmd/Ctrl+K new task, Cmd/Ctrl+. workspace).

## v9: reliability
- STATE block (goal, plan with NOW step, artifacts, memory, recent log, reminders) is appended to the end of every request, so the model always sees its current position last.
- The app advances the plan itself (next step activates when one is done; parents close when substeps finish).
- Finishing with open plan steps is blocked (twice), then leftovers are marked skipped.
- Older messages are condensed automatically into a digest; the raw log is always kept.
- Unknown actions, missing required arguments and unknown plugin arguments return precise errors with the correct usage.
- Low temperature, JSON mode (auto-disables if rejected), and an optional planning model for the first turn and after repeated failures.
- Skills (skills/*.md) are optional playbooks; the skills folder is included.

## v10: coding on real repositories, cited search, backend
- Say "open owner/name and ...". The agent greps, reads and edits files; the Changes tab shows the diff. "Open pull request" commits to a new branch (never the base branch). Needs a GitHub token in Plugins (fine-grained: Contents and Pull requests, read and write, only the repos you need). It cannot run the repository's code or tests.
- `search.web` searches Wikidata (with Wikipedia summaries) and returns numbered sources. It finds named things, not arbitrary web pages.
- Commits, pull requests, posts and non-GET requests ask you first (Settings > Ask before changing things).
- The `js` action now runs in an isolated sandbox: no access to the page, saved tokens or network. "Open in new tab" keeps artifacts sandboxed too.
- Backend: see `worker/` (same secret and variable names as the deployed Worker; only needed for chat and the Notion proxy). For Notion, set the proxy in Settings to `https://YOUR-WORKER/?u={url}`. Test with `node worker/test.mjs`.
- Remaining risk: content the agent reads can try to steer it, and GET requests are not gated, so treat private repositories with care.

## v11: redesign and connectors
- Modes: Auto, Search, Research, Code, Build. Type `/` for commands, Cmd/Ctrl+K to search threads and commands, Cmd/Ctrl+Shift+O for a new thread.
- Connectors screen turns each plugin on or off and holds its keys.
- Added: Wikidata, OpenAlex, Crossref, Open Library, dictionary, places, currency, World Bank, earthquakes, npm, PyPI, crates, OSV security, jsDelivr, Stack Overflow, Hacker News search, DEV, GitHub CI/PRs, calculator and encoding tools, to-dos, Python (Pyodide), GitLab, Linear, Airtable, Telegram.
- Python downloads Pyodide from jsDelivr and can only reach that CDN.

## v12
- Fixed: reopening a thread lost the thinking and action lines (stale nodes were reused after a re-render).
- User messages are bubbles again, not headings.
- STATE now carries: step counter, overall summary, a raw log of the current request (thoughts, actions, outputs), memory_raw and plugin_help pointers, and any new user messages sent mid-run. Result messages also start with a STEP tag.
- skills/turn.md ("your turn" checklist) is appended to every model request. Edit it to change the agent's habits.
- Messages sent mid-run are queued in STATE and the agent is told to handle them while continuing.
- Connectors and Settings are separate pages (#/connectors, #/connectors/<id>, #/settings/<section>); settings save as you change them. Search sits next to the sidebar toggle.

## v13
- Modes are combinable: tick any of Search, Research, Code, Build (Auto = none ticked). Each active mode loads its own rule file (`skills/mode-*.md`) into the instructions and re-shows its checklist in STATE every turn. Before the agent may finish, it must review the checklists once (mode review step).
- `skills/turn.md` is still sent with every request. All skill files were rewritten.
- New models in the picker: nemotron-3.5-lightning-free, glyph-cluster, beam-contributor, flint-v1.1 (ids used exactly as given) next to the auto/* ones.
- Temperature: default (send nothing), fixed, or dynamic (set per step: higher when planning, writing or stuck, lower when acting).
- "Continue with" options replace the exact-question follow-ups.
- Settings > Provider: bring your own key (OpenAI-compatible base URL, key, model). The key stays in this browser; the provider must allow browser (CORS) requests.
- Workspace panel: compact segmented tabs with icons, a live progress line under the title, calmer cards.
