// Where the road goes and where each truck stands on it. Pure, so it can be checked in node.
export const WAYPOINTS = [[56, -24], [24, -24], [24, 0], [-8, 0], [-8, 16], [-49, 16]] // plant loading bay → pump
export const GATE_X = -41.5 // the site fence and barrier
export const LANE = 0.75 // keep left or right of the centre line
const STEP = 0.5
const SPACE = 4.8 // bumper gap in the gate queue

function rounded(pts, r) {
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  const toward = (a, b) => mix(a, b, r / Math.hypot(b[0] - a[0], b[1] - a[1]))
  const out = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i], a = toward(c, pts[i - 1]), b = toward(c, pts[i + 1])
    for (let k = 0; k <= 10; k++) out.push(mix(mix(a, c, k / 10), mix(c, b, k / 10), k / 10))
  }
  out.push(pts.at(-1))
  const even = [out[0]]
  let carry = 0
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1])
    let d = STEP - carry
    for (; d <= seg; d += STEP) even.push(mix(a, b, d / seg))
    carry = seg - (d - STEP)
  }
  even.push(out.at(-1))
  return even
}

export const POINTS = rounded(WAYPOINTS, 4)
export const END = (POINTS.length - 2) * STEP + Math.hypot(POINTS.at(-1)[0] - POINTS.at(-2)[0], POINTS.at(-1)[1] - POINTS.at(-2)[1])
export const GATE_D = END - (GATE_X + 3.6 - WAYPOINTS.at(-1)[0]) // a waiting truck stops just short of the barrier

export function pointAt(d) {
  const f = Math.max(0, Math.min(POINTS.length - 1.001, d / STEP))
  const i = Math.floor(f), a = POINTS[i], b = POINTS[i + 1]
  return [a[0] + (b[0] - a[0]) * (f - i), a[1] + (b[1] - a[1]) * (f - i)]
}

// position, and the unit direction of travel
export function frameAt(d) {
  const at = Math.max(1.5, Math.min(END - 1.5, d))
  const a = pointAt(at - 1.5), b = pointAt(at + 1.5)
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const [x, z] = pointAt(d)
  return { x, z, tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len }
}

// {id: {d, side}} for every truck still to be seen; side is metres right of the centre line
export function targets(trucks) {
  const out = {}
  const queue = trucks.filter((t) => t.status === 'gate').sort((a, b) => a.arrivedAt - b.arrivedAt || a.id - b.id)
  queue.forEach((t, i) => { out[t.id] = { d: GATE_D - i * SPACE, side: LANE } })
  for (const t of trucks) {
    if (t.status === 'batching') out[t.id] = { d: 0, side: LANE }
    else if (t.status === 'transit') out[t.id] = { d: Math.min(t.progress * GATE_D, GATE_D - queue.length * SPACE), side: LANE }
    else if (t.status === 'pumping') out[t.id] = { d: END, side: t.pump === 'P2' ? -1.8 : 1.8 }
  }
  return out
}
