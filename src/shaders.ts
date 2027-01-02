import * as THREE from 'three';
export const NOISE = `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 cell(vec3 p){ vec3 i=floor(p),f=fract(p); float a=9.,b=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); float d=length(g+h33(i+g)-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b); }`;
const BUMP = `#include <normal_fragment_maps>
{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec3 g=sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2); normal=normalize(abs(dt)*normal-g); }`;
type U = Record<string, { value: any }>;
export const patch = (m: THREE.Material, u: U, vh: string, vb: string, fh: string, fc: string, extra: [string, string][] = []) => { m.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vh).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vb);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + '\nfloat gH;\n' + fh).replace('#include <color_fragment>', '#include <color_fragment>\n' + fc).replace('#include <normal_fragment_maps>', BUMP); for (const [a, b] of extra) s.fragmentShader = s.fragmentShader.replace(a, b);
}; m.customProgramCacheKey = () => vh + fc.length + fc.slice(0, 60); return m; };

export const boneMat = (glow = 0) => patch(new THREE.MeshPhysicalMaterial({ color: '#e6d9bd', roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.5, emissive: '#d9a24a', emissiveIntensity: glow }), {}, 'attribute float ao; attribute float gris; varying float vAo; varying float vGr; varying vec3 vP;', 'vAo=ao; vGr=gris; vP=position;',
  'varying float vAo; varying float vGr; varying vec3 vP;', `float n1=vn(vP*70.), n2=vn(vP*vec3(420.,120.,420.)); diffuseColor.rgb*=.86+.2*n1; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.70,.72),max(vGr,0.)*.75); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.05,.035)*(.6+.9*n2),max(-vGr,0.)*.94);
   diffuseColor.rgb*=mix(vec3(.30,.17,.10),vec3(1.),pow(vAo,1.15)); diffuseColor.rgb*=1.-.10*smoothstep(.62,.9,n2); gH=n1*.0007+n2*.00022;`) as THREE.MeshPhysicalMaterial;

export const muscleMat = (sel = false) => patch(new THREE.MeshPhysicalMaterial({ vertexColors: false, roughness: 0.42, clearcoat: 0.75, clearcoatRoughness: 0.28, side: THREE.FrontSide, emissive: '#e8a33c', emissiveIntensity: sel ? 0.16 : 0 }), {}, 'attribute vec4 info; attribute vec3 tint; varying vec4 vI; varying vec3 vT; varying vec3 vP;', 'vI=info; vT=tint; vP=position;',
  'varying vec4 vI; varying vec3 vT; varying vec3 vP;', `float den=vI.w, a=vI.x*6.2832; vec2 ring=vec2(cos(a),sin(a));
   float bun=vn(vec3(ring*5.5,vI.y*2.2)); float fas=vn(vec3(ring*(15.+7.*den),vI.y*3.+7.)); float fib=vn(vec3(ring*(52.+34.*den),vI.y*5.));
   float cross_=.5+.5*sin(vI.y*900.); vec3 red=vT*(.62+.55*fas)*(.78+.42*fib)*(.86+.3*bun); red=mix(red,red*vec3(.62,.42,.55),clamp(den-1.,0.,4.)*.16);
   red=mix(red,vec3(.78,.62,.52),smoothstep(.17,.0,abs(fas-.5))*.16);
   vec3 ten=vec3(.86,.82,.74)*(.72+.36*vn(vec3(ring*46.,vI.y*4.))); float m=smoothstep(.0,1.,clamp(vI.z+(fas-.5)*.8*(1.-abs(vI.z*2.-1.)),0.,1.));
   diffuseColor.rgb=mix(ten,red,m); gH=(fas*.0011+fib*.00045+bun*.0012)*mix(.4,1.,m)+cross_*.00003*m;`,
  [['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.34,.46+.12*fib,m);']]) as THREE.MeshPhysicalMaterial;

