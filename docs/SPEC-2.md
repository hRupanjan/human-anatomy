# Version 2: a calmer site, and a whole life

Extends `docs/SPEC.md`; where they differ this file wins. The owner's words: the interface looks cluttered; it should be "a beautiful website that somebody can come into and identify the things that they want to know", and it should cover growth from birth to adult man or woman, and how a baby forms and is born.

## Three places
1. **Body**: the adult man or woman (what exists today).
2. **Growing up**: newborn, 1, 5, 10, 15 years, adult; boy or girl.
3. **Before birth**: the embryo week by week, the fetus, the placenta, and birth.

One header names the site and these three places. Nothing else is permanent chrome except search.

## Calm by default
- On arrival: the body, large and centred, the header, one search field, and one slim depth control. No open side panel, no 27 layer buttons, no toolbar of words.
- Everything else appears when wanted. Browse, Tours and Layers live behind one quiet "Explore" control and open one at a time in a single drawer; details open on selection and the body moves aside for them. Never two panels over the body at once.
- Depth control: slim, names only the current depth at rest, all stops on hover, focus or drag. View and zoom controls: small, icon-led with labels for assistive tech and tooltips. On a phone, everything within thumb reach at the bottom.
- First visit offers a few plain ways in (for example Heart, Brain, Lungs, Skeleton, a tour) that fade once the visitor touches the body.
- Details read like a well-set page: name, Latin, one-line summary first; then location, structure, function; key facts and medicine below. Actions (isolate, hide, fade, reset) are secondary. Related structures (same group, other side, adult version) as links so a student can wander.
- Keep the existing character: light paper stage, tissue colours carry the colour, one accent, Alegreya with Source Sans 3. Refine spacing, type scale and motion until it feels designed, not assembled. Light and dark. No cards inside cards, no glass, no decorative gradients, no marketing copy.
- Keep every existing feature, shortcut and deep link working (`#sex=...&depth=...&part=...` stays valid).

