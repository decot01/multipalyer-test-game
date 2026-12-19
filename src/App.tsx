import { DUEL_HP, shotDamage } from './game/combat'
import { setVolume } from './game/audio'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BOT_TYPES, Game, WEAPONS, type GameEvent, type Hud } from './game/engine'
import TouchControls from './TouchControls'

const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
type Over = Extract<GameEvent, { type: 'over' }>
const readBest = () => { try { return Number(localStorage.getItem('br_best') || 0) } catch { return 0 } }

const KEYS: [string, string][] = [
  ['WASD', 'движение'], ['МЫШЬ', 'обзор'], ['ЛКМ', 'огонь'], ['ПКМ', 'прицел'],
  ['ПРОБЕЛ', 'прыжок · двойной · от стены'], ['SHIFT', 'рывок'], ['CTRL', 'слайд на бегу'],
  ['1 2 3 / Q', 'оружие'], ['R', 'перезарядка'], ['P', 'пауза'],
]
const TOUCH_KEYS: [string, string][] = [
  ['ЛЕВЫЙ ПАЛЕЦ', 'джойстик движения'], ['ПРАВЫЙ ПАЛЕЦ', 'обзор свайпом'], ['ОГОНЬ', 'держи и веди, чтобы целиться'],
  ['ПРЫЖОК', 'двойной и от стены'], ['РЫВОК', 'тратит выносливость'], ['ПОДКАТ', 'нажми на бегу'],
]

