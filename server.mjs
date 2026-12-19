import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { WebSocketServer, WebSocket } from 'ws'

const page = readFileSync(new URL('./dist/index.html', import.meta.url))
const server = createServer((req, res) => {
  if (req.url !== '/') {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(page)
})
const sockets = new WebSocketServer({ server, path: '/duel', maxPayload: 1024 })
const rooms = new Map()
function send(socket, data) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
}
function finish(room, loser) {
  if (rooms.get(room.code) !== room) return
  rooms.delete(room.code)
  for (const player of room.players) {
    send(player, { type: 'end', result: loser ? (player === loser ? 'Поражение' : 'Победа') : 'Соперник отключился' })
    player.close()
  }
}
sockets.on('connection', socket => {
  socket.alive = true
  socket.on('pong', () => { socket.alive = true })
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    if (socket.room) finish(socket.room)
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
        rooms.set(code, { code, players: [], start: 0 })
      }
      const room = rooms.get(code)
      if (!room || room.players.length === 2) {
        send(socket, { type: 'end', result: 'Комната занята или не найдена' })
        return socket.close()
      }
      socket.room = room
      socket.hp = 100
      socket.nextShot = 0
      room.players.push(socket)
      send(socket, { type: 'room', code })
      if (room.players.length === 2) {
        room.start = Date.now() + 3000
        room.players.forEach((p, index) => send(p, { type: 'start', index }))
      }
      return
    }
    const room = socket.room
    const peer = room.players.find(p => p !== socket)
    if (!peer || rooms.get(room.code) !== room) return
    if (msg.type === 'pose') {
      const { x, y, z, yaw, pitch, low } = msg
      if (![x,y,z,yaw,pitch].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 60) return
      send(peer, { type: 'pose', x, y, z, yaw, pitch, low: !!low })
    }
    const now = Date.now()
    if (msg.type !== 'shot' || now < room.start || now < socket.nextShot) return
    const { weapon, damage } = msg
    if (![0,1,2].includes(weapon) || !Number.isFinite(damage) || damage < 0) return
    socket.nextShot = now + [65, 720, 990][weapon]
    peer.hp = Math.max(0, peer.hp - Math.min([34,198,190][weapon], damage))
    send(peer, { type: 'incoming', hp: peer.hp })
    send(socket, { type: 'confirm', hp: peer.hp })
    if (!peer.hp) finish(room, peer)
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
