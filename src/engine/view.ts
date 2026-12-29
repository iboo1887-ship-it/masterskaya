// Сцена: свет, пол, существо, глаза, волосы, отростки, метки костей.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Body, hex } from '../creature/body';
import { headLayout } from '../creature/field';
import { Gait, type Mode } from '../creature/gait';
import { boneDist, radiusAt, type Rest } from '../creature/skeleton';
import type { Doc, V3 } from '../creature/types';
import { furMaterial, skinMaterial, uniforms, type Uni } from './materials';
import { GrowthMesh } from './growths';

const SHELLS = 18;
interface Eye { group: THREE.Group; ball: THREE.Mesh; up: THREE.Group; low: THREE.Group; open: number; tilt: number }

export class View {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60); controls: OrbitControls;
  body!: Body; root = new THREE.Group(); mode: Mode = 'idle'; growths: GrowthMesh[] = []; gait!: Gait;
  private skin: THREE.SkinnedMesh | null = null; private fur: THREE.SkinnedMesh | null = null; private bones: THREE.Bone[] = []; private eyes: Eye[] = []; private strands: THREE.Mesh[] = [];
  private u: Uni = uniforms(); private fu: Uni = { f_hair: { value: new THREE.Color() }, f_body: { value: new THREE.Color() }, f_thick: { value: 0.4 }, f_fall: { value: 0.5 }, f_curl: { value: 0.2 } };
  private skinMat = skinMaterial(this.u); private furMat = furMaterial(this.u, this.fu);
  private floor: THREE.Mesh; private floorTex: THREE.Texture; private look = { x: 0, y: 0 }; private blink = 2; private clock = performance.now();
  private fly: { p: THREE.Vector3; t: THREE.Vector3 } | null = null; private headKey = '';

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const bg = new THREE.Color('#bdb5a7'); this.scene.background = bg; this.scene.fog = new THREE.Fog(bg, 8, 18);
    const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.42;
    const key = new THREE.DirectionalLight('#fff0dc', 2.5); key.position.set(2.2, 4.2, 3.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 5;
    Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.6, bottom: -2.2, near: 0.5, far: 11 });
    const rim = new THREE.DirectionalLight('#9fc4e0', 1.5); rim.position.set(-3, 2.6, -3);
    this.scene.add(key, rim, this.root);
    this.floorTex = this.grid(); this.floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshStandardMaterial({ map: this.floorTex, roughness: 0.95 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.camera.position.set(0.9, 1.35, 4.3); this.controls = new OrbitControls(this.camera, canvas); this.controls.target.set(0, 0.92, 0); this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.minDistance = 0.25; this.controls.maxDistance = 9;
    this.controls.addEventListener('start', () => (this.fly = null));
    addEventListener('pointermove', (e) => { this.look.x = (e.clientX / innerWidth) * 2 - 1; this.look.y = 1 - (e.clientY / innerHeight) * 2; });
  }
  private grid() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    g.fillStyle = '#b3ab9c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#a0978799'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256); g.lineWidth = 1; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(32, 32); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  resize(w: number, h: number) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frame(what: 'body' | 'face') {
    const h = this.body.doc.body.height, R = this.body.rest.find((r) => r.tag === 'head'), wide = this.camera.aspect < 0.8 ? 1.35 : 1;
    if (what === 'face' && R) { const s = R.len / 0.21, y = R.a[1] - this.body.minY + 0.1 * s; this.fly = { t: new THREE.Vector3(R.a[0], y, R.a[2]), p: new THREE.Vector3(R.a[0] + 0.26 * s, y + 0.03 * s, R.a[2] + 0.72 * s * wide) }; }
    else this.fly = { t: new THREE.Vector3(0, h * 0.5, 0), p: new THREE.Vector3(h * 0.6, h * 0.72, h * 2.25 * wide) };
  }

  /** Цвета и кожа обновляются без пересборки формы. */
  paint(doc: Doc) {
    for (const k in doc.skin) if (this.u['u_' + k]) this.u['u_' + k].value = doc.skin[k];
    this.u.u_wrinkles.value = Math.min(1, doc.skin.wrinkles + Math.max(0, (doc.body.age - 45) / 45) * 0.7); this.u.u_h.value = doc.body.height / 1.75;
    this.u.u_cloth.value.set(doc.colors.cloth); this.u.u_metal.value.set(doc.colors.metal); this.u.u_mana.value.set(doc.colors.mana);
    const grey = Math.max(0, Math.min(0.85, (doc.body.age - 45) / 35)), g = new THREE.Color('#b9b5ae');
    this.fu.f_hair.value.set(doc.colors.hair).lerp(g, grey); this.fu.f_body.value.set(doc.colors.fur).lerp(g, grey * 0.8);
    this.fu.f_thick.value = doc.hair.thick; this.fu.f_fall.value = doc.hair.fall; this.fu.f_curl.value = doc.hair.curl;
    for (const s of this.strands) (s.material as THREE.MeshStandardMaterial).color.copy(this.fu.f_hair.value);
  }

  build(doc: Doc, quality: number) {
    const body = new Body(doc, quality); this.body = body;
    const phase = this.gait ? { p: this.gait.phase, t: this.gait.time, a: this.gait.amount } : null;
    this.growths.forEach((g) => g.dispose()); this.growths = [];
    for (const m of [this.skin, this.fur]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.skeleton.dispose(); }
    this.bones.forEach((b) => b.removeFromParent());
    this.bones = body.rest.map(() => new THREE.Bone());
    body.rest.forEach((r, i) => { const b = this.bones[i], P = r.parent >= 0 ? body.rest[r.parent].a : [0, 0, 0]; b.position.set(r.a[0] - P[0], r.a[1] - P[1], r.a[2] - P[2]); if (r.parent >= 0) this.bones[r.parent].add(b); });
    this.root.add(this.bones[0]); this.root.position.y = 0; this.root.updateMatrixWorld(true);
    const sk = new THREE.Skeleton(this.bones), geo = new THREE.BufferGeometry(), A = (a: any, n: number) => new THREE.BufferAttribute(a, n);
    geo.setAttribute('position', A(body.pos, 3)); geo.setAttribute('normal', A(body.normal, 3)); geo.setAttribute('color', A(body.color, 3)); geo.setAttribute('aux', A(body.aux, 4)); geo.setAttribute('fur', A(body.fur, 3));
    geo.setAttribute('skinIndex', A(body.skinIndex, 4)); geo.setAttribute('skinWeight', A(body.skinWeight, 4)); geo.setIndex(A(body.index, 1));
    this.skin = new THREE.SkinnedMesh(geo, this.skinMat); this.skin.frustumCulled = false; this.skin.castShadow = this.skin.receiveShadow = true; this.root.add(this.skin); this.skin.bind(sk);
    this.fur = null; this.refreshFur();
    this.root.position.y = -body.minY; this.gait = new Gait(this.bones, body.rest, doc); if (phase) { this.gait.phase = phase.p; this.gait.time = phase.t; this.gait.amount = phase.a; }
    this.buildEyes(doc); this.buildStrands(doc); this.buildGrowths(doc); this.paint(doc);
  }
  buildGrowths(doc: Doc) {
    this.growths.forEach((g) => g.dispose()); this.growths = [];
    for (const g of doc.growths) { const i = this.body.bone.get(g.b); if (i === undefined) continue; const m = new GrowthMesh(g, this.body, this.body.rest[i], hex(doc.colors.skin)); this.bones[i].add(m.mesh); this.growths.push(m); }
  }
  refreshFur() {
    if (this.fur) { this.fur.removeFromParent(); this.fur.geometry.dispose(); this.fur = null; }
    const b = this.body, ix = b.index, keep: number[] = [];
    for (let t = 0; t < ix.length; t += 3) { const x = ix[t], y = ix[t + 1], z = ix[t + 2]; if (b.fur[x * 3] + b.fur[y * 3] + b.fur[z * 3] > 0.03 && (b.aux[x * 4] < 0 || b.aux[y * 4] < 0 || b.aux[z * 4] < 0)) keep.push(x, y, z); }
    if (!keep.length || !this.skin) return;
    const g = new THREE.InstancedBufferGeometry(), s = this.skin.geometry; for (const k of ['position', 'normal', 'fur', 'aux', 'skinIndex', 'skinWeight']) g.setAttribute(k, s.getAttribute(k));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(keep), 1)); g.instanceCount = SHELLS; g.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => (i + 0.6) / SHELLS), 1));
    this.fur = new THREE.SkinnedMesh(g as any, this.furMat); this.fur.frustumCulled = false; this.fur.receiveShadow = true; this.root.add(this.fur); this.fur.bind(this.skin.skeleton, this.skin.bindMatrix);
  }
  /** После мазка кистью на видеокарту уходят только изменённые данные. */
  touched(kind: 'shape' | 'color' | 'hair') {
    const g = this.skin!.geometry; const up = (k: string) => ((g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true);
    if (kind === 'shape') { up('position'); up('normal'); up('aux'); } if (kind === 'color') up('color'); if (kind === 'hair') { up('fur'); }
  }
  brush(p: V3 | null, r = 0) { const b = this.u.u_brush.value as THREE.Vector4; if (p) b.set(p[0], p[1], p[2], r * this.u.u_h.value); else b.w = 0; }

  private buildEyes(doc: Doc) {
    this.eyes.forEach((e) => e.group.removeFromParent()); this.eyes = [];
    const F = doc.face, key = [doc.colors.eye, F.slit].join(); if (key !== this.headKey) { this.headKey = key; this.irisTex?.dispose(); this.irisTex = this.iris(doc.colors.eye, F.slit); }
    const mat = new THREE.MeshPhysicalMaterial({ map: this.irisTex, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, emissive: new THREE.Color(doc.colors.eye), emissiveMap: this.irisTex, emissiveIntensity: F.eyeGlow * 2.4 });
    this.body.rest.forEach((R, i) => {
      if (R.tag !== 'head') return;
      const L = headLayout(doc, R);
      for (const sd of [1, -1]) {
        const e = L.eye(sd), r = e.r * L.s, group = new THREE.Group(), ball = new THREE.Mesh(this.ballGeo, mat); ball.scale.setScalar(r * 0.97);
        const c = new THREE.Vector3(...L.at(e.x, e.y, e.z)).sub(new THREE.Vector3(...R.a)); group.position.copy(c);
        const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...R.X), new THREE.Vector3(...R.Y), new THREE.Vector3(...R.Z)); group.quaternion.setFromRotationMatrix(m);
        const sc = hex(doc.colors.skin), lid = new THREE.MeshStandardMaterial({ color: new THREE.Color(sc[0] * 0.94, sc[1] * 0.84, sc[2] * 0.82), roughness: 0.6, side: THREE.DoubleSide });
        const mk = (s: number) => { const g = new THREE.Group(), q = new THREE.Mesh(this.lidGeo, lid); q.scale.set(r * 1.05, r * 1.05 * s, r * 1.05); q.receiveShadow = true; g.add(q);
          if (s > 0) { const lash = new THREE.Mesh(this.lashGeo, this.lashMat); lash.scale.setScalar(r * 1.06); g.add(lash); } return g; };
        const up = mk(1), low = mk(-1); group.add(ball, up, low); group.rotateZ(sd * F.eyeT * 0.28); this.bones[i].add(group);
        this.eyes.push({ group, ball, up, low, open: 1 - F.lid, tilt: 0 });
      }
    });
  }
  private irisTex?: THREE.Texture;
  private ballGeo = new THREE.SphereGeometry(1, 40, 28).rotateY(-Math.PI / 2); private lidGeo = new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  private lashGeo = new THREE.TorusGeometry(1, 0.05, 6, 40, Math.PI * 0.8).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.1); private lashMat = new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.9 });
  private iris(color: string, slit: number) {
    const W = 1024, Hh = 512, c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d')!; g.fillStyle = '#e9e1d8'; g.fillRect(0, 0, W, Hh);
    const cx = W / 2, cy = Hh / 2, sg = g.createRadialGradient(cx, cy, 60, cx, cy, 230); sg.addColorStop(0, '#efe9e200'); sg.addColorStop(1, '#c98a7a88'); g.fillStyle = sg; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = '#b3473a55'; for (let i = 0; i < 36; i++) { let a = Math.random() * 6.28, x = cx + Math.cos(a) * 220, y = cy + Math.sin(a) * 200; g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x -= Math.cos(a) * 16 + (Math.random() - 0.5) * 14; y -= Math.sin(a) * 15 + (Math.random() - 0.5) * 14; g.lineTo(x, y); } g.stroke(); }
    const R = 82, col = new THREE.Color(color), ig = g.createRadialGradient(cx, cy, 10, cx, cy, R); ig.addColorStop(0, '#' + col.clone().lerp(new THREE.Color('#d9a441'), 0.35).getHexString()); ig.addColorStop(0.55, color); ig.addColorStop(0.86, '#' + col.clone().multiplyScalar(0.55).getHexString()); ig.addColorStop(1, '#16110f'); g.fillStyle = ig; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    for (let i = 0; i < 170; i++) { const a = Math.random() * 6.28, r0 = 30 + Math.random() * 12, r1 = 50 + Math.random() * 26; g.strokeStyle = Math.random() < 0.5 ? '#ffffff2e' : '#0000003a'; g.lineWidth = 1 + Math.random() * 1.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a + 0.05) * r1, cy + Math.sin(a + 0.05) * r1); g.stroke(); }
    g.fillStyle = '#070505'; g.beginPath(); g.ellipse(cx, cy, 31 - slit * 22, 31 + slit * 34, 0, 0, 7); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }

  /** Длинные волосы: отдельные пряди, которые падают вниз и огибают голову, шею и плечи. */
  private buildStrands(doc: Doc) {
    this.strands.forEach((s) => { s.removeFromParent(); s.geometry.dispose(); (s.material as THREE.Material).dispose(); }); this.strands = [];
    const h = doc.hair, H = doc.body.height / 1.75; if (h.headLen < 0.06 || h.head < 0.05) return;
    const b = this.body; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    b.rest.forEach((R, bi) => {
      if (R.tag !== 'head') return;
      const roots: number[] = []; for (let i = 0; i < b.n; i++) if (b.fur[i * 3 + 2] === 1 && b.fur[i * 3] > 0.4 && b.skinIndex[i * 4] === bi) roots.push(i);
      if (!roots.length) return;
      const count = Math.min(roots.length, Math.round(2600 * h.head)), SEG = 14, pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], s = R.len / 0.21, o = { t: 0 };
      const near = b.rest.filter((r) => ['neck', 'chest', 'clav', 'spine', 'uarm'].includes(r.tag)), cen = new THREE.Vector3(R.a[0], R.a[1] + 0.125 * s, R.a[2] - 0.01 * s), er = new THREE.Vector3(0.08 * doc.face.skullW, 0.097 * doc.face.skullH, 0.1 * (0.5 + 0.5 * doc.face.skullL)).multiplyScalar(s);
      for (let k = 0; k < count; k++) {
        const v = roots[Math.floor((k + rnd()) / count * roots.length)] * 3, p = new THREE.Vector3(b.pos[v], b.pos[v + 1], b.pos[v + 2]), n = new THREE.Vector3(b.normal[v], b.normal[v + 1], b.normal[v + 2]);
        const L = h.headLen * s * (0.72 + 0.28 * rnd()), st = L / SEG, part = p.x - R.a[0] > 0 ? 1 : -1, d = n.clone().multiplyScalar(0.55).add(new THREE.Vector3(part * 0.55, 0.12, -0.5)).normalize(), wd = (0.0021 + 0.0022 * h.thick) * s * (0.8 + 0.5 * rnd()), ph = Math.floor(rnd() * 9) * 0.7, tone = 0.6 + 0.55 * rnd(), lift = (0.002 + 0.012 * rnd()) * s, b0 = pos.length / 3;
        for (let q = 0; q <= SEG; q++) {
          const t = q / SEG;
          if (q) {
            d.lerp(new THREE.Vector3(part * 0.05, -1, -0.1), 0.24 + 0.2 * h.fall).normalize(); p.addScaledVector(d, st);
            const e = p.clone().sub(cen), m = Math.sqrt((e.x / (er.x + lift)) ** 2 + (e.y / (er.y + lift)) ** 2 + (e.z / (er.z + lift)) ** 2); if (m < 1) { p.copy(cen).addScaledVector(e, 1 / Math.max(m, 0.05)); }
            // лицо остаётся открытым
            const fz = p.z - (R.a[2] + 0.028 * s), ey = (p.y - R.a[1]) / s; if (fz > 0 && ey < 0.16 && ey > -0.06) { p.z -= fz * 0.75; const mx = 0.074 * doc.face.skullW * s + lift; if (Math.abs(p.x - R.a[0]) < mx) p.x = R.a[0] + part * mx; }
            for (const r of near) { const dd = boneDist(r, p.x, p.y, p.z, o), gap = lift + 0.02 * H * (r.tag === 'chest' || r.tag === 'clav' ? 1 : 0.5); if (dd < gap) { const c = [0, 1, 2].map((a) => r.a[a] + r.Y[a] * r.len * o.t), out = new THREE.Vector3(p.x - c[0], p.y - c[1], p.z - c[2]); if (r.tag === 'chest' || r.tag === 'spine') { out.x *= 0.35; out.z = (out.z || -0.01) - 0.02 * H; } p.addScaledVector(out.normalize(), gap - dd); } }
          }
          const cw = h.curl * 0.012 * s * t, x = p.x + Math.sin(t * 9 * (0.6 + L * 3) + ph) * cw, z = p.z + Math.cos(t * 9 * (0.6 + L * 3) + ph) * cw;
          const out = new THREE.Vector3(x - cen.x, (p.y - cen.y) * 0.2, z - cen.z).normalize(), side = new THREE.Vector3().crossVectors(d, out).normalize().multiplyScalar(wd * (1 - t * 0.75)), nn = out.clone().addScaledVector(side.clone().normalize(), 0.5 * (rnd() - 0.5)).normalize(), c = tone * (0.35 + 0.7 * Math.min(1, t * 3));
          pos.push(x - side.x - R.a[0], p.y - side.y - R.a[1], z - side.z - R.a[2], x + side.x - R.a[0], p.y + side.y - R.a[1], z + side.z - R.a[2]); nor.push(nn.x, nn.y, nn.z, nn.x, nn.y, nn.z); col.push(c, c, c, c, c, c);
          if (q) { const a = b0 + q * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); }
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.68, envMapIntensity: 0.6 })); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.bones[bi].add(m); this.strands.push(m);
    });
  }

  tick() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.clock) / 1000); this.clock = now; this.u.u_time.value = now / 1000;
    if (!this.body) return;
    this.gait.update(dt, this.mode, this.look);
    this.floor.position.z = -((this.dist = (this.dist + this.gait.speed * dt) % 1));
    this.blink -= dt; if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 4;
    const close = this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0;
    for (const e of this.eyes) {
      const lx = this.mode === 'pose' ? 0 : this.look.x * 0.32, ly = this.mode === 'pose' ? 0 : this.look.y * 0.2, o = e.open * (1 - close);
      e.ball.rotation.set(-ly, lx, 0); e.up.rotation.x = -(0.02 + o * 0.5 + ly * 0.35) + close * 0.35; e.low.rotation.x = 0.06 + o * 0.3;
    }
    for (const g of this.growths) if (g.g.kind === 'tentacle' && this.mode !== 'pose') g.shape(now / 1000);
    if (this.fly) { this.camera.position.lerp(this.fly.p, 0.14); this.controls.target.lerp(this.fly.t, 0.14); if (this.camera.position.distanceTo(this.fly.p) < 0.004) this.fly = null; }
    this.controls.update(); this.renderer.render(this.scene, this.camera);
  }
  private dist = 0;

  // ---------- экран и пространство ----------
  ray(x: number, y: number): { o: V3; d: V3; r: THREE.Raycaster } {
    const b = this.renderer.domElement.getBoundingClientRect(), r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.camera);
    const o = r.ray.origin; return { o: [o.x, o.y - this.root.position.y, o.z], d: r.ray.direction.toArray() as V3, r };
  }
  screen(p: V3): { x: number; y: number } { const b = this.renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3(p[0], p[1] + this.root.position.y, p[2]).project(this.camera); return { x: b.left + (v.x + 1) / 2 * b.width, y: b.top + (1 - v.y) / 2 * b.height }; }
  /** Точка под курсором в плоскости экрана, проходящей через p. */
  onPlane(x: number, y: number, p: V3): V3 { const { o, d } = this.ray(x, y), n = this.camera.getWorldDirection(new THREE.Vector3()), k = ((p[0] - o[0]) * n.x + (p[1] - o[1]) * n.y + (p[2] - o[2]) * n.z) / (d[0] * n.x + d[1] * n.y + d[2] * n.z); return [o[0] + d[0] * k, o[1] + d[1] * k, o[2] + d[2] * k]; }
  boneRadius(R: Rest) { return radiusAt(R.r, 0.5); }
  shot(): string { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
}
