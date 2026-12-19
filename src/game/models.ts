import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const rubber = 0x111932
const steel = 0x374467
const ceramic = 0xfff2db
const undersuit = 0x9d1035

function joint(parent: THREE.Object3D, x: number, y: number, z: number) {
  const pivot = new THREE.Group()
  pivot.position.set(x, y, z)
  parent.add(pivot)
  return pivot
}

export class Models {
  private shell = new RoundedBoxGeometry(1, 1, 1, 1, 0.14)
  private pipe = new THREE.CylinderGeometry(0.5, 0.5, 1, 20).rotateX(Math.PI / 2)
  private finishes = new Map<number, THREE.MeshStandardMaterial>()

  private piece(parent: THREE.Object3D, color: number, w: number, h: number, d: number,
                x: number, y: number, z: number, round = false) {
    let finish = this.finishes.get(color)
    if (!finish) {
      finish = new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: color === steel ? 0.55 : 0.08 })
      this.finishes.set(color, finish)
    }
    const mesh = new THREE.Mesh(round ? this.pipe : this.shell, finish)
    mesh.scale.set(w, h, d)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }

  weapon(index: number, trim: number) {
    const gun = new THREE.Group()
    const length = [0.77, 0.69, 0.97][index]
    const bore = [0.043, 0.072, 0.038][index]
    gun.userData.muzzle = -length
    this.piece(gun, rubber, 0.095, 0.11, 0.41, 0, 0, -0.105)
    this.piece(gun, trim, 0.102, 0.074, 0.32, 0, 0.016, -0.094)
    this.piece(gun, rubber, 0.079, 0.092, 0.23, 0, -0.014, 0.16)
    this.piece(gun, steel, bore, bore, length - 0.22, 0, 0.01, -(length + 0.22) / 2, true)
    this.piece(gun, rubber, bore * 1.4, bore * 1.4, 0.1, 0, 0.01, -length + 0.05, true)
    this.piece(gun, trim, 0.083, 0.079, 0.24, 0, 0, -0.4)
    for (let n = 0; n < 6; n++) {
      this.piece(gun, rubber, 0.086, 0.022, 0.018, 0, 0.012, -0.33 - n * 0.031)
      this.piece(gun, steel, 0.052, 0.014, 0.018, 0, 0.058, -0.12 - n * 0.029)
    }
    this.piece(gun, rubber, 0.057, 0.15, 0.07, 0, -0.1, 0.02).rotation.x = -0.23
    const magazine = joint(gun, 0, -0.04, -0.18)
    magazine.rotation.x = 0.16
    this.piece(magazine, steel, 0.062, 0.14, 0.084, 0, -0.064, 0)
    this.piece(magazine, rubber, 0.07, 0.025, 0.094, 0, -0.13, 0)
    if (index === 2) {
      for (const side of [-1, 1]) {
        this.piece(gun, steel, 0.032, 0.07, 0.39, side * 0.042, 0.01, -0.65)
        this.piece(gun, trim, 0.01, 0.022, 0.32, side * 0.059, 0.012, -0.65)
      }
      for (let i = 0; i < 4; i++) {
        this.piece(gun, trim, 0.088, 0.088, 0.019, 0, 0.01, -0.54 - i * 0.078, true)
      }
    } else {
      for (const side of [-1, 1]) this.piece(gun, rubber, 0.012, 0.048, 0.036, side * 0.028, 0.073, 0)
      this.piece(gun, rubber, 0.012, 0.055, 0.017, 0, 0.061, -0.48)
    }
    const hand = joint(gun, -0.026, -0.055, -0.38)
    this.piece(hand, ceramic, 0.119, 0.085, 0.036, 0, 0.001, 0.048)
    this.piece(hand, rubber, 0.115, 0.09, 0.14, 0, 0, 0)
    this.piece(hand, steel, 0.11, 0.11, 0.32, -0.08, -0.071, 0.14).rotation.set(0.42, -0.45, 0)
    for (let i = 0; i < 4; i++) this.piece(hand, rubber, 0.035, 0.067, 0.027, -0.027, 0.036, i * 0.03 - 0.05)
    const bolt = joint(gun, -0.053, 0.023, -0.103)
    this.piece(gun, rubber, 0.01, 0.033, 0.153, -0.051, 0.023, -0.092)
    this.piece(bolt, steel, 0.02, 0.024, 0.07, 0, 0, 0)
    this.piece(bolt, rubber, 0.037, 0.017, 0.019, -0.013, 0, 0.023)
    for (const z of [-0.228, 0.037]) {
      this.piece(gun, steel, 0.011, 0.011, 0.009, -0.053, 0.007, z, true).rotation.y = Math.PI / 2
    }
    const grip = joint(gun, 0.015, -0.096, 0.033)
    this.piece(grip, rubber, 0.105, 0.112, 0.102, 0, 0, 0)
    this.piece(grip, steel, 0.105, 0.105, 0.25, 0.058, -0.046, 0.122).rotation.set(0.39, 0.4, 0)
    this.piece(grip, ceramic, 0.098, 0.09, 0.024, 0.023, -0.013, 0.055)
    return { gun, hand, magazine, bolt }
  }

  soldier(trim: number, rival: boolean, sniper: boolean) {
    const root = new THREE.Group()
    const torso = joint(root, 0, 0.83, 0)
    this.piece(torso, undersuit, 0.46, 0.58, 0.31, 0, 0.22, 0)
    this.piece(torso, trim, 0.53, 0.35, 0.38, 0, 0.37, 0)
    this.piece(torso, rubber, 0.29, 0.16, 0.045, 0, 0.39, 0.19)
    this.piece(torso, ceramic, 0.15, 0.024, 0.018, 0, 0.39, 0.22)
    this.piece(torso, steel, 0.49, 0.1, 0.34, 0, 0.025, 0)
    this.piece(torso, rubber, .225, .18, .21, 0, .59, 0)
    this.piece(torso, steel, .31, .06, .27, 0, .55, 0)
    const head = joint(torso, 0, 0.64, 0)
    this.piece(head, trim, 0.39, 0.37, 0.38, 0, 0.17, 0)
    this.piece(head, 0x090b0d, 0.405, 0.145, 0.29, 0, 0.17, 0.075)
    this.piece(head, ceramic, 0.24, 0.013, 0.012, 0, 0.19, 0.222)
    this.piece(head, rubber, 0.25, 0.15, 0.22, 0, 0.03, 0.085)
    this.piece(head, trim, 0.42, 0.045, 0.27, 0, 0.266, 0.094).rotation.x = 0.1
    for (const side of [-1, 1]) {
      this.piece(head, undersuit, 0.065, 0.177, 0.144, side * 0.197, 0.135, -0.032)
      this.piece(torso, rubber, 0.108, 0.136, 0.087, side * 0.161, 0.09, 0.184)
      if (rival) {
        const jet = joint(torso, side * 0.29, 0.4, -0.21)
        jet.rotation.z = -side * 0.37
        this.piece(jet, rubber, 0.14, 0.54, 0.17, 0, 0, 0)
        this.piece(jet, trim, 0.11, 0.31, 0.18, 0, 0.15, 0)
        this.piece(jet, ceramic, 0.095, 0.07, 0.13, 0, -0.27, 0)
        this.piece(head, trim, 0.045, 0.26, 0.07, side * 0.187, 0.29, -0.08).rotation.x = -0.5
      }
    }
    if (sniper) {
      this.piece(head, steel, 0.104, 0.104, 0.108, 0.1, 0.174, 0.234, true)
      this.piece(head, ceramic, 0.076, 0.076, 0.01, 0.1, 0.174, 0.29, true)
    }
    const legs = [-1, 1].map(side => {
      const hip = joint(root, side * 0.134, 0.85, 0)
      const knee = joint(hip, 0, -0.4, 0)
      this.piece(hip, undersuit, 0.215, 0.42, 0.235, 0, -0.18, 0)
      this.piece(knee, undersuit, 0.177, 0.37, 0.185, 0, -0.17, 0)
      this.piece(knee, trim, 0.195, 0.19, 0.13, 0, -0.06, 0.077)
      this.piece(knee, rubber, 0.205, 0.14, 0.31, 0, -0.375, 0.045)
      return { hip, knee }
    })
    const arms = joint(torso, 0, 0.44, 0)
    for (const side of [-1, 1]) {
      this.piece(arms, undersuit, 0.16, 0.33, 0.17, side * 0.31, -0.11, 0.08).rotation.x = -0.5
      this.piece(arms, trim, 0.21, 0.2, 0.26, side * 0.33, 0, 0.04)
      this.piece(arms, trim, 0.15, 0.15, 0.42, side * 0.205, -0.16, 0.31).rotation.set(-0.45, -side * 0.57, 0)
    }
    this.piece(arms, rubber, 0.15, 0.17, 0.49, 0, -0.035, 0.44)
    const barrel = this.piece(arms, steel, 0.075, 0.075, sniper ? 0.58 : 0.26, 0, -0.02, 0.755, true)
    const scatter = joint(arms, 0, 0, 0)
    scatter.visible = false
    if (rival) {
      for (const side of [-1, 1]) this.piece(scatter, trim, 0.09, 0.09, 0.2, side * 0.05, 0, 0.72, true)
    }
    const armor = this.finishes.get(trim)!
    armor.emissive.setHex(trim)
    armor.emissiveIntensity = 0.55
    armor.roughness = 0.32
    return { root, legs, torso, arms, head, barrel, scatter }
  }

  dispose() {
    this.shell.dispose()
    this.pipe.dispose()
    for (const finish of this.finishes.values()) finish.dispose()
  }
}
