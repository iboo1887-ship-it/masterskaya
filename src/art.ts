// Стиль мастерской: плоский цвет, тени ступенями, живой контур, свет от самой магии.
import * as THREE from 'three';
import { NOISE, hairU, skinU } from './shaders';
import type { Doc } from './doc';

type U = Record<string, { value: any }>;
/** key/mid/dark: чем умножается цвет на свету, в полутени и в тени. a и b: два ярких цвета палитры. */
export interface Palette { id: string; name: string; key: string; mid: string; dark: string; rim: string; line: string; line2: string; a: string; b: string; sky: [string, string, string]; far: string; near: string; shape: 'trees' | 'fire' | 'hall' | 'signs' }
export const PALETTES: Palette[] = [
  { id: 'night', name: 'Ночь', key: '#e2dbff', mid: '#8480d6', dark: '#2c2a72', rim: '#58b8e8', line: '#07081a', line2: '#3a2f86', a: '#19e3f2', b: '#7a45f5', sky: ['#080a1c', '#121b40', '#080c20'], far: '#0e1634', near: '#050714', shape: 'trees' },
  { id: 'fire', name: 'Пожар', key: '#ffd9b0', mid: '#cf7f62', dark: '#6b2b3a', rim: '#ffb04a', line: '#1a0708', line2: '#7a2412', a: '#ffa21f', b: '#c02bff', sky: ['#2a0f16', '#8f2a1a', '#ee6a22'], far: '#5c1d1a', near: '#1b090c', shape: 'fire' },
  { id: 'gold', name: 'Золото', key: '#fff0d2', mid: '#cfa27c', dark: '#6d4a4c', rim: '#ffe7b0', line: '#1c0f10', line2: '#7a4a24', a: '#ffd75e', b: '#ff6a3d', sky: ['#4a2f33', '#8a6248', '#c79a66'], far: '#6b4638', near: '#22151a', shape: 'hall' },
  { id: 'neon', name: 'Неон', key: '#ffe3ee', mid: '#c77fb4', dark: '#4c2f7e', rim: '#4fe0c8', line: '#0c0614', line2: '#6a1a5c', a: '#ff2f9e', b: '#2fe6c0', sky: ['#08060f', '#1c0f2e', '#4a1236'], far: '#150c22', near: '#07050c', shape: 'signs' },
];
export const palette = (id: string) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

const C = (v = '#fff') => ({ value: new THREE.Color(v) });
export const artU = {
  pK: C(), pM: C(), pS: C(), pR: C(), pL: C(), pL2: C(), pA: C(), pB: C(), pH: C(),
  uG: { value: 0.6 }, uF: { value: 0 }, uGp: { value: new THREE.Vector3() }, uLine: { value: 0.5 }, uRes: { value: new THREE.Vector2(1, 1) }, uCrack: { value: 0 }, uHalf: { value: 0 }, uNeck: { value: 9 }, uHg: { value: 0.7 }, uTime: { value: 0 }, uHug: { value: 1 },
};
/** Переносит выбор человека в отрисовку. */
export function setArt(d: Doc) {
  const p = palette(d.pal), L = d.look; artU.pK.value.set(p.key); artU.pM.value.set(p.mid); artU.pS.value.set(p.dark); artU.pR.value.set(p.rim); artU.pL.value.set(p.line); artU.pL2.value.set(p.line2);
  artU.pA.value.set(d.colors.a || p.a); artU.pB.value.set(d.colors.b || p.b); artU.pH.value.set(d.colors.half); artU.uG.value = L.glow; artU.uLine.value = L.line; artU.uF.value = Math.min(1, L.facet * 4); artU.uCrack.value = L.cracks; artU.uHalf.value = L.half; artU.uHg.value = L.hair;
}

