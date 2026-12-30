// Takes the "aerial photograph" of a town: every surface is drawn straight down with sun shadows, sky light and
// surface detail, and stored in one large picture. Alpha remembers how much direct sun each point receives.
import { gl, Program, tex, fbo, freeTex, freeFbo, target, blend, caps } from './gl.js';
import { rng } from '../city/geo.js';
const MV = `layout(location=0) in vec3 a_p;layout(location=1) in vec4 a_u;layout(location=2) in vec4 a_n;layout(location=3) in vec4 a_c;
uniform vec4 u_view;out vec3 P;out vec4 U;out vec3 N;out vec3 C;flat out int K;
void main(){P=a_p;U=a_u;N=a_n.xyz;K=int(a_c.w*255.+.5);C=a_c.xyz;gl_Position=vec4((a_p.xy-u_view.xy)*u_view.zw-1.,.95-a_p.z/200.,1.);}`;
const HF = `in vec3 P;out vec4 o;void main(){o=vec4(P.z,0.,0.,1.);}`;
const HT = `layout(location=0) in vec4 i_a;layout(location=1) in vec4 i_b;uniform vec4 u_view;out vec2 q;out vec2 h;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c;h=vec2(i_a.w,i_a.z);gl_Position=vec4((i_a.xy+c*i_a.z-u_view.xy)*u_view.zw-1.,0.,1.);}`;
const HTF = `in vec2 q;in vec2 h;out vec4 o;void main(){float d=dot(q,q);if(d>1.)discard;o=vec4(h.x*(.45+.55*sqrt(1.-d)),0.,0.,1.);}`;
const LV = `layout(location=0) in vec4 i_a;uniform vec4 u_view;out vec2 q;out float s;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c;s=i_a.w;gl_Position=vec4((i_a.xy+c*i_a.z-u_view.xy)*u_view.zw-1.,0.,1.);}`;
const LF = `in vec2 q;in float s;uniform vec3 u_lampA,u_lampB;out vec4 o;void main(){float d=dot(q,q);if(d>1.)discard;float a=(1.-d);a*=a;o=vec4(mix(u_lampA,u_lampB,step(.72,s))*(a*.55+exp(-d*26.)*1.3),0.);}`;
const SF = `in vec3 P;in vec4 U;in vec3 N;in vec3 C;flat in int K;out vec4 o;
uniform sampler2D u_h,u_noise,u_lamp;uniform vec2 u_size;uniform vec3 u_sun,u_sunC,u_skyC;uniform float u_night,u_snow,u_wet,u_autumn,u_dust;uniform int u_steps;
float H(vec2 p){return textureLod(u_h,p/u_size,0.).x;}
vec4 nz(vec2 p){return texture(u_noise,p);}
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ln(float x,float w){float f=fwidth(x)*.75;return 1.-smoothstep(w-f,w+f,abs(x));}
float st(float e,float x){float f=fwidth(x)*.75+1e-5;return smoothstep(e-f,e+f,x);}
vec2 brick(vec2 p,vec2 s,out vec2 id){p/=s;float r=floor(p.y);p.x+=.5*mod(r,2.);id=vec2(floor(p.x),r);vec2 f=fract(p);return min(f,1.-f)*s;}
void main(){
 vec2 W=P.xy,u=U.xy;float e=U.z,q=U.w;vec3 c=C;vec3 n=normalize(N);vec2 bump=vec2(0.);float em=0.,spec=0.;vec3 glow=vec3(0.);
 vec4 n1=nz(W/61.),n2=nz(W/13.),n3=nz(W/3.7);vec2 id;float big=n1.x-.5,med=n2.x-.5,fin=n3.x-.5;float snowy=1.;
 if(K==0||K==22){c*=1.+big*.24+med*.12+fin*.16;if(K==0)c*=mix(1.,.90,smoothstep(.60,.74,n2.z)*smoothstep(.42,.62,nz(W/47.+.3).y));else{vec2 sl=W/7.5,sf=abs(fract(sl)-.5);c*=.93+.12*hs(floor(sl));c*=1.-.28*ln(.5-max(sf.x,sf.y),.012);c*=1.-.25*smoothstep(.62,.8,nz(W/83.).x);}float cr=abs(nz(W/29.).z-.5);c*=1.-.18*(1.-smoothstep(0.,.012,cr));
  if(K==22){float a=abs(fract(u.x/2.7)-.5)*2.7;c=mix(c,vec3(.8),.55*(1.-st(.06,1.35-a)));}}
 else if(K==1||K==2){float hw=q,x=u.x,v=u.y;c*=1.+big*.2+med*.12+fin*.16;float lane=hw>7.?3.2:hw*.5;c*=1.-.16*exp(-pow((abs(abs(x)-lane*.95)-.75)/.35,2.));
  float patchy=step(.83,hs(floor(vec2(x/2.4+7.,v/5.))));c*=1.-.18*patchy;float cr=abs(nz(vec2(x,v)/23.).z-.5);c*=1.-.4*(1.-smoothstep(0.,.01,cr));
  vec3 pn=vec3(.86,.85,.8);float wear=.55+.45*smoothstep(.3,.6,n2.y);float mk=0.;
  if(K==1){mk=max(mk,ln(x,.07)*step(.42,fract(v/6.))*step(6.5,e));}
  else{mk=max(mk,ln(abs(x)-.18,.08)*step(6.5,e));mk=max(mk,ln(abs(x)-hw*.5,.07)*step(.5,fract(v/5.))*step(6.5,e));}
  mk=max(mk,ln(abs(x)-(hw-2.25),.05)*step(8.,e));
  if(e>1.3&&e<4.5){mk=max(mk,st(.5,fract(x/1.1+.25)));}mk=max(mk,ln(e-5.6,.18));c=mix(c,pn,mk*wear*.9);
  float g=smoothstep(hw-.5,hw,abs(x));c*=1.-.35*g;}
 else if(K==3){vec2 b=brick(W,vec2(.32,.24),id);float r=hs(id);c*=.72+.5*r;c*=.62+.38*smoothstep(0.,.07,min(b.x,b.y));c*=1.+big*.5+med*.35;c=mix(c,vec3(.3,.36,.18),smoothstep(.62,.8,n2.z)*.35);}
 else if(K==4){vec2 b=brick(u,vec2(1.2,.8),id);c*=.88+.2*hs(id);c*=.8+.2*smoothstep(0.,.06,min(b.x,b.y));c*=1.+big*.3+med*.25;float k=1.-st(.28,e);c=mix(c,vec3(.78,.77,.74),k*.75);c*=1.-.3*smoothstep(.55,.75,n2.z)*(1.-k)*smoothstep(.42,.62,nz(W/47.+.3).y);}
 else if(K==5){vec2 g=abs(fract(u/5.)-.5)*5.;vec2 b=brick(u,vec2(.8,.8),id);c*=.88+.18*hs(id);c*=.84+.16*smoothstep(0.,.05,min(b.x,b.y));float l=1.-st(.22,min(2.5-g.x,2.5-g.y));c=mix(c,c*.62,l);c*=1.+big*.3+med*.2;c=mix(c,c*1.18,1.-st(.6,e));}
 else if(K==6||K==19){float t=.5+big*.9+med*.5;c*=.62+t*.8;c=mix(c,vec3(.52,.47,.24),smoothstep(.55,.85,n1.y)*.55);c*=.85+.35*n3.y;if(K==19){c*=.9+.16*step(.5,fract(u.y/5.));c=mix(c,vec3(.55,.5,.26),.25);}c*=.8+.2*smoothstep(0.,.5,e);bump=(n3.xz-.5)*.7;}
 else if(K==7){c*=.82+n3.x*.35+big*.25;c*=1.-.15*smoothstep(q*.8,q,abs(u.x));bump=(n3.xz-.5)*.4;}
 else if(K==8){c*=.9+big*.35+med*.25+fin*.2;float d=sin(dot(W,vec2(.8,1.7))+big*16.)*.5;bump=vec2(d*.10);c*=1.+d*.05;}
 else if(K==9){c*=.82+big*.4+med*.35+fin*.3;c*=.75+.25*smoothstep(0.,.8,e);}
 else if(K==10){vec2 b=brick(u,vec2(1.6,.8),id);c*=.8+.3*hs(id);c*=.7+.3*smoothstep(0.,.07,min(b.x,b.y));c*=1.+med*.3;}
 else if(K==12){float x=abs(u.x);c=vec3(.42,.38,.34)*(.75+n3.y*.55);float sl=step(.45,fract(u.y/.75))*step(abs(x-0.),q-1.);float lx=abs(mod(u.x+q,4.)-2.);c=mix(c,vec3(.3,.25,.21),sl*(1.-step(1.25,lx)));c=mix(c,vec3(.75,.74,.72),ln(lx-.72,.07));}
 else if(K==13){c*=.95+.13*step(.5,fract(u.x/9.))+med*.2;float X=abs(u.x),Y=abs(u.y),hw=q-2.,hh=min(q*.62,27.);float m=0.;m=max(m,ln(X-hw,.1)*step(Y,hh));m=max(m,ln(Y-hh,.1)*step(X,hw));m=max(m,ln(X,.1)*step(Y,hh));m=max(m,ln(length(u)-8.,.1));m=max(m,max(ln(X-(hw-12.),.1)*step(Y,14.),ln(Y-14.,.1)*step(hw-12.,X)*step(X,hw)));c=mix(c,vec3(.9),m*.8);}
 else if(K==14){float r=floor(u.y/.3);c*=.75+.4*hs(vec2(r,floor(u.x/3.+hs(vec2(r))*3.)));c*=.75+.25*smoothstep(0.,.04,abs(fract(u.y/.3)-.0)*.3);c*=1.+med*.3;}
 else if(K==15){float r=nz(W/2.1).y;c=mix(vec3(.2,.32,.12),c,st(.5,r));bump=(n3.xz-.5);}
 else if(K==16){c*=.8+big*.7+med*.2;}
 else if(K==17){vec2 g=W*1.3+med*3.;vec2 f=fract(g)-.5;float r=hs(floor(g));c*=.55+.8*r;c*=.6+.6*smoothstep(.5,.2,length(f));bump=f*1.6;c*=1.+big*.5;}
 else if(K==18){c*=.72+.4*step(.5,fract(u.y/.7));}
 else if(K==20){float r=length(u),a=atan(u.y,u.x);vec2 b=brick(vec2(a*14.,r),vec2(1.1,.9),id);c*=.88+.18*hs(id);float s=abs(fract(a/6.2831853*12.)-.5)*2.;float ray=st(s*.0+.5,1.-s*.9-r/q*.55+.35*0.);c=mix(c,c*vec3(.72,.62,.55),ray*step(4.,r)*step(r,q-6.));c=mix(c,c*.6,ln(r-q+5.,.35)+ln(r-4.,.25));c*=1.+big*.3+med*.2;}
 else if(K==21){float r=length(u);float a=atan(u.y,u.x);vec3 b=vec3(.33,.33,.34)*(1.+med*.3);c=b;float ring=ln(r-q+1.,.55);float ch=step(.5,fract(a/6.2831853*24.));vec3 yw=vec3(.98,.62,.08);c=mix(c,mix(yw,vec3(.12),ch),ring);c=mix(c,vec3(.95),ln(r-q*.62,.22));vec2 A=abs(u);float L=max(ln(A.x-2.6,.55)*step(A.y,4.2),ln(u.y,.55)*step(A.x,2.6));c=mix(c,vec3(.95),L);c=mix(c,b,smoothstep(.55,.85,n2.y)*.35);snowy=.15;}
 else if(K==23){vec2 g=vec2(u.x+7.5,u.y+2.3);float s=g.x/15.*17.,y=g.y/4.6;float k=0.;float ci=floor(s/4.4),x=fract(s/4.4)*4.4;float w=.75;if(ci==0.){k=max(max(step(x,w),step(2.4,x)*step(x,2.4+w)),step(abs(y-.5),.09)*step(x,2.4+w));}else if(ci==1.){k=max(step(x,w),step(x,3.)*max(max(step(y,.17),step(.83,y)),step(abs(y-.5),.09)));}else if(ci==2.){k=max(step(x,w),step(x,3.)*step(.83,y));}else{k=max(step(x,w),step(x,3.)*max(step(y,.17),step(abs(y-.5),.09)));k=max(k,step(2.4,x)*step(x,3.1)*step(y,.5));}if(s<0.||s>17.||y<0.||y>1.)k=0.;c=mix(vec3(.80,.24,.08)*(.85+fin*.5),vec3(.97,.95,.88),k*smoothstep(.1,.3,n3.y));snowy=0.;}
 // ---- roofs
 else if(K==30){vec2 g=vec2(u.x/.55,u.y/.42);float r=floor(g.y);float cx=floor(g.x);c*=.74+.42*hs(vec2(cx,r)+q*17.);c*=1.+med*.35+big*.25;float f=fract(g.x);bump.x+=(f-.5)*.9;c*=.72+.28*smoothstep(0.,.22,fract(g.y));c=mix(c,vec3(.34,.33,.2),smoothstep(.6,.82,n2.z)*.4);c*=.75+.25*st(.2,e);}
 else if(K==31){float f=abs(fract(u.x/.7)-.5);c*=1.+big*.25+med*.18;c*=.9+.14*hs(vec2(floor(u.x/.7),q*31.+floor(u.y/3.)));c=mix(c,c*1.25,1.-st(.06,.5-f));c*=1.-.12*(1.-st(.04,abs(fract(u.y/2.4)-.5)));spec=.25;}
 else if(K==32||K==33){c*=1.+big*.28+med*.3+fin*.22;c*=mix(1.,.72,smoothstep(.55,.75,n2.z)*(K==33?.3:.7));if(K==33)c*=.95-.12*(1.-st(.05,abs(fract(u.x/1.1)-.5)));float par=1.-st(.38,e);c=mix(c*.96,vec3(dot(c,vec3(.33)))*1.35+.07,par*.8);c*=1.-.25*(1.-smoothstep(.38,1.1,e))*(1.-par);}
 else if(K==34){float f=abs(fract(u.x/.9)-.5);c*=.9+.25*hs(vec2(floor(u.x/.9),q*9.))+med*.35;c=mix(c,c*.7,1.-st(.05,.5-f));spec=.2;}
 else if(K==35){vec2 f=abs(fract(u/vec2(1.8,1.4))-.5);float g=st(.44,max(f.x,f.y));vec2 i=floor(u/vec2(1.8,1.4));c=mix(c*(.7+.5*hs(i+q)),vec3(.8),g*.8);spec=.9;bump+=(vec2(hs(i),hs(i+3.))-.5)*.08;em=.32*step(.93,hs(i+q*3.));}
 else if(K==36){float f=sin(u.x*12.);bump.x+=f*.25;c*=1.+big*.3+med*.25;c*=.93+.1*hs(vec2(floor(u.y/6.),floor(u.x/1.)));c=mix(c,vec3(.42,.24,.14),smoothstep(.58,.8,n2.z)*.55);if(abs(fract(u.x/9.)-.5)<.05&&fract(u.y/8.)>.4)c=mix(c,vec3(.75,.8,.8),.6);spec=.2;}
 else if(K==37||K==41){vec2 b=brick(u,vec2(1.8,1.2),id);c*=.88+.18*hs(id);c*=.84+.16*smoothstep(0.,.06,min(b.x,b.y));c*=1.+big*.25+med*.2;}
 else if(K==38){c*=.88+big*.35+med*.3+fin*.16;float par=1.-st(.42,e);c=mix(c*.94,c*1.18,par);c*=1.-.22*(1.-smoothstep(.42,1.3,e))*(1.-par);if(e>1.5){vec2 g=floor(W/2.2);if(hs(g)>.965)c=mix(vec3(.7,.2,.15),vec3(.2,.35,.5),hs(g+9.));}}
 else if(K==39){c*=.7+.6*nz(vec2(u.x*.9,u.y*.12)).y+med*.2;}
 else if(K==40){float t=.5+big*.6+med*.8;c=vec3(.26,.36,.14)*(.6+t*.9);float par=1.-st(.6,e);c=mix(c,vec3(.6,.59,.56),par);bump=(n3.xz-.5)*.6*(1.-par);}
 else if(K==42){float s=step(.5,fract(u.x/.8));c=mix(c,vec3(.92,.9,.84),s);c*=1.-.2*min(1.,abs(u.y)/1.5);}
 else if(K==43){vec2 f=abs(fract(u/vec2(1.,.65))-.5);c=mix(c,vec3(.55,.6,.66),st(.46,max(f.x,f.y))*.7);spec=.8;}
 else if(K==44){if(q<1.){float r=length(u);c=mix(c,c*.35,ln(r-.35,.2));c=mix(c,vec3(.25),ln(fract(atan(u.y,u.x)*.9)-.5,.15)*step(r,.4));}else if(q<2.){c*=.75+.35*step(.5,fract(u.x*3.));}else if(q>8.){c*=.8+.3*hs(floor(u*3.));vec2 g=vec2(u.x,abs(fract(u.y/.9)-.5)*.9);c=mix(c,vec3(.1),1.-st(.2,length(g)));c=mix(c,vec3(.66,.36,.24),ln(length(g)-.27,.07));}else if(q>2.5){c*=.8+.3*step(.5,fract(length(u)*2.));}c*=.75+.25*st(.12,e);}
 else if(K==45){c*=.9+med*.4;c+=.18*smoothstep(.45,.62,nz(W/5.).z);spec=.7;}
 // ---- vehicles and small things
 else if(K==50||K==59){float X=u.x,Y=abs(u.y);float hood=X;vec3 gla=vec3(.05,.07,.09);float cab=st(.0,.82-abs(X+.25)*.0-Y)*1.;float w1=step(.45,X)*step(X,1.15)*step(Y,.72-.06*(X-.4));float w2=step(-1.75,X)*step(X,-1.3)*step(Y,.68);float sd=step(-1.3,X)*step(X,.45)*step(.7,Y)*step(Y,.84);c*=1.+.12*step(Y,.68)*step(-1.3,X)*step(X,.45);c=mix(c,gla,max(max(w1,w2),sd));float r=length(max(abs(u)-vec2(1.9,.55),0.));if(r>.42)discard;c*=1.-.35*smoothstep(.2,.42,r);spec=.8;if(X>2.0&&Y>.5&&Y<.8)c=vec3(.9,.88,.8);if(X<-2.05&&Y>.5&&Y<.82)c=vec3(.6,.05,.04);bump.y=u.y*.35;}
 else if(K==51){float Y=abs(u.y);c=mix(c,vec3(.9),step(Y,.9)*.25);vec2 f=abs(fract(vec2(u.x/3.6,0.))-.5);c=mix(c,vec3(.6),step(f.x,.13)*step(Y,.5));c*=.8+.2*st(.15,e);if(u.x>5.05)c=vec3(.06,.08,.1);spec=.4;bump.y=u.y*.2;}
 else if(K==52){c*=.82+.25*step(.5,fract(u.x/.5))+med*.25;c=mix(c,vec3(.36,.2,.12),smoothstep(.6,.8,n3.z)*.5);c*=.8+.2*st(.1,e);}
 else if(K==53){c=mix(vec3(.62,.44,.26)*(.8+.3*step(.5,fract(u.y/.28))),c,1.-st(.28,e));if(abs(u.x+q*.12)<q*.16&&abs(u.y)<.62)c=vec3(.9,.89,.85)*(.8+.2*step(abs(u.x+q*.12),q*.13));}
 else if(K==56){float r=floor(u.y/.25);c*=.75+.4*hs(vec2(r,floor(u.x/2.)));}
 if(u_dust>0.){c=mix(c,vec3(.78,.62,.42),u_dust*(.25+.5*n1.x)*max(n.z,0.));}
 if(u_autumn>0.&&(K<=9)){float l=step(.80,hs(floor(W*3.1)))*smoothstep(.45,.62,n2.z+big*.4);c=mix(c,mix(vec3(.72,.36,.08),vec3(.8,.56,.12),hs(floor(W*3.1)+4.)),l*u_autumn);}
 float sn=0.;if(u_snow>0.&&snowy>0.){float t=(K==1||K==2)?smoothstep(.35,.75,abs(abs(U.x)-U.w*.5)/U.w*1.6+med*.8)*.6+.28:K==50||K==51?.75*st(.2,e):.93;t*=smoothstep(.15,.62,n.z+med*.25);if(K==12||K==21||K==16||K==45)t*=.25;if(K>=30&&K<=39)t*=1.-.8*smoothstep(-.02,.22,dot(normalize(n.xy+1e-4),normalize(u_sun.xy))*(1.-n.z)*2.2+fin*.12);sn=t*u_snow*snowy;c=mix(c,vec3(.90,.93,.98)*(1.+big*.08+fin*.06),sn);bump*=1.-sn*.8;bump+=(n2.xz-.5)*.18*sn;}
 c=clamp(c,0.,1.);c*=c;n=normalize(n+vec3(bump*.5,0.));
 // sun: walk towards it over the height map
 float z=P.z+.12,vis=1.;vec2 sd=u_sun.xy/length(u_sun.xy);float ta=u_sun.z/length(u_sun.xy);float t=.35;float jit=hs(gl_FragCoord.xy);t+=jit*.25;
 for(int i=0;i<u_steps;i++){float hh=H(W+sd*t);float d=z+t*ta-hh;vis=min(vis,.5+d/(t*.035+.12));if(vis<=0.)break;t+=.24+t*.045;if(t*ta>130.)break;}vis=clamp(vis,0.,1.);vis=vis*vis*(3.-2.*vis);
 // sky: how high the horizon stands all round
 float ao=0.;float a0=jit*.785;for(int i=0;i<8;i++){float a=a0+float(i)*.7854;vec2 d=vec2(cos(a),sin(a));float m=0.;float r=.7+jit*.4;for(int k=0;k<5;k++){m=max(m,(H(W+d*r)-P.z)/r);r*=2.1;}ao+=1.-m/sqrt(1.+m*m);}ao/=8.;ao=ao*.94+.06;
 float nl=max(dot(n,u_sun),0.);vec3 sky=u_skyC*(.55+.45*n.z)*ao;vec3 bounce=u_sunC*.10*(1.-ao)*vec3(1.,.9,.78);
 vec3 L=u_sunC*nl*vis+sky+bounce;vec3 col=c*L;
 if(spec>0.){vec3 r=reflect(vec3(0.,0.,-1.),n);float s=pow(max(dot(r,u_sun),0.),24.);col+=u_sunC*s*vis*spec*.5+u_skyC*spec*.10*ao;}
 if(u_night>0.){vec3 lm=texture(u_lamp,W/u_size).xyz;float lift=exp(-P.z*.16);col+=c*lm*lift*u_night*ao*1.4;if(u_wet>0.&&P.z<.6)col+=lm*u_wet*.10*(.4+n2.x);col+=vec3(1.,.72,.38)*em*u_night;}
 if(u_wet>0.&&P.z<.6)col*=1.-.28*u_wet;
 col*=1.12;col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);col=mix(vec3(dot(col,vec3(.3,.55,.15))),col,.93);o=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),vis*clamp(nl*1.2,0.,1.));}`;