export const skinU: U = { u_pores: { value: 0 }, u_gloss: { value: 0 }, u_veins: { value: 0 }, u_freckles: { value: 0 }, u_scales: { value: 0 }, u_wrinkles: { value: 0 }, u_cloth: { value: new THREE.Color('#3c4749') }, u_brush: { value: new THREE.Vector4(0, 0, 0, 0) }, u_see: { value: 1 }, u_mana: { value: new THREE.Color('#19e3f2') } };
export const skinMat = () => patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color('#f0b8a0'), side: THREE.DoubleSide }), skinU, 'attribute float mask; attribute float ao; attribute float suit; attribute float lum; varying float vL; varying float vM; varying float vAo; varying float vSu; varying vec3 vP;', 'vL=lum; vM=mask; vAo=ao; vSu=suit; vP=position; transformed+=objectNormal*.0028*smoothstep(-.02,.25,suit);',
  'varying float vL; varying float vM; varying float vAo; varying float vSu; varying vec3 vP; uniform vec3 u_cloth,u_mana; uniform float u_pores,u_gloss,u_veins,u_freckles,u_scales,u_wrinkles,u_see; uniform vec4 u_brush;', `
   float rag=vn(vP*120.)*.6+vn(vP*310.)*.4, e=vM-.5+(rag-.5)*.28; if(e<0.) discard;
   if(u_see<.99&&h13(floor(gl_FragCoord.xyz*vec3(1.,1.,0.))+3.)>u_see) discard;
   float dist=length(vViewPosition), fine=smoothstep(2.6,.5,dist); vec3 sk=diffuseColor.rgb; float big=vn(vP*23.), mid=vn(vP*70.); sk*=1.+(big-.5)*.15+(mid-.5)*.07; sk.gb*=1.-(vn(vP*38.+4.)-.5)*.12;
   sk*=mix(vec3(.62,.34,.28),vec3(1.),vAo);
   vec3 ip=floor(vP*190.), fp=fract(vP*190.); sk=mix(sk,sk*vec3(.6,.4,.3),smoothstep(.36,.16,length(fp-h33(ip)*.5-.25))*step(1.-u_freckles*.7,h13(ip+7.))*smoothstep(.3,.7,vn(vP*15.)+u_freckles*.3));
   float vein=smoothstep(.055,.0,abs(vn(vP*vec3(34.,15.,34.)+vn(vP*20.)*1.6)-.5))*u_veins; sk=mix(sk,sk*vec3(.68,.8,1.03),vein*.6);
   float ed=0.; if(u_scales>.005){ vec2 cl=cell(vP*vec3(74.,62.,74.)); ed=mix(.72,smoothstep(.02,.22,cl.y-cl.x),smoothstep(4.6,1.6,dist)); } sk=mix(sk,sk*mix(.42,1.12,ed),u_scales);
   float raw=smoothstep(.13,.0,e); sk=mix(sk,vec3(.42,.035,.03),raw*.9); if(!gl_FrontFacing) sk=vec3(.36,.05,.04); float su=step(0.,vSu); sk=mix(sk,u_cloth*(.88+.24*vn(vP*vec3(260.,40.,260.)))*mix(.55,1.,vAo)*(1.-.35*smoothstep(.22,.05,vSu)),su); diffuseColor.rgb=sk;
   gH=(vn(vP*900.)*.35+vn(vP*430.)*.5)*u_pores*.00065*fine+mid*.0012*u_pores-smoothstep(.2,.0,abs(vn(vP*vec3(17.,120.,17.)+vn(vP*31.)*1.3)-.5))*u_wrinkles*u_wrinkles*.0035+vein*.0016+ed*u_scales*.004-raw*.004; gH=mix(gH,vn(vP*vec3(22.,9.,22.))*.006+vn(vP*320.)*.0004*fine,su);
   if(u_brush.w>0.){ float bd=length(vP-u_brush.xyz)/u_brush.w; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.72,.3),smoothstep(.05,.0,abs(bd-1.))*.85); }`,
  [['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.74,.34,u_gloss)+(vn(vP*300.)-.5)*.12-u_scales*.12-raw*.3; roughnessFactor=mix(roughnessFactor,.9,su);'], ['#include <emissivemap_fragment>', '{ vec3 V=normalize(vViewPosition); float th=pow(1.-abs(dot(normal,V)),3.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(.30,.07,.04)*th*.7+u_mana*smoothstep(.34,.44,vL)*1.3; }']]) as THREE.MeshPhysicalMaterial;

/** Призрачный контур: показывает, где кожу ещё можно нарастить. */
export const ghostMat = () => new THREE.ShaderMaterial({ uniforms: skinU, transparent: true, depthWrite: false, vertexShader: 'attribute float mask; varying float vM; varying vec3 vN,vV,vP; void main(){ vM=mask; vP=position; vec4 v=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-v.xyz; gl_Position=projectionMatrix*v; }',
  fragmentShader: `varying float vM; varying vec3 vN,vV,vP; uniform vec4 u_brush; void main(){ if(vM>.5) discard; float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.2); vec3 c=vec3(.95,.72,.55); float a=f*.42+.025; if(u_brush.w>0.){ float d=length(vP-u_brush.xyz)/u_brush.w; float r=smoothstep(.05,.0,abs(d-1.)); a=max(a,r*.9); a+=step(d,1.)*.10; } gl_FragColor=vec4(c,a);\n#include <colorspace_fragment>\n}` });

