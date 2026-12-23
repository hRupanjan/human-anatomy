# Brief: common problems, organ by organ

You are writing the "What can go wrong" text for a free public website that teaches human anatomy in 3D, for students and curious adults. Each structure in the 3D body can be clicked; this text appears under it. A separate medical reviewer from another company will check every line afterwards, so cite where each fact comes from.

## What to write

For each topic below, 2 to 4 of the most common or most important conditions (common ones first; include one serious one people should recognise, where there is one). About 150 conditions in all.

Write one JSON file per group into `content/conditions/out/`, named `<group>.json` (groups: heart-vessels, chest, abdomen, urinary-reproductive, head-brain-nerves, glands-lymph, bones-joints-other). Shape:

```json
{
  "liver": {
    "parts": ["liver", "anterior-lateral-segment-of-liver-vi"],
    "conditions": [
      {
        "id": "fatty-liver",
        "name": "Fatty liver disease",
        "summary": "One or two sentences: what it is.",
        "change": "What happens to this structure itself: what it looks like or how it works differently. This is shown on the 3D model, so be concrete about shape, size, colour, narrowing, blockage, position.",
        "signs": ["Common symptom", "Another"],
        "doctor": "When to get medical help, and which signs are an emergency (say: call an ambulance / emergency number). Never advise treatment doses.",
        "common": "How common, with the population (for example: about 1 in 4 adults worldwide). Say 'not known' if you are not sure.",
        "risk": ["Main risk factor", "Another"],
        "sources": ["https://www.nhs.uk/...", "https://www.merckmanuals.com/..."]
      }
    ]
  }
}
```

- `parts`: slugs from `content/conditions/parts.json` (the only valid values) that this topic applies to: every piece of the organ. Some parts exist only in the male or female body (`only`).
- `id`: lowercase words joined by hyphens, unique across all files.
- `sources`: 1 to 3 public pages that support the entry: NHS, Merck Manual (consumer or professional), MedlinePlus, NIH institutes, WHO, CDC, or a major specialist society. No Wikipedia, no blogs.

## Topics

Heart and vessels: heart (chambers and wall), heart valves (aortic, mitral, pulmonary, tricuspid leaflets), coronary arteries, aorta, carotid arteries, arteries of the brain, arteries of the legs, veins of the legs (deep and surface).
Chest: lungs, trachea and bronchi, pleura, oesophagus, breast.
Abdomen: stomach, duodenum and small intestine, appendix, colon, rectum and anal canal, liver, gallbladder and bile ducts, pancreas, spleen, greater omentum and fat inside the belly.
Urinary and reproductive: kidney, renal pelvis and ureter, urinary bladder, urethra, prostate, testis and epididymis, ovary, uterus, cervix, uterine tube.
Head, brain and nerves: brain (cerebrum), cerebellum and brainstem, ventricles of the brain, spinal cord, sciatic nerve, median nerve, facial nerve, eye, ear, nose and sinuses, teeth and gums, tongue and mouth, larynx and pharynx.
Glands and lymph: thyroid, parathyroid glands, suprarenal (adrenal) glands, pituitary gland, salivary glands, lymph nodes, thymus, tonsils.
Bones, joints and other: bones in general (femur, vertebrae, radius as the classic fracture sites), hip joint, knee joint (cartilage, menisci, cruciate ligaments), intervertebral discs, shoulder (rotator cuff), wrist and hand, skin, fat under the skin.

## Style

- Plain English a 15-year-old can follow. Short sentences. Technical term once, explained.
- Calm and factual. No scare words, no marketing, no "crucial", no em dashes, no markdown, no HTML.
- British spelling, as the rest of the site.
- Never diagnose the reader or tell them what they have. Never give drug names with doses.
- Emergency signs must be stated plainly when they exist (stroke: FAST; heart attack; appendicitis; testicular torsion; ectopic pregnancy; meningitis; pulmonary embolism; and so on).

## Done means

- Every topic above covered, every `parts` value exists in parts.json, every entry has every field, valid JSON.
- Finish with a short report: number of topics and conditions, anything you left out and why.
