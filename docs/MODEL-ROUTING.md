# Model routing rubric

Pick the cheapest model that clears the bar for the task. Score each task 1-3 on every axis, then route.

| Axis | 1 | 3 |
|---|---|---|
| Judgement | mechanical, spec decides everything | many unstated decisions |
| Context | fits in one prompt | needs the whole project history |
| Cost of a silent error | visible at once | a student learns something false |
| Volume | one output | thousands of outputs |

| Task | Profile | Route | Why |
|---|---|---|---|
| Geometry pipeline, female warp, licensing, integration | judgement 3, context 3 | Orchestrator (Claude Opus 5.6, main account) | Handing it off would cost more context than doing it |
| 3D viewer and interface | judgement 3, context 1 | Claude Alt | Self-contained from docs/SPEC.md; keeps load off the main account |
| ~1,850 structure descriptions | volume 3, judgement 1 | OpenCode, model chosen by pilot | Grounded rewriting of supplied reference text |
| Medical fact check | error cost 3 | Codex | Different vendor from the writer, so mistakes are less correlated |
| Visual check of rendered screens | images | Antigravity (Gemini) | Independent eyes on screenshots |
| Counting, validation, joins | deterministic | Scripts, no model | Free and exact |

Rules: writer and checker are never the same vendor. Bulk work starts with a small pilot. Every model output passes a script check before it ships.

## Description pilot, 2026-12-23 (13 entries each)
- DeepSeek V4.1 Flash: most precise, notes anatomical variation, followed the brief. Main writer.
- MiMo V2.6 Pro: accurate and cautious, followed the brief. Second writer.
- GLM 5.3 Flash: richer prose but looser claims, and created files it was told not to. Not used.

## Final acceptance (orchestrator, in person)
The orchestrator reviews everything against the user's own words, in a real browser. A builder's report is not evidence.

- [x] Opens as a plain web page, nothing to install; production build served statically works
- [x] Male and female bodies both load
- [x] Skin strips to muscles, to organs, to bones
- [x] Every structure can be reached, and hovering or selecting it shows a description
- [x] Descriptions exist for every structure and pass the fact check
- [x] Sides, names and positions are anatomically right on both bodies
- [x] Works on a phone-sized screen and by keyboard
- [x] Licences allow public hosting and every source is credited

Signed off 2026-12-23. Not covered: a physical phone, Safari itself, a slow connection, and review by a qualified anatomist.

## Fact check, 2026-12-23
- First pass (Codex): 1,854 read, 700 corrected.
- Random sample of 140 by Claude Alt: 6 serious errors left, 10 minor. At least two were introduced by the first pass.
- Second pass (Claude Alt) over the other 1,714: 83 corrected. No sample was drawn after it, so the remaining error rate is not measured.
- Doubtful positions were settled by measuring the 3D model.

## Life-stage fact check, 2026-12-23
- Codex read the stage and part text for Before birth and Growing up: 28 findings, 3 serious (reduced fetal movement, waters breaking, how the head passes the pelvis), 25 minor.
- The orchestrator judged every one sound and applied them all, five in its own wording. No sample was drawn afterwards.

## Growth and body fat engines, 2026-12-23
- Written and checked by the orchestrator (Claude Opus), no delegate: the work was tightly coupled to the pipeline and viewer already in its context.

## Common problems and embryo stages
- Writer: Claude Alt (claude-opus-5-6, high), 178 conditions in 62 topics, each with 1 to 3 cited public sources, numbers checked against them.
- Fact check: Codex (gpt-5.6-terra, high), different vendor. 1 serious finding (abdominal thrusts must not be used in pregnancy), applied through content/conditions/fixes.json. Embryo stage text: no findings.

## Food, air, urine and pin, 2026-12-23
- Built by Claude (orchestrator). Fact check: Codex (gpt-5.6-terra, high). 1 serious finding (receptors 'detect', pain is felt in the brain), applied; also motor speed 60 to 80 m/s, reflex wording, food transit times.

## Moving the body, 2026-12-23
- Built by Claude (orchestrator). Fact check: Codex (gpt-6.1-terra, high). 4 serious findings applied: supraspinatus and psoas have their own nerves (noted), return movement wording (gravity and lengthening), muscle first fires at the listed time rather than visibly contracting. Minor: volume-keeping bulge (about 8%), rectus femoris off the withdrawal's relaxing list, pathway wording.
