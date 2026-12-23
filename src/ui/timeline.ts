import { spread, type LifeStage } from '../life'
import { el, icon } from './dom'
import { rail } from './rail'

/** Along the bottom of Growing up and Before birth: one stop per stage, and every age between those that grow into each other. */
export function timeline(on: { age: (v: number) => void; stage: (i: number) => void; play: () => void }) {
  const play = el('button', { type: 'button', class: 'icon-button play', onclick: on.play })
  const r = rail({ class: 'time level', label: 'Age', step: .01, move: v => { const i = Math.floor(v); on.age(list[i]?.grows ? v : Math.round(v)) }, whole: i => !list[i]?.grows, settle: i => on.stage(i) })
  const root = el('div', { class: 'timeline', role: 'group', 'aria-label': 'Timeline', hidden: true }, play, r.root)
  let list: LifeStage[] = []
  return {
    root,
    build(stages: LifeStage[]) {
      if (stages === list) return
      list = stages; const at = spread(stages)
      r.build(stages.map((s, i) => ({ label: s.label, at: at[i]! })))
    },
    sync(v: number, playing: boolean, between?: string) {
      const s = list[Math.floor(v)]; if (s) r.sync(v, between ?? (s.age ? `${s.label}, ${s.age}` : s.label))
      const label = playing ? 'Pause' : 'Play through the stages'
      play.replaceChildren(icon(playing ? 'pause' : 'play')); play.setAttribute('aria-label', label); play.title = label
    },
  }
}