const HEAD = 'uniform vec3 pK,pM,pS,pR,pA,pB,pH,uGp; uniform float uG,uF,uCrack,uHalf,uNeck,uTime; vec3 gG; float gS;\n' + NOISE;
/** Три источника света красятся в красный, зелёный и синий, поэтому шейдер видит каждый отдельно и сам решает, где лежит тень. */
const LIT = `{ float k=reflectedLight.directDiffuse.r*gS, b1=smoothstep(.16,.20,k), b2=smoothstep(.50,.54,k); vec3 V=normalize(vViewPosition), wn=inverseTransformDirection(normal,viewMatrix);
  vec3 c=gA*mix(pS,mix(pM,pK*1.12,b2),b1)*(.9+.2*clamp(k,0.,1.)); float fr=1.-abs(dot(normal,V)); float r=smoothstep(.34,.40,reflectedLight.directDiffuse.g*(.25+fr)); c+=(gA*.55+.10)*pR*r*mix(.45,1.,gS);
  vec3 d=uGp+vViewPosition; float nd=dot(normal,normalize(d)), at=1./(1.+dot(d,d)*4.); c+=(gA*.8+.10)*pA*(smoothstep(.05,.11,nd)*.5+smoothstep(.5,.56,nd)*.5)*at*uG*2.6;
  c+=(gA*.7+.05)*pB*smoothstep(.25,.33,-wn.y)*uG*.45; outgoingLight=c+gG; }
#include <opaque_fragment>`;
function art(u: U, vh: string, vb: string, fh: string, fc: string, facet: string, side: THREE.Side = THREE.FrontSide, colors = false) {
  const m = new THREE.MeshLambertMaterial({ side, vertexColors: colors }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, artU, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vh).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vb);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD + fh).replace('#include <color_fragment>', '#include <color_fragment>\n gG=vec3(0.); gS=1.;\n' + fc + '\nvec3 gA=diffuseColor.rgb; diffuseColor.rgb=vec3(1.);')
      .replace('#include <normal_fragment_maps>', `{ vec3 fl=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition))); normal=normalize(mix(normal,fl,${facet})); }`).replace('#include <opaque_fragment>', LIT);
  }; m.customProgramCacheKey = () => 'art' + vh + fc + facet; return m;
}

export const artBone = (sel = false) => art({}, 'attribute float ao; attribute float gris; varying float vAo,vGr; varying vec3 vP;', 'vAo=ao; vGr=gris; vP=position;', 'varying float vAo,vGr; varying vec3 vP;', `
  diffuseColor.rgb=vec3(.86,.78,.62)*(.93+.1*step(.5,vn(vP*40.))); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.62,.72),max(vGr,0.)*.8); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.05,.08),max(-vGr,0.)); gS=smoothstep(.3,.5,vAo); ${sel ? 'gG=pA*.45;' : ''}`, '0.');

export const artMuscle = (sel = false) => art({}, 'attribute vec4 info; attribute vec3 tint; varying vec4 vI; varying vec3 vT;', 'vI=info; vT=tint;', 'varying vec4 vI; varying vec3 vT;', `
  float a=vI.x*6.2832; vec2 ring=vec2(cos(a),sin(a)); float fas=vn(vec3(ring*(7.+3.*vI.w),vI.y*2.4+7.)); float m=smoothstep(.42,.5,vI.z+(fas-.5)*.7);
  vec3 red=vT*1.5*mix(vec3(.66,.5,.62),vec3(1.08),step(.46,fas)); red=mix(red,red*vec3(.7,.5,.75),clamp(vI.w-1.,0.,4.)*.14); diffuseColor.rgb=mix(vec3(.84,.78,.72)*(.86+.18*step(.5,fas)),red,m); ${sel ? 'gG=pA*.4;' : ''}`, '0.');

