# Viewer spec

A free public website where students explore the human body in 3D: strip skin, then muscles, then organs and vessels, down to bone, and read about any structure they point at. Male and female bodies. Static hosting, no backend.

**Hard requirement: it runs entirely in the browser.** Opening the web page is all a visitor does: no install, plugin, account or server-side code. It must work in current Chrome, Edge, Firefox and Safari, on desktop and phone (WebGL 2).

## Data (already generated, read-only for the viewer)
`public/data/<male|female>/manifest.json`:
- `layers[]`: `{id,label,file,bytes,parts,tris}`; ids in order: skin, muscles, organs, vessels, nerves, lymph, joints, bones
- `parts[]`: `{id,slug,name,side:'l'|'r'?,layer,system,group:string[],region?,color:'#hex',src,latin?,box:[minx,miny,minz,maxx,maxy,maxz]}`. `name` has no side in it; show "Left"/"Right" from `side`.

`public/data/<sex>/<layer>.glb`: one node per part, node name = part `id`. EXT_meshopt_compression + KHR_mesh_quantization, no materials: colour comes from the manifest. Metres, Y up, body faces +Z, the body's left is +X. ~1.9M triangles and ~3,200 parts per body, 13 MB total. The male body stands with feet near y=0; do not assume an origin, compute bounds.
three's GLTFLoader sanitises node names (dots vanish): use `userData.name` or the parser's JSON to recover ids exactly.

`public/data/content/<layer>.json`: `{ [slug]: Content }`, being written in parallel; handle missing file or slug gracefully.
```ts
type Content = {
  summary: string            // 1-2 plain sentences, shown on hover
  location: string; structure: string; function: string
  details: [label: string, value: string][]   // e.g. ["Origin","..."],["Nerve supply","..."]
  clinical: string           // why it matters in medicine
  url?: string               // Wikipedia source
}
```
The female dataset arrives later. Until then test the sex switch by its error state; it must work with no code change when `public/data/female/` appears (part sets differ between sexes).

## Behaviour
1. **Dissection depth** is the signature control: one large slider from skin to skeleton. Dragging peels layers in order (skin, muscles, organs, vessels+nerves+lymph, joints, bones), the outgoing layer fading as you drag. Keyboard operable, with named stops.
2. **Layers panel**: each layer can be shown, hidden or made translucent independently of the slider.
3. **Hover** any part: highlight it, show a small label with name and `summary`. On touch, tap selects.
4. **Select** (click): camera eases to it, details panel shows side+name, Latin, breadcrumb from `group`, all content fields, source link. Actions: Isolate, Hide, Fade others, Reset. Hiding lets a student peel individual muscles; provide undo and "show all".
5. **Search** across name and Latin (3,000+ entries, instant), choosing a result reveals the part even if its layer is stripped, and selects it. `/` focuses search.
6. **Browse** a tree of system > group > part as the non-3D route to every structure. Virtualise or lazily render it.
7. **Guided tours**: ordered stops `{title,text,ids[],depth}` in `src/tours.ts`, previous/next, camera moves. Write 6 tours of 5-7 stops: From skin to bone; The heart and circulation; Breathing; Digestion; The nervous system; How the arm moves. Use only ids that exist in the manifest and be anatomically exact.
8. **Male/Female** switch keeps depth and, where the slug exists, the selection.
9. **Deep links** in the URL hash: sex, depth, selected part. Back button works.
10. **About & credits** dialog: sources and licences, text supplied in `src/credits.ts` by the orchestrator (create a stub), and "For education only, not medical advice."

## Quality bar
- 60 fps orbit on a mid-range laptop, usable on a phone. Use one `BatchedMesh` per layer (per-part visibility and colour) and `three-mesh-bvh` for picking; ignore hidden parts when picking. Render on demand, not in a constant loop. Cap pixel ratio at 2. Load skin first so the body appears at once, then the rest with visible progress.
- Rotate, pan, zoom that behave well close up (zoom towards the pointer, sensible near plane), and front/back/left/right view buttons.
- Accessible: real buttons and labels, visible focus, live region announcing selection, AA contrast, `prefers-reduced-motion`. Every structure reachable without the 3D canvas.
- Clear states: loading, failed download with retry, WebGL unavailable, no search results.
- Layout: the body is the hero. Desktop: panels at the edges, never covering the body's centre. Phone (390 px): bottom sheet for details, slider still reachable.

## Look
A modern anatomical plate, not a dashboard or a sci-fi HUD. Quiet, light, paper-like stage with soft studio lighting so tissue colours carry the colour; restrained interface; one accent. A characterful serif for structure names with a legible sans for text, self-hosted through npm (@fontsource), no CDN. Support dark mode through `prefers-color-scheme`. No gradients-for-decoration, glass cards, emoji icons or marketing copy. Text in the interface is plain and short.

## Tech
Vite + TypeScript (strict) + three 0.188, no UI framework, no other runtime dependency unless it clearly earns its place. `base: './'` so it can be hosted in any folder. Viewer owns `index.html`, `src/`, `vite.config.ts`, `tsconfig.json` and package.json scripts. Do not touch `pipeline/`, `raw/`, `content/`, `public/data/`.
