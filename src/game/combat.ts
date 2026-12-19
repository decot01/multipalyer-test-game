export const SOLO_HP = 125
export const DUEL_HP = 150
export const DASH_SPEED = 25

export const WEAPONS = [
  { name: 'АВТОМАТ', dmg: 19, head: 32, rate: 0.1, mag: 30, reload: 1.5, spread: 0.016, ads: 0.006, pellets: 1, color: 0xff982f, kick: 0.012 },
  { name: 'ДРОБОВИК', dmg: 12, head: 15, rate: 0.76, mag: 6, reload: 1.9, spread: 0.075, ads: 0.055, pellets: 9, color: 0xff642d, kick: 0.05 },
  { name: 'ИМПУЛЬС', dmg: 25, head: 31, rate: 0.85, mag: 6, reload: 1.85, spread: 0.005, ads: 0.002, pellets: 1, color: 0x53e4ff, kick: 0.032 },
]

export function shotDamage(index: number, speed: number, head = false, distance = 0) {
  const weapon = WEAPONS[index]
  const base = head ? weapon.head : weapon.dmg
  if (index === 1) return base * Math.max(0.25, Math.min(1, 1.25 - distance / 22))
  if (index !== 2) return base

  // Reserve the largest bonus for the short window at dash speed.
  const fraction = Number.isFinite(speed) ? Math.min(1, Math.max(0, speed / DASH_SPEED)) : 0
  return Math.round(base + (150 - base) * fraction ** 2.5)
}

export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; pad?: boolean }
type Point = { x: number; y: number; z: number }
export function rayBox(o: Point, d: Point, b: Box): number {
  let t0 = 0, t1 = Infinity
  const ax = [o.x, d.x, b.x0, b.x1, o.y, d.y, b.y0, b.y1, o.z, d.z, b.z0, b.z1]
  for (let i = 0; i < 12; i += 4) {
    const p = ax[i], v = ax[i + 1]
    if (Math.abs(v) < 1e-8) { if (p < ax[i + 2] || p > ax[i + 3]) return Infinity; continue }
    let a = (ax[i + 2] - p) / v, c = (ax[i + 3] - p) / v
    if (a > c) { const s = a; a = c; c = s }
    if (a > t0) t0 = a
    if (c < t1) t1 = c
    if (t0 > t1) return Infinity
  }
  return t0
}
export function arenaLayout(add: (x: number, y: number, z: number, w: number, h: number, d: number, material: 'light'|'dark'|'purple'|'green'|'blue'|'orange', pad?: boolean) => void) {
  add(0, -1, 0, 46, 1, 46, 'dark')
  for (const side of [-1, 1]) {
    add(0, 0, side * 22.5, 46, 10, 1, 'light')
    add(side * 22.5, 0, 0, 1, 10, 44, 'light')
  }
  add(0, 0, 0, 12, 2.5, 12, 'purple') // центральная платформа
  add(0, 2.5, 0, 3, 1.2, 3, 'light')
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) add(0, 0, s * (6.5 + i), 4, 2 - 0.5 * i, 1, 'light') // лестницы
    add(s * 9, 0, 0, 3, 0.3, 3, 'green', true) // батуты к центру
    add(s * 16, 0, 0, 2, 3.5, 7, 'orange')
    add(s * 5, 0, -s * 16, 2, 5, 2, 'dark')
    for (const t of [-1, 1]) {
      const lane = s > 0 ? 'blue' : 'purple'
      add(s * 12, 0, t * 11, 4, 2, 3, lane)
      add(s * 8, 0, t * 13, 2, 1.15, 2, 'light')
      add(s * 17, 0, t * 17, 6, 3, 6, lane)
      add(s * 12, 0, t * 17, 2, 0.3, 2, 'green', true)
    }
  }
}
