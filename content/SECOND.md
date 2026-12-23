# Second full check

The entries in `content/second/` go on a public anatomy site for students. One model wrote them and a second corrected them, yet a random sample still had a serious error in about 4% of entries. Find those that remain.

Read every entry in full yourself, not by script and without subagents. Look hardest at:
- relations to neighbours (deep to, behind, medial to, runs with), in `location` and `structure`; most remaining errors are there
- an entry describing a broader or different structure than its slug names; some were wrongly rewritten during the first check
- clinical claims, and mechanisms stated the wrong way round
- side, level, root value, attachment, nerve and blood supply, drainage, direction of flow, action
- contradictions inside an entry

Correct only what is false or would mislead. Leave style and legitimate textbook differences alone. If you are not sure something is wrong, look it up or leave it and report it; do not replace a correct statement.

For input `second/NX.json` write `content/fixes/second-NX.json` as soon as that file is done: `{"slug": {"field": "full corrected text"}}`, only fields that change, plain British English, no em dashes; `details`, if changed, is the full list of pairs. Change no other file. This repo is not boarded on the AI-First kit, so its session-close files do not apply.

Reply with: entries read and corrected per file, each serious error in one line, and anything you are unsure of.