/** Волос строит видеокарта: корень, направление, длина, завиток. */
export const hairU: U = { u_fall: { value: 0.5 }, u_shine: { value: 0.6 }, u_c: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -9, 0)) }, u_r: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0.01, 0.01, 0.01)) }, u_key: { value: new THREE.Vector3(0.38, 0.72, 0.58) }, u_rim: { value: new THREE.Vector3(-0.6, 0.45, -0.66) } };
export const hairMat = () => new THREE.ShaderMaterial({ uniforms: hairU, side: THREE.DoubleSide, vertexShader: `
  attribute vec3 iP,iN,iD,iK; attribute vec4 iQ; uniform float u_fall; uniform vec3 u_c[4],u_r[4]; varying vec3 vT,vW,vK,vN; varying float vt,vs;
  void main(){ float t=position.y, L=iQ.x, w=iQ.y, cu=abs(iQ.z), sd=iQ.w; vec3 d=normalize(iD+iN*.12), p=iP-iN*.0012, tn=d; float st=L/8.; float n=t*8.;
    vec3 a=normalize(cross(d,abs(d.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), b=cross(d,a); float ph=floor(sd*7.)*.9+sd*.7;
    for(int i=0;i<8;i++){ float k=float(i); if(k>=n) break; float f=min(1.,n-k); float grav=u_fall*clamp(L*7.,.04,1.); d=normalize(mix(d,vec3(0.,-1.,0.),grav*(.2+.09*k))); p+=d*st*f;
      for(int q=0;q<4;q++){ vec3 e=(p-u_c[q])/(u_r[q]+.003+.006*sd); float m=length(e); if(m<1.){ vec3 np=u_c[q]+e/max(m,.05)*(u_r[q]+.003+.006*sd); d=normalize(d+(np-p)/st*.5); p=np; } } }
    tn=d; float am=cu*min(L*.11,.014)*t, fr=6.+cu*16.; p+=(a*sin(t*fr+ph)+b*cos(t*fr+ph))*am; tn=normalize(tn+(a*cos(t*fr+ph)-b*sin(t*fr+ph))*am*fr/max(L,.001)*.8);
    vec4 wp=modelMatrix*vec4(p,1.); vec3 V=normalize(cameraPosition-wp.xyz); vec3 s=normalize(cross(tn,V)); float px=length(cameraPosition-wp.xyz)*.00042; float ww=max(w*(1.-pow(t,2.2)*.92),px*(1.-t*.5)); wp.xyz+=s*position.x*ww;
    vT=tn; vW=wp.xyz; vK=iK; vN=iN; vt=t; vs=sd; gl_Position=projectionMatrix*viewMatrix*wp; }`,
  fragmentShader: `uniform float u_shine; uniform vec3 u_key,u_rim; varying vec3 vT,vW,vK,vN; varying float vt,vs;
  float lobe(vec3 T,vec3 H,float p){ float d=dot(T,H); return pow(max(0.,1.-d*d),p*.5); }
  vec3 one(vec3 L,vec3 c,vec3 V,vec3 T,vec3 lc){ float ds=sqrt(max(0.,1.-pow(dot(T,L),2.)))*mix(1.,clamp(dot(vN,L)*.6+.5,0.,1.),.75); vec3 H=normalize(L+V); vec3 t1=normalize(T-vN*(.12+.06*vs)), t2=normalize(T+vN*.16); float back=pow(max(0.,dot(-V,L)),4.)*.6;
    return lc*(c*ds+(vec3(1.)*lobe(t1,H,170.)*.22+c*2.2*lobe(t2,H,38.)*.42)*u_shine*clamp(dot(vN,L)+.35,0.,1.)+c*back*vt); }
  void main(){ vec3 V=normalize(cameraPosition-vW),T=normalize(vT); vec3 c=vK*(.68+.6*vs)*mix(.38,1.08,smoothstep(0.,.45,vt)); vec3 o=one(normalize(u_key),c,V,T,vec3(1.5,1.4,1.25))+one(normalize(u_rim),c,V,T,vec3(.6,.75,.95))+c*vec3(.30,.31,.34); gl_FragColor=vec4(o,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