function Controls() {
  return (
    <dl className="grid grid-cols-[auto_1fr] text-left text-sm">
      {(isTouch ? TOUCH_KEYS : KEYS).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="rounded-md bg-ink px-2 py-0.5 text-center font-display text-xs tracking-wide text-proto">{k}</dt>
          <dd className="text-white/85">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function Sens({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 text-sm text-white/85">
      <span className="font-display text-xs tracking-wide">Чувствительность</span>
      <input type="range" min={0.3} max={2.5} step={0.1} value={value} onChange={e => onChange(Number(e.target.value))} className="h-6 min-w-0 flex-1" />
      <span className="w-8 text-right tabular-nums">{value.toFixed(1)}</span>
    </label>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="menu-grid absolute inset-0 z-30 grid place-items-center overflow-y-auto p-4">
      <div className="frame console-panel w-full max-w-lg">{children}</div>
    </div>
  )
}

function BigBtn({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="btn-chunk proto-bg w-full rounded-xl border-4 border-ink py-3.5 font-display text-2xl tracking-wider text-white">
      <span className="outline-sm">{children}</span>
    </button>
  )
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [rematch, setRematch] = useState(false)
  const [rounds, setRounds] = useState(5)
  const [health, setHealth] = useState(DUEL_HP)
  const [prefs, setPrefs] = useState(() => {
    const defaults = { fov: 84, volume: 30, dot: 5, sensitivity: 1 }
    try { return { ...defaults, ...JSON.parse(localStorage.getItem('br_settings') || '{}') } as typeof defaults }
    catch { return defaults }
  })
  const [lockFailed, setLockFailed] = useState(false)
  const [selected, setSelected] = useState(0)
  const enemy = BOT_TYPES[selected]
  const selectEnemy = (index: number) => {
    const next = (index + BOT_TYPES.length) % BOT_TYPES.length
    setSelected(next)
    if (gameRef.current) gameRef.current.previewIndex = next
  }
  const [section, setSection] = useState('Играть')
  const [room, setRoom] = useState('')
  const [code, setCode] = useState('')
  const [invalidCode, setInvalidCode] = useState(false)
  const screenRef = useRef<'menu' | 'play' | 'over'>('menu')
  const [screen, setScreenState] = useState<'menu' | 'play' | 'over'>('menu')
  const [paused, setPaused] = useState(false)
  const [hud, setHud] = useState<Hud | null>(null)
  const [feed, setFeed] = useState<{ id: number; text: string; tag: string }[]>([])
  const [banner, setBanner] = useState<{ id: number; text: string; sub: string } | null>(null)
  const [hit, setHit] = useState<{ id: number; head: boolean; kill: boolean; pts: number } | null>(null)
  const [hurtId, setHurtId] = useState(0)
  const [result, setResult] = useState<Over | null>(null)
  const [best, setBest] = useState(readBest)
  const [ready, setReady] = useState(false)

  const setScreen = (s: 'menu' | 'play' | 'over') => { screenRef.current = s; setScreenState(s) }
  const pause = useCallback((v: boolean) => { gameRef.current?.setPaused(v); setPaused(v) }, [])

  const lock = useCallback(async () => {
    const c = canvasRef.current
    if (!c) return
    if (isTouch || document.pointerLockElement === c) {
      pause(false)
      return
    }
    pause(true)
    setLockFailed(false)
    try {
      try {
        await c.requestPointerLock({ unadjustedMovement: true })
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
        if (document.hasFocus() && screenRef.current === 'play') await c.requestPointerLock()
      }
    } catch { setLockFailed(true) }
  }, [pause])

  useEffect(() => {
    const canvas = canvasRef.current!
    const g = new Game(canvas)
    gameRef.current = g
    g.onRematch = available => {
      setRematch(available)
      if (available) pause(true)
    }
    g.onRoom = text => {
      setRoom(text)
      if (g.state === 'menu') {
        setSection('Играть')
        setScreen('menu')
        pause(false)
        document.exitPointerLock?.()
      }
    }
    setReady(true)
    let n = 0
    g.onHud = setHud
    g.onEvent = e => {
      if (e.type === 'feed') {
        const id = ++n
        setFeed(f => [...f.slice(-3), { id, text: e.text, tag: e.tag }])
        setTimeout(() => setFeed(f => f.filter(x => x.id !== id)), 4200)
      } else if (e.type === 'banner') setBanner({ id: ++n, text: e.text, sub: e.sub })
      else if (e.type === 'hit') setHit({ id: ++n, head: e.head, kill: e.kill, pts: e.pts })
      else if (e.type === 'hurt') setHurtId(++n)
      else {
        setResult(e); setBest(e.best)
        screenRef.current = 'over'; setScreenState('over')
        document.exitPointerLock?.()
      }
    }
    const suspend = () => {
      if (screenRef.current === 'play') pause(true)
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    }
    const onLock = () => {
      if (document.pointerLockElement !== canvas) {
        if (screenRef.current === 'play' && !isTouch) pause(true)
      } else if (screenRef.current === 'play' && !document.hidden && document.hasFocus()) {
        setLockFailed(false)
        pause(false)
      } else {
        document.exitPointerLock()
      }
    }
    const onLockErr = () => {
      if (screenRef.current === 'play' && document.pointerLockElement !== canvas) setLockFailed(true)
    }
    const onLeave = (e: BeforeUnloadEvent) => {
      if (screenRef.current !== 'play') return
      e.preventDefault()
      e.returnValue = true
    }
    const onKey = (e: KeyboardEvent) => {
      if (screenRef.current !== 'play') return
      if ((e.ctrlKey || e.metaKey) && ['KeyD', 'KeyW', 'KeyR', 'KeyL', 'KeyT', 'KeyN', 'KeyP', 'Tab', 'Equal', 'Minus', 'Digit0'].includes(e.code)) {
        e.preventDefault()
        return
      }
      if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      if (g.paused && g.awaitingRematch) return
      if (g.paused) void lock()
      else suspend()
    }
    const onHide = () => { if (document.hidden) suspend() }
    window.addEventListener('blur', suspend)
    window.addEventListener('beforeunload', onLeave)
    document.addEventListener('pointerlockchange', onLock)
    document.addEventListener('pointerlockerror', onLockErr)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerlockchange', onLock)
      document.removeEventListener('pointerlockerror', onLockErr)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('beforeunload', onLeave)
      window.removeEventListener('blur', suspend)
      g.disconnect()
      g.dispose()
      gameRef.current = null
    }
  }, [pause, lock])

  useEffect(() => {
    const game = gameRef.current
    if (game) {
      game.sens = prefs.sensitivity
      game.baseFov = prefs.fov
    }
    setVolume(prefs.volume)
    try { localStorage.setItem('br_settings', JSON.stringify(prefs)) } catch { /* private browsing */ }
  }, [prefs])

  const play = (roomCode?: string) => {
    const g = gameRef.current
    if (!g) return
    setFeed([]); setResult(null); setHit(null); setBanner(null)
    g.roomRounds = rounds
    g.roomHP = health
    setRoom('')
    g.start(roomCode)
    setScreen('play')
    void lock()
  }
  const resume = () => { void lock() }

  const h = hud
  const playing = screen === 'play' && h
  const settings = (
    <div className="settings">
      <Sens value={prefs.sensitivity} onChange={sensitivity => setPrefs({ ...prefs, sensitivity })} />
      {([['fov', 'Угол обзора', 65, 105], ['volume', 'Громкость', 0, 100], ['dot', 'Размер точки', 2, 10]] as const).map(([key, label, min, max]) => (
        <label key={key} className="flex items-center gap-3 text-sm">
          {label}
          <input className="min-w-0 flex-1" type="range" min={min} max={max} value={prefs[key]} onChange={e => setPrefs({ ...prefs, [key]: Number(e.target.value) })} />
          <span className="w-10 text-right tabular-nums">{prefs[key]}{key === 'volume' ? '%' : key === 'dot' ? 'px' : '°'}</span>
        </label>
      ))}
    </div>
  )
  const game = gameRef.current

  return (
    <div className="relative h-full w-full overflow-hidden bg-sky font-body">
      <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${screen === 'play' && !paused ? 'cursor-none' : ''}`} style={{ touchAction: 'none' }} />

      {playing && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <div style={{ width: prefs.dot, height: prefs.dot }} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-[1.5px] ring-black/85" />
          <div className="absolute left-1/2 top-[calc(50%+24px)] flex -translate-x-1/2 flex-col items-center gap-1">
            <div className="flex w-20" aria-label="Выносливость">
              {[0, 1, 2].map(i => (
                <div key={i} className="h-1.5 flex-1 overflow-hidden border border-black/80 bg-black/50">
                  <div className={h.stamina >= i + 1 ? 'h-full bg-stam' : 'h-full bg-white/70'} style={{ width: Math.max(0, Math.min(1, h.stamina - i)) * 100 + '%' }} />
                </div>
              ))}
            </div>
            <div className="outline-sm font-display text-base font-bold leading-tight tabular-nums">
              <span className={h.ammo <= h.mag * 0.2 ? 'text-bad' : 'text-white'}>{h.ammo}</span>
              <span className="text-xs text-white/85"> / {h.mag}</span>
            </div>
            {h.weapon === 2 && <span className="outline-sm whitespace-nowrap text-xs font-bold">{shotDamage(2, h.speed)} УРОНА</span>}
            {h.aim && <span className="outline-sm text-xs font-bold">{h.aim}</span>}
            {h.reloading && <span className="outline-sm text-xs font-bold text-stam">ПЕРЕЗАРЯДКА</span>}
          </div>
          {hit && (
            <div key={hit.id} className="absolute left-1/2 top-1/2">
              <div className="hit-marker absolute left-0 top-0 h-7 w-7">
                {[0, 90].map(r => (
                  <div key={r} className={`absolute left-1/2 top-0 h-full w-[3px] ${hit.kill ? 'bg-bad' : hit.head ? 'bg-stam' : 'bg-white'}`} style={{ transform: `translateX(-50%) rotate(${r}deg)`, clipPath: 'polygon(0 0,100% 0,100% 32%,0 32%,0 68%,100% 68%,100% 100%,0 100%)' }} />
                ))}
              </div>
              {hit.kill && <div className="pop-fx outline-sm absolute left-6 top-3 whitespace-nowrap font-display text-2xl text-stam">+{hit.pts}</div>}
            </div>
          )}
          {/* урон */}
          {hurtId > 0 && <div key={hurtId} className="hurt-fx absolute inset-0" style={{ boxShadow: 'inset 0 0 140px 50px rgba(0,0,0,.75)' }} />}
          {h.hp < (game?.maxHP ?? 100) * 0.3 && <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 120px 30px rgba(0,0,0,.45)' }} />}

          {/* счёт и уровень */}
          <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center sm:top-4">
            {game?.duel ? <div className="frame px-4 py-2 text-center font-bold">{room}</div> :
            <div className="frame match-stats flex items-stretch">
              <div className="bg-proto px-3 py-1 text-center">
                <div className="text-[10px] font-bold leading-none text-ink/80">УРОВЕНЬ</div>
                <div className="font-display text-xl leading-tight text-ink">{h.level}</div>
              </div>
              <div className="min-w-24 bg-slate px-4 py-1 text-center">
                <div className="text-[10px] font-bold leading-none text-white/60">СЧЁТ</div>
                <div className="font-display text-xl leading-tight tabular-nums">{h.score}</div>
              </div>
              <div className="bg-bad px-3 py-1 text-center">
                <div className="text-[10px] font-bold leading-none text-ink/80">ВРАГИ</div>
                <div className="font-display text-xl leading-tight text-ink">{h.left}</div>
              </div>
            </div>}
            {h.combo > 1 && <div className="outline-sm mt-1.5 font-display text-lg text-stam">КОМБО x{h.combo}</div>}
          </div>

          {/* баннер уровня */}
          {banner && (
            <div key={banner.id} className="absolute inset-x-0 top-[22%] flex justify-center">
              <div className="banner-fx text-center">
                <div className="outline-txt font-display text-4xl text-white sm:text-6xl">{banner.text}</div>
                <div className="outline-sm mt-1 font-display text-base text-proto sm:text-xl">{banner.sub}</div>
              </div>
            </div>
          )}

          {/* лента убийств */}
          <div className={`absolute right-2 flex flex-col items-end sm:right-4 ${isTouch ? 'top-16' : 'top-4'}`}>
            {feed.map(f => (
              <div key={f.id} className="feed-fx frame flex items-center gap-2 px-2.5 py-1 text-xs font-bold sm:text-sm">
                <span className="text-proto">ТЫ</span>
                <span className="text-white/50">▸</span>
                <span className="text-bad">{f.text}</span>
                {f.tag && <span className="bg-stam px-1.5 text-[10px] text-ink">{f.tag}</span>}
              </div>
            ))}
          </div>

          {/* здоровье и выносливость */}
          <div className={`absolute ${isTouch ? 'left-2 top-16 w-40 landscape:top-2' : 'bottom-6 left-6 w-64'}`}>
            <div className="frame px-3 py-2">
              <div className="mb-1 flex items-end justify-between">
                <span className={`outline-sm font-display leading-none ${isTouch ? 'text-2xl' : 'text-3xl'}`}>{h.hp}</span>
                <span className="outline-sm font-display text-[11px] tabular-nums text-white/90">{h.speed.toFixed(0)} м/с{h.sliding ? ' · ПОДКАТ' : ''}</span>
              </div>
              <div className="health-track h-2 overflow-hidden bg-white/15">
                <div className="h-full bg-good transition-[width] duration-150" style={{ width: (100 * h.hp / (game?.maxHP ?? 100)) + '%' }} />
              </div>
            </div>

            {isTouch && <WeaponBar h={h} onPick={i => game?.setWeapon(i)} />}
          </div>

          {!isTouch && (
            <div className="absolute bottom-6 right-6">
              <WeaponBar h={h} onPick={i => game?.setWeapon(i)} />
            </div>
          )}
        </div>
      )}

      {screen === 'play' && !paused && isTouch && game && <TouchControls game={game} />}
      {screen === 'play' && !paused && isTouch && (
        <button type="button" aria-label="Пауза" onClick={() => pause(true)} className="absolute right-2 top-2 z-30 grid h-11 w-11 place-items-center rounded-lg border-[3px] border-ink bg-slate/90 font-display text-sm">II</button>
      )}

      {screen === 'menu' && (
        <main className="lobby" data-home={section === 'Играть'}>
          <header className="masthead">
            <h1>BLOCK <span>RIVALS</span></h1>
            <span>Рекорд <b>{best.toLocaleString('ru-RU')}</b></span>
          </header>
          <div className="workspace">
            <div className="showcase-controls">
              <button aria-label="Предыдущий враг" onClick={() => selectEnemy(selected - 1)}>←</button>
              <button className="enemy-name" onClick={() => setSection('Враги')}><span key={selected}>{enemy.tag}</span></button>
              <button aria-label="Следующий враг" onClick={() => selectEnemy(selected + 1)}>→</button>
            </div>
              <section className="lobby-content">
                {section !== 'Играть' && <div className="subhead">
                  <button onClick={() => setSection('Играть')}>← Назад</button>
                  <h2>{section}</h2>
                </div>}
                {room && <p role="status">{room}</p>}
                <div className="screen-body" key={section}>
                {section === 'Играть' && <nav aria-label="Главное меню">
                  <button className="mode solo" disabled={!ready} onClick={() => play()}>
                    <svg aria-hidden="true" viewBox="0 0 40 40"><path d="M6 20h28M20 6v28"/><circle cx="20" cy="20" r="13"/></svg>
                    <span>{ready ? 'Выживание' : 'Загрузка…'}<small>Один против волн ботов</small></span>
                  </button>
                  <button className="mode" onClick={() => setSection('Дуэль 1 на 1')}>
                    <svg aria-hidden="true" viewBox="0 0 40 40"><path d="M4 10l10 10L4 30m32-20L26 20l10 10M24 5l-8 30"/></svg>
                    <span>Дуэль 1 на 1<small>Создать комнату или войти по коду</small></span>
                  </button>
                  <div className="utilities">
                    {['Враги', 'Настройки', 'Управление'].map(name => (
                      <button key={name} onClick={() => setSection(name)}>{name}</button>
                    ))}
                  </div>
                </nav>}
                {section === 'Дуэль 1 на 1' && <>
                  <div className="duel-options">
                    <div className="room-fields">
                      <label>Раундов<select value={rounds} onChange={e => setRounds(Number(e.target.value))}>
                        {Array.from({ length: 15 }, (_, i) => <option key={i}>{i + 1}</option>)}
                      </select></label>
                      <label>Здоровье<select value={health} onChange={e => setHealth(Number(e.target.value))}>
                        {[50, 100, 150, 200].map(n => <option key={n} value={n}>{n} HP</option>)}
                      </select></label>
                    </div>
                    <button className="primary" disabled={!ready} onClick={() => play('')}>Создать дуэль</button>
                  </div>
                  <form onSubmit={e => {
                    e.preventDefault()
                    if (code.length !== 6) {
                      setInvalidCode(true)
                      e.currentTarget.querySelector('input')?.focus()
                    } else if (ready) play(code)
                  }}>
                    <label htmlFor="room-code">Код комнаты</label>
                    <div className="join-row">
                      <input id="room-code" placeholder="6 цифр" inputMode="numeric" value={code}
                        aria-invalid={invalidCode} aria-describedby={invalidCode ? 'code-error' : undefined}
                        onChange={e => {
                          setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          setInvalidCode(false)
                        }} />
                      <button disabled={!ready}>Войти</button>
                    </div>
                    {invalidCode && <p id="code-error" role="alert">Введи все 6 цифр кода комнаты.</p>}
                  </form>
                </>}
                {section === 'Враги' && <div className="enemy-guide">
                  <div className="enemy-picker">
                    {BOT_TYPES.map((type, i) => <button key={type.tag} aria-pressed={i === selected} onClick={() => selectEnemy(i)}>{type.tag}</button>)}
                  </div>
                  <h2>{enemy.tag}</h2>
                  <p>{[
                    'Держит среднюю дистанцию и стреляет на ходу. Меняй направление между выстрелами.',
                    'Быстро сокращает дистанцию. Уходи в сторону рывком и стреляй, пока он разворачивается.',
                    'Отходит при сближении. Перебегай между укрытиями сразу после его выстрела.',
                    'Уходит рывком с линии огня и делает двойной прыжок. Вблизи стреляет из дробовика, на расстоянии — очередями. Атакуй после рывка.'
                  ][selected]}</p>
                  <dl>
                    {[
                      ['Появляется с волны', enemy.wave],
                      ['Базовое здоровье', enemy.hp + ' HP'],
                      ['Урон за попадание', enemy.rival ? '9 / 22' : enemy.dmg],
                      ['Скорость', enemy.speed + ' м/с'],
                      ['Дистанция боя', enemy.range / 2 + '–' + enemy.range + ' м'],
                      ['Режим огня', enemy.rival ? 'Очередь / дробь' : 'Раз в ' + enemy.rate + ' с']
                    ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                  </dl>
                  <small>Базовые значения. С каждой волной растут здоровье, урон, скорость и точность.</small>
                </div>}
                {section === 'Настройки' && settings}
                {section === 'Управление' && <Controls />}
                </div>
              </section>
            </div>
        </main>
      )}

      {screen === 'play' && paused && (
        <Panel>
          <h2 className="outline-txt text-center text-3xl">{game?.duel ? room || 'Дуэль продолжается' : 'ПАУЗА'}</h2>
          {lockFailed && <p role="status" className="mb-3 text-center text-sm">Браузер не захватил курсор. Нажмите «Продолжить», чтобы попробовать снова.</p>}
          {rematch ? <BigBtn onClick={() => { game?.rematch(); resume() }}>РЕВАНШ</BigBtn> : <BigBtn onClick={resume}>ПРОДОЛЖИТЬ</BigBtn>}
          {settings}
          <Controls />
          <button type="button" onClick={() => { game?.disconnect(); setRoom(''); pause(false); if (gameRef.current) gameRef.current.state = 'menu'; setScreen('menu') }} className="mt-4 w-full rounded-lg border-2 border-white/20 py-2.5 text-sm font-bold text-white/80 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">В меню</button>
        </Panel>
      )}

      {screen === 'over' && result && (
        <Panel>
          <h2 className="skew-panel outline-txt text-center font-display text-5xl text-bad">ВЫБИТ</h2>
          <div className="results grid grid-cols-3 text-center">
            {[['СЧЁТ', result.score], ['УРОВЕНЬ', result.level], ['УБИЙСТВ', result.kills]].map(([k, v]) => (
              <div key={k} className="frame py-2.5">
                <div className="text-[10px] font-bold text-white/60">{k}</div>
                <div className="font-display text-2xl tabular-nums">{v}</div>
              </div>
            ))}
          </div>
          <p className="mb-4 text-center font-display text-sm text-proto">
            {result.score > 0 && result.score >= result.best ? 'НОВЫЙ РЕКОРД!' : `РЕКОРД ${result.best}`}
          </p>
          <BigBtn onClick={() => play()}>ЕЩЁ РАЗ</BigBtn>
          <button type="button" onClick={() => { if (gameRef.current) gameRef.current.state = 'menu'; setScreen('menu') }} className="mt-3 w-full rounded-lg border-2 border-white/20 py-2.5 text-sm font-bold text-white/80 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">В меню</button>
        </Panel>
      )}
    </div>
  )
}

function WeaponBar({ h, onPick }: { h: Hud; onPick: (i: number) => void }) {
  return (
    <div className={isTouch ? 'mt-2 flex w-max items-center gap-2' : 'flex flex-col items-end'}>
      <div className="pointer-events-auto flex">
        {WEAPONS.map((w, i) => (
          <button
            key={w.name}
            type="button"
            tabIndex={-1}
            aria-label={w.name}
            onPointerDown={e => { e.preventDefault(); onPick(i) }}
            aria-pressed={h.weapon === i}
            className={`frame arsenal-slot flex flex-col items-center justify-center px-2 font-display leading-none ${isTouch ? 'h-11 min-w-11' : 'h-14 min-w-24'}`}
          >
            <span className="text-sm">{i + 1}</span>
            {!isTouch && <span className="mt-0.5 text-[10px] tracking-wide">{w.name}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
