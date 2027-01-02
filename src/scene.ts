import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { hex, norm, add, type V3 } from './math';
import type { Doc, Muscle } from './doc';
import { mesh, normals, type Mesh } from './sdf';
import { dirW, rest, shape, toWorld, type Rest } from './skeleton';
import { geometry, path, tuned, type Path } from './muscle';
import { Skin } from './skin';
import { bend, posed } from './pose';
import { lockMat, sculpt } from './locks';
import { dressed, fabric, setWear, tailor, wearU, outfit, worn, type Kind3 } from './wear';
import { plan, plan2 } from './face';
import { headMatrix, horns } from './hairdo';
import { lashes, liveEye, liveSkin, setLive } from './live';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Glow, artBone, artHair, artHorn, artIris, artMuscle, artPlain, artSkin, artU, backdrop as artSky, hull, palette, setArt, sparks } from './art';
import { boneMat, ghostMat, hairMat, hairU, muscleMat, skinU } from './shaders';

export type Layer = 'bones' | 'muscles' | 'skin' | 'hair';
const cache = new Map<string, THREE.BufferGeometry>();
function boneGeo(R: Rest): THREE.BufferGeometry {
  const key = [R.tag, R.side, R.tag === 'head' ? 1 : (R.len / R.k).toFixed(4), R.kind, R.rays].join(), old = cache.get(key); if (old) { cache.delete(key); cache.set(key, old); return old; }
  const L = R.tag === 'head' ? 0.21 : R.len / R.k, h = { finger: 0.0018, tip: 0.0017, toe: 0.0023, hand: 0.0024, foot: 0.0032, head: 0.003, chest: 0.0036, pelvis: 0.0036, neck: 0.003, spine: 0.0038, tail: 0.0032, clav: 0.0032, farm: 0.0037, uarm: 0.0042, thigh: 0.005, shin: 0.0046 }[R.tag];
  const m: Mesh = mesh(shape(R.tag, L, R.side, R.kind, R.rays), R.kind === 'cannon' ? 0.004 : h, [], 2.4e6), g = new THREE.BufferGeometry(), n = m.ao.length, gr = new Float32Array(n);
  if (R.tag === 'chest') for (let i = 0; i < n; i++) { const x = Math.abs(m.pos[i * 3]), z = m.pos[i * 3 + 2]; gr[i] = Math.max(0, Math.min(1, (z - 0.05) * 60)) * Math.max(0, Math.min(1, (x - 0.018) * 200)) * Math.max(0, Math.min(1, (0.082 - x) * 60)); }
  if (R.kind === 'claw') for (let i = 0; i < n; i++) gr[i] = -Math.max(0, Math.min(1, (m.pos[i * 3 + 1] - 0.004) * 160)); if (R.kind === 'hoof') gr.fill(-1);
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3)); g.setAttribute('ao', new THREE.BufferAttribute(m.ao, 1)); g.setAttribute('gris', new THREE.BufferAttribute(gr, 1)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.computeBoundingSphere();
  cache.set(key, g); if (cache.size > 160) { const k = cache.keys().next().value!; cache.get(k)!.dispose(); cache.delete(k); } return g;
}

