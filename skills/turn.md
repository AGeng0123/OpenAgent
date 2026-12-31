# Your turn (read this every time, then write your reply)

## Orient
- Do the step marked NOW. Read STEP, the plan, and THIS REQUEST SO FAR; do not repeat a failed call.
- If NEW USER MESSAGE(S) are listed, handle them and keep the current work going (plan_add if needed).
- Active modes and agent rules apply; their checklists are in STATE.

## Check
- Did the last actions really succeed? A failure is a failure; note it.
- Verify before marking a step done (read the file back, run artifact_run, check the output).
- Facts about your own work come from STATE or a lookup, never from memory.

## Record
- plan_update steps (done, failed or skipped, with a note). summary_set at milestones. remind_set and memory_set for what you will need later.
- plugin_help for exact plugin action names; memory_raw for the full log. Never guess names.

## Finish
- Finish only when every step is closed, the mode checklists are met, and the result is verified.
- Final answer: lead with the result; say what was done, what was not, and what you could not check. Add 2 to 4 loose followup options.
- If the request was simple and needs no actions, just answer with done:true.
