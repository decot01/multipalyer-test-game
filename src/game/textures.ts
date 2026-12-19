import * as THREE from 'three'

export function muzzleGlow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.translate(64, 64)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 64)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.18, '#fff0bded')
  glow.addColorStop(0.46, '#ff904e75')
  glow.addColorStop(1, '#ff476000')
  ctx.fillStyle = glow
  ctx.fillRect(-64, -64, 128, 128)
  for (let i = 0; i < 3; i++) {
    ctx.rotate(Math.PI / 3)
    ctx.save()
    ctx.scale(1, 0.1)
    ctx.fillRect(-64, -64, 128, 128)
    ctx.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }))
}

/** Satin panels with recessed seams. */
export function protoTexture(base: string, light: string, dark: string): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, S, S)
  const bevel = g.createLinearGradient(0, 0, S, S)
  bevel.addColorStop(0, light)
  bevel.addColorStop(1, base)
  g.fillStyle = bevel
  g.globalAlpha = 0.15
  g.fillRect(0, 0, S, S)
  g.globalAlpha = 0.65
  g.strokeStyle = dark
  g.lineWidth = 5
  g.strokeRect(0, 0, S, S)
  g.globalAlpha = 0.24
  g.strokeStyle = light
  g.lineWidth = 1
  g.strokeRect(2, 2, S - 4, S - 4)
  g.fillStyle = dark
  for (const x of [9, S - 9]) {
    for (const y of [9, S - 9]) g.fillRect(x, y, 4, 4)
  }
  g.globalAlpha = 1
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Куб с UV, растянутыми по размеру: одна плитка = tile метров. */
export function tiledBox(w: number, h: number, d: number, tile = 2): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d)
  const uv = geo.attributes.uv as THREE.BufferAttribute
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
    }
  }
  uv.needsUpdate = true
  return geo
}

/** Ник над головой бота. */
export function textSprite(text: string): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 64
  const g = c.getContext('2d')!
  g.font = '900 34px Rubik, Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = 9
  g.strokeStyle = '#14171c'
  g.strokeText(text, 160, 34)
  g.fillStyle = '#ffffff'
  g.fillText(text, 160, 34)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false }))
  s.scale.set(2.6, 0.52, 1)
  return s
}
