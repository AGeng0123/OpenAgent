# Repository playbook

## Common
- Open the repo, then find the relevant code with repo.grep and repo.tree before changing anything.
- Read the whole area you will edit. Follow the existing naming, style and libraries.
- Prefer repo.edit with a few lines of context over rewriting a file with repo.write.
- When you rename or change a function, grep for every caller.
- You cannot execute the repository. Say what was not run.

## Branch: bug fix
- Name the cause in the code before editing. Change as little as fixes it.

## Branch: feature
- Find the closest existing feature and build the new one the same way.

## Checklist
- repo.diff shows only intended changes.
- No leftover placeholders or debug output.
- The final answer lists changed files, why, and what still needs testing.
