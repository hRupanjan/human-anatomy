import { fullName, sideWord, type LayerInfo, type Part } from '../data'
import { el, icon } from './dom'

const LIMIT = 80
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ao]e/g, 'e').replace(/[^a-z0-9]+/g, ' ').trim()

/** Everyday words, found by the start of the anatomical name. */
const COMMON: [RegExp, string][] = [
  [/^clavicle/i, 'collarbone'], [/^scapula/i, 'shoulder blade'], [/^sternum|manubrium/i, 'breastbone'], [/^patella/i, 'kneecap'], [/^femur/i, 'thigh bone'],
  [/^tibia/i, 'shin bone'], [/^fibula/i, 'calf bone'], [/^mandible/i, 'jaw bone'], [/^cranium|^frontal bone|^parietal bone|^occipital bone/i, 'skull'], [/^coccyx/i, 'tailbone'],
  [/^vertebra|^atlas|^axis/i, 'spine backbone'], [/^trachea/i, 'windpipe'], [/^oesophagus/i, 'gullet food pipe'], [/^(thyroid|cricoid|arytenoid) cartilage/i, 'larynx voice box'], [/^(left|right) (ventricle|atrium)$/i, 'heart'], [/lobe of (left|right) lung$/i, 'lung lungs'], [/^testis/i, 'testicle'], [/^vermiform/i, 'appendix'], [/tooth$|molar$|incisor$|canine$/i, 'teeth tooth'], [/^(cornea|iris|lens|retina|sclera)$/i, 'eye eyeball'], [/^(auricle|tympanic membrane|cochlea|malleus|incus|stapes)/i, 'ear'], [/^cerebell|(frontal|temporal|parietal|occipital) gyrus$|^(pre|post)central gyrus|^midbrain/i, 'brain'], [/^palatine tonsil/i, 'tonsil'], [/^parenchyma of kidney|^cortex of kidney/i, 'kidney'], [/^uterine tube|of uterine tube/i, 'fallopian tube'],
  [/^cervix|of uterus$/i, 'womb uterus'], [/^calcaneus/i, 'heel bone'], [/^calcaneal tendon/i, 'achilles tendon'], [/^tympanic/i, 'eardrum'], [/^humerus/i, 'upper arm bone'], [/^hip bone/i, 'pelvis'],
  [/^gastrocnemius|of gastrocnemius|^soleus/i, 'calf muscle'], [/^rectus abdominis/i, 'abs six pack'], [/^gluteus/i, 'buttock'], [/^caecum|^ascending colon|^transverse colon|^descending colon|^sigmoid/i, 'large intestine bowel'],
  [/^duodenum|^jejunum|^ileum/i, 'small intestine bowel'], [/^suprarenal/i, 'adrenal gland'], [/^urinary bladder/i, 'bladder'],
  [/biceps femoris|^semitendinosus|^semimembranosus/i, 'hamstring'], [/^rectus femoris|^vastus/i, 'quadriceps'],
]
const common = (name: string) => COMMON.filter(([r]) => r.test(name)).map(c => c[1]).join(' ')

interface Entry { part: Part; name: string; common: string; own: string; hay: string }

export function searchBox(on: { choose: (id: string) => void }) {
  const input = el('input', {
    type: 'search', id: 'search', placeholder: 'Search structures', autocomplete: 'off', spellcheck: 'false', role: 'combobox',
    'aria-expanded': 'false', 'aria-controls': 'results', 'aria-autocomplete': 'list', 'aria-label': 'Search structures by name or Latin name',
  })
  const count = el('p', { class: 'note', role: 'status' })
  const list = el('ul', { id: 'results', role: 'listbox', 'aria-label': 'Search results' })
  const results = el('div', { class: 'results', hidden: true }, count, list)
  const root = el('div', { class: 'search', role: 'search' }, icon('search'), input, el('kbd', { text: '/', 'aria-hidden': 'true' }), results)
  let entries: Entry[] = [], shown: Part[] = [], cursor = -1, labels = new Map<string, string>()

  const run = () => {
    const q = fold(input.value), words = q.split(' ').filter(Boolean), open = words.length > 0
    results.hidden = !open; input.setAttribute('aria-expanded', String(open)); cursor = -1; input.removeAttribute('aria-activedescendant')
    if (!open) return
    const scored: [number, Entry][] = []
    for (const e of entries) {
      if (!words.every(w => e.hay.includes(w))) continue
      const start = ` ${e.own}`
      const s = e.name === q ? 0 : e.common.includes(` ${q} `) || e.name.startsWith(q) ? 1 : e.name.includes(` ${q}`) ? 2 : words.every(w => start.includes(` ${w}`)) ? 3 : 4
      scored.push([s * 100 + e.name.length, e])
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name) || (a[1].part.side ?? '').localeCompare(b[1].part.side ?? ''))
    shown = scored.slice(0, LIMIT).map(s => s[1].part)
    count.textContent = !scored.length ? `Nothing matches “${input.value.trim()}”. Check the spelling, or try a shorter word or the Latin name.`
      : scored.length > LIMIT ? `${scored.length} structures. Showing the closest ${LIMIT}.` : `${scored.length} structure${scored.length === 1 ? '' : 's'}`
    list.replaceChildren(...shown.map((p, i) => el('li', { role: 'option', id: `r${i}`, 'aria-selected': 'false', 'aria-label': `${fullName(p)}, ${labels.get(p.layer)}`, onclick: () => choose(i) },
      el('i', { class: `swatch sw-${p.layer}` }),
      el('span', { class: 'r-name' }, p.name, p.side ? el('span', { class: 'r-side', text: sideWord(p) }) : null, p.latin ? el('em', { lang: 'la', text: p.latin }) : null))))
    results.scrollTop = 0
  }
  const move = (i: number) => {
    list.children[cursor]?.setAttribute('aria-selected', 'false')
    cursor = (i + shown.length) % shown.length
    const li = list.children[cursor]!; li.setAttribute('aria-selected', 'true'); li.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', li.id)
  }
  const choose = (i: number) => { const p = shown[i]; if (p) on.choose(p.id) }
  input.addEventListener('input', run)
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (input.value) { input.value = ''; run() } else input.blur() }
    if (!shown.length || results.hidden) return
    if (e.key === 'ArrowDown') { e.preventDefault(); move(cursor + 1) }
    if (e.key === 'ArrowUp') { e.preventDefault(); move(cursor < 0 ? shown.length - 1 : cursor - 1) }
    if (e.key === 'Enter') { e.preventDefault(); choose(Math.max(0, cursor)) }
  })
  // Results leave when attention moves elsewhere, and come back with the words still there.
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget as Node | null)) { results.hidden = true; input.setAttribute('aria-expanded', 'false') } })
  root.addEventListener('mousedown', e => { if (results.contains(e.target as Node)) e.preventDefault() })
  input.addEventListener('focus', () => { if (input.value) run() })
  return {
    root, input,
    clear() { input.value = ''; run() },
    build(parts: Part[], layers: LayerInfo[]) {
      labels = new Map(layers.map(l => [l.id, l.label]))
      entries = parts.map(part => ({ part, name: fold(part.name), common: ` ${fold(common(part.name))} `, own: fold(`${part.name} ${part.latin ?? ''} ${sideWord(part)} ${common(part.name)}`), hay: fold(`${part.name} ${part.latin ?? ''} ${sideWord(part)} ${common(part.name)} ${(part.group ?? []).slice(1).join(' ')}`) }))
      run()
    },
  }
}