const SKV = 'attribute vec4 wear; varying vec4 vW; attribute float mask,ao,suit,lum; attribute vec4 root; varying float vM,vAo,vSu,vL; varying vec4 vR; varying vec3 vP;', SKB = 'vW=wear; vM=mask; vAo=ao; vSu=suit; vL=lum; vR=root; vP=position; transformed+=objectNormal*max(.0028*smoothstep(-.02,.25,suit),max(max(.010*smoothstep(-.05,.30,wear.x),.0042*smoothstep(-.05,.25,wear.y)),max(.0085*smoothstep(-.05,.30,wear.z),.0042*smoothstep(-.05,.25,wear.w))));';
const CUT = 'float rag=vn(vP*60.), e=vM-.5+(rag-.5)*.2; if(e<0.) discard; if(u_see<.99&&h13(floor(gl_FragCoord.xyz*vec3(1.,1.,0.))+3.)>u_see) discard;';
export const artSkin = (wu: U) => art({ ...skinU, ...wu }, SKV, SKB, 'varying vec4 vW; uniform vec3 cCoat,cLin,cTrim,cBoot,cPants; varying float vM,vAo,vSu,vL; varying vec4 vR; varying vec3 vP; uniform vec3 u_cloth; uniform float u_veins,u_freckles,u_scales,u_wrinkles,u_see; uniform vec4 u_brush;', CUT + `
  vec3 sk=diffuseColor.rgb; float jag=(vn(vP*26.)-.5)*.018+(vn(vP*9.)-.5)*.02, hf=uHalf>.5&&(uHalf>1.5||vP.y>uNeck)?step(0.,vP.x+jag*(vP.y>uNeck?.35:1.)):0.; sk=mix(sk,pH*(.35+.65*dot(sk,vec3(.34))/max(.2,dot(sk,vec3(.34)))),hf);
  sk*=.95+.09*step(.52,vn(vP*13.));
  if(u_freckles>.01){ vec3 ip=floor(vP*120.), fp=fract(vP*120.); sk*=1.-.4*step(length(fp-h33(ip)*.5-.25),.26)*step(1.-u_freckles*.6,h13(ip+7.)); }
  if(u_veins>.2&&vP.y<uNeck) sk=mix(sk,sk*vec3(.62,.6,1.),step(abs(vn(vP*vec3(30.,13.,30.)+vn(vP*18.)*1.4)-.5),.022*u_veins)*.7);
  if(u_wrinkles>.15) sk*=1.-.35*step(abs(vn(vP*vec3(15.,90.,15.))-.5),.035*u_wrinkles);
  if(u_scales>.01){ vec2 cl=cell(vP*vec3(52.,42.,52.)); sk*=mix(1.,mix(.55,1.1,step(.09,cl.y-cl.x)),u_scales); }
  sk=mix(sk,vR.rgb,smoothstep(.3,.55,vR.a)); gS=smoothstep(.34,.52,vAo);
  float su=step(0.,vSu); sk=mix(sk,u_cloth,su); gG+=pA*su*(1.-step(.2,vSu))*uG*1.1;
  { float ld=-1.; vec3 lc=sk; if(vW.y>0.){lc=cPants;ld=vW.y;} if(vW.z>0.){lc=cBoot;ld=vW.z;} if(vW.w>0.){lc=cBoot*1.3;ld=vW.w;} if(vW.x>0.){lc=cCoat;ld=vW.x;} if(ld>0.){ sk=mix(lc*(.9+.25*step(.5,vn(vP*26.))),cTrim*.7,step(ld,.5)*(vW.x>0.?.9:.3)); gG*=0.; } }
  float gl=smoothstep(.34,.44,vL); sk=mix(sk,pA*.6,gl); gG+=pA*gl*(.4+2.2*uG);
  if(uCrack>.01){ vec3 q=vP*7.5+(vec3(vn(vP*16.),vn(vP*16.+9.),vn(vP*16.+17.))-.5)*.9; vec2 cl=cell(q); float w=(cl.y-cl.x), on=smoothstep(.62-.5*uCrack,.72-.5*uCrack,vn(vP*3.1+3.))*(1.-su)*(uHalf>.5?max(hf,.0):1.); float ln=(1.-smoothstep(.022,.04,w))*on; sk=mix(sk,pA*.5,ln); gG+=pA*ln*(.35+2.4*uG)+pA*(1.-smoothstep(.0,.3,w))*on*.10*uG; }
  if(e<.05) sk=vec3(.34,.03,.06); if(!gl_FrontFacing) sk=vec3(.3,.04,.09); diffuseColor.rgb=sk;
  if(u_brush.w>0.){ float bd=length(vP-u_brush.xyz)/u_brush.w; gG+=vec3(1.,.72,.3)*smoothstep(.05,.0,abs(bd-1.))*.8; }`, 'uF', THREE.DoubleSide, true);