## Data for the new places
`public/data/life.json`, written by the pipeline (it may arrive after you start; make a small fixture for development outside `public/data`, and treat a missing file as "this section is not available yet"):
```ts
type Life = { stages: Stage[] }
type Stage = {
  id: string; place: 'before-birth' | 'growing-up'
  label: string            // "8 weeks", "Newborn", "5 years"
  age: string              // "56 days after fertilisation"
  data: string | { male: string; female: string }   // folder under public/data, e.g. "cs23"
  size?: { label: string; mm: number }               // "Crown to rump", 30
  weight?: string
  summary: string
  changes: [label: string, value: string][]          // what is new at this stage
  basis: string            // what the model is made from and how exact it is; always visible in the details, in plain type
  steps?: { title: string; text: string; pose: Record<string, number[]> }[]  // birth: part tag -> column-major 4x4; interpolate between steps
}
```
Each folder has the same `manifest.json` and `<layer>.glb` format as the adult bodies, but may have only some layers (use the manifest's list) and few parts. Parts may carry `tag?: string` for `steps`. Stage part text is in `public/data/content/life.json`, keyed by slug, same `Content` shape; fall back to the adult entry for the slug.

Layer `skin` in Before birth is the embryo's surface. In Growing up the child has layer `outline` instead of skin: a plain, featureless body shape. Always draw it faint, like a glass figure around the organs. It is not selectable, and there is no control to make it solid.

## Behaviour of the new places
- A timeline along the bottom is the main control: stages as stops, proportional labels, keyboard and touch operable, with play/pause to run through a place. Changing stage crossfades and keeps the camera sensible.
- Size matters to understanding: fit the stage to view by default with a scale bar in mm/cm, and offer "true size" that keeps one scale across the place so growth is visible.
- Hover, select, details, search and depth behave as in Body, limited to what the stage has. Hide the depth control when a stage has one layer.
- From a child's organ, link to the same organ in the adult and in the neighbouring stages.
- Birth: previous/next through `steps`, animated, reduced-motion safe.
- Deep links: `#place=growing-up&stage=5y&sex=female&part=liver`.

## Growth and body fat (added 2026-12-23)
- The timeline is continuous. Between two stages that both have a `morph.json` (newborn to adult, 12 to 36 weeks) the body changes shape gradually: bones and brain by a fitted affine map each (they are the same adult meshes resized, mean error about 0.1 mm), organs by matching size and place, the outline or fetal skin by stored targets per point. Caption and slider name the age between and typical height and weight (WHO, CDC medians). Growth follows height, not time, so it is quick at first. Play glides through the ages. Birth and the first cells only step.
- `#…&on=0.40` keeps a place between stages.
- Body fat, adults only, in Body: one bar at the lower left from leanest to most fat the model allows (men about 13 to 40%, women about 26 to 48%), with weight and the healthy range. The skin moves along smoothed directions by a sex-specific pattern, scaled so that the added volume weighs what it should. A yellow layer of fat under the skin shows when the skin is peeled (See the fat). `#…&fat=32`.
- Never for children: their body is only the plain outline.
- Built by `pipeline/morph.py` and `pipeline/fat.py`; the packer stores targets as extra attributes (`_P1`, `_N1`, `_P2`, `_N2`).

## Done means
Everything in SPEC.md's quality bar, plus: no more than one panel over the body at 1440x900; at 390x844 the body gets at least half the height with nothing selected; dev and build work; `npx tsc --noEmit` clean; checked in a real browser in light and dark.

## Looking inside

- **Cut open.** The scissors button cuts the body from the front, the side or the top, with a slider for depth. The view turns to face the cut, and inner faces show as flat cut surfaces. In the address as `cut=side:0.50`.
- **Flow.** The wave button shows blood (red rich in oxygen, blue poor in it, through the heart chambers and the lungs), lymph (node to node into the thoracic and right lymphatic ducts) or brain fluid (choroid plexus, ventricles, aqueduct, around the brain and cord, out at the top). Adults only. Paths are the centre lines of the vessels (`pipeline/flow.py`); arteries are traced out from the aortic root and pulmonary trunk and veins back to the venae cavae, so directions follow the anatomy, not a measurement. In the address as `flow=blood`.
  Food (tongue to anus, slowing at the lower oesophageal sphincter, pylorus, ileocaecal valve and anus), air (nose to the smallest airways and back, with the breath) and urine (kidneys to bladder to urethra) come from `pipeline/routes.py`.
- **Pin.** The pin button turns the pointer into a pin. Prick the skin and a pulse runs along the nearest nerve to the spinal cord, a reflex runs back out, and sharp pain goes on to the thalamus and sensory cortex of the opposite side, with the times listed (A-delta 20 m/s, C 1 m/s, motor 80 m/s, about 1 ms a synapse), drawn 25 times slower. The way to the cord is the shortest path through the nerve tree (`nerves.json`). Adults only.
- **Move.** The walking-figure button plays a movement of the right side: bend the elbow, raise the arm, bend the knee, lift the leg, point the foot. The command is drawn from the motor cortex on the other side, crossing in the medulla, down the spinal cord and out along the nerve (corticospinal 60 m/s, motor nerve 80 m/s, drawn 25 times slower); the muscles that work turn red, shorten and thicken, the opposing ones turn blue and stretch, and the limb moves at about its real pace. Every layer bends: the shader blends each point between the limb segments (`pipeline/joints.py` gives the joints) it lies nearest. A pin prick on an arm or leg also plays the pull-away reflex. In the address as `move=elbow`. Adults only.
- **What can go wrong.** 178 common problems across 62 topics, written by Claude Alt with sources and checked by Codex (one serious fix, the choking advice in pregnancy). Each can pick out the parts it affects, and 14 show a mark: a stone, clot, plaque, bulge or inflammation.
- **Embryos.** Carnegie stages 12 to 23 (weeks 5 to 10 of pregnancy) are scans of real embryos from NIH 3D.
- **Female legs.** Her hip and leg muscles are the Visible Human Female models from the University of Denver, fitted to her bones.

The view dial frames the whole body; Space-drag and Shift-arrow keys pan. Adult system headings can isolate all parts of a system. Movement includes side selection, a simplified hand bend for a fist, and alternating walking.
