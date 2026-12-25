// GLSL shared by every material: uniforms, toon light, cascaded shadows, sky colour, aerial perspective.
// Works in fragment shaders and, without the derivative based parts, in vertex shaders of a THREE.ShaderMaterial.
// Additive materials (glow) must write oNormal = vec4(0.), otherwise they disturb the outlines.
export const UNIFORMS = /* glsl */ `
uniform float uTime, uNight, uLamp, uWindowLit, uWet, uHazeDist, uShadowOn, uShadowRev, uPix;
uniform vec3 uSunDir, uSunPos, uSunCol, uShadeCol, uSkyUp, uSkyLow, uHaze, uHazeSun, uAir, uCamPos;
uniform vec2 uRes;
uniform mat4 uShadowMat[5]; uniform float uShadowSplit[5]; uniform highp sampler2D uShadowMap, uTerrain;
uniform sampler2D uCloudMap, uTown; uniform vec4 uCloudXf;
`;
export const FUNCS = /* glsl */ `
#ifdef attribute
#define SK_DX(v) (v*0.)
#define SK_DY(v) (v*0.)
#else
#define SK_DX(v) dFdx(v)
#define SK_DY(v) dFdy(v)
#endif
vec3 toLin(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
// coverage of a line pattern: 1 inside [a,b] of a unit period, analytically filtered with width w
float band(float x,float a,float b,float w){ w=max(w,1e-5); x=fract(x); return clamp((x-a)/w+.5,0.,1.)-clamp((x-b)/w+.5,0.,1.); }
// glow around the real sun, 0..1, for sky and haze
float skGlow(vec3 d){ float s=clamp(dot(d,uSunPos)*.5+.5,0.,1.); s*=s*s; return s*s; }
// sky colour along a direction, also used by reflections
vec3 skyColor(vec3 d){ float t=clamp(d.y,0.,1.); return mix(mix(uSkyLow,uHazeSun,skGlow(d)*.6*(1.-t)),uSkyUp,pow(t,.55)); }
// height of the ground below a world position (50 m grid: good for gradients, not for contact)
float skGround(vec2 xz){ return textureLod(uTerrain,(xz+24025.)/48050.,0.).r; }
// Sun visibility from the cascaded shadow atlas. gx, gy: screen derivatives of vp.
// The comparison depth follows the plane of the receiver where that rises towards the light, so no visible offset (peter-panning)
// is needed and inner corners stay clean. A 3x3 quadratic B-spline finds the edge. There a 5x5 Gaussian takes over, and where a
// texel is larger than a pixel also taps along the edge: they straighten the stairs of the texels, which a high sun stretches into
// long teeth on walls. Dividing by the screen-space slope gives an edge of 1 to 2 pixels.
float skLit(ivec2 t,vec3 s,vec2 g,float bias,float sg){ float d=texelFetch(uShadowMap,t,0).r; return (s.z-d+dot(g,vec2(t)+.5-s.xy))*sg+bias>=0.||(s.z-d)*sg+bias>=0.?1.:0.; }
float skShadow(int c,vec3 vp,vec3 gx,vec3 gy,vec3 gn,float lift){
  mat4 M=c<2?(c==0?uShadowMat[0]:uShadowMat[1]):c==2?uShadowMat[2]:c==3?uShadowMat[3]:uShadowMat[4];
  vec3 r0=vec3(M[0].x,M[1].x,M[2].x),r1=vec3(M[0].y,M[1].y,M[2].y),r2=vec3(M[0].z,M[1].z,M[2].z);
  vec3 s=(M*vec4(vp,1.)).xyz; vec2 b=floor(s.xy),f=s.xy-b-.5;
  float k0=dot(r0,r0),k2=dot(r2,r2),q=dot(r2,gn),ln=sqrt(k2)*length(gn)+1e-30,cs=abs(q)/ln; q=(q<0.?-1.:1.)*max(cs,.09)*ln;
  vec2 g=-(k2/k0)*vec2(dot(r0,gn),dot(r1,gn))/q;                       // stored depth change per texel on the receiver plane
  float bias=(abs(g.x)+abs(g.y))*.35+sqrt(k2)*(.012+lift+.06/sqrt(k0)); // sqrt(k2): stored depth per metre, 1/sqrt(k0): texel in metres
  vec3 wx=vec3(.5*(.5-f.x)*(.5-f.x),.75-f.x*f.x,.5*(.5+f.x)*(.5+f.x)),wy=vec3(.5*(.5-f.y)*(.5-f.y),.75-f.y*f.y,.5*(.5+f.y)*(.5+f.y)),dx=vec3(f.x-.5,-2.*f.x,f.x+.5),dy=vec3(f.y-.5,-2.*f.y,f.y+.5);
  float r=0.; vec2 e=vec2(0.); ivec2 ib=ivec2(b); float sg=uShadowRev>.5?1.:-1.,t9[9];
  for(int j=0;j<3;j++) for(int i=0;i<3;i++){ float v=skLit(ib+ivec2(i-1,j-1),s,g,bias,sg); t9[j*3+i]=v; r+=v*wx[i]*wy[j]; e+=v*vec2(dx[i]*wy[j],wx[i]*dy[j]); }
  mat2 J=mat2(dot(r0,gx),dot(r0,gy),dot(r1,gx),dot(r1,gy)); // texels per pixel
  float mn=mix(.45,.16,smoothstep(.10,.75,cs)),a=clamp((r-.5)/clamp(length(J*e)*1.5,mn,1.)+.5,0.,1.); // wider where the light grazes the surface
  if(uShadowOn>1.5&&r>.03&&r<.97){
    vec2 W=vec2(0.),D=W,ws[5],ds[5]; for(int i=0;i<5;i++){ vec2 q=f-float(i-2),h=1.-q*q*.16,k=exp(q*q*-.413); ws[i]=k*h; ds[i]=k*q*(-.826*h-.32); W+=ws[i]; D+=ds[i]; }
    float r5=0.; vec2 e5=vec2(0.);
    for(int j=0;j<5;j++) for(int i=0;i<5;i++){ float v=i>0&&i<4&&j>0&&j<4?t9[(j-1)*3+i-1]:skLit(ib+ivec2(i-2,j-2),s,g,bias,sg); r5+=v*ws[i].x*ws[j].y; e5+=v*vec2(ds[i].x*ws[j].y,ws[i].x*ds[j].y); }
    float w=W.x*W.y; r5/=w; e5=e5/w-r5*D/W;
    float tw=1.-smoothstep(.45,.9,sqrt(abs(J[0].x*J[1].y-J[0].y*J[1].x))),n=length(e5);
    if(tw>0.&&n>.02){
      vec2 t=vec2(-e5.y,e5.x)/n; float S=r5,ow=1.;
      for(int i=0;i<8;i++){
        float o=(float(i>>1)+1.)*(1.55+.05*float(i>>1)),k=exp(-o*o*.024); vec2 p=s.xy+t*((i&1)==0?o:-o)-.5,h=fract(p); ivec2 q=ivec2(floor(p));
        S+=k*mix(mix(skLit(q,s,g,bias,sg),skLit(q+ivec2(1,0),s,g,bias,sg),h.x),mix(skLit(q+ivec2(0,1),s,g,bias,sg),skLit(q+ivec2(1,1),s,g,bias,sg),h.x),h.y); ow+=k;
      }
      r5=mix(r5,S/ow,tw);
    }
    a=mix(a,clamp((r5-.5)/clamp(length(J*e5)*1.5,mn,1.)+.5,0.,1.),min(1.,12.*(r-.03)*(.97-r)));
  }
  return a;
}
// Average share of sunlight that reaches a world position in the built-up city: stands in for the shadows that nobody draws beyond the
// last cascade. uTown (100 m cells, src/systems/farcity.js): r = wall area facing the sun per ground area x 0.4 (0.8 of it fits the drawn shadows), g = mean height / 128 m.
// skSeed in 0..1 (one number per building): the building stands wholly in the sun or in the shade, in the same proportion.
float skSeed=-1.;
float skTown(vec3 wp){
  vec4 t=textureLod(uTown,wp.xz/48000.+.5,0.); if(t.r<.004) return 1.;
  float q=max(wp.y-skGround(wp.xz),0.)/(t.g*128.+1.),s=exp(-t.r*2.*exp(-2.*q*q)*length(uSunDir.xz)/max(uSunDir.y,.06));
  return skSeed<0.?s:smoothstep(-.3,.3,s*1.3-.15-skSeed);
}
// far: what is returned beyond the last cascade
float shadowAt(vec3 vp,vec3 vn,float ndl,vec3 gx,vec3 gy,float curv,float far){
  float dist=length(vp); if(uShadowOn<.5||dist>uShadowSplit[4]) return far;
  vec3 gn=cross(gx,gy); float gl=length(gn); gn=gl<1e-12?vn:gn/gl; if(dot(gn,vn)<0.) gn=-gn;
  // smooth shaded low-poly forms: a facet that turns away from the sun before its shading does must not shadow itself,
  // the height missing under the ideal curve is about radius of curvature x angle
  float lift=min(clamp(ndl-dot(gn,mat3(viewMatrix)*uSunDir)-.015,0.,.35)*1.4/max(curv,.03),12.);
  int c=0; float hi=uShadowSplit[0]; for(int i=1;i<5;i++) if(dist>=hi){ c=i; hi=uShadowSplit[i]; }
  float r=skShadow(c,vp,gx,gy,gn,lift),k=smoothstep(hi*.88,hi,dist);
  if(k>0.) r=mix(r,c<4?skShadow(c+1,vp,gx,gy,gn,lift):far,k);
  return r;
}
float skCurv(vec3 vn,vec3 gx,vec3 gy){ vec3 a=SK_DX(vn),b=SK_DY(vn); return sqrt(max(dot(a,a)/max(dot(gx,gx),1e-12),dot(b,b)/max(dot(gy,gy),1e-12))); } // 1/radius in 1/m
float shadowAt(vec3 vp,vec3 vn,float ndl){ vec3 gx=SK_DX(vp),gy=SK_DY(vp); return shadowAt(vp,vn,ndl,gx,gy,skCurv(vn,gx,gy),1.); }
// soft shadows of drifting clouds, 1 = sun. src/systems/clouds.js owns the picture and the transform
float skCloud(vec2 xz){ return 1.-.75*uCloudXf.w*texture(uCloudMap,xz*uCloudXf.x+uCloudXf.yz).g; }
// cel light: vn view normal, wn world normal, vp view position
vec3 toonLight(vec3 alb,vec3 wn,vec3 vn,vec3 vp){
  float ndl=dot(wn,uSunDir),w=clamp(abs(SK_DX(ndl))+abs(SK_DY(ndl)),.02,.2); vec3 gx=SK_DX(vp),gy=SK_DY(vp); float cv=skCurv(vn,gx,gy);
  float l=smoothstep(.07-w,.07+w,ndl); vec3 wp=uCamPos+vp*mat3(viewMatrix);
  if(l>0.) l*=shadowAt(vp,vn,ndl,gx,gy,cv,uShadowOn<.5||dot(vp,vp)>uShadowSplit[4]*uShadowSplit[4]*.77?skTown(wp):1.);
  l*=skCloud(wp.xz); float wall=1.-smoothstep(.35,.8,abs(wn.y)),h=clamp((wp.y-skGround(wp.xz))/90.,0.,1.); h=1.-(1.-h)*(1.-h);
  // lit: a little warmer and brighter towards the top of a wall, and on faces that look at the sun
  vec3 lit=uSunCol*(.955+.05*smoothstep(.2,.9,ndl))*mix(vec3(1.),mix(vec3(.93,.965,1.0),vec3(1.05,1.035,1.01),h),wall);
  // shade: light bounced from the street below, deeper blue above; faces turned fully away are darker than side faces
  vec3 sh=uShadeCol*(1.+.12*wn.y)*mix(vec3(1.),mix(vec3(1.13,1.08,1.01),vec3(.90,.94,.985),h)*(1.+.13*clamp(ndl+.35,-.6,.4)),wall);
  float y=dot(alb,vec3(.3,.55,.15)); vec3 a=max(mix(vec3(y),alb,1.12),0.);   // colours stay clean in the shade
  vec3 o=mix(a*sh+uShadeCol*vec3(.010,.012,.018),alb*lit,l); float dd=dot(vp,vp);
  // painted distance: by day roofs, walls and asphalt get lighter and bluer between 0.5 and 4 km, so that the far city is a pale pastel carpet and not grey noise.
  // Greens keep more of their depth, water and sky do not pass here. Every level of detail does the same, so no border is seen
  if(dd>2.5e5&&uNight<.5){
    float q=smoothstep(500.,4000.,sqrt(dd))*(1.-2.*uNight),gr=smoothstep(.06,.30,(o.g-max(o.r,o.b))/max(o.g,.02)),dy=1.-clamp((uSkyLow.r-uSkyLow.b)*2.5,0.,1.);
    o=mix(o,pow(max(o,0.),vec3(mix(.70,.86,gr)))*mix(vec3(1.),vec3(.95,1.055,1.11),dy*(1.-gr)),q);
  }
  return o;
}
// Aerial perspective. wdir: unit vector from the camera to the point, vp: view position. Air gets thinner with height, so
// towers and mountain tops stay clearer than their feet; red is lost first, so distance turns blue before it turns pale.
vec3 aerial(vec3 c,vec3 vp,vec3 wdir){
  const float H=1300.; float d=length(vp),y0=max(uCamPos.y,0.),y1=max(uCamPos.y+wdir.y*d,0.),a=(y1-y0)/H;
  float m=exp(-y0/H)*(abs(a)<.01?1.-a*.5:(1.-exp(-a))/a),x=pow(d*m/(uHazeDist*mix(1.4,1.,uNight)),mix(1.4,1.3,uNight)); // clear air by day; the lamps of the night use the plain values
 
  vec3 T=exp(-x*vec3(1.42,1.14,.84)); float g=skGlow(wdir),far=smoothstep(14000.,90000.,d),low=exp(-y1/420.);
  vec3 hz=mix(uAir,uHaze,max(low*(.8+.1*far),far*.35)); hz=mix(hz,uHazeSun,g*.55);
  return mix(hz,c,T*.97+.03);
}
float bayer(vec2 p){ ivec2 q=ivec2(p)&3; int i=q.x+q.y*4; float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i]+.5)/16.; }
`;
/** Fade by screen door: uFade in 0..1 shows that share of pixels, uFade in -1..0 shows the complement. */
export const FADE = /* glsl */ `uniform float uFade; void fadeTest(){ if(uFade>.999) return; float b=bayer(gl_FragCoord.xy); if(uFade>=0.? b>uFade : b<=1.+uFade) discard; }`;
