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

## Done means
Everything in SPEC.md's quality bar, plus: no more than one panel over the body at 1440x900; at 390x844 the body gets at least half the height with nothing selected; dev and build work; `npx tsc --noEmit` clean; checked in a real browser in light and dark.