export class Scene {
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 1, 0.03, 40); ctl: OrbitControls;
  rs: Rest[] = []; by = new Map<string, number>(); paths = new Map<string, Path>(); skin: Skin | null = null;
  layer: Record<Layer, THREE.Group> = { bones: new THREE.Group(), muscles: new THREE.Group(), skin: new THREE.Group(), hair: new THREE.Group() };
  boneMesh = new Map<string, THREE.Mesh>(); muscleMesh = new Map<string, THREE.Mesh>(); private skinMesh?: THREE.Mesh; private ghost?: THREE.Mesh; private hair?: THREE.Mesh; private eyes: THREE.Group[] = []; private roots: V3[] = [];
  private bm = boneMat(); private bs = boneMat(0.22); private mm = muscleMat(); private ms = muscleMat(true); private sm = liveSkin(); private gm = ghostMat(); private hm = hairMat(); private tex?: THREE.Texture; private texKey = '';
  private A = { bm: artBone(), bs: artBone(true), mm: artMuscle(), ms: artMuscle(true), sm: artSkin(wearU), hm: artHair(), ho: artHair(true), line: hull(), sline: hull(true) };
  private glow: Glow; private sky = new Map<string, THREE.Texture>(); private plain: THREE.Texture; private env!: THREE.Texture; private lights: [THREE.DirectionalLight, string, number, string][] = []; private stand = new THREE.Group(); private altar = new THREE.Group(); private spark = sparks();
  /** art: рисунок вместо реализма. game: облегчённая модель, какой существо будет в игре. */
  /** live: живая кожа вместе с нарисованными волосами и свечением. */
  /** posing: герой стоит в позе. В мастерской стойка всегда ровная, чтобы было удобно лепить. */
  posing = false; live = true; art = true; game = false; private get ink() { return this.art && !this.live; } /** Без сборщика граней существо остаётся гладким. */ faceted = true; private doc!: Doc; private low?: THREE.Mesh; private outline?: THREE.Mesh; private hairLine?: THREE.Mesh; private cost = 20; private lastLow = 0; private lowT = 0;
  tris = 0;
  private fly: { p: THREE.Vector3; t: THREE.Vector3 } | null = null; private look = { x: 0, y: 0 }; 
  /** Кадр рисуется, только когда что-то меняется: на слабом ноутбуке это бережёт и батарею, и скорость. */
  private till = 0; private ratio = Math.min(devicePixelRatio, 1.5); private slow = 0; private last = 0;
  wake(ms = 400, shadow = false) { this.till = Math.max(this.till, performance.now() + ms); if (shadow) this.gl.shadowMap.needsUpdate = true; }

  constructor(cv: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); this.gl.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.02; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.plain = this.backdrop(); this.glow = new Glow(this.gl); const pm = new THREE.PMREMGenerator(this.gl); this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.34;
    const key = new THREE.DirectionalLight('#ffeed8', 2.7); key.position.set(1.9, 3.6, 2.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.006; key.shadow.radius = 4; key.shadow.intensity = 0.8; Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.6, bottom: -1.6, near: 0.5, far: 9 }); key.target.position.set(0, 0.9, 0);
    const rim = new THREE.DirectionalLight('#9cc6e8', 2.2); rim.position.set(-2.6, 2.4, -2.8); const fill = new THREE.DirectionalLight('#e8b48a', 0.35); fill.position.set(-3, 0.6, 2); this.scene.add(key, key.target, rim, fill, ...Object.values(this.layer), this.stand, this.altar, this.spark); this.lights = [[key, '#ffeed8', 2.7, '#f00'], [rim, '#9cc6e8', 2.2, '#0f0'], [fill, '#e8b48a', 0.35, '#00f']]; this.buildAltar();
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.05, 96), new THREE.MeshStandardMaterial({ color: '#4a4640', roughness: 0.75 })); st.position.y = -0.0255; st.receiveShadow = true; const ring = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.0035, 10, 120), new THREE.MeshStandardMaterial({ color: '#b08a4c', metalness: 0.9, roughness: 0.35 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.0005; this.stand.add(st, ring);
    this.ctl = new OrbitControls(this.cam, cv); this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.12; this.ctl.minDistance = 0.12; this.ctl.maxDistance = 7; this.ctl.addEventListener('start', () => (this.fly = null)); this.cam.position.set(0.9, 1.25, 4.3); this.ctl.target.set(0, 0.9, 0);
    addEventListener('pointermove', (e) => { this.look.x = e.clientX / innerWidth * 2 - 1; this.look.y = 1 - e.clientY / innerHeight * 2; this.wake(); }); addEventListener('wheel', () => this.wake(900), { passive: true }); for (const k of ['pointerdown', 'pointerup', 'keydown', 'input']) addEventListener(k, () => this.wake(900));
  }
  private backdrop() { const c = document.createElement('canvas'); c.width = 64; c.height = 512; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, '#2c3335'); l.addColorStop(0.55, '#4b5452'); l.addColorStop(0.8, '#5a5f59'); l.addColorStop(1, '#3a3d3a'); g.fillStyle = l; g.fillRect(0, 0, 64, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  /** Сдвигает кадр, чтобы герой стоял рядом с панелью, а не под ней. */
  private off = [0, 0]; offset(x: number, y: number) { this.off = [x, y]; this.size(innerWidth, innerHeight); }
  size(w: number, h: number) { this.gl.setSize(w, h, false); const q = this.gl.getDrawingBufferSize(new THREE.Vector2()); this.glow.size(q.x, q.y); artU.uRes.value.copy(q); this.cam.aspect = w / h; if (this.off[0] || this.off[1]) this.cam.setViewOffset(w, h, this.off[0], this.off[1], w, h); else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); this.wake(); }

  build(doc: Doc) {
    this.doc = doc; this.rs = this.posing ? posed(doc, -1) : rest(doc); this.by = new Map(this.rs.map((r, i) => [r.id, i])); const g = this.layer.bones, live = new Set<string>();
    for (const R of this.rs) {
      live.add(R.id); let m = this.boneMesh.get(R.id); const geo = boneGeo(R); if (!m) { m = new THREE.Mesh(geo, this.bm); m.castShadow = m.receiveShadow = true; m.userData.id = R.id; m.matrixAutoUpdate = false; this.boneMesh.set(R.id, m); g.add(m); } m.geometry = geo;
      const f = R.tag === 'head' ? R.len / 0.21 * (doc.face.on ? 0.93 : 1) : 1, k = R.k * f, q = k; m.matrix.set(R.X[0] * k, R.Y[0] * q, R.Z[0] * k, R.a[0], R.X[1] * k, R.Y[1] * q, R.Z[1] * k, R.a[1], R.X[2] * k, R.Y[2] * q, R.Z[2] * k, R.a[2], 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true;
    }
    for (const [id, m] of this.boneMesh) if (!live.has(id)) { m.removeFromParent(); this.boneMesh.delete(id); }
    this.buildMuscles(doc); this.buildEyes(doc); this.buildHorns(doc); this.style(doc);
  }
  buildMuscles(doc: Doc, only?: Set<string>) {
    this.wake(600, true);
    const live = new Set(doc.muscles.map((m) => m.id)); for (const [id, m] of this.muscleMesh) if (!live.has(id)) { m.removeFromParent(); m.geometry.dispose(); this.muscleMesh.delete(id); this.paths.delete(id); }
    for (const m of doc.muscles) if (!only || only.has(m.id)) this.muscle(tuned(m, doc));
  }
  private muscle(m: Muscle) {
    const P = path(m, this.rs, this.by), old = this.muscleMesh.get(m.id); if (!P) { old?.removeFromParent(); this.muscleMesh.delete(m.id); this.paths.delete(m.id); return; } this.paths.set(m.id, P);
    const G = geometry(m, P), g = new THREE.BufferGeometry(), t = new Float32Array(G.pos.length), c = hex(m.color); for (let i = 0; i < t.length; i += 3) t.set(c, i);
    g.setAttribute('position', new THREE.BufferAttribute(G.pos, 3)); g.setAttribute('info', new THREE.BufferAttribute(G.info, 4)); g.setAttribute('tint', new THREE.BufferAttribute(t, 3)); g.setIndex(G.idx); const N = normals(G.pos, Uint32Array.from(G.idx));
    const W = G.pos.length / 3 / (SIDE + 1); for (let i = 0; i < W; i++) { const a = i * (SIDE + 1) * 3, b = a + SIDE * 3, n = norm([N[a] + N[b], N[a + 1] + N[b + 1], N[a + 2] + N[b + 2]]); N.set(n, a); N.set(n, b); }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (old) { old.geometry.dispose(); old.geometry = g; } else { const x = new THREE.Mesh(g, this.mm); x.castShadow = x.receiveShadow = true; x.userData.id = m.id; this.muscleMesh.set(m.id, x); this.layer.muscles.add(x); }
  }
  select(bones: Set<string>, muscles: Set<string>) { this.chosen = [bones, muscles]; const K = this.ink ? this.A : { bm: this.bm, bs: this.bs, mm: this.mm, ms: this.ms }; for (const [id, m] of this.boneMesh) { m.material = bones.has(id) ? K.bs : K.bm; this.lineOf(m); } for (const [id, m] of this.muscleMesh) { m.material = muscles.has(id) ? K.ms : K.mm; this.lineOf(m); } }
  private chosen: [Set<string>, Set<string>] = [new Set(), new Set()];
  private lineOf(m: THREE.Mesh) { let c = m.children[0] as THREE.Mesh | undefined; if (!this.ink) { if (c) c.visible = false; return; } if (!c) { c = new THREE.Mesh(m.geometry, this.A.line); m.add(c); } c.visible = true; c.geometry = m.geometry; }

  buildSkin(doc: Doc, q = 1) {
    this.wake(600, true);
    dressed.on = this.posing; this.dropSkin(); const s = (this.skin = new Skin(doc, this.rs, this.by, [...this.paths.values()], q)); if (this.posing) { bend(s, posed(doc, doc.hero.pose ?? 0)); s.drape(); this.buildEyes(doc); this.buildHorns(doc); } const g = new THREE.BufferGeometry(), A = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n);
    g.setAttribute('position', A(s.pos, 3)); g.setAttribute('normal', A(s.normal, 3)); g.setAttribute('color', A(s.color, 3)); g.setAttribute('mask', A(s.mask, 1)); g.setAttribute('ao', A(s.ao, 1)); g.setAttribute('suit', A(s.suit, 1)); g.setAttribute('lum', A(s.lum, 1)); g.setAttribute('root', A(s.root, 4)); g.setAttribute('wear', A(s.wear, 4)); g.setIndex(new THREE.BufferAttribute(s.index, 1)); g.setDrawRange(0, s.ni);
    this.skinMesh = new THREE.Mesh(g, this.ink ? this.A.sm : this.sm); this.skinMesh.receiveShadow = true; this.skinMesh.frustumCulled = false; this.ghost = new THREE.Mesh(g, this.gm); this.ghost.frustumCulled = false; this.ghost.renderOrder = 5; this.ghost.visible = false; this.layer.skin.add(this.skinMesh, this.ghost); s.grown = false; this.skinMesh.visible = s.mask.some((m) => m > 0.3);
    const l = new THREE.BufferGeometry(); for (const k in g.attributes) l.setAttribute(k, g.attributes[k]); this.low = new THREE.Mesh(l, this.A.sm); this.outline = new THREE.Mesh(l, this.A.sline); for (const m of [this.low, this.outline]) { m.frustumCulled = false; this.layer.skin.add(m); } this.low.receiveShadow = true;
    this.buildWear(doc); this.buildHair(doc); this.look2(doc); this.style(doc); this.facet();
  }
  private worn: [THREE.Mesh, Kind3][] = [];
  private buildWear(doc: Doc) { this.undress(); setWear(doc); if (this.posing && this.skin) for (const p of tailor(doc, this.skin)) { const m = new THREE.Mesh(p.g, fabric(p.kind, this.ink, artU.pA.value)); m.castShadow = p.kind !== 'mana'; m.receiveShadow = true; m.frustumCulled = false; this.layer.skin.add(m); this.worn.push([m, p.kind]); } }
  private undress() { for (const [m] of this.worn) { m.removeFromParent(); m.geometry.dispose(); } this.worn = []; }
  private mop?: THREE.Group; private lockM = lockMat(); private lockO = lockMat(true);
  /** Крупные грани: из тех же точек собирается редкая сетка. Лицо упрощается слабее, чтобы осталось живым. */
  facet() {
    const s = this.skin; if (!s || !this.low || !this.skinMesh || !this.outline) return; const f = this.game ? Math.max(0.55, this.doc.look.facet) : this.doc.look.facet, on = (this.ink || this.game) && this.art && this.faceted && f > 0.02, full = this.skinMesh.geometry, g = this.low.geometry, any = s.mask.some((m) => m > 0.3);
    this.low.visible = on && any; this.skinMesh.visible = !on && any; this.low.material = this.ink ? this.A.sm : this.sm; this.outline.visible = this.ink && any && this.doc.look.line > 0.02; this.outline.geometry = on ? g : full; artU.uF.value = Math.min(1, f * 4); this.skinMesh.castShadow = this.low.castShadow = false; if (!on) { this.count(); return; }
    const t0 = performance.now(), n = s.n, P = s.pos.subarray(0, n * 3), at = new Float32Array(n * 6), hd: number[] = [], body: number[] = [], H = this.rs.filter((r) => r.tag === 'head').map((r) => ({ c: toWorld(r, [0, 0.45, 0.02]), r: r.len * r.k * 0.66 })); const isH = new Uint8Array(n);
    for (let i = 0; i < n; i++) { at.set([s.mask[i], Math.max(-1, Math.min(1, s.suit[i])), s.lum[i], s.color[i * 3], s.color[i * 3 + 1], s.color[i * 3 + 2]], i * 6); for (const h of H) if ((P[i * 3] - h.c[0]) ** 2 + (P[i * 3 + 1] - h.c[1]) ** 2 + (P[i * 3 + 2] - h.c[2]) ** 2 < h.r * h.r) isH[i] = 1; }
    for (let t = 0; t < s.ni; t += 3) { const a = s.index[t], b = s.index[t + 1], c = s.index[t + 2]; if (Math.max(s.mask[a], s.mask[b], s.mask[c]) < 0.3) continue; (isH[a] && isH[b] && isH[c] ? hd : body).push(a, b, c); }
    const cut = (ix: number[], k: number) => (ix.length ? MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(ix), P, 3, at, 6, [1, 0.35, 0.9, 0.5, 0.5, 0.5], null, Math.min(ix.length, Math.round(k) * 3), 1, ['LockBorder'])[0] : new Uint32Array()), E = Math.pow(1 - f, 1.7), hk = Math.max(1, H.length) * (this.game ? 900 : 900 + 7000 * E), bk = this.game ? 2600 : 1100 + 15000 * E, a = cut(hd, hk), b = cut(body, bk), o = new Uint32Array(a.length + b.length); o.set(a); o.set(b, a.length);
    g.setIndex(new THREE.BufferAttribute(o, 1)); g.setDrawRange(0, o.length); this.cost = performance.now() - t0; this.lastLow = performance.now(); this.count(); this.wake(300, true);
  }
  /** Во время лепки грани обновляются настолько часто, насколько успевает компьютер. */
  private soon() { clearTimeout(this.lowT); if (!this.ink || this.doc.look.facet <= 0.02) return; if (performance.now() - this.lastLow > this.cost * 4 + 60) this.facet(); else this.lowT = window.setTimeout(() => this.facet(), this.cost * 2 + 80); }
  private count() { const g = this.outline?.geometry, sk = this.art && this.low?.visible ? this.low.geometry : this.skinMesh?.geometry; this.tris = g && sk ? sk.drawRange.count / 3 + (this.hair ? (this.hair.geometry as THREE.InstancedBufferGeometry).instanceCount * 20 : 0) + (this.mop ? (this.mop.children[0] as THREE.Mesh).geometry.index!.count / 3 : 0) + this.worn.reduce((a, [m]) => a + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0) : 0; }
  /** Включает стиль: свет, фон, подставка, материалы. */
  style(doc: Doc) {
    this.doc = doc; this.art = doc.look.art > 0.5; this.live = doc.look.art > 1.5; const ink = this.ink; setArt(doc); setWear(doc); setLive(doc, this.rs.find((r) => r.tag === 'head')); skinU.u_mana.value.copy(artU.pA.value); for (const [l, c, i, k] of this.lights) { l.color.set(ink ? k : c); l.intensity = ink ? Math.PI : i; }
    if (this.live) { const q = palette(doc.pal), [k, r, f] = this.lights.map((x) => x[0]); k.color.set('#fff1e0').lerp(new THREE.Color(q.key), 0.45); k.intensity = 2.5; r.color.set(q.rim); r.intensity = 2.6; f.color.set(q.mid); f.intensity = 0.55; }
    this.mana.visible = this.mana2.visible = this.live; this.mana.color.copy(artU.pA.value); this.mana2.color.copy(artU.pB.value); this.mana.intensity = doc.look.glow * (0.08 + 0.3 * doc.look.hair * Math.min(1, doc.hairs.length)); this.mana2.intensity = doc.look.glow * 0.9; this.lights[0][0].shadow.intensity = ink ? 1 : 0.8; this.lights[0][0].shadow.radius = ink ? 1.5 : 4;
    const p0 = palette(doc.pal); this.stand.visible = !this.art; this.altar.visible = this.art; this.spark.visible = this.art && doc.look.sparks > 0.5; this.scene.environment = ink ? null : this.env; this.scene.environmentIntensity = this.live ? 0.24 : 0.34; for (const [m, a, b] of this.stone) m.material = ink ? a : b; (this.stone[0]?.[2] as THREE.MeshStandardMaterial).color.set(p0.far).multiplyScalar(1.6); const p = palette(doc.pal), a = '#' + artU.pA.value.getHexString(), b = '#' + artU.pB.value.getHexString(), key = p.id + a + b;
    if (this.art) { let t = this.sky.get(key); if (!t) { for (const x of this.sky.values()) x.dispose(); this.sky.clear(); t = artSky(p, a, b); this.sky.set(key, t); } this.scene.background = t; } else this.scene.background = this.plain;
    const H = this.rs.find((r) => r.tag === 'head'); artU.uNeck.value = H ? H.a[1] - 0.06 : 9; this.select(...this.chosen); this.gp.set(...(H ? add(H.a, [-0.34, 0.0, -0.2]) : [0, 1.4, -0.3]) as V3); for (const [m, k] of this.worn) m.material = fabric(k, this.ink, artU.pA.value); this.select(...this.chosen); this.wake(300, true);
  }
  private gp = new THREE.Vector3(); private mana = new THREE.PointLight('#fff', 1, 2.2, 2); private mana2 = new THREE.PointLight('#fff', 1, 2.5, 2); private stone: [THREE.Mesh, THREE.Material, THREE.Material][] = [];
  private buildAltar() {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.09, 11), artPlain('#4a4668')); st.position.y = -0.046; st.receiveShadow = true; this.stone.push([st, st.material, new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.25, flatShading: true })]); this.mana2.position.set(0.35, 0.25, 0.75); this.scene.add(this.mana, this.mana2); const ln = new THREE.Mesh(st.geometry, this.A.line); st.add(ln); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.0045, 4, 11), new THREE.ShaderMaterial({ uniforms: artU, vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 pA; uniform float uG; void main(){ gl_FragColor=vec4(pA*(.5+1.5*uG),1.); }' })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.003; this.altar.add(st, ring);
    const g = new THREE.CylinderGeometry(0.0, 0.5, 1.4, 5), m = artPlain('#fff', true);
    for (const [a, h, t, r] of [[2.35, 0.3, 0.25, 0.56], [2.62, 0.17, -0.3, 0.6], [2.1, 0.13, 0.4, 0.62], [-2.5, 0.22, 0.28, 0.58], [-2.75, 0.13, -0.35, 0.6], [0.9, 0.1, 0.3, 0.6]]) { const c = new THREE.Mesh(g, m); c.scale.set(h * 0.34, h, h * 0.34); c.position.set(Math.sin(a) * r, h * 0.62, Math.cos(a) * r); c.rotation.set(Math.cos(a) * t, a, -Math.sin(a) * t); c.add(new THREE.Mesh(g, this.A.line)); this.altar.add(c); this.stone.push([c, m, m]); }
  }
  dropSkin() { clearTimeout(this.lowT); this.undress(); for (const m of [this.skinMesh, this.ghost, this.low, this.outline, this.hairLine]) m?.removeFromParent(); this.low?.geometry.dispose(); this.low = this.outline = this.hairLine = undefined; this.skinMesh?.geometry.dispose(); this.skinMesh = this.ghost = undefined; this.skin = null; this.hair?.removeFromParent(); this.hair?.geometry.dispose(); this.hair = undefined; }
  showGhost(v: boolean) { if (this.ghost) this.ghost.visible = v; }
  touch(...k: ('position' | 'normal' | 'color' | 'mask' | 'lum')[]) { for (const a of k) (this.skinMesh!.geometry.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true; const g = this.skinMesh!.geometry; if (this.skin!.grown) { this.skin!.grown = false; for (const a in g.attributes) (g.attributes[a] as THREE.BufferAttribute).needsUpdate = true; g.index!.needsUpdate = true; g.setDrawRange(0, this.skin!.ni); } if (this.ink && this.doc.look.facet > 0.02) this.soon(); else { this.skinMesh!.visible = true; if (this.outline) this.outline.visible = this.ink; } }
  look2(doc: Doc) { skinU.u_cloth.value.set(worn(doc) && this.posing ? outfit(doc).col.cloth : doc.colors.cloth); for (const k of ['pores', 'gloss', 'veins', 'freckles', 'scales', 'wrinkles']) skinU['u_' + k].value = doc.skin[k]; hairU.u_fall.value = doc.hair.fall; hairU.u_shine.value = doc.hair.shine; }
  brush(p: V3 | null, r = 0) { const b = skinU.u_brush.value as THREE.Vector4; if (p) b.set(...p, r); else b.w = 0; }
  see(v: number) { skinU.u_see.value = v; }

  buildHair(doc: Doc) {
    this.mop?.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.mop?.removeFromParent(); this.mop = undefined; this.hairLine?.removeFromParent(); this.hairLine = undefined; this.hair?.removeFromParent(); this.hair?.geometry.dispose(); this.hair = undefined; const s = this.skin; this.roots = []; if (s && !doc.hairs.length) { s.root.fill(0); const a = this.skinMesh?.geometry.getAttribute('root') as THREE.BufferAttribute | undefined; if (a) a.needsUpdate = true; } if (!s || !doc.hairs.length) return;
    const n = doc.hairs.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), D = new Float32Array(n * 3), K = new Float32Array(n * 3), Q = new Float32Array(n * 4), col = new Map<string, V3>();
    doc.hairs.forEach((h, i) => {
      const bi = this.by.get(h.b); if (bi === undefined) { this.roots.push([0, -9, 0]); return; } const R = this.rs[bi], w = toWorld(R, h.p), v = s.snap(w); let p = w, m: V3 = [0, 1, 0]; if (v >= 0) { m = s.nrm(v); const a = s.at(v), d = (w[0] - a[0]) * m[0] + (w[1] - a[1]) * m[1] + (w[2] - a[2]) * m[2]; p = add(w, m, -d); }
      this.roots.push(p); if (!col.has(h.k)) col.set(h.k, hex(h.k)); P.set(p, i * 3); N.set(m, i * 3); D.set(dirW(R, h.d), i * 3); K.set(col.get(h.k)!, i * 3); Q.set([v >= 0 ? h.l : 0, h.w, h.c, h.s], i * 4);
    });
    const all = { P, N, D, K, Q }; if (this.art) { this.collide(doc); const g = doc.hero.race >= 0 ? sculpt(doc, s, this.game) : null; if (g) { const m = new THREE.Mesh(g, this.lockM), o = new THREE.Mesh(g, this.lockO); m.castShadow = true; m.frustumCulled = o.frustumCulled = false; this.mop = new THREE.Group(); this.mop.add(m, ...(doc.look.line > 0.02 ? [o] : [])); this.layer.hair.add(this.mop); } this.locks(doc, all); this.collide(doc); return; }
    const g = new THREE.InstancedBufferGeometry(), S = 10, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= S; i++) { pos.push(-0.5, i / S, 0, 0.5, i / S, 0); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); for (const [k, a, c] of [['iP', P, 3], ['iN', N, 3], ['iD', D, 3], ['iK', K, 3], ['iQ', Q, 4]] as [string, Float32Array, number][]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, c)); g.instanceCount = n;
    this.hair = new THREE.Mesh(g, this.hm); this.hair.frustumCulled = false; this.layer.hair.add(this.hair); this.collide(doc);
  }
  private slot = new Map<number, number>();
  /** Из тысяч волос выбираются редкие корни, и на каждом растёт широкая прядь. Это и рисунок, и скорость. */
  private locks(doc: Doc, v: { P: Float32Array; N: Float32Array; D: Float32Array; K: Float32Array; Q: Float32Array }) {
    const s = this.skin!, seen = new Map<string, boolean>(), pick: number[] = [], wd: number[] = [], kg = this.game ? 1.7 : 1; s.root.fill(0);
    for (let i = 0; i < doc.hairs.length; i++) { const L0 = v.Q[i * 4], h = doc.hairs[i]; if (!L0 || (doc.hero.race >= 0 && h.t !== undefined)) continue; if (h.t! > 0) { pick.push(i); wd.push(h.t! * kg); continue; } const L = Math.pow(2, Math.round(Math.log2(L0))), st = (h.t === 0 ? Math.min(0.0085, 0.004 + L * 0.04) : L < 0.01 ? 0.0042 : h.t === -1 ? Math.min(0.0145, 0.0062 + L * 0.045) : Math.min(0.021, Math.max(0.0105, 0.007 + L * 0.13))) * kg, k = [0, 1, 2].map((e) => Math.round(v.P[i * 3 + e] / st)).join() + st.toFixed(3); if (seen.has(k)) continue; seen.set(k, true); pick.push(i); wd.push(st * (L < 0.01 ? 1.25 : h.t === 0 ? 2 : 2.7)); if (L >= 0.01) v.Q[i * 4] = h.t === undefined ? L0 * 1.25 + st * 0.9 : L0 * 1.05 + st * 0.5; if (L > 0.012) for (const q of s.query([v.P[i * 3], v.P[i * 3 + 1], v.P[i * 3 + 2]], st * 0.85)) { for (let e = 0; e < 3; e++) s.root[q * 4 + e] = v.K[i * 3 + e] * (this.live ? 0.85 : 0.55); s.root[q * 4 + 3] = 1; } }
    const m = pick.length, g = new THREE.InstancedBufferGeometry(), S = this.game ? 6 : 10, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= S; i++) { pos.push(-0.5, i / S, 0, 0.5, i / S, 0); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const q = (a: Float32Array, c: number) => { const o = new Float32Array(m * c); pick.forEach((i, j) => o.set(a.subarray(i * c, i * c + c), j * c)); return o; }, W = q(v.Q, 4); wd.forEach((w, j) => (W[j * 4 + 1] = w)); for (const [k, a, c] of [['iP', q(v.P, 3), 3], ['iN', q(v.N, 3), 3], ['iD', q(v.D, 3), 3], ['iK', q(v.K, 3), 3], ['iQ', W, 4]] as [string, Float32Array, number][]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, c)); g.instanceCount = m;
    this.slot = new Map(pick.map((i, j) => [i, j])); this.hair = new THREE.Mesh(g, this.A.hm); this.hairLine = new THREE.Mesh(g, this.A.ho); for (const x of [this.hair, this.hairLine]) { x.frustumCulled = false; this.layer.hair.add(x); } this.hairLine.visible = doc.look.line > 0.02; const a = this.skinMesh?.geometry.getAttribute('root') as THREE.BufferAttribute | undefined; if (a) a.needsUpdate = true; this.count();
  }
  private collide(doc: Doc) {
    // волосы не проваливаются сквозь голову, шею и грудь
    const C = hairU.u_c.value as THREE.Vector3[], Rr = hairU.u_r.value as THREE.Vector3[], t = doc.skin.thick; C.forEach((c) => c.set(0, -9, 0)); let k = 0;
    for (const R of [...this.rs].sort((a, b) => +(b.tag === 'head') - +(a.tag === 'head'))) { if (k > 3) break; const f = R.len / 0.21; if (R.tag === 'head') { C[k].set(...toWorld(R, [0, 0.66, -0.013 * f])); Rr[k++].set(0.0725 + t, 0.076 + t, 0.091 + t).multiplyScalar(f * R.k); } else if (R.tag === 'neck') { C[k].set(...toWorld(R, [0, 0.4, 0.006])); Rr[k++].set(0.046 + t, 0.1, 0.046 + t); } else if (R.tag === 'chest') { C[k].set(...toWorld(R, [0, 0.62, -0.002])); { const w = doc.hero.race >= 0 ? Math.max(0.7, Math.min(1.1, (this.rs.find((x) => x.tag === 'clav')?.len ?? 0.16) / 0.16)) : 1; Rr[k++].set(0.14 * w + t, 0.125, 0.09 * (0.8 + 0.2 * w) + t); } } }
  }
  /** Какие волосы задела кисть. */
  hairsNear(c: V3, r: number): number[] { const o: number[] = []; this.roots.forEach((p, i) => { if ((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 < r * r) o.push(i); }); return o; }
  setHair(i: number, d: V3 | null, l: number, k: V3) { if (this.art) { const j = this.slot.get(i); if (j === undefined) return; i = j; } const g = this.hair!.geometry, D = g.getAttribute('iD') as THREE.BufferAttribute, Q = g.getAttribute('iQ') as THREE.BufferAttribute, K = g.getAttribute('iK') as THREE.BufferAttribute; if (d) D.setXYZ(i, ...d); Q.setX(i, l); K.setXYZ(i, ...k); D.needsUpdate = Q.needsUpdate = K.needsUpdate = true; }

  private hornMesh?: THREE.Mesh; private hornU = { hT: { value: new THREE.Color() }, hG: { value: 0 } };
  private hornMat = (() => { const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.hornU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=glow;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG; uniform vec3 hT; uniform float hG;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=hT*vG*vG*hG*2.6;'); }; return m; })();
  private hornInk = artHorn(this.hornU);
  buildHorns(doc: Doc) {
    this.hornMesh?.removeFromParent(); this.hornMesh?.geometry.dispose(); this.hornMesh = undefined; this.wake(400, true); const R = this.rs.find((r) => r.tag === 'head'), g = R && horns(doc); if (!g) return; this.hornU.hT.value.set(doc.colors.hornTip || doc.colors.horn); this.hornU.hG.value = doc.colors.hornTip ? doc.horn.glow : 0;
    const m = (this.hornMesh = new THREE.Mesh(g, doc.look.art === 1 ? this.hornInk : this.hornMat)); m.matrixAutoUpdate = false; m.matrix.copy(headMatrix(R)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (doc.look.art === 1) m.add(new THREE.Mesh(g, this.A.line)); this.scene.add(m);
  }
  buildEyes(doc: Doc) {
    this.wake(); this.eyes.forEach((e) => e.removeFromParent()); this.eyes = []; const E = doc.eyes; if (!E.on) return; let one: THREE.Material | undefined; const art = doc.look.art > 0.5, key = doc.colors.eye + E.slit + art + (art && E.glow > 0.6); if (key !== this.texKey) { this.tex?.dispose(); this.tex = art ? artIris(doc.colors.eye, E.slit, E.glow) : iris(doc.colors.eye, E.slit); this.texKey = key; }
    const live = doc.look.art !== 1; const mat = live ? null : art ? new THREE.MeshBasicMaterial({ map: this.tex, color: new THREE.Color().setScalar(0.85 + E.glow * 0.5) }) : new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.03, emissive: '#fff', emissiveMap: this.tex, emissiveIntensity: E.glow * 1.2 });
    const lash = lashes(doc); for (const R of this.rs) if (R.tag === 'head') for (const [q, P2] of (doc.face.eyes4 > 0 && doc.face.on ? [[1, 0], [-1, 0], [1, 1], [-1, 1]] : [[1, 0], [-1, 0]])) { const f = R.len / 0.21 * R.k, g = new THREE.Group(), b = new THREE.Mesh(BALL, mat ?? (q > 0 && doc.colors.eye2 ? liveEye(doc.colors.eye2, E.slit, E.glow, doc.colors.sclera) : (one ??= liveEye(doc.colors.eye, E.slit, E.glow, doc.colors.sclera)))); const P = P2 ? plan2(doc.face, E) : plan(doc.face, E), on = doc.face.on > 0; b.scale.setScalar((on ? P.r : 0.0138 * E.size) * f); g.add(b); g.position.set(...toWorld(R, on ? [P.ex * q * f, P.ey / 0.21, P.ez * f] : [0.0315 * q * f, 0.1125 / 0.21, 0.0615 * f])); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...R.X), new THREE.Vector3(...R.Y), new THREE.Vector3(...R.Z))); if (on && lash && !P2) { const l = new THREE.Mesh(lash, LASH); l.scale.set(q * f, f, f); g.add(l); } this.layer.muscles.parent!.add(g); this.eyes.push(g); }
  }

  /** Силуэт обычного человека рядом: сразу видно, великан перед тобой или коротышка. */
  ruler(size: number, on: boolean) { if (!this.man) { this.man = manikin(); this.scene.add(this.man); } this.man.visible = on; const k = 1 / size; this.man.scale.setScalar(k); this.man.position.set(-(0.72 + 0.3 * k), -0.05, -0.25 - 0.1 * k); this.wake(); }
  private man?: THREE.Object3D;
  height() { let t = 0; for (const [, m] of this.boneMesh) { const b = new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(m.matrix); t = Math.max(t, b.max.y); } return t; }
  /** Крупность для разделов героя. */
  close(k: 'full' | 'bust' | 'head' | 'eyes') {
    const R = this.rs.find((r) => r.tag === 'head'), H = this.height(); if (!R || k === 'full') { const n = this.cam.aspect < 0.9 ? 3.5 : 2.32; this.fly = { t: new THREE.Vector3(0, H * 0.5, 0), p: new THREE.Vector3(H * 0.42, H * 0.58, H * n) }; this.ctl.maxDistance = 8 * H; return; }
    const f = R.len / 0.21 * R.k, c = toWorld(R, [0, k === 'bust' ? 0.3 : k === 'eyes' ? 0.53 : 0.5, 0.03 * f]), d = { bust: 1.45, head: 0.92, eyes: 0.52 }[k] * f * (this.cam.aspect < 0.9 ? 1.35 : 1); this.fly = { t: new THREE.Vector3(...c), p: new THREE.Vector3(c[0] + d * 0.3, c[1] + d * 0.03, c[2] + d * 0.95) };
  }
  frame(id: 'all' | string) { const R = this.rs[this.by.get(id) ?? -1]; if (!R) { this.fly = { t: new THREE.Vector3(0, 0.88, 0), p: new THREE.Vector3(1.0, 1.15, this.cam.aspect < 0.9 ? 5 : 3.75) }; const h = this.height(), k = Math.max(1, h / 1.78); if (k > 1.02) { this.fly.t.y = h * 0.5; this.fly.p.multiplyScalar(k); } this.ctl.maxDistance = 7 * k; return; } const c = new THREE.Vector3((R.a[0] + R.b[0]) / 2, (R.a[1] + R.b[1]) / 2, (R.a[2] + R.b[2]) / 2), d = Math.max(0.42, R.len * 3.4), v = this.cam.position.clone().sub(this.ctl.target).normalize(); this.fly = { t: c, p: c.clone().addScaledVector(v, d) }; }
  tick(): boolean {
    const now = performance.now(); if (!this.fly && now > this.till) { this.last = 0; return false; }
    // если кадры тяжёлые, немного снижаем чёткость, пока идёт движение
    if (this.last) { const dt = now - this.last; this.slow = this.slow * 0.9 + (dt > 45 ? 1 : dt < 22 ? -0.3 : 0) * 0.1; if (this.slow > 0.6 && this.ratio > 0.75) { this.ratio = Math.max(0.75, this.ratio * 0.85); this.slow = 0; this.gl.setPixelRatio(this.ratio); this.size(innerWidth, innerHeight); } } this.last = now;
    if (this.fly) { this.cam.position.lerp(this.fly.p, 0.13); this.ctl.target.lerp(this.fly.t, 0.13); if (this.cam.position.distanceTo(this.fly.p) < 0.003) this.fly = null; }
    for (const e of this.eyes) e.children[0].rotation.set(-this.look.y * 0.22, this.look.x * 0.36, 0); this.ctl.update(); this.paint(); return true;
  }
  ray(x: number, y: number) { const b = this.gl.domElement.getBoundingClientRect(), r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam); return { o: r.ray.origin.toArray() as V3, d: r.ray.direction.toArray() as V3, r }; }
  hit(x: number, y: number, what: 'bones' | 'muscles'): { id: string; p: V3; n: V3; dist: number } | null { const { r } = this.ray(x, y), h = r.intersectObjects([...(what === 'bones' ? this.boneMesh : this.muscleMesh).values()], false)[0]; return h ? { id: h.object.userData.id, p: h.point.toArray() as V3, n: h.face!.normal.clone().transformDirection(h.object.matrixWorld).toArray() as V3, dist: h.distance } : null; }
  screen(p: V3) { const b = this.gl.domElement.getBoundingClientRect(), v = new THREE.Vector3(...p).project(this.cam); return { x: b.left + (v.x + 1) / 2 * b.width, y: b.top + (1 - v.y) / 2 * b.height }; }
  plane(x: number, y: number, p: V3): V3 { const { o, d } = this.ray(x, y), n = this.cam.getWorldDirection(new THREE.Vector3()), k = ((p[0] - o[0]) * n.x + (p[1] - o[1]) * n.y + (p[2] - o[2]) * n.z) / (d[0] * n.x + d[1] * n.y + d[2] * n.z); return add(o, d, k); }
  private paint() {
    if (!this.doc) return; if (!this.art) { this.gl.setRenderTarget(null); this.gl.render(this.scene, this.cam); return; }
    artU.uTime.value = performance.now() / 1000; this.cam.updateMatrixWorld(); artU.uGp.value.copy(this.gp).applyMatrix4(this.cam.matrixWorldInverse); this.mana.position.copy(this.gp); this.glow.film = this.live ? 1 : 0; this.glow.render(this.scene, this.cam, this.doc.look.glow * 1.1);
  }
  shot() { this.paint(); return this.gl.domElement.toDataURL('image/png'); }
}
function manikin() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#9fb0ad', transparent: true, opacity: 0.32, roughness: 1, depthWrite: false }), c = (r: number, l: number, x: number, y: number, z = 0, a = 0) => { const q = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 16), m); q.position.set(x, y, z); q.rotation.z = a; g.add(q); };
  c(0.085, 0.07, 0, 1.63); c(0.14, 0.34, 0, 1.18); for (const s of [1, -1]) { c(0.075, 0.68, 0.09 * s, 0.44); c(0.045, 0.52, 0.235 * s, 1.08, 0, 0.16 * s); } return g;
}
const LASH = new THREE.MeshBasicMaterial({ color: '#0b0808', side: THREE.DoubleSide });
const SIDE = 22, BALL = new THREE.SphereGeometry(1, 40, 28).rotateY(-Math.PI / 2);
function iris(color: string, slit: number) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, cx = W / 2, cy = H / 2; g.fillStyle = '#ece4da'; g.fillRect(0, 0, W, H); const sg = g.createRadialGradient(cx, cy, 60, cx, cy, 230); sg.addColorStop(0, '#efe9e200'); sg.addColorStop(1, '#c4756699'); g.fillStyle = sg; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#b3473a66'; for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28; let x = cx + Math.cos(a) * 230, y = cy + Math.sin(a) * 210; g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x -= Math.cos(a) * 17 + (Math.random() - 0.5) * 14; y -= Math.sin(a) * 16 + (Math.random() - 0.5) * 14; g.lineTo(x, y); } g.stroke(); }
  const R = 80, col = new THREE.Color(color), ig = g.createRadialGradient(cx, cy, 10, cx, cy, R); ig.addColorStop(0, '#' + col.clone().lerp(new THREE.Color('#d9a441'), 0.35).getHexString()); ig.addColorStop(0.55, color); ig.addColorStop(0.86, '#' + col.clone().multiplyScalar(0.5).getHexString()); ig.addColorStop(1, '#16110f'); g.fillStyle = ig; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  for (let i = 0; i < 180; i++) { const a = Math.random() * 6.28, r0 = 30 + Math.random() * 12, r1 = 50 + Math.random() * 26; g.strokeStyle = Math.random() < 0.5 ? '#ffffff30' : '#0000003c'; g.lineWidth = 1 + Math.random() * 1.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a + 0.05) * r1, cy + Math.sin(a + 0.05) * r1); g.stroke(); }
  g.fillStyle = '#070505'; g.beginPath(); g.ellipse(cx, cy, 30 - slit * 21, 30 + slit * 34, 0, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
