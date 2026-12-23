import { DEPTH_STOPS, toDepth, toLocal } from '../data'
import { rail } from './rail'

const SHORT = ['Skin', 'Muscles', 'Organs', 'Vessels', 'Joints', 'Bones']
const TISSUE = ['skin', 'muscles', 'organs', 'vessels', 'joints', 'bones']

/** The signature control: down through the body, one stretch of tissue colour per depth. At rest it names only where you are. */
export function depthControl(on: { drag: (d: number) => void; stop: (d: number) => void }) {
  let stops: readonly number[] = [], value = 0
  const r = rail({ class: 'depth', label: 'Depth, from the surface inwards', step: .05, move: v => on.drag(toDepth(v, stops)), settle: i => on.stop(toDepth(i, stops)) })
  return {
    root: r.root,
    build(next: readonly number[]) {
      stops = next; r.root.hidden = stops.length < 2
      r.build(stops.map((s, i) => ({ label: DEPTH_STOPS[s]!, short: SHORT[s], at: stops.length > 1 ? i / (stops.length - 1) : 0, color: `var(--${TISSUE[s]})` })))
    },
    sync(d: number) {
      value = toLocal(d, stops)
      const i = Math.floor(value + .001), f = value - i
      r.sync(value, f < .03 ? DEPTH_STOPS[stops[i]!] ?? '' : `${DEPTH_STOPS[stops[i]!]}, ${Math.round(f * 100)}% stripped towards ${DEPTH_STOPS[stops[i + 1]!]}`)
    },
  }
}