let PR = null;
export const bakePrograms = () => PR ||= { h: new Program('height', HF, MV), t: new Program('treeheight', HTF, HT), l: new Program('lamps', LF, LV), s: new Program('photo', SF, MV) };
export function meshVao(m) { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m.a.subarray(0, m.n * 9), gl.STATIC_DRAW); const S = 36; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.BYTE, true, S, 28); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, S, 32); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(m.idx), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: m.idx.length, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(b); gl.deleteBuffer(ib); }, draw() { if (!this.n) return; gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_INT, 0); } }; }
export function instVao(data, per) { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); for (let i = 0; i < per / 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, per * 4, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return { vao, n: data.length / per, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(b); }, draw() { if (!this.n) return; gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); } }; }
// four independent tiling noises; x and z are smooth, y is speckle
let NT = null;
export function noiseTex() { if (NT) return NT; const S = 256, d = new Uint8Array(S * S * 4), R = rng(7), oct = (n) => { const g = Float32Array.from({ length: n * n }, () => R()); return (x, y) => { x = x / S * n; y = y / S * n; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const G = (a, b) => g[(a % n) + (b % n) * n]; return (G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - v) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * v; }; }; const mk = (a) => { const o = a.map(oct); return (x, y) => { let s = 0, w = .5, t = 0; for (const f of o) { s += f(x, y) * w; t += w; w *= .55; } return s / t; }; }; const f = [mk([8, 16, 32, 64, 128]), mk([64, 128]), mk([6, 12, 24, 48, 96])]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y * S + x) * 4; f.forEach((q, i) => { d[k + i] = Math.max(0, Math.min(255, ((q(x, y) - .5) * 1.7 + .5) * 255)); }); d[k + 3] = R() * 255; } NT = tex(S, S, 'rgba8', { data: d, wrap: 'repeat', filter: 'mip' }); gl.bindTexture(gl.TEXTURE_2D, NT.t); gl.generateMipmap(gl.TEXTURE_2D); return NT; }
export const sunVec = L => { const a = L.az * Math.PI / 180, e = L.el * Math.PI / 180; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; };
// tick(fraction) is awaited after every tile so the page can show the picture arriving
export async function photograph(C, look, { ppm = 10, ss = 1, steps = 64, tile = 512, tick = async () => { } } = {}) {
  const p = bakePrograms(), W = C.W, H = C.H, mx = gl.getParameter(gl.MAX_TEXTURE_SIZE); ppm = Math.min(ppm, mx / W); const g = {}; for (const k of ['ground', 'solid', 'deco']) g[k] = meshVao(C[k]);
  const hs = Math.min(ppm, 5), hw = Math.round(W * hs), hh = Math.round(H * hs), ht = tex(hw, hh, 'r16f'), hf = fbo([ht]), view = [0, 0, 2 / W, 2 / H];
  gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); target(hf); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); p.h.use({ u_view: view }); g.solid.draw(); g.deco.draw(); const ti = instVao(Float32Array.from(C.trees.flatMap(t => [t.x, t.y, t.r * .92, t.h, 0, 0, 0, 0])), 8); p.t.use({ u_view: view }); ti.draw(); gl.blendEquation(gl.FUNC_ADD);
  const lt = tex(Math.round(W), Math.round(H), 'rgba16f'), lf = fbo([lt]); target(lf); gl.clear(gl.COLOR_BUFFER_BIT); const li = instVao(Float32Array.from(C.lamps.flatMap((l, i) => [l[0], l[1], l[2] || 13, l[3] ?? (i * .618) % 1])), 4); if (look.night) { p.l.use({ u_view: view, u_lampA: look.lampA || [1, .62, .28], u_lampB: look.lampB || [.8, .85, 1] }); blend('add'); li.draw(); } blend(null);
  const w = Math.round(W * ppm), h = Math.round(H * ppm), mips = Math.floor(Math.log2(Math.max(w, h))) + 1, out = tex(w, h, 'rgba8', { mips, filter: 'mip', aniso: 2 }); const T = tile, ct = tex(T * ss, T * ss, 'rgba8'), dt = tex(T * ss, T * ss, 'd24', { filter: 'nearest' }), cf = fbo([ct], dt), of = fbo([out]); const nx = Math.ceil(w / T), ny = Math.ceil(h / T), order = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) order.push([i, j]);
  p.s.use({ u_h: ht, u_noise: noiseTex(), u_lamp: lt, u_size: [W, H], u_sun: sunVec(look), u_sunC: look.sun, u_skyC: look.sky, u_night: look.night || 0, u_snow: look.snow || 0, u_wet: look.wet || 0, u_autumn: look.autumn || 0, u_dust: look.dust || 0, u_steps: steps });
  let k = 0; for (const [i, j] of order) { target(cf); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const s = T / ppm; p.s.use({ u_h: ht, u_noise: noiseTex(), u_lamp: lt, u_view: [i * s, j * s, 2 / s, 2 / s] });
    // roofs first, so that hidden street is not computed; streets paint over each other in order
    gl.colorMask(false, false, false, false); p.h.use({ u_view: [i * s, j * s, 2 / s, 2 / s] }); g.solid.draw(); g.deco.draw(); gl.colorMask(true, true, true, true); p.s.use({}); gl.depthMask(false); g.ground.draw(); g.solid.draw(); g.deco.draw(); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, cf.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, of.f); const x1 = Math.min(w, (i + 1) * T), y1 = Math.min(h, (j + 1) * T); gl.blitFramebuffer(0, 0, (x1 - i * T) * ss, (y1 - j * T) * ss, i * T, j * T, x1, y1, gl.COLOR_BUFFER_BIT, gl.LINEAR); await tick(++k / order.length, out); }
  gl.bindTexture(gl.TEXTURE_2D, out.t); gl.generateMipmap(gl.TEXTURE_2D); for (const k in g) g[k].free(); ti.free(); li.free(); for (const f of [hf, lf, cf, of]) freeFbo(f); for (const t of [lt, ct, dt]) freeTex(t); return { photo: out, height: ht, ppm: w / W };
}