/** Рога в рисунке. */
export const artHorn = (u: U) => art(u, 'attribute float glow; varying float vG;', 'vG=glow;', 'varying float vG; uniform vec3 hT; uniform float hG;', 'gG=hT*vG*hG*2.;', '0.', THREE.FrontSide, true);
/** Ткань в рисунке. */
export const artCloth = (a: { value: any }, b: { value: any }) => art({ uC: a, uL: b }, 'varying vec3 vP;', 'vP=position;', 'uniform vec3 uC,uL; varying vec3 vP;', 'diffuseColor.rgb=(gl_FrontFacing?uC:uL)*(.9+.25*step(.5,vn(vP*26.)));', '0.', THREE.DoubleSide);
/** Деталь со своим цветом в каждой точке. */
export const artTint = () => art({}, 'attribute vec3 color; varying vec3 vT;', 'vT=color;', 'varying vec3 vT;', 'diffuseColor.rgb=vT*1.15;', '0.', THREE.DoubleSide);
/** Простая поверхность сцены: подставка и кристаллы. */
export const artPlain = (c: string, crystal = false) => art({ uC: C(c) }, 'varying vec3 vP;', 'vP=position;', 'uniform vec3 uC; varying vec3 vP;', crystal ? 'diffuseColor.rgb=pA*.55; float y=vP.y*.5+.5; gG=mix(pB*.5,pA*1.5,y)*(.25+uG*1.1);' : 'diffuseColor.rgb=uC*pM;', '1.');

/** Контур: вывернутая оболочка. На свету тоньше и цветной, в тени толще и тёмный. */
export function hull(skin = false) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...artU, ...(skin ? skinU : {}) }, vertexShader: `uniform float uLine; uniform vec2 uRes; varying float vK; ${skin ? SKV : ''}\n${NOISE}\nvoid main(){ vec3 objectNormal=normal, transformed=position; ${skin ? SKB : ''}
    vec4 v=modelViewMatrix*vec4(transformed,1.); vec3 n=normalize(normalMatrix*normal), w=normalize(mat3(modelMatrix)*normal); vec4 wp=modelMatrix*vec4(transformed,1.); float k=dot(w,normalize(vec3(1.9,3.6,2.9))); vK=k;
    float px=uLine*(1.6+4.2/max(.35,-v.z))*mix(1.35,.5,smoothstep(-.3,.7,k))*(.65+.7*vn(wp.xyz*11.)); gl_Position=projectionMatrix*v; gl_Position.xy+=normalize(n.xy+1e-5)*px*gl_Position.w/uRes*min(1.,length(n.xy)*2.); gl_Position.z+=.00012*gl_Position.w; }`,
    fragmentShader: `uniform vec3 pL,pL2; varying float vK; ${skin ? 'varying float vM,vAo,vSu,vL; varying vec4 vR,vW; varying vec3 vP; uniform float u_see;\n' + NOISE : ''}\nvoid main(){ ${skin ? CUT : ''} gl_FragColor=vec4(mix(pL,pL2,smoothstep(.2,.8,vK)),1.); }` });
}

