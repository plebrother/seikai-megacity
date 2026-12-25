// GLSL of the water: the painted stroke texture and the surface shader. Everything scrolls by whole periods per 3600 s, so the
// wrap of uTime is invisible. Patterns are filtered: the stroke texture holds finished masks (mip maps = correct average), all
// procedural parts fade with the size of a pixel on the water.
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';

/** Tileable masks: r broad patches, g light strokes, b wisps like a cloud mirrored on the water, a continuous noise for thresholds. Strokes run along u. */
export const STROKES = /* glsl */ `precision highp float; layout(location=0) out vec4 o; in vec2 vUv;
float H(vec2 p,vec2 n){ p=mod(p,n); vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float N(vec2 u,vec2 n,float s){ vec2 p=u*n+s*n*.37,i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(H(i+s*13.,n),H(i+vec2(1,0)+s*13.,n),f.x),mix(H(i+vec2(0,1)+s*13.,n),H(i+vec2(1,1)+s*13.,n),f.x),f.y); }
void main(){
  vec2 u=vUv; u+=(vec2(N(u,vec2(5.),1.),N(u,vec2(5.),2.))-.5)*vec2(.05,.035)+(vec2(N(u,vec2(13.),3.),N(u,vec2(13.),4.))-.5)*vec2(.018,.012);
  float dry=N(u,vec2(26.,210.),5.)*.6+N(u,vec2(54.,420.),6.)*.4;                     // bristles of a dry brush
  float a=N(u,vec2(3.,8.),7.)*.55+N(u,vec2(7.,18.),8.)*.28+N(u,vec2(17.,46.),9.)*.17; a+=(dry-.5)*.10;
  float s=N(u,vec2(9.,46.),10.)*.62+N(u,vec2(21.,96.),11.)*.38; s+=(dry-.5)*.20+(N(u,vec2(4.,9.),12.)-.5)*.30;
  float c=N(u,vec2(11.,27.),13.)*.52+N(u,vec2(24.,66.),14.)*.30+N(u,vec2(53.,170.),15.)*.18+(dry-.5)*.12+(N(u,vec2(4.,9.),19.)-.5)*.34;
  float n=N(u,vec2(10.,26.),16.)*.5+N(u,vec2(23.,64.),17.)*.3+N(u,vec2(52.,150.),18.)*.2;
  o=vec4(.5*smoothstep(.46,.50,a)+.5*smoothstep(.57,.61,a),smoothstep(.60,.65,s),smoothstep(.53,.585,c),smoothstep(.15,.85,n)); }`;

export const VERT = /* glsl */ `
in vec4 aFlow,aInfo; in vec3 aDir; ${UNIFORMS}${FUNCS}
uniform vec3 uCamHi,uCamLo; uniform sampler2D uTileMask; uniform highp sampler2D uFarH; uniform vec2 uFarGrid; // samples per side - 1, spacing
out vec3 vVP,vRel; out vec2 vP; out float vY; out vec4 vFlow,vInfo; flat out float vFar; out vec3 vDir;
// height of the far terrain as it is drawn: its own grid, cut along the same diagonal
float farGround(vec2 p){
  vec2 q=clamp((p+24000.)/uFarGrid.y,vec2(0.),vec2(max(uFarGrid.x-.001,0.))),f=fract(q); ivec2 i=ivec2(q),o=f.x>=f.y?ivec2(1,0):ivec2(0,1);
  float a=texelFetch(uFarH,i,0).r,b=texelFetch(uFarH,i+o,0).r,c=texelFetch(uFarH,i+1,0).r,u=max(f.x,f.y),v=min(f.x,f.y);
  return uFarGrid.x<2.?skGround(p):a+(b-a)*u+(c-b)*v;
}
void main(){
  vec3 w=position; vec2 e=(w.xz+24000.)/500.; float river=(1.-aInfo.x)*step(aInfo.y,.9),bias=0.; vFar=0.;
  if(river>0.){
    // Where the coarse far terrain is shown its coarse grid would bury a narrow river: there the ribbon keeps its true width and
    // lies on the terrain, and it is drawn as if it were a little closer to the camera.
    if(all(greaterThanEqual(e,vec2(0.)))&&all(lessThan(e,vec2(96.)))&&texelFetch(uTileMask,ivec2(e),0).r<.5){
      vec2 n=normalize(vec2(-aDir.y,aDir.x)+vec2(1e-9,0.))*sign(aFlow.y); w.xz-=n*max(0.,abs(aFlow.y)-aFlow.z); w.y+=clamp(farGround(w.xz)+.8-w.y,0.,16.)*river; vFar=1.;
    }
  }
  w.y+=aInfo.w*.06*sin(uTime*.549779+dot(w.xz,vec2(.011,.007)));                       // the sea breathes: the water line moves on a beach
  vec3 r=(w-uCamHi)-uCamLo; float d=length(r); if(river>0.) bias=.003*river*smoothstep(1400.,4500.,d);
  vRel=r; vP=w.xz; vY=w.y; vFlow=aFlow; vInfo=aInfo; vDir=aDir; vec4 v=vec4(mat3(viewMatrix)*r,1.); vVP=v.xyz; v.xyz*=1.-bias; gl_Position=projectionMatrix*v;
}`;

