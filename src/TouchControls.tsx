import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react'
import type { Game } from './game/engine'

const R = 52 // радиус джойстика

function Btn({ label, cls, size, onDown, onUp, active, children }: { label: string; cls: string; size: number; onDown: () => void; onUp?: () => void; active?: boolean; children: ReactNode }) {
  return (
  <button
    type="button"
    aria-label={label}
    style={{ width: size, height: size, touchAction: 'none' }}
    className={`absolute ${cls} grid place-items-center rounded-full border-[3px] border-ink font-display text-[11px] leading-none tracking-wide active:scale-90 transition-transform ${active ? 'bg-proto text-ink' : 'bg-white/25 text-white'} backdrop-blur-sm`}
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); onDown() }}
    onPointerUp={() => onUp?.()}
    onPointerCancel={() => onUp?.()}
    onContextMenu={e => e.preventDefault()}
  >
    <span className="outline-sm">{children}</span>
  </button>
)
}

export default function TouchControls({ game }: { game: Game }) {
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null)
  const [aim, setAim] = useState(false)
  const stickId = useRef<number | null>(null)
  const looks = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => () => {
    game.input.mx = 0; game.input.mz = 0; game.input.fire = false; game.input.slide = false; game.input.ads = false
  }, [game])

  // --- джойстик ---
  const stickDown = (e: RPE) => {
    if (stickId.current !== null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    stickId.current = e.pointerId
    setStick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 })
  }
  const stickMove = (e: RPE) => {
    if (e.pointerId !== stickId.current) return
    setStick(s => {
      if (!s) return s
      let dx = e.clientX - s.x, dy = e.clientY - s.y
      const l = Math.hypot(dx, dy)
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R }
      game.input.mx = dx / R
      game.input.mz = -dy / R
      return { ...s, dx, dy }
    })
  }
  const stickUp = (e: RPE) => {
    if (e.pointerId !== stickId.current) return
    stickId.current = null
    game.input.mx = 0; game.input.mz = 0
    setStick(null)
  }

  // --- обзор (работает и поверх кнопки огня) ---
  const look = (onDown?: () => void, onUp?: () => void) => ({
    onPointerDown: (e: RPE) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      onDown?.()
    },
    onPointerMove: (e: RPE) => {
      const l = looks.current.get(e.pointerId)
      if (!l) return
      game.look((e.clientX - l.x) * 2.6, (e.clientY - l.y) * 2.6)
      l.x = e.clientX; l.y = e.clientY
    },
    onPointerUp: (e: RPE) => { looks.current.delete(e.pointerId); onUp?.() },
    onPointerCancel: (e: RPE) => { looks.current.delete(e.pointerId); onUp?.() },
  })

  return (
    <div className="absolute inset-0 z-[5]" style={{ touchAction: 'none' }}>
      <div className="absolute left-0 top-[18%] bottom-0 w-1/2" onPointerDown={stickDown} onPointerMove={stickMove} onPointerUp={stickUp} onPointerCancel={stickUp} />
      <div className="absolute right-0 top-[18%] bottom-0 w-1/2" {...look()} />

      {stick ? (
        <div className="pointer-events-none absolute" style={{ left: stick.x - R - 14, top: stick.y - R - 14, width: (R + 14) * 2, height: (R + 14) * 2 }}>
          <div className="absolute inset-0 rounded-full border-[3px] border-white/50 bg-ink/30" />
          <div className="absolute h-14 w-14 rounded-full border-[3px] border-ink bg-white/80" style={{ left: R + 14 - 28 + stick.dx, top: R + 14 - 28 + stick.dy }} />
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-10 left-10 grid h-28 w-28 place-items-center rounded-full border-[3px] border-white/30 bg-ink/20">
          <div className="h-12 w-12 rounded-full border-[3px] border-ink/60 bg-white/40" />
        </div>
      )}

      {/* кнопка огня: удерживай и веди пальцем, чтобы целиться */}
      <button
        type="button"
        aria-label="Огонь"
        style={{ width: 92, height: 92, touchAction: 'none' }}
        className="absolute bottom-[108px] right-5 grid place-items-center rounded-full border-4 border-ink bg-bad/80 font-display text-sm text-white active:brightness-125"
        onContextMenu={e => e.preventDefault()}
        {...look(() => (game.input.fire = true), () => (game.input.fire = false))}
      >
        <span className="outline-sm">ОГОНЬ</span>
      </button>
      <Btn label="Рывок" cls="bottom-5 right-5" size={74} onDown={() => game.dash()}>РЫВОК</Btn>
      <Btn label="Прыжок" cls="bottom-5 right-[108px]" size={74} onDown={() => game.jump()}>ПРЫЖОК</Btn>
      <Btn label="Подкат" cls="bottom-[108px] right-[126px]" size={62} onDown={() => { game.input.slide = true; game.requestSlide() }} onUp={() => (game.input.slide = false)}>ПОДКАТ</Btn>
      <Btn label="Прицел" cls="bottom-[214px] right-5" size={56} active={aim} onDown={() => { game.input.ads = !aim; setAim(!aim) }}>ПРИЦЕЛ</Btn>
      <Btn label="Перезарядка" cls="bottom-[214px] right-[88px]" size={56} onDown={() => game.reload()}>ПЕРЕЗ.</Btn>
    </div>
  )
}
