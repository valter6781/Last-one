import * as T from "three";

// Visual effects for the fighters' signature moves: every move looks like what it is called
// (lightning for «Разряд», a water ring for «Волна», fire for «Огонь», a real shield for «Щит-таран»...).

type Particle = { s: T.Sprite; v: T.Vector3; life: number; max: number; grow: number; spin: number; drag: number; gravity: number };
type Bolt = { line: T.Line; life: number; max: number; from: T.Vector3; to: T.Vector3 };
type Ring = { m: T.Mesh; life: number; max: number; from: number; to: number; cone: boolean };
type Ball = { m: T.Mesh; v: T.Vector3; life: number };

function canvasTex(draw: (c: CanvasRenderingContext2D) => void, size = 64) {
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  draw(cv.getContext("2d")!);
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
}
const glow = (inner: string, outer: string) => canvasTex(c => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, inner); g.addColorStop(.45, outer); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});
const emoji = (e: string) => canvasTex(c => { c.font = "52px serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(e, 32, 36); });

export class MoveFx {
  private parts: Particle[] = [];
  private bolts: Bolt[] = [];
  private rings: Ring[] = [];
  private balls: Ball[] = [];
  private guards = new Map<number, T.Group>();
  private hastes = new Map<number, number>();
  private tex = {
    fire: glow("rgba(255,255,200,1)", "rgba(255,110,20,.9)"),
    smoke: glow("rgba(200,160,255,.9)", "rgba(110,50,200,.5)"),
    spark: glow("rgba(255,255,255,1)", "rgba(120,220,255,.9)"),
    leaf: glow("rgba(220,255,200,1)", "rgba(80,220,110,.8)"),
    dust: glow("rgba(240,220,180,.9)", "rgba(160,120,70,.5)"),
    sound: glow("rgba(255,255,255,.9)", "rgba(255,240,160,.5)"),
    peel: emoji("🍌"), web: emoji("🕸️"), star: emoji("⭐"), note: emoji("💢"), claw: emoji("💥"),
  };
  private ringGeo = new T.RingGeometry(.86, 1, 48);
  private coneGeo = (half: number) => { const g = new T.RingGeometry(.2, 1, 24, 1, Math.PI / 2 - half, half * 2); g.rotateX(-Math.PI / 2); return g; };
  constructor(private scene: T.Scene) { this.ringGeo.rotateX(-Math.PI / 2); }

  // One shared material per look (no new material per particle: that stuttered phones in big rooms).
  private mats = new Map<string, T.SpriteMaterial>();
  private sprite(tex: T.Texture, color = 0xffffff, additive = true) {
    const key = tex.uuid + color + additive;
    let m = this.mats.get(key);
    if (!m) { m = new T.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending }); this.mats.set(key, m); }
    const s = new T.Sprite(m); this.scene.add(s); return s;
  }
  /** Fewer particles when many fighters are around, the graphics are low, or the effect is far away. */
  budget = 1;
  camera?: T.Camera;
  private burst(tex: T.Texture, at: T.Vector3, n: number, o: { speed: number; up?: number; dir?: number; spread?: number; size: number; life: number; color?: number; grow?: number; gravity?: number; additive?: boolean; drag?: number }) {
    n = Math.max(1, Math.round(n * this.budget));
    if (this.parts.length > 140) return;
    for (let i = 0; i < n; i++) {
      const a = o.dir === undefined ? Math.random() * Math.PI * 2 : o.dir + (Math.random() - .5) * (o.spread ?? .8);
      const sp = o.speed * (.6 + Math.random() * .6);
      const s = this.sprite(tex, o.color ?? 0xffffff, o.additive ?? true);
      s.position.copy(at); s.scale.setScalar(o.size * (.7 + Math.random() * .6));
      // forward is +Z rotated by the fighter's angle
      const v = new T.Vector3(Math.sin(a) * sp, (o.up ?? 0) * (.5 + Math.random()), Math.cos(a) * sp);
      this.parts.push({ s, v, life: o.life * (.7 + Math.random() * .5), max: o.life, grow: o.grow ?? 1.5, spin: (Math.random() - .5) * 4, drag: o.drag ?? .9, gravity: o.gravity ?? 0 });
    }
  }
  private ring(at: T.Vector3, color: number, from: number, to: number, life: number, cone?: { angle: number; half: number }) {
    const m = new T.Mesh(cone ? this.coneGeo(cone.half) : this.ringGeo, new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    m.position.copy(at); if (cone) m.rotation.y = cone.angle; m.scale.setScalar(from);
    this.scene.add(m); this.rings.push({ m, life, max: life, from, to, cone: !!cone });
  }
  private bolt(from: T.Vector3, to: T.Vector3, life = .28) {
    const line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xbff4ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    this.scene.add(line); this.bolts.push({ line, life, max: life, from: from.clone(), to: to.clone() }); this.jag(this.bolts[this.bolts.length - 1]);
  }
  private jag(b: Bolt) {
    const n = 9; const g = b.line.geometry;
    let attr = g.getAttribute("position") as T.BufferAttribute | undefined;
    if (!attr) { attr = new T.BufferAttribute(new Float32Array((n + 1) * 3), 3); g.setAttribute("position", attr); }
    for (let i = 0; i <= n; i++) {
      const t = i / n, j = i > 0 && i < n;
      attr.setXYZ(i, b.from.x + (b.to.x - b.from.x) * t + (j ? (Math.random() - .5) * 26 : 0), b.from.y + (b.to.y - b.from.y) * t + (j ? (Math.random() - .5) * 18 : 0), b.from.z + (b.to.z - b.from.z) * t + (j ? (Math.random() - .5) * 26 : 0));
    }
    attr.needsUpdate = true;
  }

  /** A fighter just used their move. */
  spawn(move: number, x: number, y: number, z: number, angle: number, reach: number) {
    // Far away: skip it (nobody sees the details, and it costs frames).
    if (this.camera && this.camera.position.distanceTo(new T.Vector3(x, y, z)) > 1400) return;
    const at = new T.Vector3(x, y + 30, z), floor = new T.Vector3(x, y + 4, z);
    const fwd = (d: number) => new T.Vector3(x + Math.sin(angle) * d, y + 30, z + Math.cos(angle) * d);
    switch (move) {
      case 11: // Огонь: a jet of flames forward
        this.burst(this.tex.fire, fwd(20), 34, { speed: reach * 2.4, dir: angle, spread: .7, size: 34, life: .55, up: 10, grow: 2.2 });
        this.burst(this.tex.smoke, fwd(40), 10, { speed: reach * 1.6, dir: angle, spread: .6, size: 40, life: .8, up: 30, color: 0x553322, additive: false });
        break;
      case 12: // Разряд: lightning bolts all around
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.random() * .3; this.bolt(at, new T.Vector3(x + Math.sin(a) * reach, y + 10, z + Math.cos(a) * reach)); }
        this.burst(this.tex.spark, at, 18, { speed: reach * 2, size: 18, life: .35 });
        this.ring(floor, 0x5fd8ff, 20, reach, .35);
        break;
      case 3: case 20: // Тень / Бросок: purple smoke
        this.burst(this.tex.smoke, at, 22, { speed: 60, size: 46, life: .7, up: 40 });
        break;
      case 6: // Щит-таран: dust kicked up behind (the shield itself shows while it's up)
        this.burst(this.tex.dust, at, 12, { speed: 80, dir: angle + Math.PI, spread: 1.2, size: 30, life: .5, additive: false });
        this.ring(floor, 0xffd23a, 30, reach, .3, { angle, half: Math.acos(.6) });
        break;
      case 21: case 4: // Таран / Рёв: a wide blast forward
        this.ring(floor, move === 4 ? 0x9dff6a : 0xff6a3a, 30, reach, .4, { angle, half: Math.acos(move === 4 ? .4 : .6) });
        this.burst(move === 4 ? this.tex.leaf : this.tex.dust, fwd(30), 16, { speed: reach * 2, dir: angle, spread: 1.4, size: 28, life: .45, additive: move === 4 });
        break;
      case 18: // Цунами: a big water wave forward
        this.ring(floor, 0x2e9bff, 40, reach, .55, { angle, half: Math.acos(.6) });
        this.burst(this.tex.spark, fwd(30), 26, { speed: reach * 2, dir: angle, spread: 1.6, size: 26, life: .6, up: 60, color: 0x7fd0ff, gravity: 300 });
        break;
      case 2: // Невесомость: slow floaty rings and stars
        this.ring(floor, 0x9fe8ff, 20, reach, .7); this.ring(floor, 0x9fe8ff, 10, reach * .7, .9);
        this.burst(this.tex.star, at, 8, { speed: 50, size: 22, life: 1, up: 40, additive: false });
        break;
      case 13: case 14: // Кря! / Вой: sound rings
        for (let i = 0; i < 3; i++) this.ring(at.clone().setY(y + 20 + i * 8), move === 13 ? 0xfff7b0 : 0xb8c8ff, 10 + i * 20, reach - i * 15, .45 + i * .12);
        this.burst(this.tex.note, at, 5, { speed: 70, size: 24, life: .7, up: 50, additive: false });
        break;
      case 10: // Паутина: web flying forward
        this.burst(this.tex.web, fwd(20), 6, { speed: reach * 2.2, dir: angle, spread: .25, size: 34, life: .55, additive: false, drag: .97 });
        break;
      case 5: { // Ядро: a cannonball
        const m = new T.Mesh(new T.SphereGeometry(10, 16, 12), new T.MeshStandardMaterial({ color: 0x222233, roughness: .4, metalness: .6 }));
        m.position.copy(fwd(25)); this.scene.add(m);
        this.balls.push({ m, v: new T.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(reach * 3.2), life: .4 });
        this.burst(this.tex.smoke, fwd(20), 8, { speed: 30, size: 30, life: .6, up: 20, color: 0x777777, additive: false });
        break; }
      case 8: // Кожура: banana peels fly out
        this.burst(this.tex.peel, at, 7, { speed: reach * 1.6, size: 26, life: .8, up: 120, gravity: 420, additive: false });
        break;
      case 15: case 22: // Укус / Хватка: green snap in front
        this.burst(this.tex.leaf, fwd(reach * .6), 14, { speed: 60, size: 26, life: .35 });
        this.ring(floor, 0x5aff7a, 20, reach, .3, { angle, half: Math.acos(move === 22 ? .6 : .5) });
        break;
      case 16: // Объятия: a ring that pulls inwards
        this.ring(floor, 0xffb27a, reach, 20, .45, { angle, half: Math.acos(.3) });
        break;
      case 9: case 17: // Прыть / Вихрь: leaves whirl and a speed boost
        this.burst(this.tex.leaf, at, 18, { speed: 110, size: 22, life: .5, up: 20 });
        this.ring(floor, move === 9 ? 0xff9a3a : 0x8dff9a, 20, reach, .35);
        break;
      case 7: // Царапка: claw flash
        this.burst(this.tex.claw, fwd(reach * .6), 3, { speed: 20, size: 34, life: .35, additive: false });
        break;
      case 1: // Хлопок: shock arcs
        this.ring(floor, 0xfff2a0, 20, reach, .3, { angle, half: Math.acos(.55) });
        this.burst(this.tex.sound, fwd(20), 10, { speed: reach * 2, dir: angle, spread: 1.2, size: 26, life: .3 });
        break;
      case 19: // Подкоп: dust cloud (and the fighter is untouchable)
        this.burst(this.tex.dust, floor, 22, { speed: 90, size: 40, life: .8, up: 25, additive: false });
        break;
      default: // Толчок
        this.burst(this.tex.sound, at, 10, { speed: 140, size: 20, life: .3 });
    }
  }

  /** Called every frame for every fighter: keeps the knight's shield and haste streaks on. */
  status(id: number, skin: number, shield: number, haste: number, x: number, y: number, z: number, angle: number) {
    let g = this.guards.get(id);
    const guard = shield > 0 && (skin === 6 || skin === 19);
    if (guard && !g) {
      g = new T.Group();
      if (skin === 6) {
        // A real golden shield held in front.
        const plate = new T.Mesh(new T.CylinderGeometry(26, 26, 4, 6), new T.MeshStandardMaterial({ color: 0xffd23a, emissive: 0x664400, metalness: .6, roughness: .3 }));
        plate.rotation.x = Math.PI / 2; plate.position.set(0, 34, 26); g.add(plate);
        const boss = new T.Mesh(new T.SphereGeometry(7, 12, 8), new T.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0x551100 }));
        boss.position.set(0, 34, 29); g.add(boss);
      } else {
        const dome = new T.Mesh(new T.SphereGeometry(40, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshBasicMaterial({ color: 0xc8a070, transparent: true, opacity: .35, depthWrite: false }));
        g.add(dome);
      }
      this.scene.add(g); this.guards.set(id, g);
    }
    if (g) {
      if (!guard) { this.scene.remove(g); this.guards.delete(id); }
      else { g.position.set(x, y, z); g.rotation.y = angle; }
    }
    if (haste > 0) {
      const t = (this.hastes.get(id) ?? 0) + 1; this.hastes.set(id, t);
      if (t % 3 === 0) this.burst(skin === 9 ? this.tex.fire : this.tex.leaf, new T.Vector3(x, y + 16, z), 1, { speed: 20, size: 18, life: .35, color: skin === 9 ? 0xffb060 : 0xffffff });
    }
  }
  remove(id: number) { const g = this.guards.get(id); if (g) { this.scene.remove(g); this.guards.delete(id); } this.hastes.delete(id); }

  update(dt: number) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.s); this.parts.splice(i, 1); continue; }
      p.v.multiplyScalar(Math.pow(p.drag, dt * 30)); p.v.y -= p.gravity * dt;
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.multiplyScalar(1 + (p.grow - 1) * dt);
      // Fade out by shrinking (the material is shared).
      if (p.life < p.max * .35) p.s.scale.multiplyScalar(Math.max(0, 1 - dt * 6));
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.life -= dt;
      if (b.life <= 0) { this.scene.remove(b.line); b.line.geometry.dispose(); (b.line.material as T.Material).dispose(); this.bolts.splice(i, 1); continue; }
      this.jag(b); (b.line.material as T.LineBasicMaterial).opacity = b.life / b.max;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.life -= dt;
      if (r.life <= 0) { this.scene.remove(r.m); (r.m.material as T.Material).dispose(); if (r.cone) r.m.geometry.dispose(); this.rings.splice(i, 1); continue; }
      const k = 1 - r.life / r.max; r.m.scale.setScalar(r.from + (r.to - r.from) * k);
      (r.m.material as T.MeshBasicMaterial).opacity = (1 - k) * .8;
    }
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]; b.life -= dt;
      if (b.life <= 0) { this.burst(this.tex.fire, b.m.position, 10, { speed: 80, size: 30, life: .3 }); this.scene.remove(b.m); b.m.geometry.dispose(); this.balls.splice(i, 1); continue; }
      b.m.position.addScaledVector(b.v, dt);
    }
  }
}
