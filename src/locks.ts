// Причёска из объёмных прядей. Каждая прядь растёт из корня, обтекает голову и плечи, собирается с соседями и сходит в острый кончик.
import * as THREE from 'three';
import { add, clamp, cross, dot, hex, len, lerp, norm, smooth, sub, type V3 } from './math';
import type { Doc } from './doc';
import type { Skin } from './skin';
import { HAIRDOS } from './hairdo';
import { dirW, toLocal, toWorld } from './skeleton';
import { NOISE, hairU } from './shaders';
import { artU } from './art';
import { dressed, outfit, worn } from './wear';
import { capped, hooded } from './gear';

interface Ball { c: V3; r: V3; X: V3; Y: V3; Z: V3; head?: boolean }
interface Lock { path: V3[]; w: number; L: number; s: number; k: V3; layer: number; mana: number; beard: boolean }
/** Звеньев в пряди: длинным волосам нужно больше, иначе волна ломается. */
let N = 13; const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export function sculpt(d: Doc, sk: Skin, light: boolean): THREE.BufferGeometry | null {
  const H = sk.rs.find((r) => r.tag === 'head'); if (!H) return null; const f = H.len / 0.21 * H.k, D = HAIRDOS[d.hero.hair] ?? HAIRDOS[0], fall = d.hair.fall, balls: Ball[] = [], W = (p: V3) => toWorld(H, [p[0] * f, p[1] / 0.21, p[2] * f]), L = (p: V3): V3 => { const q = toLocal(H, p); return [q[0] / f, q[1] * 0.21, q[2] / f]; };
  const ball = (c: V3, r: V3, o: { X: V3; Y: V3; Z: V3 }, head = false) => balls.push({ c, r, X: o.X, Y: o.Y, Z: o.Z, head }); ball(W([0, 0.137, -0.012]), mul([0.0755, 0.0795, 0.0945], f), H, true); ball(W([0, 0.07, 0.01]), mul([0.061, 0.066, 0.066], f), H);
  for (const R of sk.rs) { if (R.tag === 'neck') ball(lerp(R.a, R.b, 0.4), [0.056 * R.k, R.len * 0.8, 0.058 * R.k], R); if (R.tag === 'chest') { const w = sk.rs.find((x) => x.tag === 'clav')?.len ?? 0.145; ball(toWorld(R, [0, 0.55, 0.008]), [w * 0.92, R.len * 0.62, 0.112 * R.k], R); } if (R.tag === 'clav') ball(toWorld(R, [0, 0.66, -0.01]), [0.05 * R.k, R.len * 0.72, 0.056 * R.k], R); }
  { const c = outfit(d).collar, R = sk.rs.find((r) => r.tag === 'neck'); if (worn(d) && c && R) ball(add(add(R.a, R.Y, 0.035), [0, 0, -0.03]), [0.108, 0.05 + 0.05 * c, 0.1], R); }
  const grand = d.hairs.some((h) => h.t === -1 && h.l > 0.55 * f), cloak = dressed.on && (d.gear?.cape ?? 0) > 0 && d.gear.cape < 6, tuck = hooded(d), flat = capped(d); N = grand ? 30 : 13;
  if (grand) for (const R of sk.rs) { if (R.tag === 'spine') ball(toWorld(R, [0, 0.5, 0]), [0.115 * R.k, R.len * 0.9, 0.095 * R.k], R); if (R.tag === 'pelvis') { ball(toWorld(R, [0, 0.2, -0.01]), [0.15 * R.k, 0.13, 0.115 * R.k], R); ball(toWorld(R, [0, -3, -0.01]), [0.17 * R.k, 0.34, 0.125 * R.k], R); } }
  const skirt = outfit(d).skirt > 0; const thick = (worn(d) ? 0.016 : 0.004) + (cloak ? 0.045 : 0) + (skirt && grand ? 0.03 : 0);
  const hit = (p: V3, o: number, B: Ball): V3 | null => { const q = sub(p, B.c), r = B.r.map((v) => v + o + (B.head ? 0 : thick)) as V3, e: V3 = [dot(q, B.X) / r[0], dot(q, B.Y) / r[1], dot(q, B.Z) / r[2]], m = len(e); if (m >= 1) return null; const k = 1 / Math.max(m, 0.08); return add(add(add(B.c, B.X, e[0] * k * r[0]), B.Y, e[1] * k * r[1]), B.Z, e[2] * k * r[2]); };
  // редкие ровные корни из густой посадки
  const roots: { p: V3; d: V3; l: number; c: number; w: number; k: V3; s: number; b: boolean; tie: boolean; q: V3 }[] = [], cells = new Map<string, V3[]>(), far = (p: V3, s: number) => { const g = (v: number) => Math.round(v / s), k = [g(p[0]), g(p[1]), g(p[2])]; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if ((cells.get([k[0] + x, k[1] + y, k[2] + z, s].join()) ?? []).some((o) => len(sub(o, p)) < s)) return false; const q = [...k, s].join(); cells.set(q, [...(cells.get(q) ?? []), p]); return true; };
  const size = (light ? 1.5 : 1) * f; for (const h of d.hairs) {
    if (h.b !== H.id || h.t === undefined) continue; const beard = h.t === 0, tie = h.t > 0 && !D.tuft, w0 = toWorld(H, h.p), q = L(w0); if (!beard && tuck && (tie || q[2] < 0.045 || Math.abs(q[0]) < 0.012)) continue; if (!beard && dressed.on && d.gear?.hat === 6 && !tie) continue; if (!beard && flat && (q[1] > 0.168 || (h.l < 0.03 * f && q[1] > 0.15))) continue; const tiny = h.l < 0.016 * f, s = (beard ? 0.0042 + h.l * 0.04 : tiny ? 0.0052 : D.tuft ?? (h.l < 0.07 * f ? 0.0098 : q[1] > 0.165 ? 0.0086 : 0.0108)) * size; if (!tie && !far(w0, s)) continue;
    const v = sk.snap(w0), n = v >= 0 ? sk.nrm(v) : H.Y, p = v >= 0 ? add(sk.at(v), n, -0.0015) : w0; roots.push({ p, d: norm(dirW(H, h.d)), l: !beard && tuck ? Math.min(h.l, 0.24 * f) : h.l, c: Math.abs(h.c), w: tie ? h.t : s * (tiny ? 0.8 : beard ? 1.25 : D.tuft ? 0.95 : 1.22), k: hex(h.k), s: h.s, b: beard, tie, q });
  }
  if (!roots.length) return null; const down: V3 = [0, -1, 0], locks: Lock[] = [];
  /** Отводит прядь от лица в стороны. */
  const aside = (p: V3, x0: number, s: number, v: V3, low = false) => { const q = L(p), z = smooth(0.0, 0.035, q[2]) * (low ? smooth(0.136, 0.116, q[1]) * 0.8 : smooth(0.172, 0.15, q[1])) * smooth(-0.3, -0.2, q[1]); if (z <= 0) return { p, v }; const sg = D.part !== undefined ? (x0 > D.part ? 1 : -1) : x0 < 0 ? -1 : 1, gap = 0.058 + 0.012 * s - q[0] * sg; return gap > 0 ? { p: W([q[0] + sg * gap * z, q[1], q[2] - gap * z * 0.35]), v: norm(add(v, H.X, sg * 0.35 * z)) } : { p, v }; };
  for (const r of roots) {
    const long = smooth(0.05, 0.2, r.l / f), path: V3[] = [r.p], h = r.l / N, lay = (0.0025 + (0.004 + 0.013 * long) * (0.35 * r.s + 0.65 * smooth(0.06, 0.2, r.q[1]))) * f, bang = !!D.bang && r.q[2] > 0.03; let p = r.p, v = r.d;
    for (let i = 0; i < N; i++) {
      const t = i / N, turn = clamp(h / (0.05 * f) * (r.tie ? 0.55 : 1) * (0.12 + 1.5 * fall * (0.25 + 0.75 * long)) * (0.5 + t)); v = norm(lerp(v, r.b ? norm([v[0] * 0.3, -1, v[2] * 0.4 + 0.1]) : down, Math.min(0.9, turn))); p = add(p, v, h);
      for (const B of balls) { if (r.b && B.head) continue; const o = B.head ? lay * Math.min(1, (i + 1) / 2.5) : lay * 0.7, n = hit(p, o, B); if (n) { const u = norm(sub(n, p)), k = dot(v, u); if (k < 0) v = norm(add(v, u, -k)); p = n; } }
      if (!r.b && !bang && r.l > 0.07 * f) { const m = aside(p, r.q[0], r.s, v); p = m.p; v = m.v; }
      path.push(p);
    }
    locks.push({ path, w: r.w, L: r.l, s: r.s, k: r.k, layer: clamp(lay / (0.018 * f)), mana: r.tie || !D.ties ? 1 : 0.35, beard: r.b });
  }
  // соседние пряди тянутся к одной ведущей: получаются клинья с острыми концами
  const lead: number[] = [], gap = 0.03 * f; locks.forEach((l, i) => { if (l.L > 0.03 * f && !lead.some((j) => locks[j].beard === l.beard && len(sub(locks[j].path[0], l.path[0])) < (l.beard ? gap * 0.45 : gap))) lead.push(i); });
  const base = locks.map((l) => l.path.slice()); locks.forEach((l, i) => {
    let b = -1, m = (l.beard ? 0.5 : 1.3) * gap; for (const j of lead) if (locks[j].beard === l.beard) { const q = len(sub(base[j][0], base[i][0])) + Math.abs(locks[j].L - l.L) * 0.1; if (q < m) { m = q; b = j; } } const ph = (b < 0 ? l.s : locks[b].s) * 6.28, curl = roots[i].c, off = sub(base[i][0], b < 0 ? base[i][0] : base[b][0]);
    l.path = base[i].map((p, k) => { const t = k / N; let q = p; if (b >= 0 && b !== i) q = lerp(p, add(base[b][k], off, 1 - 0.72 * t), 0.82 * smooth(0.05, 0.75, t)); return q; });
    for (let s = 0; s < 3; s++) l.path = l.path.map((p, k, a) => (k && k < N ? lerp(p, lerp(a[k - 1], a[k + 1], 0.5), 0.5) : p));
    if (curl > 0.03) { const T0 = norm(sub(l.path[N], l.path[0])), A = norm(cross(T0, Math.abs(T0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), B = cross(A, T0), cu = smooth(0.6, 1, curl) * smooth(0.16, 0.1, l.L / f), turns = l.L / f * (5 + (grand ? 4.5 : 8) * curl) + 2.1 * cu, R = Math.min((grand ? 0.03 : 0.022) * f, l.L * (0.11 + 0.09 * cu)) * curl; l.path = l.path.map((p, k) => { const t = k / N, e = R * smooth(0.02, 0.35, t), a = t * turns * 2.2 + ph * 0.5 + l.s * 0.9; return add(add(p, A, Math.cos(a) * e), B, Math.sin(a) * e); }); }
    const r = roots[i], low = !!D.bang && r.q[2] > 0.03; if (!r.b && r.l > 0.05 * f) { l.path = l.path.map((p, k) => (k ? aside(p, r.q[0], r.s, down, low).p : p)); l.path = l.path.map((p, k, a) => (k && k < N ? lerp(p, lerp(a[k - 1], a[k + 1], 0.5), 0.5) : p)); } if (!r.b) l.path = l.path.map((p, k) => { if (!k) return p; p = hit(p, 0.003 * f, balls[0]) ?? p; if (L(p)[1] > 0.07 && len(sub(p, balls[0].c)) < 0.125 * f) { const v = sk.snap(p); if (v >= 0) { const n = sk.nrm(v), e = dot(sub(p, sk.at(v)), n), m = (0.0022 + 0.004 * l.layer) * f * Math.min(1, k / 2); if (e < m) p = add(p, n, m - e); } } return p; });
  });
  const U = [-1, -0.5, 0, 0.5, 1], V = locks.length * (N + 1) * 5, pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), sid = new Float32Array(V * 3), tan = new Float32Array(V * 3), col = new Float32Array(V * 3), inf = new Float32Array(V * 4), idx = new Uint32Array(locks.length * N * 24); let a = 0, x = 0; const C = W([0, 0.11, -0.012]);
  for (const l of locks) {
    const a0 = a, big = l.L / f; for (let k = 0; k <= N; k++) {
      const t = k / N, p = l.path[k], T = norm(sub(l.path[Math.min(N, k + 1)], l.path[Math.max(0, k - 1)])), up = sub(p, C); up[1] *= p[1] < C[1] ? 0.1 : 1; const O = norm(add(up, T, -dot(up, T))), S = cross(T, O), w = l.w * (0.3 + 0.82 * smooth(0, 0.16, t)) * Math.pow(Math.max(0, 1 - Math.pow(t, l.beard ? 1.3 : 2)), 0.8) * (big > 0.55 ? 1.25 - 0.6 * smooth(0.45, 1, t) : 1) * (D.tuft && !l.beard ? 1 - 0.3 * t : 1) * (1 + 0.3 * (l.s - 0.5));
      for (const u of U) { pos.set(add(add(p, S, u * w), O, (1 - u * u) * w * 0.42), a * 3); nor.set(norm(add(O, S, u * 0.95)), a * 3); sid.set(mul(S, u), a * 3); tan.set(T, a * 3); col.set(l.k, a * 3); inf.set([t, l.s, l.layer, smooth(0.006, 0.05, big) * l.mana * (l.beard ? 0.7 : 1)], a * 4); a++; }
    }
    for (let k = 0; k < N; k++) for (let u = 0; u < 4; u++) { const q = a0 + k * 5 + u; idx.set([q, q + 1, q + 5, q + 5, q + 1, q + 6], x); x += 6; }
  }
  const g = new THREE.BufferGeometry(), A = (n: string, b: Float32Array, c: number) => g.setAttribute(n, new THREE.BufferAttribute(b, c)); A('position', pos, 3); A('normal', nor, 3); A('side', sid, 3); A('tang', tan, 3); A('tint', col, 3); A('info', inf, 4); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}

/** Материал прядей: тонкие волоски внутри, мягкий блик поперёк и мана на кончиках. */
export function lockMat(out = false) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...hairU, ...artU }, vertexShader: `attribute vec3 side,tang,tint; attribute vec4 info; uniform float uLine; varying vec3 vK,vN2,vT,vP; varying vec4 vI; varying float vu;
    void main(){ vec3 p=position; vI=info; vK=tint; vN2=normal; vT=tang; vu=dot(side,side)>.0?sign(dot(side,cross(tang,normal)))*length(side):0.; vec3 V=normalize(cameraPosition-p); ${out ? 'float e=length(side), ol=uLine*.00075*(.7+length(cameraPosition-p)); p+=side*ol*smoothstep(.0,.12,1.-info.x)-V*.0022; if(info.x>.97) p+=tang*ol*2.;' : ''} vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: out ? 'uniform vec3 pL; void main(){ gl_FragColor=vec4(pL*.8,1.); }' : `uniform vec3 pK,pM,pS,pR,pA,pB,u_key,u_rim; uniform float uG,uHg,u_shine; varying vec3 vK,vN2,vT,vP; varying vec4 vI; varying float vu; ${NOISE}
    void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN2), T=normalize(vT); if(dot(N,V)<0.) N=-N; float t=vI.x, s=vI.y, h=uHg*vI.w, d=length(cameraPosition-vP), fine=smoothstep(2.6,.5,d);
    float st=vn(vec3(vu*7.+s*50.,t*1.6,s*9.)), st2=vn(vec3(vu*26.+s*90.,t*2.2,s*5.)); float fib=mix(.5,st*.55+st2*.45,.45+.55*fine);
    vec3 c=mix(vK*(.72+.55*s)*1.15,pB*(.55+.5*s),h*.8*smoothstep(.0,.4,t)); c=mix(c,pA*.85,h*smoothstep(.42,.95,t+s*.22-.1)); c*=.62+.76*fib;
    float k=dot(N,normalize(u_key))*.5+.5; k=smoothstep(.28,.86,k+(fib-.5)*.22); vec3 o=c*mix(mix(pS,pM,.25),mix(pM,pK*1.15,smoothstep(.5,.75,k)),smoothstep(.08,.34,k));
    o*=mix(.38,1.,smoothstep(.0,.28,t+.18*vI.z))*mix(.72,1.,vI.z)*mix(.66,1.,smoothstep(1.,.62,abs(vu)));
    vec3 Hk=normalize(normalize(u_key)+V), Hr=normalize(normalize(u_rim)+V); float a1=dot(T,Hk)+(st-.5)*.16, a2=dot(T,Hr)+(st2-.5)*.12; float sp=pow(max(0.,1.-a1*a1),90.)*smoothstep(-.1,.4,dot(N,normalize(u_key))), sr=pow(max(0.,1.-a2*a2),26.)*smoothstep(-.1,.5,dot(N,normalize(u_rim)));
    o+=(c*1.5+.10)*pK*sp*(.35+.9*u_shine)*(.5+fib); o+=(c*.9+.07)*pR*sr*.95; float fr=pow(1.-abs(dot(N,V)),3.); o+=pR*fr*.10*(1.-t*.4);
    o+=mix(pB*.3,pA*1.75,smoothstep(.3,1.,t))*h*uG*1.05*smoothstep(.25,1.,t+s*.2)*(.55+.9*fib); gl_FragColor=vec4(o,1.); }` });
}
