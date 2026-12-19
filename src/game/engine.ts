import { Models } from './models'
import * as THREE from 'three'
import { muzzleGlow, protoTexture, textSprite, tiledBox } from './textures'
import { sfx } from './audio'

export interface Hud {
  aim?: string
  hp: number; ammo: number; mag: number; weapon: number; stamina: number
  score: number; level: number; left: number; combo: number
  reloading: boolean; ads: boolean; speed: number; sliding: boolean
}
export type GameEvent =
  | { type: 'feed'; text: string; tag: string }
  | { type: 'banner'; text: string; sub: string }
  | { type: 'hit'; head: boolean; kill: boolean; pts: number }
  | { type: 'hurt' }
  | { type: 'over'; score: number; level: number; kills: number; best: number }

import { arenaLayout, rayBox, shotDamage, DASH_SPEED, DUEL_HP, SOLO_HP, WEAPONS, type Box } from './combat'
export { WEAPONS }
interface Ent {
  pos: THREE.Vector3; vel: THREE.Vector3; r: number; h: number
  ground: boolean; wx: number; wz: number; wallT: number; bounced: boolean
}
interface BotType { rival?: boolean; wave: number; tag: string; speed: number; range: number; rate: number; dmg: number; hp: number; color: number; s: number }
interface Bot extends Ent {
  type: BotType; hp: number; maxHp: number; name: string; g: THREE.Group
  rig: ReturnType<Models['soldier']>; bar: THREE.Sprite; cd: number; seen: number; kick: number
  dashCooldown: number; dashLeft: number; jumpCooldown: number; airJump: boolean; burstLeft: number
  strafe: number; strafeT: number; avoid: number; walk: number; pop: number
}
interface Fx { m: THREE.Object3D; vel: THREE.Vector3 | null; life: number; spin: boolean }

