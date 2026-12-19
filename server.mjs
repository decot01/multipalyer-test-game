import { arenaLayout, rayBox, shotDamage, WEAPONS } from './src/game/combat.ts'
﻿import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomInt, createHash, timingSafeEqual } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { WebSocketServer, WebSocket } from 'ws'

const page = readFileSync(new URL('./dist/index.html', import.meta.url))
const server = createServer((req, res) => {
  if (req.url === '/owner/aim' && req.method === 'POST') {
    const expected = Buffer.from('10514124aac4e917e061d1e9bd024f855ac8ac79f1cdceb4ea0944a916b0f046', 'hex')
    const actual = createHash('sha256').update(req.headers.authorization ?? '').digest()
    res.writeHead(timingSafeEqual(expected, actual) ? 204 : 403, { 'Cache-Control': 'no-store' }).end()
    return
  }
  if (req.url !== '/') {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(page)
})
const sockets = new WebSocketServer({ server, path: '/duel', maxPayload: 4096 })
const rooms = new Map()
function send(socket, data) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
}
const walls = []
arenaLayout((x, y, z, w, h, d) => {
  walls.push({ x0: x-w/2, x1: x+w/2, y0: y, y1: y+h, z0: z-d/2, z1: z+d/2 })
})

function startRound(room) {
  room.round++
  room.epoch++
  room.start = Date.now() + 3000
  room.players.forEach((p, index) => {
    const side = (index + room.round - 1) % 2
    p.hp = room.hp
    p.nextShot = 0
    p.ready = false
    p.history = [{ x: 0, y: 0, z: side ? -16 : 16, low: false, time: Date.now() }]
    send(p, { type: 'start', index: side, epoch: room.epoch, hp: p.hp, round: room.round,
      rounds: room.rounds, score: p.score, other: room.players[1-index].score })
  })
}

function waiting(room, player) {
  room.start = 0
  room.round = 0
  player.score = 0
  player.ready = false
  send(player, { type: 'room', code: room.code, rounds: room.rounds, hp: room.hp })
}

function point(p) {
  return p && [p.x,p.y,p.z].every(Number.isFinite)
}

function distance(a,b) {
  return Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)
}

function resolveShot(socket, peer, msg, now) {
  const { weapon, origin, target, rays } = msg
  if (![0,1,2].includes(weapon) || !point(origin) || !point(target)) return
  const w = WEAPONS[weapon]
  if (!Array.isArray(rays) || rays.length !== w.pellets || now + 35 < socket.nextShot) return
  if (distance(origin, socket.history.at(-1)) > 3) return
  // Match the interpolated opponent to a recent pose, including stationary players.
  const recent = peer.history.filter((p,i,list) => i === list.length-1 || list[i+1].time >= now-350)
  const pose = recent.reduce((a,b) => distance(a,target) < distance(b,target) ? a : b)
  const center = distance(pose,target) < 0.45 ? target : pose
  const scale = pose.low ? 1.08 / 1.86 : 1
  const box = (r, bottom, top) => ({
    x0: center.x-r, x1: center.x+r, z0: center.z-r, z1: center.z+r,
    y0: center.y+bottom*scale, y1: center.y+top*scale
  })
  const baseDamage = shotDamage(weapon, msg.speed)
  let damage = 0
  let head = false
  for (const dir of rays) {
    if (!point(dir) || Math.abs(Math.hypot(dir.x,dir.y,dir.z)-1) > 0.001) return
    const skull = rayBox(origin, dir, box(0.28,1.4,1.88))
    const torso = rayBox(origin, dir, box(0.47,0,1.4))
    const t = Math.min(skull, torso)
    if (!Number.isFinite(t) || walls.some(wall => rayBox(origin,dir,wall) <= t)) continue
    const falloff = weapon === 1 ? Math.max(0.25, Math.min(1,1.25-t/22)) : 1
    damage += baseDamage * falloff * (skull <= torso ? 2 : 1)
    if (skull <= torso) head = true
  }
  socket.nextShot = Math.max(socket.nextShot, now) + w.rate*1000
  peer.hp = Math.max(0,peer.hp-damage)
  send(peer, { type: 'incoming', hp: peer.hp })
  send(socket, { type: 'confirm', hp: peer.hp, head })
  if (peer.hp > 0) return
  socket.score++
  if (socket.room.round < socket.room.rounds) return startRound(socket.room)
  socket.room.start = 0
  for (const p of socket.room.players) {
    const other = p === peer ? socket : peer
    const result = p.score === other.score ? 'Ничья' : p.score > other.score ? 'Победа' : 'Поражение'
    send(p, { type: 'result', result, score: p.score, other: other.score })
  }
}
sockets.on('connection', socket => {
  socket.alive = true
  socket.on('pong', () => { socket.alive = true })
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    const room = socket.room
    if (!room) return
    room.players = room.players.filter(p => p !== socket)
    if (room.players.length) waiting(room, room.players[0])
    else {
      room.start = 0
      room.round = 0
      room.expiry = setTimeout(() => {
        if (!room.players.length) rooms.delete(room.code)
      }, 30000)
    }
  })
  socket.on('message', raw => {
    let msg
    try { msg = JSON.parse(raw.toString()) } catch { return socket.close() }
    if (!msg || typeof msg !== 'object') return
    if (!socket.room) {
      if (msg.type !== 'join' || typeof msg.code !== 'string') return socket.close()
      let code = msg.code
      if (!code) {
        do { code = String(randomInt(100000, 1000000)) } while (rooms.has(code))
        const rounds = Number.isInteger(msg.rounds) && msg.rounds >= 1 && msg.rounds <= 15 ? msg.rounds : 5
        const hp = [50,100,150,200].includes(msg.hp) ? msg.hp : 100
        rooms.set(code, { code, players: [], start: 0, round: 0, epoch: 0, rounds, hp })
      }
      const room = rooms.get(code)
      if (!room || room.players.length === 2) {
        send(socket, { type: 'end', result: 'Комната занята или не найдена' })
        return socket.close()
      }
      clearTimeout(room.expiry)
      socket.room = room
      room.players.push(socket)
      waiting(room, socket)
      if (room.players.length === 2) startRound(room)
      return
    }
    const room = socket.room
    const peer = room.players.find(p => p !== socket)
    if (!peer || msg.epoch !== room.epoch) return
    if (!room.start && msg.type === 'ready') {
      socket.ready = true
      if (peer.ready) {
        room.round = 0
        socket.score = peer.score = 0
        startRound(room)
      }
      return
    }
    const now = Date.now()
    if (!room.start || now < room.start) return
    if (msg.type === 'pose') {
      const { x, y, z, yaw, pitch, low } = msg
      if (![x,y,z,yaw,pitch].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 60) return
      socket.history.push({ x,y,z,low: !!low,time: now })
      if (socket.history.length > 32) socket.history.shift()
      send(peer, { type: 'pose', x, y, z, yaw, pitch, low: !!low })
    }
    if (msg.type === 'shot') resolveShot(socket,peer,msg,now)
  })
})
setInterval(() => {
  for (const socket of sockets.clients) {
    if (!socket.alive) socket.terminate()
    else {
      socket.alive = false
      socket.ping()
    }
  }
}, 15000).unref()
const port = Number(process.env.PORT || 3000)
server.listen(port, '0.0.0.0', () => {
  for (const net of Object.values(networkInterfaces()).flat()) {
    if (net.family === 'IPv4') console.log('http://' + net.address + ':' + port + '/')
  }
})
