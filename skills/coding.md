# Coding playbook (artifacts)

## Common
- Deliver working code, not a sketch. Complete files, no placeholders, no TODO.
- Multiple files load together: index.html, style.css, app.js. Classic scripts sharing globals. No import/export between files, avoid external CDNs. localStorage works but is in-memory only.
- Make the UI responsive (viewport meta tag, flexible layout) and usable by touch.
- Keep state in variables; keep each file under about 300 lines.
- Changing existing work: edit the same artifact id so it becomes a new version. Do not create a copy unless asked.
- After artifact_create, call artifact_run. Read the console output, fix with artifact_patch, and run again until there are no errors. Run once more after your last edit.
- For pages, call artifact_look to see the result and artifact_interact to click through the main flow.

## Branch: web app
- Structure: index.html (semantic markup), style.css (layout, readable typography), app.js (logic).
- Handle empty states and invalid input. Add keyboard support where it helps.

## Branch: game
- One requestAnimationFrame loop, fixed-step updates, clear start and restart controls.
- Support touch and keyboard input. Show score and a game over state.

## Branch: script
- A single .js artifact. Print results with console.log so artifact_run returns them.
- Include a few self-checks that log expected versus actual.

## Checklist
- artifact_run returned no errors and the console output matches the intent, after the last edit.
- All files referenced from the HTML exist in the artifact.
- No placeholders, no unfinished functions.
- artifact_look shows the intended layout, and artifact_interact confirmed the main flow.
- Works at phone width (artifact_look with width 390).
- The final answer names the artifact and describes controls or usage in a few lines.