export const BOT_TYPES: BotType[] = [
  { wave: 1, tag: 'СТРЕЛОК', speed: 6, range: 16, rate: 0.5, dmg: 7, hp: 80, color: 0xff153e, s: 1 },
  { wave: 2, tag: 'РАШЕР', speed: 9.5, range: 5, rate: 0.85, dmg: 13, hp: 60, color: 0xff3823, s: 0.95 },
  { wave: 3, tag: 'СНАЙПЕР', speed: 4.5, range: 30, rate: 2.3, dmg: 26, hp: 70, color: 0xed1560, s: 1 },
  { wave: 5, tag: 'ВЕКТОР', rival: true, speed: 9, range: 13, rate: 0.14, dmg: 9, hp: 115, color: 0x116fe8, s: 1 },
]
const NAMES = ['xX_Slayer_Xx', 'noob_2015', 'ProGamer228', 'Kirill_YT', 'Dimon4ik', 'sn1per_wolf', 'Masha_UwU', 'Bacon_Hair', 'Guest_1337', 'Vanya_PRO', 'CoolKid_09', 'Shadow_X', 'Arbuz4ik', 'Pelmen_King', 'Kotik_Meow', 'TopDed_77', 'ne_bot_chestno', 'Lagger3000']
const SPAWNS: [number, number][] = [[19, 8], [19, -8], [-19, 8], [-19, -8], [8, 19], [-8, 19], [8, -19], [-8, -19]]
const GRAV = 26
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export class Game {
  hud: Hud = { hp: SOLO_HP, ammo: 30, mag: 30, weapon: 0, stamina: 3, score: 0, level: 1, left: 0, combo: 0, reloading: false, ads: false, speed: 0, sliding: false }
  input = { mx: 0, mz: 0, fire: false, ads: false, slide: false }
  state: 'menu' | 'play' | 'over' = 'menu'
  paused = false
  baseFov = 84
  roomRounds = 5
  roomHP = DUEL_HP
  maxHP = SOLO_HP
  private epoch = 0
  onRematch: (available: boolean) => void = () => {}
  sens = 1
  onHud: (h: Hud) => void = () => {}
  onEvent: (e: GameEvent) => void = () => {}

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(85, 1, 0.05, 300)
  private boxes: Box[] = []
  private mats = new Map<number, THREE.MeshLambertMaterial>()
  private token = new THREE.CylinderGeometry(0.17, 0.17, 0.055, 8)
  private halo = new THREE.RingGeometry(0.94, 1, 48)
  private haloMaterial = new THREE.MeshBasicMaterial({ color: 0xffdf8f, side: THREE.DoubleSide })
  private cube = new THREE.BoxGeometry(1, 1, 1)
  private p: Ent = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0.4, h: 1.7, ground: false, wx: 0, wz: 0, wallT: 0, bounced: false }
  private yaw = 0; private pitch = 0; private eye = 1.55; private roll = 0; private recoil = 0
  private keys = new Set<string>()
  private mouseFire = false; private mouseAds = false
  private jumpBuf = 0; private coyote = 0; private airJumps = 0
  private wantDash = false; private dashT = 0; private dashing = false
  private slideTime = 0
  private slideBuffer = 0
  private slideBlend = 0
  private landing = 0
  private strideBlend = 0
  private sliding = false; private slideCd = 0
  private stamina = 3; private hp = SOLO_HP; private sinceHurt = 0
  private wi = 0; private ammo = [30, 6, 5]; private fireCd = 0; private reloadT = 0
  private vmScene = new THREE.Scene(); private holder = new THREE.Group()
  private models = new Models()
  previewIndex = 0
  private showcase = new THREE.Scene()
  private previewFog = new THREE.Fog(0x101116, 5, 10)
  private lastPreview = -1
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private revealAt = 0
  private stage = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;
      uniform float t;
      void main(){
        float x=p.x-p.y*.36+.12*(1.-t);
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float stripe=1.-smoothstep(.29,.295,abs(mod(x+.36,.72)-.36));
        float mask=stripe*(1.-step(1.08,abs(x)));
        vec3 wall=vec3(.041,.045,.055)*(.85+grain*.15);
        vec3 paint=vec3(1.,.51,.065)*(.91+.09*grain);
        vec3 col=mix(wall,paint,mask)*smoothstep(-1.6,.6,p.y);
        col=mix(vec3(.005,.006,.009),col,smoothstep(-1.65,-.65,p.x));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  private trim = new THREE.Mesh(new THREE.RingGeometry(.987,1.005,96),
    new THREE.MeshBasicMaterial({color:0xffbb48}))
  private previewCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
  private roster = BOT_TYPES.map(type => this.models.soldier(type.color, !!type.rival, type.range >= 30))
  private grid = new THREE.GridHelper(40, 80, 0x594d3d, 0x282931)
  private podium = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.09, 0.11, 64),
    new THREE.MeshStandardMaterial({ color: 0x25262c, roughness: .48 }))
  private viewWeapons = WEAPONS.map((weapon, i) => this.models.weapon(i, weapon.color))
  private vm = new THREE.Group(); private guns: THREE.Group[] = []; private flashT = 0; private bob = 0
  private flash = muzzleGlow()
  private shotAge = 1
  private drawTime = 0
  private bots: Bot[] = []; private fx: Fx[] = []; private packs: THREE.Mesh[] = []
  private level = 1; private toSpawn = 0; private spawnT = 0; private inter = 0
  private score = 0; private kills = 0; private combo = 0; private comboT = 0
  private hudT = 0; private last = 0; private raf = 0; private time = 0
  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private v3 = new THREE.Vector3()
  #aimUnlocked = false
  private tracking = false
  private off: (() => void)[] = []

  constructor(private canvas: HTMLCanvasElement) {
    const coarse = matchMedia('(pointer: coarse)').matches
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarse, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 1.75))
    this.renderer.shadowMap.enabled = !coarse
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.scene.background = new THREE.Color(0x91ceff)
    this.scene.fog = new THREE.Fog(0xb6d6ff, 27, 105)
    this.scene.add(new THREE.HemisphereLight(0xd3eaff, 0xab96ec, 1.95))
    const sun = new THREE.DirectionalLight(0xfff3e7, 2.05)
    sun.position.set(30, 50, 18)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 130 })
    sun.shadow.bias = -0.0005
    sun.shadow.camera.updateProjectionMatrix()
    this.scene.add(sun, this.camera)
    const vmSun = new THREE.DirectionalLight(0xffebce, 2.6)
    vmSun.position.set(2, 5, 3)
    this.vmScene.add(new THREE.HemisphereLight(0xe5f5ff, 0x9c94ed, 2.1), vmSun, this.holder)
    const rim = new THREE.DirectionalLight(0x84cdff, 2.4)
    rim.position.set(-4, 2, -3)
    this.vmScene.add(rim)
    this.renderer.autoClear = false
    this.showcase.background = new THREE.Color(0x101116)
    this.stage.position.set(0, 1.04, -1.35)
    this.trim.rotation.x = -Math.PI / 2
    this.trim.position.y = .002
    const backlight = new THREE.PointLight(0xffad48, 7, 4)
    backlight.position.set(-.65, 1.65, -.92)
    this.showcase.add(this.stage, this.trim, backlight)
    this.podium.position.y = -0.055
    this.grid.position.y = -0.11
    this.showcase.add(this.grid, this.podium, vmSun.clone(), rim.clone(), new THREE.HemisphereLight(0xfffaff, 0xa59edb, 2))
    for (const rig of this.roster) this.showcase.add(rig.root)
    this.camera.rotation.order = 'YXZ'
    this.buildLevel()
    this.buildGuns()
    this.bind()
    const tools = window as Window & { unlockAim?: (key: string) => Promise<string> }
    tools.unlockAim = async key => {
      if (location.protocol === 'file:') return 'Открой игру через http://127.0.0.1:3000/'
      const response = await fetch('/owner/aim', {
        method: 'POST', headers: { Authorization: key.trim() }, redirect: 'error'
      }).catch(() => null)
      if (!response || response.status >= 500) return 'Сервер проверки недоступен. Запусти npm start.'
      this.#aimUnlocked = response.status === 204
      return this.#aimUnlocked ? 'Прицеливание включено · удерживай левый Alt' : 'Доступ закрыт'
    }
    this.off.push(() => { delete tools.unlockAim })
    this.resize()
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  // ---------- мир ----------
  private mat(color: number) {
    let m = this.mats.get(color)
    if (!m) { m = new THREE.MeshLambertMaterial({ color }); this.mats.set(color, m) }
    return m
  }

  private buildLevel() {
    const tex = {
      dark: protoTexture('#dce5fc', '#ffffff', '#829ac6'),
      light: protoTexture('#b3d5ff', '#edfaff', '#6384b7'),
      orange: protoTexture('#829bd4', '#d2eaff', '#486394'),
      purple: protoTexture('#616bb0', '#b9c9ff', '#324579'),
      green: protoTexture('#48edff', '#ffffff', '#167eb7'),
      blue: protoTexture('#619be0', '#c4e7ff', '#345e9a'),
    }
    const mats = Object.fromEntries(Object.entries(tex).map(([k, t]) => [k, new THREE.MeshLambertMaterial({ map: t })])) as Record<keyof typeof tex, THREE.MeshLambertMaterial>
    const add = (cx: number, y0: number, cz: number, w: number, h: number, d: number, m: keyof typeof tex, pad = false) => {
      const mesh = new THREE.Mesh(tiledBox(w, h, d), mats[m])
      mesh.position.set(cx, y0 + h / 2, cz)
      mesh.castShadow = h > 0.5
      mesh.receiveShadow = true
      this.scene.add(mesh)
      if (pad) {
        for (const z of [-0.5, 0.3]) {
          for (const sign of [-1, 1]) {
            const stripe = new THREE.Mesh(this.cube, this.mat(0x161719))
            stripe.position.set(cx + sign * 0.46, y0 + h + 0.008, cz + z)
            stripe.scale.set(1.16, 0.015, 0.19)
            stripe.rotation.y = -sign * 0.52
            this.scene.add(stripe)
          }
        }
      }
      this.boxes.push({ x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + h, z0: cz - d / 2, z1: cz + d / 2, pad })
    }
    arenaLayout(add)
  }

  private buildGuns() {
    for (const { gun } of this.viewWeapons) {
      gun.visible = false
      this.guns.push(gun)
      this.vm.add(gun)
    }
    this.flash.visible = false
    this.vm.add(this.flash)
    this.vm.scale.setScalar(0.85)
    this.holder.add(this.vm)
  }

  private makeBot(type: BotType): Bot {
    const rig = this.models.soldier(type.color, !!type.rival, type.range >= 30)
    const g = rig.root
    const name = this.duel ? 'СОПЕРНИК' : type.rival ? type.tag : NAMES[Math.floor(Math.random() * NAMES.length)]
    const tag = textSprite(name); tag.position.y = 2.45; g.add(tag)
    const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xe9eeeb, fog: false }))
    bar.position.y = 2.12; bar.scale.set(1.2, 0.11, 1); g.add(bar)
    g.scale.setScalar(type.s)
    this.scene.add(g)
    const hp = Math.round(type.hp * (1 + 0.1 * (this.level - 1)))
    return {
      dashCooldown: 0.6, dashLeft: 0, jumpCooldown: 1.4, airJump: false, burstLeft: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0.42 * type.s, h: 1.86 * type.s, ground: false, wx: 0, wz: 0, wallT: 0, bounced: false,
      type, hp, maxHp: hp, name, g, rig, kick: 0, bar, cd: 1, seen: 0, strafe: 1, strafeT: 0, avoid: 0, walk: 0, pop: 0,
    }
  }

  // ---------- физика ----------
  private move(e: Ent, dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n
    for (let i = 0; i < n; i++) {
      e.pos.x += e.vel.x * h; this.hit(e, 0)
      e.pos.z += e.vel.z * h; this.hit(e, 2)
      e.ground = false
      e.pos.y += e.vel.y * h; this.hit(e, 1)
    }
    // Earlier substeps can stop vertical motion exactly on the surface.
    if (!e.ground && e.vel.y === 0) {
      e.ground = this.boxes.some(b => !b.pad && Math.abs(e.pos.y - b.y1) < 0.0001 &&
        e.pos.x + e.r > b.x0 && e.pos.x - e.r < b.x1 &&
        e.pos.z + e.r > b.z0 && e.pos.z - e.r < b.z1)
    }
  }

  private hit(e: Ent, ax: number) {
    for (const b of this.boxes) {
      if (e.pos.x + e.r <= b.x0 || e.pos.x - e.r >= b.x1 || e.pos.z + e.r <= b.z0 || e.pos.z - e.r >= b.z1 || e.pos.y + e.h <= b.y0 || e.pos.y >= b.y1) continue
      if (ax === 1) {
        if (e.vel.y <= 0) {
          e.pos.y = b.y1
          if (b.pad) { e.vel.y = 19; e.bounced = true } else { e.vel.y = 0; e.ground = true }
        } else { e.pos.y = b.y0 - e.h; e.vel.y = 0 }
      } else if (b.y1 - e.pos.y <= 0.6) {
        e.pos.y = b.y1 // ступенька / зацеп за край
      } else if (ax === 0) {
        const s = e.vel.x > 0
        e.pos.x = s ? b.x0 - e.r : b.x1 + e.r
        e.wx = s ? -1 : 1; e.wz = 0; e.wallT = 0.22; e.vel.x = 0
      } else {
        const s = e.vel.z > 0
        e.pos.z = s ? b.z0 - e.r : b.z1 + e.r
        e.wz = s ? -1 : 1; e.wx = 0; e.wallT = 0.22; e.vel.z = 0
      }
    }
  }

  private rayWorld(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let t = max
    for (const b of this.boxes) { const h = rayBox(o, d, b); if (h < t) t = h }
    return t
  }

  /** На узких (портретных) экранах расширяем вертикальный угол, чтобы не терять обзор по сторонам. */
  private fovFor(f: number) {
    const a = this.camera.aspect
    if (a >= 1.3) return f
    return Math.min(112, (2 * Math.atan((Math.tan((f * Math.PI) / 360) * 1.3) / a) * 180) / Math.PI)
  }

  private accel(wx: number, wz: number, speed: number, a: number, dt: number) {
    const v = this.p.vel
    const add = speed - (v.x * wx + v.z * wz)
    if (add <= 0) return
    const s = Math.min(a * dt * speed, add)
    v.x += wx * s; v.z += wz * s
  }

  requestSlide() {
    if (this.state === 'play' && !this.paused) this.slideBuffer = 0.32
  }

  private trackTarget(dt: number) {
    const origin = this.camera.position
    const facing = this.v1.set(0, 0, -1).applyEuler(this.camera.rotation)
    let best = Math.cos(THREE.MathUtils.degToRad(43))
    let target: THREE.Vector3 | undefined
    for (const enemy of this.bots) {
      if (enemy.hp <= 0) continue
      const direction = this.v2.copy(enemy.pos)
      direction.y += enemy.h * 0.87
      direction.sub(origin)
      const distance = direction.length()
      direction.normalize()
      const alignment = direction.dot(facing)
      if (alignment <= best || this.rayWorld(origin, direction, distance) < distance) continue
      best = alignment
      target = this.v3.copy(direction)
    }
    if (!target) return false
    const delta = Math.atan2(-target.x, -target.z) - this.yaw
    const blend = 1 - Math.exp(-32 * dt)
    this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend
    const pitch = Math.asin(target.y) - this.recoil
    this.pitch += (clamp(pitch, -1.5, 1.5) - this.pitch) * blend
    return true
  }

  private updatePlayer(dt: number) {
    const p = this.p, k = this.keys
    let mx = this.input.mx + (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0)
    let mz = this.input.mz + (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0)
    const len = Math.hypot(mx, mz)
    if (len > 1) { mx /= len; mz /= len }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw)
    const wx = mx * cos - mz * sin, wz = -mx * sin - mz * cos
    const hs = Math.hypot(p.vel.x, p.vel.z)
    const ads = this.mouseAds || this.input.ads

    this.stamina = Math.min(3, this.stamina + dt / 2.3)
    p.wallT -= dt; this.jumpBuf -= dt; this.dashT -= dt; this.slideCd -= dt
    this.coyote = p.ground ? 0.1 : this.coyote - dt
    if (p.ground) this.airJumps = 0
    if (p.bounced) { p.bounced = false; this.airJumps = 0; sfx.pad() }

    // подкат
    const wantSlide = k.has('ControlLeft') || k.has('ControlRight') || this.input.slide
    this.slideTime -= dt
    const pending = this.slideBuffer > 0
    if (pending && !wantSlide) this.slideBuffer = Math.max(0, this.slideBuffer - dt)
    const canSlide = p.ground && this.slideCd <= 0 && this.dashT <= 0 && !this.wantDash && this.jumpBuf <= 0
    if (pending && canSlide && (hs > 3 || len > 0.25)) {
      this.slideBuffer = 0
      this.sliding = true
      this.slideTime = 0.78
      this.slideCd = 1.05
      if (hs > 3) {
        const boost = Math.max(hs, 17) / hs
        p.vel.x *= boost
        p.vel.z *= boost
      } else {
        const boost = 17 / Math.hypot(wx, wz)
        p.vel.x = wx * boost
        p.vel.z = wz * boost
      }
      sfx.dash()
    }
    if (this.slideTime <= 0 || !p.ground || Math.hypot(p.vel.x, p.vel.z) < 3) this.sliding = false
    p.h = this.sliding || (wantSlide && p.ground) ? 1.0 : 1.7

    // рывок
    if (this.wantDash) {
      this.wantDash = false
      if (this.stamina >= 1 && this.dashT < -0.12) {
        let dx = wx, dz = wz
        if (len < 0.1) { dx = -sin; dz = -cos }
        const l = Math.hypot(dx, dz)
        p.vel.x = (dx / l) * DASH_SPEED; p.vel.z = (dz / l) * DASH_SPEED
        if (!p.ground) p.vel.y = Math.max(p.vel.y, 2.5)
        this.dashT = 0.16; this.dashing = true; this.stamina -= 1; this.sliding = false
        sfx.dash()
      }
    }
    if (this.dashT <= 0) {
      if (this.dashing) { // конец рывка: сохраняем часть импульса
        this.dashing = false
        const h2 = Math.hypot(p.vel.x, p.vel.z)
        if (h2 > 14) { p.vel.x *= 14 / h2; p.vel.z *= 14 / h2 }
      }
      if (p.ground) {
        const f = Math.max(0, 1 - (this.sliding ? 1.0 : 9) * dt)
        p.vel.x *= f; p.vel.z *= f
        if (this.sliding) this.accel(wx, wz, 3, 4, dt)
        else this.accel(wx, wz, wantSlide ? 4.5 : ads ? 6.5 : 9.5, 12, dt)
      } else this.accel(wx, wz, 9.5, 2.4, dt)
      p.vel.y -= GRAV * dt
    }

    // прыжки: земля -> стена -> двойной (за выносливость)
    if (this.jumpBuf > 0) {
      if (this.coyote > 0) { p.vel.y = 9.4; this.coyote = 0; this.jumpBuf = 0; this.sliding = false; sfx.jump() }
      else if (p.wallT > 0) { p.vel.y = 9.8; p.vel.x += p.wx * 9; p.vel.z += p.wz * 9; p.wallT = 0; this.jumpBuf = 0; sfx.jump() }
      else if (this.airJumps < 1 && this.stamina >= 1) { this.stamina -= 1; this.airJumps++; p.vel.y = 9.8; this.jumpBuf = 0; sfx.jump() }
    }
    const airborne = !p.ground
    const impact = -p.vel.y
    this.move(p, dt)
    this.landing *= Math.exp(-13 * dt)
    if (airborne && p.ground) this.landing = clamp((impact - 3) / 14, 0, 1)
    this.slideBlend = THREE.MathUtils.damp(this.slideBlend, this.sliding ? 1 : 0, this.sliding ? 19 : 10, dt)
    if (p.pos.y < -20) { p.pos.set(0, 1, 15); p.vel.set(0, 0, 0) }

    // камера
    const fovBase = this.fovFor(this.baseFov + Math.min(hs, 26) * 0.55)
    this.camera.fov += (fovBase - this.camera.fov) * Math.min(1, dt * 12)
    this.camera.updateProjectionMatrix()
    const crouch = wantSlide && p.ground && !this.sliding
    const eyeHeight = crouch ? 0.85 : 1.55 - this.slideBlend * 0.7
    this.eye = THREE.MathUtils.damp(this.eye, eyeHeight, 24, dt)
    const bank = this.slideBlend * 0.065 - mx * 0.018
    this.roll = THREE.MathUtils.damp(this.roll, ads ? bank * 0.25 : bank, 13, dt)
    this.recoil *= Math.exp(-9 * dt)
    this.camera.position.set(p.pos.x, p.pos.y + this.eye - this.landing * 0.085, p.pos.z)
    this.camera.rotation.set(this.pitch + this.recoil, this.yaw, this.roll)
    this.tracking = false
    if (this.#aimUnlocked && k.has('AltLeft')) {
      this.tracking = this.trackTarget(dt)
      this.camera.rotation.set(this.pitch + this.recoil, this.yaw, this.roll)
    }
    this.holder.position.copy(this.camera.position)
    this.holder.quaternion.copy(this.camera.quaternion)
    this.vm.visible = true

    // оружие
    this.fireCd -= dt
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 0) this.ammo[this.wi] = WEAPONS[this.wi].mag
    }
    if (this.mouseFire || this.input.fire) this.fire(ads)
    const running = p.ground && !this.sliding && !ads && !this.dashing
    this.strideBlend = THREE.MathUtils.damp(this.strideBlend, running ? Math.min(1, hs / 9) : 0, 12, dt)
    if (running) this.bob += dt * hs * 1.3
    const reloadPhase = 1 - clamp(this.reloadT / WEAPONS[this.wi].reload, 0, 1)
    const smooth = THREE.MathUtils.smoothstep
    const reloadArc = smooth(reloadPhase, 0, .34) * (1 - smooth(reloadPhase, .65, 1))
    const seat = Math.sin(Math.PI * smooth(reloadPhase, .64, .83))
    this.drawTime = Math.max(0, this.drawTime - dt)
    const draw = (this.drawTime / 0.25) ** 2
    const drop = -.065 * reloadArc - .24 * draw + .024 * seat
    const tilt = draw * 0.66 + reloadArc * 0.72 - (ads ? 0 : this.slideBlend * 0.38)
    this.vm.rotation.z = THREE.MathUtils.damp(this.vm.rotation.z, tilt + Math.sin(this.bob + .5) * .028 * this.strideBlend, 16, dt)
    const { hand, magazine, bolt } = this.viewWeapons[this.wi]
    this.shotAge += dt
    const cycle = [0.09, 0.44, 0.64][this.wi]
    const pull = Math.sin(Math.PI * Math.min(1, this.shotAge / cycle))
    bolt.position.z = -0.103 + pull * 0.055
    const pump = this.wi === 1 ? pull * 0.095 : 0
    const reach = smooth(reloadPhase, .14, .48) * (1 - smooth(reloadPhase, .52, .74))
    magazine.position.y = -0.04 - reach * 0.13
    hand.position.z = -0.38 + reach * 0.2 + pump
    hand.rotation.z = -0.45 * reach
    hand.rotation.x = -0.19 * pull
    magazine.rotation.x = 0.16 + 0.27 * reach
    hand.position.y = -0.055 - reach * 0.16
    const sway = ads ? 0 : -mx * 0.055 + Math.sin(this.time * 2.4) * 0.006
    this.vm.rotation.y += (sway - this.vm.rotation.y) * Math.min(1, dt * 10)
    const tx = ads ? 0 : 0.26, ty = ads ? -0.115 : -0.24
    const stepX = Math.sin(this.bob) * this.strideBlend * .017 - reloadArc * .048
    const stepY = Math.cos(2 * this.bob) * this.strideBlend * .011 + (ads ? 0 : .003 * Math.sin(this.time * 2.4))
    const dip = ads ? 0 : this.slideBlend * 0.042 + this.landing * 0.07
    this.vm.position.x = THREE.MathUtils.damp(this.vm.position.x, tx + stepX, 18, dt)
    this.vm.position.y = THREE.MathUtils.damp(this.vm.position.y, ty + drop + stepY - dip - clamp(p.vel.y, -8, 8) * 0.004, 18, dt)
    this.vm.rotation.x = this.recoil * 1.5 - reloadArc * .33 - this.landing * .1 + seat * .045
    this.vm.position.z = -.42 + this.recoil * 2.2 + reloadArc * .06 - seat * .02
    this.flashT -= dt
    this.flash.visible = this.flashT > 0
    this.holder.updateMatrixWorld(true)

    // здоровье
    this.sinceHurt += dt
    if (!this.duel && this.sinceHurt > 5 && this.hp < this.maxHP) this.hp = Math.min(this.maxHP, this.hp + dt * 9)
    for (let i = this.packs.length - 1; i >= 0; i--) {
      const m = this.packs[i]
      m.rotation.y += dt * 2.5
      if (m.position.distanceToSquared(this.camera.position) < 4.5) {
        this.hp = Math.min(this.maxHP, this.hp + 35); sfx.pickup()
        this.scene.remove(m); this.packs.splice(i, 1)
      }
    }
    this.hud.speed = Math.hypot(p.vel.x, p.vel.z)
    this.hud.aim = this.#aimUnlocked ? (this.tracking ? 'ЦЕЛЬ' : k.has('AltLeft') ? 'ПОИСК' : 'ALT') : ''
    this.hud.ads = ads
  }

  private fire(ads: boolean) {
    const w = WEAPONS[this.wi]
    const speed = Math.hypot(this.p.vel.x, this.p.vel.z)
    if (this.reloadT > 0 || this.fireCd > 0) return
    if (this.ammo[this.wi] <= 0) { this.reload(); return }
    this.ammo[this.wi]--
    this.fireCd = w.rate
    this.recoil += w.kick
    this.shotAge = 0
    this.flashT = 0.045
    this.flash.material.rotation = Math.random() * Math.PI
    this.flash.scale.setScalar(this.wi === 1 ? 0.55 : 0.36)
    sfx.shot(this.wi)
    const o = this.camera.position
    const mz = this.guns[this.wi].userData.muzzle as number
    this.flash.position.set(0, 0.01, mz)
    const muzzle = this.vm.localToWorld(this.v3.set(0, 0.01, mz))
    const spread = (ads ? w.ads : w.spread) * (this.p.ground ? 1 : 1.3)
    const rays: THREE.Vector3[] = []
    const hits = new Map<Bot, { dmg: number; head: boolean }>()
    for (let i = 0; i < w.pellets; i++) {
      const d = this.camera.getWorldDirection(this.v1)
      d.x += (Math.random() - 0.5) * 2 * spread; d.y += (Math.random() - 0.5) * 2 * spread; d.z += (Math.random() - 0.5) * 2 * spread
      d.normalize()
      if (this.duel) rays.push(d.clone())
      let t = this.rayWorld(o, d, 220), target: Bot | null = null, head = false
      for (const b of this.bots) {
        const s = b.type.s, hw = 0.28 * s, bw = 0.47 * s
        const height = this.duel ? b.h / 1.86 : s
        const th = rayBox(o, d, { x0: b.pos.x - hw, x1: b.pos.x + hw, z0: b.pos.z - hw, z1: b.pos.z + hw, y0: b.pos.y + 1.4 * height, y1: b.pos.y + 1.88 * height })
        if (th < t) { t = th; target = b; head = true }
        const tb = rayBox(o, d, { x0: b.pos.x - bw, x1: b.pos.x + bw, z0: b.pos.z - bw, z1: b.pos.z + bw, y0: b.pos.y, y1: b.pos.y + 1.4 * height })
        if (tb < t) { t = tb; target = b; head = false }
      }
      const end = this.v2.copy(o).addScaledVector(d, t)
      this.tracer(muzzle, end, 0xffd888)
      if (target) {
        const h = hits.get(target) ?? { dmg: 0, head: false }
        h.dmg += shotDamage(this.wi, speed, head, t); h.head = h.head || head
        hits.set(target, h)
        this.burst(end, target.type.color, 2, 3)
      } else if (t < 220) this.burst(end, 0xffffff, 2, 2.5)
    }
    if (this.duel) {
      this.send({ type: 'shot', weapon: this.wi, origin: o, target: this.bots[0].pos, rays, speed })
      return
    }
    hits.forEach((h, b) => this.damageBot(b, h.dmg, h.head))
  }

  private damageBot(b: Bot, dmg: number, head: boolean) {
    b.hp -= dmg
    b.pop = 1
    b.seen = Math.max(b.seen, 0.3)
    b.bar.scale.x = 1.2 * clamp(b.hp / b.maxHp, 0, 1)
    ;(b.bar.material as THREE.SpriteMaterial).color.set(b.hp / b.maxHp > 0.5 ? 0xffffff : b.hp / b.maxHp > 0.25 ? 0xffc258 : 0xff3158)
    if (b.hp > 0 && b.strafeT < 0.8) {
      b.strafe *= -1
      b.strafeT = 1.4
      b.vel.x += Math.cos(b.g.rotation.y) * b.strafe * 3
      b.vel.z -= Math.sin(b.g.rotation.y) * b.strafe * 3
    }
    if (b.hp > 0) {
      if (head) sfx.head(); else sfx.hit()
      this.onEvent({ type: 'hit', head, kill: false, pts: 0 })
      return
    }
    // убийство
    this.combo = this.comboT > 0 ? this.combo + 1 : 1
    this.comboT = 4
    const air = !this.p.ground, tags: string[] = []
    let pts = 100
    if (head) { pts += 50; tags.push('В ГОЛОВУ') }
    if (air) { pts += 30; tags.push('В ВОЗДУХЕ') }
    if (this.sliding) { pts += 30; tags.push('В ПОДКАТЕ') }
    pts = Math.round(pts * (1 + 0.25 * (this.combo - 1)) * (1 + 0.1 * (this.level - 1)))
    this.score += pts; this.kills++
    sfx.kill()
    this.onEvent({ type: 'hit', head, kill: true, pts })
    this.onEvent({ type: 'feed', text: b.name, tag: tags.join(' · ') })
    this.elimination(b)
    if (Math.random() < 0.3 || this.hp < 35) {
      const m = new THREE.Mesh(this.cube, new THREE.MeshLambertMaterial({ color: 0x4effca, emissive: 0x167559 }))
      m.scale.setScalar(0.55); m.position.set(b.pos.x, b.pos.y + 0.8, b.pos.z); m.castShadow = true
      for (let side = 0; side < 4; side++) {
        const face = new THREE.Group()
        face.rotation.y = side * Math.PI / 2
        m.add(face)
        for (const angle of [0, Math.PI / 2]) {
          const mark = new THREE.Mesh(this.cube, this.mat(0x171819))
          mark.scale.set(0.64, 0.19, 0.02)
          mark.position.z = 0.505
          mark.rotation.z = angle
          face.add(mark)
        }
      }
      this.scene.add(m); this.packs.push(m)
    }
    this.scene.remove(b.g)
    b.g.children.forEach(c => { if (c instanceof THREE.Sprite) { c.material.map?.dispose(); c.material.dispose() } })
    this.bots.splice(this.bots.indexOf(b), 1)
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    const m = new THREE.Mesh(this.cube, this.basic(color))
    const len = a.distanceTo(b)
    m.position.copy(a).lerp(b, 0.5)
    m.lookAt(b)
    m.scale.set(0.035, 0.035, len)
    this.scene.add(m)
    this.fx.push({ m, vel: null, life: 0.06, spin: false })
  }

  private basics = new Map<number, THREE.MeshBasicMaterial>()
  private basic(c: number) {
    let m = this.basics.get(c)
    if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); this.basics.set(c, m) }
    return m
  }

  private elimination(bot: Bot) {
    const center = bot.pos.clone()
    center.y += bot.type.s
    this.burst(center, bot.type.color, 12, 8, 0.14)
    const ring = new THREE.Mesh(this.halo, this.haloMaterial)
    ring.position.copy(center)
    ring.quaternion.copy(this.camera.quaternion)
    this.scene.add(ring)
    this.fx.push({ m: ring, vel: null, life: 0.28, spin: false })
    for (let i = 0; i < 20; i++) {
      const angle = i * Math.PI / 10
      const speed = 1.5 + Math.random() * 4
      const coin = new THREE.Mesh(this.token, this.mat(i % 3 ? 0xffad27 : 0xffe497))
      coin.position.copy(center)
      coin.rotation.set(angle, 0, angle * 2)
      this.scene.add(coin)
      const vel = new THREE.Vector3(Math.cos(angle) * speed, 2 + Math.random() * 5, Math.sin(angle) * speed)
      this.fx.push({ m: coin, vel, life: 0.8 + Math.random() * 0.5, spin: true })
    }
  }

  private burst(at: THREE.Vector3, color: number, n: number, speed: number, size = 0.1) {
    if (this.fx.length > 220) return
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.cube, this.mat(color))
      m.scale.setScalar(size * (0.6 + Math.random() * 0.8))
      m.position.copy(at)
      this.scene.add(m)
      this.fx.push({ m, vel: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed), life: 0.5 + Math.random() * 0.5, spin: true })
    }
  }

  // ---------- боты ----------
  private maneuver(b: Bot, dt: number, dist: number, nx: number, nz: number, los: boolean) {
    b.dashCooldown -= dt
    b.jumpCooldown -= dt
    b.dashLeft -= dt
    if (b.ground) b.airJump = false
    const facing = this.camera.getWorldDirection(this.v3)
    const targeted = -nx * facing.x - nz * facing.z > 0.96
    if (los && b.dashCooldown <= 0 && (targeted || b.pop > 0 || dist < 4)) {
      // Check both escape lanes before committing to a lateral dash.
      const side = facing.set(-nz * b.strafe, 0, nx * b.strafe)
      const origin = b.pos.clone().setY(b.pos.y + 0.8)
      const clearance = this.rayWorld(origin, side, 5)
      const opposite = this.rayWorld(origin, side.negate(), 5)
      if (Math.max(clearance, opposite) > 2) {
        if (opposite > clearance) b.strafe *= -1
        else side.negate()
        b.vel.x = side.x * 23
        b.vel.z = side.z * 23
        b.dashLeft = 0.16
        b.dashCooldown = 2.2
        b.strafeT = 0.7
        this.burst(origin, b.type.color, 7, 4)
      }
    }
    if (b.ground && b.jumpCooldown <= 0 && (los || b.avoid > 0)) {
      b.vel.y = 9.4
      b.jumpCooldown = 2.8
      b.airJump = true
    } else if (b.airJump && !b.ground && b.vel.y < 0 && (targeted || this.p.pos.y > b.pos.y)) {
      b.vel.y = 8.5
      b.airJump = false
      b.strafe *= -1
    }
  }

  private updateBots(dt: number) {
    const p = this.p, eye = this.v1, dir = this.v2
    const acc = Math.min(0.2 + 0.045 * this.level, 0.8)
    const spd = Math.min(1 + 0.035 * (this.level - 1), 1.45)
    const hs = Math.hypot(p.vel.x, p.vel.z)
    for (const b of this.bots) {
      const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, dist = Math.hypot(dx, dz) || 1
      const nx = dx / dist, nz = dz / dist
      eye.set(b.pos.x, b.pos.y + 1.5 * b.type.s, b.pos.z)
      dir.set(dx, p.pos.y + p.h * 0.7 - eye.y, dz)
      const L = dir.length()
      dir.divideScalar(L)
      const los = this.rayWorld(eye, dir, L) >= L
      b.seen = los ? b.seen + dt : 0
      b.strafeT -= dt; b.avoid -= dt; b.wallT -= dt
      if (b.strafeT <= 0) { b.strafe = Math.random() < 0.5 ? -1 : 1; b.strafeT = 0.8 + Math.random() * 1.8 }
      if (b.wallT > 0.2) b.avoid = 0.7
      const retreat = los && b.hp < b.maxHp * 0.35 && dist < b.type.range
      const pressure = b.type.rival && (this.reloadT > 0 || this.hp <= 35)
      const range = pressure ? 5 : b.type.range
      const fwd = retreat ? -1 : !los || dist > range ? 1 : dist < range * 0.5 ? -0.7 : 0
      let fx = nx * fwd - nz * b.strafe * 0.7, fz = nz * fwd + nx * b.strafe * 0.7
      if (b.avoid > 0) {
        fx = -nz * b.strafe + nx * 0.35; fz = nx * b.strafe + nz * 0.35
        if (b.ground && Math.random() < dt * 4) b.vel.y = 9.2
      }
      for (const other of this.bots) {
        if (other === b) continue
        const sx = b.pos.x - other.pos.x, sz = b.pos.z - other.pos.z
        const separation = Math.hypot(sx, sz)
        if (separation > 0 && separation < 2.5) {
          const push = (2.5 - separation) / separation
          fx += sx * push
          fz += sz * push
        }
      }
      if (b.type.rival) {
        this.maneuver(b, dt, dist, nx, nz, los)
        const close = dist < (b.rig.scatter.visible ? 8 : 6)
        if (close !== b.rig.scatter.visible) {
          b.rig.scatter.visible = close
          b.rig.barrel.visible = !close
          b.burstLeft = 0
          b.cd = Math.max(0.25, b.cd)
        }
      }
      if (b.dashLeft <= 0) {
        const fl = Math.hypot(fx, fz) || 1, sp = b.type.speed * spd, a = Math.min(1, dt * 6)
        b.vel.x += ((fx / fl) * sp - b.vel.x) * a
        b.vel.z += ((fz / fl) * sp - b.vel.z) * a
      }
      b.vel.y -= GRAV * dt
      b.bounced = false
      this.move(b, dt)
      if (b.pos.y < -20) b.pos.set(0, 4, 0)

      b.cd -= dt
      if (los && b.seen > (b.type.rival ? 0.28 : 0.5) && b.cd <= 0 && b.dashLeft <= 0) {
        const shotgun = b.rig.scatter.visible
        if (shotgun) b.cd = 0.9
        else if (b.type.rival) {
          if (!b.burstLeft) b.burstLeft = 3
          b.burstLeft--
          b.cd = b.burstLeft ? b.type.rate : 0.85
        } else b.cd = b.type.rate * (0.8 + Math.random() * 0.4)
        const chance = acc * clamp(1 - hs / 34, 0.35, 1) * clamp(1.15 - dist / 70, 0.45, 1) * (this.dashT > 0 ? 0.3 : 1) * (p.ground ? 1 : 0.8) * (this.sliding ? 0.8 : 1)
        const hit = Math.random() < (b.type.rival ? Math.min(0.85, chance * 1.55) : chance)
        const to = this.v3.copy(this.camera.position)
        to.y -= 0.35
        if (!hit) to.add(dir.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.6, (Math.random() - 0.5) * 2.4))
        eye.addScaledVector(dir.set(nx, 0, nz), 0.8)
        this.tracer(eye, to, b.type.rival ? 0x55ccff : 0xff3259)
        if (shotgun) {
          for (const sign of [-1, 1]) this.tracer(eye, dir.copy(to).addScalar(sign * 0.24), 0x55ccff)
        }
        b.kick = 1
        sfx.enemy(clamp(1.2 - dist / 45, 0.25, 1))
        if (hit) this.hurt((shotgun ? 22 : b.type.dmg) * (1 + 0.04 * (this.level - 1)))
      }
      b.g.position.copy(b.pos)
      b.g.rotation.y = Math.atan2(dx, dz)
      const speed = Math.hypot(b.vel.x, b.vel.z)
      const stride = Math.min(1, speed / 4)
      b.walk += dt * speed * 1.65
      const { legs, torso, arms, head } = b.rig
      for (let i = 0; i < legs.length; i++) {
        const phase = b.walk + i * Math.PI
        const lift = b.ground ? Math.max(0, Math.cos(phase - .38)) * stride : i ? .7 : .35
        const hip = b.ground ? -Math.sin(phase) * stride * .57 - lift * .35 : -lift
        legs[i].hip.rotation.x = THREE.MathUtils.damp(legs[i].hip.rotation.x, hip, 32, dt)
        legs[i].knee.rotation.x = THREE.MathUtils.damp(legs[i].knee.rotation.x, .09 + lift * 1.06, 30, dt)
      }
      const lean = clamp((b.vel.x * nz - b.vel.z * nx) * 0.023, -0.2, 0.2)
      torso.rotation.z += (lean - torso.rotation.z) * Math.min(1, dt * 9)
      torso.rotation.x = stride * 0.11 - b.pop * 0.22
      torso.position.y = 0.83 + Math.sin(this.time * 3 + b.walk) * 0.009
      const aim = Math.atan2(b.pos.y + 1.3 * b.type.s - this.camera.position.y, dist)
      head.rotation.x += (clamp(aim, -0.55, 0.55) - torso.rotation.x - head.rotation.x) * Math.min(1, dt * 12)
      head.rotation.y = los ? -lean * 0.45 : Math.sin(this.time * 2 + b.walk * 0.14) * 0.32
      torso.rotation.y = Math.sin(b.walk) * stride * 0.095
      arms.rotation.y = -torso.rotation.y
      arms.rotation.x = aim - torso.rotation.x - b.kick * 0.19
      arms.position.z = -0.08 * b.kick
      if (b.ground) b.g.position.y += (Math.abs(Math.sin(b.walk)) * 0.083 - 0.025) * stride
      b.kick *= Math.exp(-15 * dt)
      b.pop = Math.max(0, b.pop - dt * 7)
    }
  }

  private hurt(dmg: number) {
    if (this.state !== 'play') return
    this.hp -= dmg
    this.sinceHurt = 0
    sfx.hurt()
    this.onEvent({ type: 'hurt' })
    if (this.hp <= 0) {
      this.hp = 0
      this.state = 'over'
      sfx.over()
      let best = 0
      try { best = Number(localStorage.getItem('br_best') || 0); if (this.score > best) localStorage.setItem('br_best', String(this.score)) } catch { /* без сохранения */ }
      this.onEvent({ type: 'over', score: this.score, level: this.level, kills: this.kills, best: Math.max(best, this.score) })
    }
  }

  private spawnBot() {
    const pool = BOT_TYPES.filter(type => !type.rival && type.wave <= this.level)
    const rival = BOT_TYPES.find(type => type.rival && type.wave <= this.level)
    const finalSpawn = this.toSpawn === 1 && rival
    const b = this.makeBot(finalSpawn || pool[Math.floor(Math.random() * pool.length)])
    const far = SPAWNS.filter(([x, z]) => Math.hypot(x - this.p.pos.x, z - this.p.pos.z) > 20)
    const [x, z] = (far.length ? far : SPAWNS)[Math.floor(Math.random() * (far.length || SPAWNS.length))]
    b.pos.set(x + Math.random() - 0.5, 0.05, z + Math.random() - 0.5)
    b.g.position.copy(b.pos)
    this.bots.push(b)
    this.burst(this.v1.copy(b.pos).setY(1), 0xffffff, 8, 5, 0.18)
    this.toSpawn--
  }

  private startLevel(n: number) {
    this.level = n
    this.toSpawn = Math.min(2 + n, 8)
    this.spawnT = 1.6
    this.inter = 0
    sfx.level()
    this.onEvent({ type: 'banner', text: `УРОВЕНЬ ${n}`, sub: n === 1 ? 'Уничтожь всех ботов' : n === 2 ? 'Появились рашеры' : n === 3 ? 'Берегись снайперов' : n === 5 ? 'В конце волны появится Вектор' : `Врагов: ${this.toSpawn}` })
  }

  private updateWaves(dt: number) {
    const maxAlive = this.level < 4 ? 2 : 3
    if (this.toSpawn > 0 && this.bots.length < maxAlive) {
      this.spawnT -= dt
      if (this.spawnT <= 0) { this.spawnBot(); this.spawnT = Math.max(0.5, 1.3 - this.level * 0.08) }
    }
    if (this.toSpawn === 0 && this.bots.length === 0 && this.inter <= 0) {
      const bonus = 250 * this.level
      this.score += bonus
      this.hp = Math.min(this.maxHP, this.hp + 30)
      this.inter = 3.2
      sfx.pickup()
      this.onEvent({ type: 'banner', text: 'УРОВЕНЬ ПРОЙДЕН', sub: `Бонус +${bonus}` })
    } else if (this.inter > 0) {
      this.inter -= dt
      if (this.inter <= 0) this.startLevel(this.level + 1)
    }
    this.comboT -= dt
    if (this.comboT <= 0) this.combo = 0
  }

  private updateFx(dt: number) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]
      f.life -= dt
      if (f.m instanceof THREE.Mesh && f.m.geometry === this.halo) {
        f.m.scale.setScalar(0.3 + (0.28 - f.life) * 8)
      }
      if (f.m instanceof THREE.Mesh && f.m.geometry === this.token) {
        f.m.scale.setScalar(Math.min(1, Math.max(0, f.life * 4)))
      }
      if (f.vel) {
        f.vel.y -= 18 * dt
        f.m.position.addScaledVector(f.vel, dt)
        if (f.m.position.y < 0.05) { f.m.position.y = 0.05; f.vel.y *= -0.4; f.vel.x *= 0.7; f.vel.z *= 0.7 }
        if (f.spin) { f.m.rotation.x += dt * 6; f.m.rotation.z += dt * 5 }
      }
      if (f.life <= 0) { this.scene.remove(f.m); this.fx.splice(i, 1) }
    }
  }

  // ---------- цикл ----------
  private renderShowcase() {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return
    const compact = width <= 760
    const camera = this.previewCamera
    this.previewFog.near = compact ? 12 : 5
    this.previewFog.far = this.previewFog.near + 5
    this.showcase.fog = this.previewFog
    camera.position.set(0, 1.22, compact ? 12 : 4.65)
    camera.lookAt(0, 1, 0)
    camera.setViewOffset(width, height, compact ? 0 : -width * .205, compact ? height * .275 : height * .035, width, height)
    this.roster.forEach((rig, i) => { rig.root.visible = i === this.previewIndex })
    const { root, torso, arms, head, legs } = this.roster[this.previewIndex]
    root.scale.setScalar(BOT_TYPES[this.previewIndex].s)
    if (this.lastPreview !== this.previewIndex) {
      this.lastPreview = this.previewIndex
      this.revealAt = this.time
    }
    const age = this.reducedMotion.matches ? 2 : Math.min(2, this.time - this.revealAt)
    const pose = age * (1 - age / 4)
    this.stage.material.uniforms.t.value = pose
    const breath = Math.sin(pose * Math.PI)
    const enter = Math.exp(-age * 8) * Math.cos(age * 7)
    root.rotation.y = -.62 - pose * .08 + enter * .86
    torso.rotation.y = .045 * pose - .18 * enter
    torso.rotation.z = -.04 + breath * .009
    head.rotation.x = .055 + .19 * enter - breath * .015
    legs[0].hip.rotation.x = -.16
    legs[0].knee.rotation.x = .23
    torso.position.y = 0.83 + breath * 0.012
    arms.rotation.x = .24 + breath * .025 + enter * .36
    arms.rotation.z = -.09 + .018 * breath
    head.rotation.y = .32 - pose * .12
    legs[0].hip.rotation.z = -0.13
    legs[1].hip.rotation.z = 0.13
    this.renderer.render(this.showcase, camera)
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.time += dt
    if (this.state === 'play' && !this.paused) {
      if (!this.duel) {
        this.updatePlayer(dt)
        this.updateBots(dt)
        this.updateWaves(dt)
      } else if (this.bots.length && now >= this.duelStart) {
        this.updatePlayer(dt)
        this.syncDuel(dt, now)
      }
      this.updateFx(dt)
    } else if (this.state !== 'play') {
      const a = this.time * 0.12
      this.camera.position.set(Math.sin(a) * 21, 12, Math.cos(a) * 21)
      this.camera.lookAt(0, 2, 0)
      if (this.camera.fov !== 60) { this.camera.fov = 60; this.camera.updateProjectionMatrix() }
      if (this.state === 'over') this.updateFx(dt)
    }
    if (this.state === 'menu') {
      if (this.previewIndex === this.lastPreview && this.time - this.revealAt >= 2.1) return
      this.renderer.clear()
      this.renderShowcase()
      return
    }
    this.lastPreview = -1
    this.renderer.clear()
    this.renderer.render(this.scene, this.camera)
    if (this.state === 'play' && this.vm.visible) {
      this.renderer.clearDepth()
      this.renderer.render(this.vmScene, this.camera)
    }
    this.hudT -= dt
    if (this.hudT <= 0 && this.state === 'play') {
      this.hudT = 0.08
      const h = this.hud
      h.hp = Math.ceil(this.hp); h.ammo = this.ammo[this.wi]; h.mag = WEAPONS[this.wi].mag; h.weapon = this.wi
      h.stamina = this.stamina; h.score = this.score; h.level = this.level; h.left = this.toSpawn + this.bots.length
      h.combo = this.combo; h.reloading = this.reloadT > 0; h.sliding = this.sliding
      this.onHud({ ...h })
    }
  }

  // ---------- управление ----------
  private socket?: WebSocket
  private duelStart = 0
  private nextPose = 0
  private destination = new THREE.Vector3()
  get duel() { return !!this.socket }
  onRoom: (status: string) => void = () => {}

  private send(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ ...message, epoch: this.epoch }))
  }

  get awaitingRematch() { return this.duel && this.duelStart === Infinity && this.bots.length > 0 }

  rematch() {
    this.send({ type: 'ready' })
    this.onRematch(false)
    this.onRoom('Реванш · Ждём соперника')
  }

  private clearOpponent() {
    for (const b of this.bots) {
      this.scene.remove(b.g)
      for (const child of b.g.children) {
        if (child instanceof THREE.Sprite) {
          child.material.map?.dispose()
          child.material.dispose()
        }
      }
    }
    this.bots = []
  }

  disconnect() {
    const socket = this.socket
    this.onRematch(false)
    this.maxHP = SOLO_HP
    if (socket) this.clearOpponent()
    this.socket = undefined
    socket?.close()
  }

  private connect(code: string, attempt = 0) {
    const url = new URL('/duel', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    if (url.port === '5173') url.port = '3000'
    const socket = new WebSocket(url)
    this.socket = socket
    let roomCode = code
    if (!attempt) this.onRoom('Подключение…')
    const finish = (text: string) => {
      if (this.socket !== socket) return
      this.disconnect()
      this.state = 'menu'
      this.onRoom(text)
    }
    socket.onclose = () => {
      if (this.socket !== socket) return
      if (!roomCode || attempt >= 5) return finish('Нет связи с сервером')
      this.clearOpponent()
      this.onRematch(false)
      this.vm.visible = false
      this.onRoom('Восстанавливаем соединение · ' + roomCode)
      setTimeout(() => {
        if (this.socket === socket) this.connect(roomCode, attempt + 1)
      }, 1000 * (attempt + 1))
    }
    socket.onopen = () => {
      if (socket === this.socket) this.send({ type: 'join', code, rounds: this.roomRounds, hp: this.roomHP })
    }
    socket.onmessage = event => {
      if (this.socket !== socket) return
      const msg = JSON.parse(event.data)
      if (msg.type === 'end') return finish(msg.result)
      if (msg.type === 'room') {
        roomCode = msg.code
        attempt = 0
        this.clearOpponent()
        this.onRematch(false)
        this.vm.visible = false
        this.onRoom('Код ' + msg.code + ' · Раундов: ' + msg.rounds + ' · ' + msg.hp + ' HP · Ждём соперника')
      }
      if (msg.type === 'result') {
        this.duelStart = Infinity
        this.onRoom(msg.result + ' · ' + msg.score + ' : ' + msg.other)
        this.onRematch(true)
        document.exitPointerLock?.()
      }
      if (msg.type === 'start') {
        this.epoch = msg.epoch
        this.resetPlayer()
        this.maxHP = this.hp = msg.hp
        this.onRematch(false)
        const z = msg.index ? -16 : 16
        this.p.pos.set(0, 0.05, z)
        this.yaw = msg.index ? Math.PI : 0
        const enemy = this.makeBot(BOT_TYPES[0])
        enemy.hp = enemy.maxHp = msg.hp
        enemy.pos.set(0, 0, -z)
        enemy.g.position.copy(enemy.pos)
        enemy.g.rotation.y = msg.index ? Math.PI : 0
        this.destination.copy(enemy.pos)
        this.bots.push(enemy)
        this.duelStart = performance.now() + 3000
        this.nextPose = 0
        this.onRoom('Раунд ' + msg.round + '/' + msg.rounds + ' · ' + msg.score + ' : ' + msg.other)
        this.onEvent({ type: 'banner', text: 'РАУНД ' + msg.round, sub: 'Старт через 3 секунды' })
        this.camera.position.set(0, 1.55, z)
        this.camera.rotation.set(0, this.yaw, 0)
        this.vm.visible = false
      }
      const enemy = this.bots[0]
      if (!enemy) return
      if (msg.type === 'pose') {
        this.destination.set(msg.x, msg.y, msg.z)
        enemy.g.rotation.y = msg.yaw + Math.PI
        enemy.rig.arms.rotation.x = -msg.pitch
        enemy.h = msg.low ? 1.08 : 1.86
        enemy.g.scale.y = enemy.h / 1.86
      }
      if (msg.type === 'incoming') {
        sfx.enemy(0.7)
        if (msg.hp < this.hp) {
          this.hp = msg.hp
          this.onEvent({ type: 'hurt' })
          sfx.hurt()
        }
      }
      if (msg.type === 'confirm' && msg.hp < enemy.hp) {
        enemy.hp = msg.hp
        enemy.bar.scale.x = 1.2 * msg.hp / enemy.maxHp
        if (!msg.hp) sfx.kill()
        else if (msg.head) sfx.head()
        else sfx.hit()
        this.onEvent({ type: 'hit', head: msg.head, kill: !msg.hp, pts: 0 })
      }
    }
  }

  private syncDuel(dt: number, now: number) {
    const enemy = this.bots[0]
    const distance = enemy.pos.distanceTo(this.destination)
    enemy.pos.lerp(this.destination, 1 - Math.exp(-32 * dt))
    enemy.g.position.copy(enemy.pos)
    enemy.walk += dt * Math.min(14, distance * 28)
    const stride = Math.sin(enemy.walk) * Math.min(0.55, distance * 2)
    enemy.rig.legs[0].hip.rotation.x = stride
    enemy.rig.legs[1].hip.rotation.x = -stride
    if (now < this.nextPose) return
    this.nextPose = now + 20
    const { x, y, z } = this.p.pos
    this.send({ type: 'pose', x, y, z, yaw: this.yaw, pitch: this.pitch, low: this.p.h < 1.5 })
  }

  start(code?: string) {
    this.disconnect()
    sfx.unlock()
    this.resetPlayer()
    this.paused = false
    this.state = 'play'
    this.hudT = 0
    if (code === undefined) this.startLevel(1)
    else {
      this.toSpawn = 0
      this.level = 1
      this.vm.visible = false
      this.connect(code)
    }
  }

  private resetPlayer() {
    const altHeld = this.keys.has('AltLeft') && document.pointerLockElement === this.canvas
    this.clearOpponent()
    this.p.ground = false
    this.p.bounced = false
    this.p.wallT = this.coyote = this.airJumps = 0
    this.flash.visible = false
    for (const f of this.fx) this.scene.remove(f.m)
    for (const m of this.packs) this.scene.remove(m)
    this.bots = []; this.fx = []; this.packs = []
    this.p.pos.set(0, 0.05, 16); this.p.vel.set(0, 0, 0); this.p.h = 1.7
    this.yaw = 0; this.pitch = 0; this.recoil = 0; this.roll = 0
    this.hp = this.maxHP; this.stamina = 3; this.score = 0; this.kills = 0; this.combo = 0; this.comboT = 0
    this.ammo = WEAPONS.map(w => w.mag); this.reloadT = 0; this.fireCd = 0.3
    this.slideCd = 0
    this.slideBuffer = 0
    this.slideBlend = 0
    this.landing = 0
    this.strideBlend = 0
    this.eye = 1.55
    this.sliding = false; this.dashT = 0; this.dashing = false; this.wantDash = false; this.jumpBuf = 0
    this.mouseFire = false; this.mouseAds = false; this.keys.clear()
    if (altHeld) this.keys.add('AltLeft')
    this.setWeapon(0)
  }
  setPaused(v: boolean) {
    this.paused = v
    if (v) {
      this.slideBuffer = 0
      this.keys.clear()
      this.mouseFire = false
      this.mouseAds = false
      this.jumpBuf = 0
      this.wantDash = false
    }
  }
  look(dx: number, dy: number) {
    if (this.state !== 'play' || this.paused) return
    // The camera is fixed during matchmaking and the round countdown.
    if (this.duel && (!this.bots.length || performance.now() < this.duelStart)) return
    const s = 0.0023 * this.sens
    this.yaw -= dx * s
    this.pitch = clamp(this.pitch - dy * s, -1.5, 1.5)
  }
  jump() { this.jumpBuf = 0.13 }
  dash() { this.wantDash = true }
  reload() {
    if (this.reloadT > 0 || this.ammo[this.wi] >= WEAPONS[this.wi].mag) return
    this.reloadT = WEAPONS[this.wi].reload
    sfx.reload()
  }
  setWeapon(i: number) {
    this.wi = (i + WEAPONS.length) % WEAPONS.length
    this.reloadT = 0
    this.fireCd = Math.max(this.fireCd, 0.25)
    this.guns.forEach((g, j) => (g.visible = j === this.wi))
    this.drawTime = 0.25
    this.shotAge = 1
    this.flashT = 0
    this.vm.position.y = -0.5
  }
  nextWeapon(d = 1) { this.setWeapon(this.wi + d) }

  resize = () => {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight
    this.renderer.setSize(w, h, false)
    this.lastPreview = -1
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private bind() {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o)
      this.off.push(() => t.removeEventListener(k, f as EventListener, o))
    }
    const active = () => this.state === 'play' && !this.paused
    // Capture Alt before browser menu shortcuts and restore its state after a round reset.
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (!active() || document.pointerLockElement !== this.canvas) return
      if (e.code !== 'AltLeft' && !(e.key === 'Alt' && e.location === 1)) return
      e.preventDefault()
      if (this.#aimUnlocked) this.keys.add('AltLeft')
    }, { capture: true })
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (!active() || e.metaKey) return
      if (e.code === 'AltLeft') return
      if (e.altKey) {
        if (!this.keys.has('AltLeft')) return
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(e.code)) e.preventDefault()
      }
      if (e.ctrlKey) {
        if (document.pointerLockElement !== this.canvas) return
        e.preventDefault()
      }
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault()
      if (e.repeat) return
      if (e.code === 'ControlLeft' || e.code === 'ControlRight') this.requestSlide()
      this.keys.add(e.code)
      if (e.code === 'Space') this.jump()
      else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dash()
      else if (e.code === 'KeyR') this.reload()
      else if (e.code === 'KeyQ') this.nextWeapon()
      else if (/^Digit[1-3]$/.test(e.code)) this.setWeapon(Number(e.code[5]) - 1)
    })
    on(window, 'keyup', (e: KeyboardEvent) => {
      if (e.code === 'AltLeft' || (e.key === 'Alt' && e.location === 1)) {
        if (document.pointerLockElement === this.canvas) e.preventDefault()
        this.keys.delete('AltLeft')
      }
      this.keys.delete(e.code)
    })
    on(window, 'blur', () => { this.keys.clear(); this.mouseFire = false; this.mouseAds = false })
    on(window, 'resize', this.resize)
    const locked = () => document.pointerLockElement === this.canvas
    let lockedAt = 0
    let previousTime = 0
    const resetMotion = () => {
      lockedAt = performance.now()
      previousTime = 0
    }
    on(document, 'pointerlockchange', resetMotion)
    on(window, 'resize', resetMotion)
    const motion = (sample: MouseEvent) => {
      const { movementX: dx, movementY: dy, timeStamp } = sample
      if (timeStamp < lockedAt || !Number.isFinite(dx) || !Number.isFinite(dy)) return
      // Ignore the cursor warp at capture, then filter individual device reports.
      const elapsed = previousTime ? clamp(timeStamp - previousTime, 1, 16) : 1
      previousTime = timeStamp
      if (timeStamp - lockedAt < 35) return
      const limit = Math.min(300, 64 + 18 * elapsed)
      if (Math.hypot(dx, dy) > limit) return
      this.look(dx, dy)
    }
    on(document, 'PointerEvent' in window ? 'pointermove' : 'mousemove', (e: PointerEvent) => {
      if (!active() || !locked() || document.hidden || !document.hasFocus()) return
      if (e.pointerType && e.pointerType !== 'mouse') return
      const samples = e.getCoalescedEvents?.()
      if (samples?.length) {
        for (const sample of samples) motion(sample)
      } else motion(e)
    })
    on(this.canvas, 'mousedown', (e: MouseEvent) => {
      if (!active() || !locked()) return
      e.preventDefault()
      if (e.button === 0) this.mouseFire = true
      if (e.button === 2) this.mouseAds = true
    })
    on(window, 'mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.mouseFire = false
      if (e.button === 2) this.mouseAds = false
    })
    on(this.canvas, 'contextmenu', (e: Event) => e.preventDefault())
    on(document, 'wheel', (e: WheelEvent) => {
      if (!active() || !locked()) return
      e.preventDefault()
      if (!e.ctrlKey && e.deltaY !== 0) this.nextWeapon(e.deltaY > 0 ? 1 : -1)
    }, { passive: false })
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.off.forEach(f => f())
    this.grid.dispose()
    this.stage.geometry.dispose()
    this.stage.material.dispose()
    this.trim.geometry.dispose()
    this.trim.material.dispose()
    this.podium.geometry.dispose()
    this.podium.material.dispose()
    this.models.dispose()
    this.flash.material.map?.dispose()
    this.flash.material.dispose()
    this.token.dispose()
    this.halo.dispose()
    this.haloMaterial.dispose()
    this.renderer.dispose()
  }
}