export const FRAG = /* glsl */ `precision highp float; precision highp int; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}
uniform highp sampler2D uFine; uniform vec4 uWin; uniform sampler2D uStroke,uGround,uWakeMap; uniform float uGroundOn; uniform vec4 uWakeA[64],uWakeB[64];
in vec3 vVP,vRel; in vec2 vP; in float vY; in vec4 vFlow,vInfo; flat in float vFar; in vec3 vDir;
#define TAU 6.2831853
#define TK (uTime/3600.)
#define ROW(q,f) mix(.5,vnoise((q)+vec2(0.,log2(d)*(f))),1.-smoothstep(.22,.75,ql*(f)))
vec3 hex(int h){ return toLin(vec3(h>>16&255,h>>8&255,h&255)/255.); }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x+s*p.y,c*p.y-s*p.x); }
float sat(float x){ return clamp(x,0.,1.); }
// Bed height exactly as the near terrain draws it (10 m grid, same diagonal), blending into the 50 m grid further away.
float bed(vec2 p,out vec2 g,out float line){
  float k=smoothstep(1700.,2450.,max(abs(vRel.x),abs(vRel.z))),hf=0.; vec2 gf=vec2(0.);
  vec2 q=(p+24000.)/500.,t=floor(q),r=t-uWin.xy; line=60.; g=vec2(0.);
  if(k<1.&&all(greaterThanEqual(r,vec2(0.)))&&all(lessThan(r,uWin.zw))){
    vec2 l=(q-t)*50.; ivec2 i=ivec2(min(floor(l),49.)),s=ivec2(mod(t,12.))*51+i; vec2 f=l-vec2(i);
    vec2 a=texelFetch(uFine,s,0).rg,b=texelFetch(uFine,s+ivec2(1,0),0).rg,c=texelFetch(uFine,s+ivec2(0,1),0).rg,d=texelFetch(uFine,s+ivec2(1,1),0).rg;
    line=mix(mix(mix(a.y,b.y,f.x),mix(c.y,d.y,f.x),f.y),60.,k); gf=vec2(mix(b.x-a.x,d.x-c.x,f.y),mix(c.x-a.x,d.x-b.x,f.x))*.1;
    hf=f.x>=f.y?a.x+(b.x-a.x)*f.x+(d.x-b.x)*f.y:a.x+(d.x-c.x)*f.x+(c.x-a.x)*f.y; g=gf;
  } else k=1.;
  if(max(abs(p.x),abs(p.y))>23990.){ hf=-30.; g=vec2(0.); } else if(k>0.){ float h=skGround(p); g=mix(gf,vec2(skGround(p+vec2(40.,0.))-h,skGround(p+vec2(0.,40.))-h)/40.,k); hf=mix(hf,h,k); }
  return hf;
}
// Boats: V of the bow wave, broken foam along the arms, churned water behind the stern. x foam, y pale trail
vec2 wakes(vec2 p,float px){
  vec2 o=vec2(0.); vec2 q=(p+24000.)/250.; if(any(lessThan(q,vec2(0.)))||any(greaterThanEqual(q,vec2(192.)))) return o;
  ivec4 id=ivec4(texelFetch(uWakeMap,ivec2(q),0)*255.+.5);
  for(int k=0;k<8;k++){
    if(k==4) id=ivec4(texelFetch(uWakeMap,ivec2(q)+ivec2(0,192),0)*255.+.5); int i=id[k&3]-1; if(i<0) break; vec4 a=uWakeA[i],b=uWakeB[i]; vec2 r=p-a.xy; float s=b.y*.5-dot(r,a.zw),y=abs(r.x*a.w-r.y*a.z); if(s<0.||s>b.w) continue;
    float n=vnoise(p*(1.4/(.6+b.z*.12)))*.6+vnoise(p*(3.4/(.6+b.z*.12)))*.4,hull=b.z*.5*smoothstep(0.,b.y*.35,s),arm=hull+s*.25*(1.-.35*s/b.w),fade=(1.-s/b.w)*(1.-s/b.w)*b.x;
    float th=(.16*b.z+.030*s)*(.55+.9*n),w=max(px,.02),e=smoothstep(th+w,th*.45,abs(y-arm)-.1*b.z);
    e*=mix(1.,smoothstep(.34,.58,n+.09*sin(s*TAU/(4.+b.y*.31)+5.*n)),smoothstep(0.,b.y*1.2,s));
    float in2=smoothstep(arm+1.,arm*.5,y),st=max(0.,s-b.y*.96),wd=(.30+.22*n)*b.z+.035*st,c=smoothstep(wd+w,wd*.35,y)*smoothstep(0.,.35*b.z,st)*exp(-st/(b.w*.33))*smoothstep(b.w,b.w*.75,s);
    o.x=max(o.x,sat(e*fade*1.25+c*b.x*smoothstep(.34,.60,n+.35*exp(-st/(b.y*1.5+4.))))); o.y=max(o.y,sat(c*.9+in2*fade*.30)*b.x);
  }
  return o;
}
void main(){
  vec2 p=vP; float d=length(vRel); vec3 V=vRel/d; float graze=max(abs(V.y),.012),px=d*uPix,py=px/graze; vec2 D=normalize(V.xz+1e-6);
  mat2 J=mat2(dFdx(p),dFdy(p)); vec2 fx=dFdx(vFlow.xy),fy=dFdy(vFlow.xy),yx=vec2(dFdx(vY),dFdy(vY)); vec3 face=cross(dFdx(vRel),dFdy(vRel)); float upr=abs(face.y)/max(length(face),1e-9);
  float sea=vInfo.x,lake=vInfo.y*(1.-sea),flow=vInfo.z*(1.-sea),calm=1.-flow;

  // --------------------------------------------------------------------- painted pattern: lighter and darker around an average of 0
  #define KEEP(size) (1.-smoothstep((size)*.012,(size)*.045,py)) // a layer that repeats every size metres disappears long before the repeat gets small on screen
  vec4 M=textureLod(uStroke,vec2(.5),12.); float tone=0.,crest=0.,fine=0.;
  if(calm>.01){
    float slow=mix(1.,.35,lake),n0=vnoise(p*.0023+7.),n1=vnoise(p*.0023+31.7); vec2 q=p+(vec2(n0,n1)-.5)*170.*mix(1.,.4,lake); // the warp breaks the tiling
    vec4 A=texture(uStroke,rot(q,.21)/mix(470.,190.,lake)+vec2(4.*TK,TK)),B=texture(uStroke,rot(q.yx,-1.35)/mix(660.,260.,lake)+vec2(-3.*TK,2.*TK)+.37);
    float m=smoothstep(.36,.64,vnoise(p*.0031+3.3)); vec4 T=mix(A,B,m)-M;
    vec4 C=texture(uStroke,rot(p,.10)/71.+vec2(30.*TK,8.*TK)*slow+T.a*.03),E=texture(uStroke,rot(p,-.16)/113.+vec2(-22.*TK,11.*TK)*slow+.61); // two layers against each other: strokes come and go
    float kc=KEEP(71.),kf=KEEP(17.),life=smoothstep(.25,.75,E.a); vec4 F=texture(uStroke,rot(p,.05)/17.+vec2(-150.*TK,60.*TK)*slow+E.a*.05)-M;
    float big=(vnoise(p*.0011+11.)-.5)*(1.-smoothstep(.25,.8,py*.0011))+(vnoise(p*.00037+5.)-.5)*(1.-smoothstep(.25,.8,py*.00037));
    float cl=smoothstep(.56,.80,vnoise(p*.0036+21.)*.62+vnoise(p*.0094+2.)*.38);          // crests gather in groups, as if a cloud were mirrored there
    float t=T.r*.30+T.g*.17+((C.g*life-M.g*.5)*.22+(C.r-M.r)*.13)*kc+(F.g*.11+F.r*.06)*kf+big*.30; tone+=t*calm*mix(1.,.62,lake);
    crest+=calm*mix(1.,.35,lake)*cl*(mix(M.b,C.b,kc)*.45+A.b*.55)*.72; fine+=calm*(F.b*kf*.6+(C.b-M.b)*kc*.5);
  }
  float white=0.;
  if(flow>.01){
    vec2 f=vFlow.xy; vec4 A=textureGrad(uStroke,vec2(f.x/64.-56.*TK,f.y/70.),fx/vec2(64.,70.),fy/vec2(64.,70.)),B=textureGrad(uStroke,vec2(f.x/23.-156.*TK,f.y/31.+.4),fx/vec2(23.,31.),fy/vec2(23.,31.));
    vec4 C=texture(uStroke,rot(p,.4)/390.+.2),E=textureGrad(uStroke,vec2(f.x/149.-24.*TK,f.y/160.+.17),fx/vec2(149.,160.),fy/vec2(149.,160.)); float mid=sat(1.-abs(f.y)/max(vFlow.z,1.)),ka=KEEP(64.),kb=KEEP(23.),ke=KEEP(149.);
    tone+=flow*(((A.g-M.g)*.30*(.4+.6*mid)+(A.r-M.r)*.20)*ka+(B.g-M.g)*.18*kb+(E.r-M.r)*.24*ke+(C.r-M.r)*.14+(mid-.5)*.05); crest+=flow*B.b*A.g*.35*(.3+.7*mid)*kb; fine+=flow*(B.b-M.b)*kb;
    // white water: the steeper the bed, the lower the threshold
    float k=vFlow.w,w=mix(.06,.45,smoothstep(.4,5.,py)),kn=KEEP(8.),n=mix(M.a,B.a,kb)*.42+mix(M.a,A.a,ka)*.28; if(kn>0.&&k>.02) n+=.30*mix(M.a,textureGrad(uStroke,vec2(f.x/8.-450.*TK,f.y/6.1+.7),fx/vec2(8.,6.1),fy/vec2(8.,6.1)).a,kn); else n+=.30*M.a;
    float e=n-mix(.86,.44,k); white=flow*smoothstep(.02,.18,k)*(.78*smoothstep(-w,w,e)+.22*smoothstep(-w,w,e+.10));
    float fall=flow*smoothstep(.95,.82,upr)*smoothstep(.02,.15,k)*step(vFar,.5); // weirs and waterfalls: strands that hang down and slide with the water
    if(fall>.01){ vec2 a=vec2(vY,f.y),ax=vec2(yx.x,fx.y),ay=vec2(yx.y,fy.y),s1=vec2(26.,11.),s2=vec2(9.,5.); float m=textureGrad(uStroke,a/s1+vec2(1500.*TK,0.),ax/s1,ay/s1).a*.5+textureGrad(uStroke,a/s2+vec2(4000.*TK,.3),ax/s2,ay/s2).a*.5; white=mix(white,.50+.50*smoothstep(.32,.62,m),fall); }
  }

  // --------------------------------------------------------------------- shore: depth, distance, foam
  vec2 g; float line,h=bed(p,g,line),depth=max(vY-h,0.),gl=length(g),steep=smoothstep(.10,.32,gl),shore=depth/max(gl,.018); vec2 gd=g/max(gl,1e-4);
  float bank=vFlow.z>0.?vFlow.z-abs(vFlow.y):60.; bank=bank<-1.?60.:max(bank,0.);
  if(vDir.z<.5) bank=60.; // natural banks and dikes: the foam lies where the ground comes out of the water
  else if(bank<3.&&py<7.){ // walls: along the bank line, if the ground behind it is really above the water
    vec2 gb; float lb,hb=bed(p+normalize(vec2(-vDir.y,vDir.x)+vec2(1e-9,0.))*sign(vFlow.y)*(vFlow.z+3.5-abs(vFlow.y)),gb,lb); bank=mix(60.,bank,smoothstep(-.3,.1,hb-vY));
  }
  bank=min(bank,line); shore=min(shore,mix(60.,bank,smoothstep(18.,9.,shore))); // walls and drawn shore lines, if the terrain agrees
  if(vFar>.5){ depth=2.; shore=60.; } else if(vFlow.z>0.&&abs(vFlow.y)>vFlow.z+1.5&&depth<.15*smoothstep(.10,.04,gl)&&vInfo.x<.5) discard; // outside the banks water fills the gap up to the ground, it never lies on flat ground
  float nd=dot(gd,D),fw=sqrt(px*px*(1.-nd*nd)+py*py*nd*nd)+.02,near=1.-smoothstep(1.2,7.,fw),foam=0.;
  if(near>0.&&shore<26.){
    float n=vnoise(p*.31+uTime*.02)+.5*vnoise(p*1.07)-.75,ph=TAU*(uTime*.1+vnoise(p*.017)*1.3),wash=.5+.5*sin(ph),w=shore+n*mix(1.7,.45,steep),wd=mix(.35,1.,sea)*(1.-.5*lake);
    float a=mix(.45+1.5*wash,.22+.22*wash,steep)*wd; foam=1.-smoothstep(a-fw*.8,a+fw*.8,w);
    for(int k=0;k<2;k++){ float t=fract(uTime/8.+vnoise(p*.011+4.)*.9+float(k)*.5),c=mix(12.,1.2,t),th=mix(.16,.62,t)*(.6+.8*vnoise(p*.23+float(k)*9.)); // two lines of surf run in
      foam=max(foam,smoothstep(th+fw,th*.35,abs(w-c))*sin(3.14159*t)*sea*(1.-steep*.8)*sat(1.25-fw*.35)); }
    foam*=near*(1.-.25*n)*mix(.8*mix(1.,smoothstep(.015,.07,gl),smoothstep(.35,1.2,fw)),.95,sea); // from the air a flat shoal of a river is no foam
  }
  vec2 wk=py<14.?wakes(p,min(py,px*3.)):vec2(0.); foam=max(foam,max(wk.x,white*.92));

  // --------------------------------------------------------------------- colour
  float t=sat(.44+tone); vec3 c=mix(mix(hex(0x2F86DE),hex(0x66BDF3),t),mix(hex(0x3A93DC),hex(0x82CCF0),t),1.-sea); c=mix(c,mix(hex(0x2F86BE),hex(0x7FC8DE),t),lake*.85);
  float sh=exp(-depth/mix(1.5,2.6,sea))*mix(.55,.8,sea); c=mix(c,hex(0x8AD6EC),sh); c=mix(c,hex(0xCDEBDD),exp(-depth*3.2)*.55*step(vFar,.5)*mix(1.-.8*smoothstep(.35,1.5,fw),1.,sea));
  c=mix(c,hex(0xA6DCF7),sat(crest*.62+wk.y*.5+white*.25));
  float shad=shadowAt(vVP,mat3(viewMatrix)*vec3(0.,1.,0.),uSunDir.y); vec3 light=mix(mix(uShadeCol,uSunCol,.42),uSunCol,shad); float dusk=sat((uSkyLow.r-uSkyLow.b)*1.7); c*=mix(light,vec3(1.02,.60,.80)*mix(.8,1.,shad),dusk*.85)*mix(1.,.40,uNight);

  // --------------------------------------------------------------------- mirror: sky with soft vertical streaks, sun and moon path, city lights
  float low=1.-smoothstep(.02,.42,graze),st=vnoise(D*64.+3.1)*.55+vnoise(D*171.+9.)*.45; st=(st-.5)*(1.-.6*smoothstep(.3,.9,uPix*171.*3.));
  float F=pow(1.-min(1.,graze+.10),5.)*.80+.02+dusk*.10; F*=1.+low*st*.6+fine*.2; vec3 r=normalize(vec3(V.x,max(-V.y,0.)+.10+.05*st,V.z)); c=mix(c,skyColor(r)*mix(1.,.9,uNight),sat(F)*mix(.9,1.,dusk));
  vec3 Hv=normalize(uSunDir-V); float tn=dot(Hv.xz,Hv.xz)/max(Hv.y*Hv.y,1e-4),lobe=exp(-tn/.030),wide=exp(-tn/.16),up=smoothstep(.0,.1,uSunDir.y)*shad;
  float ql=uPix/graze*1.44,rowA=dot(vec2(D.y,-D.x),normalize(uSunDir.xz+1e-6)); // rows of ripples: even steps in log distance look the same at every distance, ql = steps per pixel
  float rows=ROW(vec2(rowA*34.,uTime*.25),26.)*.6+ROW(vec2(rowA*83.+5.,-uTime*.2),61.)*.4;
  float dash=smoothstep(.0,.55,tone*1.2+fine*.55+.26+.42*lobe+(rows-.52)*mix(.5,2.1,smoothstep(1.,9.,py))); c=mix(c,mix(vec3(.55,.88,1.),uSunCol*vec3(1.12,.96,.74),dusk),sat(up*lobe*dash*mix(.10,.85,dusk))*(1.-uNight)); c+=uSunCol*up*lobe*dash*1.6*uNight;
  c+=uSunCol*up*wide*smoothstep(.12,.5,fine+tone)*mix(.05,.22,max(dusk,uNight))*(1.-smoothstep(1.,6.,py)*.5);
  { // glints: a few stars per screen area, anchored on the water, never smaller than a pixel
    float cs=exp2(ceil(log2(max(py,px*3.)*13.))); vec2 q=p/cs,i=floor(q); float a=h21(i+cs),b=h21(i*1.7+3.1),e=h21(i*2.3+9.7); float want=(.010+.42*wide+.5*lobe)*(1.-.75*lake)*(1.-uWet)*(1.-.75*uNight);
    if(a<want){ vec2 o=(q-i-.28-.44*vec2(b,e))*cs; float dt=J[0].x*J[1].y-J[1].x*J[0].y; vec2 s=abs(dt)>1e-12?vec2(J[1].y*o.x-J[1].x*o.y,J[0].x*o.y-J[0].y*o.x)/dt:vec2(99.);
      float tw=max(0.,sin(TAU*(TK*floor(500.+900.*e)+b))); tw*=tw; tw*=tw*tw; s=abs(s); float L=1.5+2.6*fract(a*91.7); float star=max(sat(1.-s.x/(L*1.8))*sat(1.35-s.y),sat(1.-s.y/L)*sat(1.35-s.x)); c+=mix(vec3(1.),uSunCol,.5)*star*tw*up*(1.-smoothstep(9000.,16000.,d)); }
  }
  if(uLamp>.01&&uGroundOn>.5&&d<22000.){ // light of the city on the far shore: a mirror image drawn out towards the viewer
    float az=atan(D.x,-D.y); vec3 s=vec3(0.); float rip=smoothstep(.22,.62,ROW(vec2(az*46.,uTime*.5),22.)*.6+ROW(vec2(az*110.+7.,-uTime*.35),47.)*.4)* // seam of the angle in the south, over the open sea
      (1.1+1.2*max(0.,tone+fine));
    for(int k=0;k<5;k++){ float hh=k==0?3.:k==1?8.:k==2?18.:k==3?40.:85.,R=min(hh/max(graze,.004),5000.); vec2 q=(p+D*R+24000.)/48000.; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) continue;
      float l=1.-textureLod(uGround,q,clamp(log2(R*.02+1.),1.,5.)).a,fk=float(k),v=vnoise(D*150.+fk*17.)*vnoise(D*61.+fk*5.); v*=v*4.2; float u=vnoise(D*88.+fk*29.);
      s+=sat(l*3.5)*v*mix(vec3(1.,.55,.20),u>.66?vec3(1.,.34,.52):vec3(.42,.74,1.),smoothstep(.45,.62,u))*(1.-.12*fk); }
    c+=s*uLamp*rip*(.12+.88*pow(1.-graze,3.))*1.5;
  }
  c=mix(c,vec3(.90,.95,.98)*light*mix(1.,.55,uNight),sat(foam)*.93);
  oC=vec4(aerial(c,vVP,V),1.); oN=vec4(mat3(viewMatrix)*vec3(0.,1.,0.)*.5+.5,.27); // outline id close to the ground's: no ink on beaches, walls and boats get their line from the normal
}`;
