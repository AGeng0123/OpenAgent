# Coding playbook

## Common
- Deliver working code, not a sketch. Complete files, no placeholders, no "TODO".
- Multiple files are fine and load together: index.html, style.css, app.js. Use classic scripts that share globals. No import/export between files, no localStorage, avoid external CDNs.
- Make the UI responsive (viewport meta tag, flexible layout) and usable by touch.
- Keep state in variables; keep each file under ~300 lines.
- After artifact_create, call artifact_run. Read the console output, fix with artifact_patch, and run again until there are no errors.

## Branch: web app
- Structure: index.html (semantic markup), style.css (layout, readable typography), app.js (logic).
- Handle empty states and invalid input. Add keyboard support where it helps.

## Branch: game
- One requestAnimationFrame loop, fixed-step updates, clear start/restart controls.
- Support touch and keyboard input. Show score and game over state.

## Branch: script
- A single .js artifact. Print results with console.log so artifact_run returns them.
- Include at least a few self-checks with console.log of expected vs actual.

## Checklist
- artifact_run returned no errors and the console output matches the intent.
- All files referenced from the HTML exist in the artifact.
- No placeholders, no unfinished functions.
- Works at phone width.
- The final answer names the artifact and describes controls or usage in a few lines.
