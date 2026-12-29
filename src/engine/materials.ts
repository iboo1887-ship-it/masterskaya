import * as THREE from 'three';

const NOISE = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 cell(vec3 p){ vec3 i=floor(p),f=fract(p); float a=9.,b=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); float d=length(g+h33(i+g)-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b); }
float spots(vec3 p,float r){ vec3 i=floor(p),f=fract(p); float m=0.; vec3 c=h33(i)*.5+.25; float k=.35+.65*h13(i+7.); m=smoothstep(r*k,r*k*.45,length(f-c)); return m; }
`;

export type Uni = Record<string, { value: any }>;
export const uniforms = (): Uni => Object.fromEntries(
  ['blush', 'freckles', 'moles', 'pores', 'wrinkles', 'veins', 'scales', 'gloss', 'dirt'].map((k) => ['u_' + k, { value: 0 }]).concat([
    ['u_cloth', { value: new THREE.Color() }], ['u_metal', { value: new THREE.Color() }], ['u_mana', { value: new THREE.Color() }],
    ['u_time', { value: 0 }], ['u_h', { value: 1 }], ['u_brush', { value: new THREE.Vector4(0, 0, 0, 0) }],
  ] as any));

export function skinMaterial(u: Uni) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, sheen: 0.2, sheenRoughness: 0.5, sheenColor: new THREE.Color('#e8c4b0') });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; varying vec4 vAux; varying vec3 vRest; uniform float u_h;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vRest=position; transformed+=objectNormal*(.0045*u_h*smoothstep(-.02,.1,aux.x)+.004*u_h*aux.y*step(aux.x,0.));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vAux; varying vec3 vRest; uniform float u_freckles,u_moles,u_pores,u_wrinkles,u_veins,u_scales,u_gloss,u_dirt,u_time,u_h; uniform vec3 u_cloth,u_metal,u_mana; uniform vec4 u_brush;
      ${NOISE}
      float gH; float gSeam;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 rp=vRest/u_h; float suit=step(0.,vAux.x), metal=smoothstep(.45,.55,vAux.y)*(1.-suit), flesh=(1.-suit)*(1.-metal);
      float dist=length(vViewPosition), fine=smoothstep(3.2,.7,dist);
      vec3 sk=diffuseColor.rgb; float big=vn(rp*23.), mid=vn(rp*70.);
      sk*=1.+(big-.5)*.14+(mid-.5)*.07; sk.gb*=1.-(vn(rp*38.+4.)-.5)*.1;
      float fr=u_freckles*smoothstep(.25,.75,vn(rp*16.+9.)+u_freckles*.3); sk=mix(sk,sk*vec3(.62,.42,.32),max(spots(rp*210.,.42),spots(rp*140.+3.,.36))*fr*.85);
      sk=mix(sk,sk*vec3(.24,.17,.15),spots(rp*17.+11.,.075+.05*u_moles)*step(1.-u_moles*.6,h13(floor(rp*17.+11.)+3.)));
      float vein=smoothstep(.05,.0,abs(vn(rp*vec3(34.,15.,34.)+vn(rp*20.)*1.6)-.5))*u_veins; sk=mix(sk,sk*vec3(.72,.8,1.02),vein*.6);
      vec2 cl=cell(rp*vec3(74.,62.,74.)); float edge=smoothstep(.02,.22,cl.y-cl.x); sk=mix(sk,sk*mix(.45,1.12,edge)*(.86+.28*h13(floor(rp*30.))),u_scales);
      sk=mix(sk,sk*vec3(1.12,.62,.58),vAux.w*.75);
      float gr=smoothstep(.62-.45*u_dirt,.95-.35*u_dirt,vn(rp*9.)*.6+vn(rp*42.)*.4)*step(.001,u_dirt);
      vec3 clo=u_cloth*(.9+.2*vn(rp*vec3(260.,40.,260.)))*(1.-.32*smoothstep(.13,.02,vAux.x)*step(.0,vAux.x));
      float plate=min(abs(fract(rp.y*13.)-.5),1.); gSeam=smoothstep(.035,.0,plate)*metal;
      vec3 met=u_metal*(.75+.35*vn(rp*30.))*(1.-gSeam*.9);
      diffuseColor.rgb=sk*flesh+clo*suit+met*metal; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.06,.04),gr*.8);
      gH=flesh*((vn(rp*900.)*.35+vn(rp*430.)*.5)*u_pores*.00035*fine+mid*.0007*u_pores
         -smoothstep(.2,.0,abs(vn(rp*vec3(17.,120.,17.)+vn(rp*31.)*1.3)-.5))*u_wrinkles*u_wrinkles*(.3+vn(rp*13.))*.0022+vein*.0009+edge*u_scales*.0022)
         +suit*(vn(rp*vec3(21.,8.,21.))*.004+vn(rp*vec3(300.,300.,300.))*.0003*fine)-gSeam*.002;
      if(u_brush.w>0.){ float bd=length(vRest-u_brush.xyz); float ring=smoothstep(.06,.0,abs(bd/u_brush.w-1.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.12,.05),ring*.9); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(mix(.74,.36,u_gloss)-vAux.z*.16-vAux.w*.1+(vn(rp*300.)-.5)*.12-u_scales*.14,.92,suit); roughnessFactor=mix(roughnessFactor,.32,metal);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal*.95;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); float k=u_h*2.2;
        vec3 g=sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2)*k; normal=normalize(abs(dt)*normal-g); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=u_mana*gSeam*(1.2+.5*sin(u_time*2.+vRest.y*9.));');
  };
  return m;
}

/** Шерсть: много прозрачных слоёв, у каждого волос становится тоньше. */
export function furMaterial(u: Uni, f: Uni) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, f);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 fur; attribute vec4 aux; attribute float shell; varying vec3 vFur; varying vec3 vRest; varying float vS; varying float vSuit; uniform float f_fall,f_curl,u_time; `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vFur=fur; vRest=position; vS=shell; vSuit=aux.x; float L=fur.y;
      vec3 g=vec3(0.,-1.,0.); if(fur.z>.5&&fur.z<1.5) g=normalize(vec3(position.x*3.,-1.,-.25)); g-=objectNormal*dot(g,objectNormal)*.85;
      float bend=f_fall*clamp(L*26.,.15,1.); if(fur.z>.5&&fur.z<1.5) bend=(.75+.25*f_fall)*clamp(L*45.,.3,1.); if(fur.z>1.5&&L<.008) { g=vec3(sign(position.x),.12,0.); bend=.9; }
      transformed+=(objectNormal*shell*(1.-bend*.72*shell)+g*shell*shell*bend*.95)*L;
      transformed+=sin(position.zxy*95.+shell*7.)*L*.09*f_curl*shell;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFur; varying vec3 vRest; varying float vS; varying float vSuit; uniform vec3 f_hair,f_body; uniform float f_thick,f_curl,u_h;
      ${NOISE}`)
      .replace('#include <color_fragment>', `
      if(vSuit>.0||vFur.x<.02) discard;
      float fr=mix(860.,380.,f_thick)*(vFur.z>1.5?1.7:vFur.z>.5?1.12:mix(1.75,1.,vFur.x)); float dv=length(vViewPosition); vec3 q=vRest/u_h*fr+sin(vRest.zxy*70.)*f_curl*1.2*vS; vec3 id=floor(q); vec3 o=h33(id); float rnd=h13(id+5.);
      float far=mix(smoothstep(4.2,1.,dv),1.,smoothstep(.25,.7,vFur.x)); if(rnd>vFur.x*(vFur.z>.5?1.:far)) discard;
      float reach=.7+.3*h13(id+2.); float t=vS/reach; if(t>1.) discard;
      if(length(fract(q)-.5-(o-.5)*.35)>.8*(vFur.z>.5?1.:.5+.5*vFur.x)*(1.-t*.82)) discard;
      vec3 base=vFur.z>.5?f_hair:f_body; float cl=vn(vRest*60.);
      diffuseColor.rgb=base*(.42+.75*t)*(.72+.5*o.x)*(.85+.3*cl);`);
  };
  return m;
}