/** Волосы крупными прядями: ленты с изгибом, переходом цвета и светом на концах. */
export function artHair(out = false) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...hairU, ...artU }, vertexShader: `
  attribute vec3 iP,iN,iD,iK; attribute vec4 iQ; uniform float u_fall,uLine; uniform vec3 u_c[4],u_r[4]; uniform float uHug; varying vec3 vK,vW,vN2; varying float vt,vs,vx,vL,vG;
  void main(){ float t=position.y, L=iQ.x, w=iQ.y, cu=abs(iQ.z), sd=iQ.w; vG=step(0.,iQ.z); vec3 d=normalize(iD+iN*mix(.3,-.1,smoothstep(.05,.2,L))), p=iP-iN*.002; float st=L/8., n=t*8., hd=step(u_c[0].y-u_r[0].y*.42,iP.y);
    vec3 a=normalize(cross(d,abs(d.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), b=cross(d,a); float ph=uHug>.5?(iP.x+iP.z*.7)*26.+sd*1.3:sd*6.28;
    for(int i=0;i<8;i++){ float k=float(i); if(k>=n) break; float f=min(1.,n-k), grav=u_fall*clamp(L*7.,.04,1.); d=normalize(mix(d,vec3(0.,-1.,0.),min(.95,grav*(.3+.14*k)))); { vec3 h=u_c[0]-p; float up=smoothstep(-.02,.05,p.y-u_c[0].y+u_r[0].y*.35)*hd; d=normalize(d+normalize(h)*up*uHug*smoothstep(.05,.16,L)*.85); } p+=d*st*f;
      for(int q=0;q<4;q++){ vec3 r=u_r[q]+min(.003+.019*sd,L*.22), e=(p-u_c[q])/r; float m=length(e); if(m<1.){ vec3 np=u_c[q]+e/max(m,.05)*r; d=normalize(d+(np-p)/st*(q==0?.5:.25)); p=np; } }
      if(L>.07&&uHug>.5&&hd>.5){ vec3 e=(p-u_c[0])/u_r[0]; float fz=smoothstep(.15,.45,e.z)*smoothstep(.62,.30,e.y)*smoothstep(-2.4,-1.5,e.y); float sg=iP.x-u_c[0].x>.022*step(0.,iP.x)?1.:-1.; float need=u_r[0].x*(.80+.12*sd); float ox=(p.x-u_c[0].x)*sg; if(ox<need){ p.x+=sg*(need-ox)*fz; } p.z-=fz*.006; } }
    float am=(.25+cu)*min(L*.16,.03)*t, fr=3.+cu*mix(9.,5.,uHug); p+=(a*sin(t*fr+ph)+b*cos(t*fr+ph))*am; vec3 tn=normalize(d+(a*cos(t*fr+ph)-b*sin(t*fr+ph))*am*fr/max(L,.001)*.6);
    vec4 wp=modelMatrix*vec4(p,1.); vec3 V=normalize(cameraPosition-wp.xyz), s=normalize(cross(tn,V)); float pr=pow(max(0.,1.-t),.62)*(mix(.55,.85,smoothstep(.06,.14,L))+1.*smoothstep(0.,.3,t))*.95;
    ${out ? 'float ol=uLine*.0011*(1.2+2.2*length(cameraPosition-wp.xyz)/3.); wp.xyz+=s*position.x*(w*pr+ol*2.*(.3+pr))-V*.0035; if(position.y>.95) wp.xyz+=tn*ol*1.5;' : 'wp.xyz+=s*position.x*w*pr;'}
    vK=iK; vW=wp.xyz; vN2=normalize(iN*.45+normalize((p-u_c[0])*vec3(1.,.28,1.))+s*position.x*1.1); vt=t; vs=sd; vx=position.x; vL=L; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: out ? 'uniform vec3 pL; void main(){ gl_FragColor=vec4(pL,1.); }' : `uniform vec3 pK,pM,pS,pR,pA,pB,u_key,u_rim; uniform float uG,uHg; varying vec3 vK,vW,vN2; varying float vt,vs,vx,vL,vG;
    void main(){ vec3 N=normalize(vN2); float big=smoothstep(.006,.03,vL), h=uHg*big*mix(.35,1.,vG), tt=mix(vt*.35,vt,vG); vec3 c=mix(vK*(.8+.5*vs)*1.25,pB*.75,h*.75*smoothstep(.0,.35,tt)); c=mix(c,pA*.9,h*smoothstep(.38,.9,tt+vs*.25-.12));
    float k=dot(N,normalize(u_key)); vec3 o=c*mix(mix(pS,pM,.3),mix(pM,pK,smoothstep(.55,.6,k+vs*.15)),smoothstep(.05,.1,k+vs*.12)); o+=(c*.6+.05)*pR*smoothstep(.45,.5,dot(N,normalize(u_rim)));
    o*=1.-.35*step(.5,fract(vx*2.6+vs*3.))*step(tt,.8); o+=mix(pB*.35,pA*1.9,smoothstep(.3,1.,tt))*h*uG*1.15*smoothstep(.2,1.,tt+vs*.2); gl_FragColor=vec4(o,1.); }` });
}

/** Искры в воздухе. */
export function sparks() {
  const n = 90, p = new Float32Array(n * 3), s = new Float32Array(n); let q = 7; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { const a = r() * 6.28, d = 0.25 + r() * 1.1; p.set([Math.cos(a) * d, r() * 2.3, Math.sin(a) * d - 0.25], i * 3); s[i] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: artU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float s; uniform float uTime; uniform vec2 uRes; varying float vs; void main(){ vs=s; vec3 p=position; p.y=mod(p.y+uTime*(.03+.05*s),2.3); p.x+=sin(uTime*.5+s*30.)*.04; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=uRes.y*(.0035+.010*s*s*s)/max(.4,-v.z)*1.6; }',
    fragmentShader: 'uniform vec3 pA,pB; uniform float uG; varying float vs; void main(){ vec2 q=abs(gl_PointCoord-.5); if(q.x+q.y>.5) discard; gl_FragColor=vec4((vs<.3?pB:pA)*(.5+1.8*uG),1.); }' })); m.frustumCulled = false; return m;
}

/** Задник: тёмные плоские силуэты, чтобы существо читалось. */
export function backdrop(p: Palette, a: string, b: string) {
  const W = 1280, H = 800, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; let q = 11; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  const l = g.createLinearGradient(0, 0, 0, H); l.addColorStop(0, p.sky[0]); l.addColorStop(0.62, p.sky[1]); l.addColorStop(1, p.sky[2]); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const halo = (x: number, y: number, R: number, col: string, k: string) => { const o = g.createRadialGradient(x, y, 0, x, y, R); o.addColorStop(0, col + k); o.addColorStop(1, col + '00'); g.fillStyle = o; g.fillRect(0, 0, W, H); }; halo(W * 0.5, H * 0.45, 420, p.id === 'night' ? '#274a92' : p.sky[2], '88');
  const poly = (pts: number[][], f: string) => { g.fillStyle = f; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); }, mixc = (k: number) => '#' + new THREE.Color(p.far).lerp(new THREE.Color(p.near), k).getHexString();
  const leaf = (x: number, y: number, s: number, f: string) => { const t = r() * 6.28; poly([0, 1.1, 2.6, 3.7, 5].map((o, i) => [x + Math.cos(t + o) * s * (i % 2 ? 0.45 : 1), y + Math.sin(t + o) * s * (i % 2 ? 0.45 : 1)]), f); };
  if (p.shape === 'trees' || p.shape === 'fire') for (let L = 0; L < 3; L++) { const f = mixc(L / 2.4); for (let i = 0; i < 7 - L; i++) { let x = r() * W; if (L === 2 && Math.abs(x - W / 2) < W * 0.28) x = x < W / 2 ? r() * W * 0.16 : W - r() * W * 0.16; const w = 14 + L * 26 + r() * 22, k = (r() - 0.5) * 70; poly([[x - w * 0.5, -5], [x + w * 0.4, -5], [x + w * 0.5 + k * 0.4, H * 0.5], [x + w * 1.1 + k, H], [x - w * 1.1 + k, H], [x - w * 0.5 + k * 0.5, H * 0.45]], f); for (let j = 0; j < 2; j++) { const y = H * (0.12 + r() * 0.35), d = r() < 0.5 ? -1 : 1, e = 90 + r() * 120; poly([[x, y], [x + d * e, y - 60 - r() * 60], [x + d * e * 0.5, y - 14], [x, y + w * 0.5]], f); } } if (p.shape === 'trees') for (let i = 0; i < 120; i++) leaf(r() * W, r() < 0.5 ? r() * r() * H * 0.3 : H - r() * r() * H * 0.28, 12 + r() * 20, f); }
  if (p.shape === 'fire') for (let i = 0; i < 80; i++) leaf(r() * W, H * 0.3 + r() * H * 0.6, 3 + r() * 6, r() < 0.5 ? a : '#ff5a1f');
  if (p.shape === 'hall') { for (let L = 0; L < 2; L++) for (let i = 0; i < 6; i++) { const x = (i + 0.5) * W / 6 + (L ? 90 : 0), w = 34 + L * 34; if (L && Math.abs(x - W / 2) < 330) continue; const f = mixc(L * 0.8); poly([[x - w, H], [x - w * 0.8, 120], [x - w * 1.3, 90], [x - w * 1.3, 0], [x + w * 1.3, 0], [x + w * 1.3, 90], [x + w * 0.8, 120], [x + w, H]], f); } g.strokeStyle = a + '66'; g.lineWidth = 3; for (const R of [150, 168, 232]) { g.beginPath(); g.arc(W / 2, H * 0.3, R, 0, 7); g.stroke(); } for (let i = 0; i < 16; i++) { const t = i / 16 * 6.283; g.beginPath(); g.moveTo(W / 2 + Math.cos(t) * 168, H * 0.3 + Math.sin(t) * 168); g.lineTo(W / 2 + Math.cos(t) * 232, H * 0.3 + Math.sin(t) * 232); g.stroke(); } }
  if (p.shape === 'signs') { const vx = W / 2, vy = H * 0.56; poly([[0, 0], [vx - 60, vy - 90], [vx - 60, vy + 40], [0, H]], mixc(0.35)); poly([[W, 0], [vx + 60, vy - 90], [vx + 60, vy + 40], [W, H]], mixc(0.2)); poly([[0, H], [vx - 60, vy + 40], [vx + 60, vy + 40], [W, H]], mixc(0.7));
    for (let i = 0; i < 34; i++) { const z = Math.pow(r(), 1.6) * 0.95 + 0.05, s = r() < 0.5 ? -1 : 1, x = vx + s * (60 + z * 560) * (0.55 + r() * 0.4), y = vy - 60 - z * (120 + r() * 360), w = 8 + z * 42, h = w * (0.7 + r() * 1.8); g.globalAlpha = 0.35 + r() * 0.5; g.strokeStyle = g.fillStyle = r() < 0.5 ? a : r() < 0.6 ? b : '#ff4a3a'; g.lineWidth = 1 + z * 3; g.strokeRect(x, y, w, h); for (let j = 1; j < 4; j++) { const v = y + h * j / 4; if (r() < 0.8) g.fillRect(x + w * 0.22, v - 1, w * (0.25 + r() * 0.35), 1 + z * 3); } g.globalAlpha = 1; } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Радужка для стиля: плоская, большая, с бликом. */
export function artIris(color: string, slit: number, glow: number) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, x = W / 2, y = H / 2, col = new THREE.Color(color), hexc = (q: THREE.Color) => '#' + q.getHexString(); g.fillStyle = glow > 0.6 ? hexc(new THREE.Color('#ffffff').lerp(col, 0.25)) : '#e9e6f2'; g.fillRect(0, 0, W, H); g.fillStyle = '#8d86b8'; g.fillRect(0, 0, W, y - 34);
  const e = (rx: number, ry: number, f: string, dx = 0, dy = 0) => { g.fillStyle = f; g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, 7); g.fill(); }; e(92, 92, '#0a0814'); e(82, 82, hexc(col.clone().multiplyScalar(0.4))); g.save(); g.beginPath(); g.arc(x, y, 82, 0, 7); g.clip(); e(84, 66, hexc(col), 0, 30); e(56, 34, hexc(col.clone().lerp(new THREE.Color('#fff'), 0.4)), 0, 52); g.restore(); e(34 - slit * 24, 34 + slit * 36, '#06040c'); e(17, 20, '#ffffff', 30, -34); e(8, 9, '#ffffff', -30, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Свечение: яркое расплывается в маленькой картинке, поэтому это дёшево даже для встроенной графики. */
export class Glow {
  film = 0;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private q: THREE.Mesh; private sc = new THREE.Scene(); private main: THREE.WebGLRenderTarget; private t: THREE.WebGLRenderTarget[];
  private cut: THREE.ShaderMaterial; private blur: THREE.ShaderMaterial; private mix: THREE.ShaderMaterial;
  constructor(private gl: THREE.WebGLRenderer) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.t = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, o));
    const v = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', M = (f: string, un: U) => new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: 'varying vec2 u; ' + f, uniforms: un, depthTest: false, depthWrite: false });
    this.cut = M('uniform sampler2D m; uniform vec2 d; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.)*d; vec3 s=texture2D(m,u+o).rgb; c+=min(max(s-.92,0.)+max(max(s.r,max(s.g,s.b))-1.,0.)*s*.35,vec3(3.)); } gl_FragColor=vec4(c*.25,1.); }', { m: { value: null }, d: { value: new THREE.Vector2() } });
    this.blur = M('uniform sampler2D m; uniform vec2 d; void main(){ vec3 c=texture2D(m,u).rgb*.227; c+=(texture2D(m,u+d*1.385).rgb+texture2D(m,u-d*1.385).rgb)*.316; c+=(texture2D(m,u+d*3.231).rgb+texture2D(m,u-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }', { m: { value: null }, d: { value: new THREE.Vector2() } });
    this.mix = M('uniform sampler2D m,a,b; uniform float k,film; void main(){ vec3 c=texture2D(m,u).rgb; c+=(texture2D(a,u).rgb*.9+texture2D(b,u).rgb*1.3)*k; float v=length((u-.5)*vec2(1.,.85)); c*=1.-smoothstep(.38,.85,v)*.55; if(film>.5){ float l=max(c.r,max(c.g,c.b)); float t=l<.55?l:.55+(l-.55)/(1.+(l-.55)*.55); c*=t/max(l,1e-4); c=mix(vec3(dot(c,vec3(.25,.65,.1))),c,1.06); } float h=max(c.r,max(c.g,c.b)); if(h>1.) c=mix(c/h,vec3(1.),min(.55,(h-1.)*.13)); gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}', { m: { value: null }, a: { value: null }, b: { value: null }, k: { value: 1 }, film: { value: 0 } });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mix); this.q.frustumCulled = false; this.sc.add(this.q);
  }
  size(w: number, h: number) { this.main.setSize(w, h); this.t.forEach((t, i) => { const k = i < 2 ? 4 : 10; t.setSize(Math.max(2, Math.ceil(w / k)), Math.max(2, Math.ceil(h / k))); }); }
  private pass(m: THREE.ShaderMaterial, src: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null, x: number, y: number) { m.uniforms.m.value = src.texture; m.uniforms.d?.value.set(x, y); this.q.material = m; this.gl.setRenderTarget(to); this.gl.render(this.sc, this.cam); }
  render(s: THREE.Scene, c: THREE.Camera, k: number) {
    const g = this.gl, [a, b, e, f] = this.t; g.setRenderTarget(this.main); g.render(s, c); const su = g.shadowMap.needsUpdate; g.shadowMap.needsUpdate = false;
    if (k > 0.01) { this.pass(this.cut, this.main, a, 1 / this.main.width, 1 / this.main.height); this.pass(this.blur, a, b, 1 / a.width, 0); this.pass(this.blur, b, a, 0, 1 / a.height); this.pass(this.blur, a, e, 1.4 / e.width, 0); this.pass(this.blur, e, f, 0, 1.4 / e.height); this.pass(this.blur, f, e, 2.6 / e.width, 0); this.pass(this.blur, e, f, 0, 2.6 / e.height); }
    this.mix.uniforms.a.value = a.texture; this.mix.uniforms.b.value = f.texture; this.mix.uniforms.k.value = k; this.mix.uniforms.film.value = this.film; this.pass(this.mix, this.main, null, 0, 0); g.shadowMap.needsUpdate = su;
  }
}
