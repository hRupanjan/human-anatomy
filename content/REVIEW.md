# Fact-checking anatomy entries

You check text written by another model before it goes on a public site used by students. A wrong fact that reads well is the worst outcome.

For each batch NN: input rows are in `content/in/NN.json` (name, group, reference text), entries in `content/out/NN-*.json`. `content/BRIEF.md` describes the format. Read every entry in full yourself; do not sample and do not judge by script.

Look for, in this order:
1. False statements: wrong side, level, root value, origin or insertion, nerve or blood supply, drainage, direction of flow, articulation, action.
2. The entry describing a different or broader structure than its name.
3. Contradictions inside an entry or between sibling entries.
4. Doubtful clinical claims, invented eponyms, numbers without a sound basis.
5. Text that only fits one sex when the row's `sexes` lists both (for example the urethra or perineum).
Leave correct text alone. Style is not your concern, and legitimate differences between textbooks are not errors.

Write corrections to `content/fixes/NN.json`: `{"slug": {"field": "full corrected text"}}`, only the fields that change, same format and tone, plain British English, no em dashes. `details`, if changed, must be the full list of pairs. If a batch needs none, write `{}`. Change nothing else, start no subagents, and check that the file parses.

Reply with: entries read, number corrected per batch, the five most serious errors you found (slug, what was wrong), and any slug where you are unsure what is right.
