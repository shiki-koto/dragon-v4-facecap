varying vec3 colorV,nor,orig,shadow;
varying vec4 info;
uniform sampler2D shade;
uniform float a_noEyeHighlights;
uniform float passID,a_blush,a_knitL,a_knitR,a_inner,a_wideL,a_wideR,unit,a_warmth,a_smile;
float hash(vec2 v){vec3 q=fract(v.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise2(vec2 v){
 vec2 p=floor(v),f=fract(v);f=f*f*(3.-2.*f);
 return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),mix(hash(p+vec2(0,1)),hash(p+vec2(1)),f.x),f.y);
}
float sq(float v){return v*v;}
float bell(float v){return exp(-v*v);}
float shadeWide(){
 float a=0.;
 for(int j=0;j<12;j++){
  float j1=float(j);
  vec2 of=vec2(cos(2.4*j1),sin(2.4*j1))*(1.2+.92*j1);
  float d=1199.*(shadow.z-texture2D(shade,shadow.xy+of/768.).x);
  a+=smoothstep(2.+unit*length(of),9.+unit*length(of),d);
 }
 return a/12.;
}
float shadowPCF(float nl){
 float a=0.;
 for(int j=-1;j<=1;j++)
 for(int i=-1;i<=1;i++){
  float d=1199.*(shadow.z-texture2D(shade,shadow.xy+vec2(float(i),float(j))*1.38/768.).x);
  a+=smoothstep(.72+unit*(1.7-nl),2.9+unit*3.,d);
 }
 return a/9.;
}
void main(){
 // Exclude both catchlights from the shadow map as well as the colour pass.
 if(a_noEyeHighlights>.5 && abs(info.z-8.)<.4)discard;
 if(passID>.5){if(abs(info.z-20.)<.4)discard;gl_FragColor=vec4(1);return;}
 int k=int(info.z+.5);
 vec3 c=max(1.055*pow(max(vec3(0.),colorV),vec3(1./2.4))-.055,vec3(.018));
 vec3 n=normalize(nor+vec3(0.,0.,.00001));
 if((mat3(viewMatrix)*n).z<0.)n=-n;
 vec3 key=normalize(vec3(-.36,.52,1.));
 float nl=dot(n,key),s=shadowPCF(nl),shine=max(dot(n,normalize(vec3(-.20,.21,1.))),0.);
 float t=-orig.y,x=abs(orig.x),seed=info.w;
 vec2 q=orig.xy+orig.z*vec2(.306,.19);
 float d=.71+.35*nl+.055*n.z;
 float r=pow(1.-clamp((mat3(viewMatrix)*n).z,0.,1.),3.);
 if(k==1||k==14||k==19){
  float soft=.732+.237*nl+.052*n.z;
  s=mix(s,shadeWide(),.68);
  s*=1.33;
  float wide=pow(shine,9.);
  c*=mix(vec3(.91,.86,.83),vec3(1.),smoothstep(-.4,.8,nl))*soft;
  c+=vec3(.043,.031,.019)*wide;
  if(k==1){
   float flush=a_blush*smoothstep(9.,25.,orig.z);
   float rose=bell((x-21.)/10.1)*bell((t-106.9)/6.75);
   float lidRose=bell((x-20.)/10.7)*bell((t-92.)/6.45);
   float noseRose=bell(x/5.25)*bell((t-105.7)/6.6);
   c+=flush*(vec3(.043,-.119,-.101)*(rose+.74*noseRose)+vec3(.05,-.098,-.062)*lidRose);
   c-=flush*rose*.029*pow(.5+.5*cos(x*5.1+t*1.85),5.);
   float knot=orig.x>0.?a_knitL:a_knitR;
   float pinch=bell((x-4.35-.13*(t-84.)-.073*sq(t-84.))/.61)*bell((t-84.)/2.27);
   c*=1.-smoothstep(26.,35.,orig.z)*(.19*pinch*(knot+.56*a_inner)+.10*knot*bell(x/3.4)*bell((t-87.25-.11*x*x)/.47));
   float nose=smoothstep(40.,47.,orig.z);
   float tip=bell((t-108.24)/1.72)*bell(x/1.7);
   float bridge=bell((t-99.46)/3.09)*bell(x/1.08);
   float pin=bell((t-108.48)/.59)*bell((x-.14)/.87);
   float sheen=.47+.53*pow(shine,12.);
   c+=vec3(1.,.955,.865)*nose*sheen*(.099*tip+.086*bridge+.049*pin);
   c*=1.-.069*bell((t-112.)/2.6)*bell(x/5.4)*(1.-nl)*nose;
   c+=.026*bell((t-105.)/4.)*bell((x-20.)/11.);
   // The warm blush rides with the lifted cheek vertices. Use rest
   // coordinates so that it remains registered while turning or talking.
   float lift=a_smile*smoothstep(22.,36.,orig.z);
   float cheek=bell((x-19.4)/9.15)*bell((t-111.55)/6.46);
   float adjacent=bell((x-13.85)/4.65)*bell((t-118.5+.42*(x-13.85))/3.6);
   float contact=bell((x-9.91)/1.68)*bell((t-122.24+.31*(x-9.91))/1.49);
   c*=1.-lift*(cheek*vec3(.006,.064,.058)+adjacent*vec3(.00,.025,.025)+contact*vec3(.066,.103,.105));
   c+=lift*vec3(.032,.019,.012)*adjacent;
   float lowerLip=bell((t-124.3)/1.32)*bell(x/5.5)*smoothstep(38.,44.,orig.z);
   c+=vec3(.11,.096,.082)*lowerLip*pow(shine,14.);
   float moist=bell((t-124.02+.08*cos(2.4*x))/.26)*bell(x/3.35)*smoothstep(39.,45.,orig.z);
   c+=vec3(.16,.136,.12)*moist*(.68+.28*cos(6.9*x)+.15*cos(2.9*x));
   c+=vec3(.037,.028,.02)*pow(shine,12.)*bell((t-133.)/4.)*bell(x/8.);
  }
  c*=vec3(1.)-vec3(.162,.19,.196)*s;
  c+=r*.04;
 }else if(k==2){
  float v=info.y, u=info.x+.018*sin(5.2*v+seed*1.41);
  float broad=noise2(vec2(4.2*u+seed*2.7,2.3*v+.33*seed));
  float strand=noise2(vec2(14.*u+seed*.98,4.1*v+seed*.17));
  float streak=noise2(vec2(33.*u+seed*.77,5.2*v));
  float variation=noise2(vec2(8.4*u+seed*1.12, 2.*v));
  float ridge=pow(max(0.,1.-abs(variation-.64)*2.1),2.);
  float band=bell((t-50.+7.*sin(.087*orig.x+.43)+4.*sin(seed*3.)+6.*(broad-.5))/10.3);
  float upper=bell((t-30.+5.*sin(.133*orig.x))/8.);
  float strandLight=smoothstep(.2,.8,.58*broad+.35*strand+.10*streak);
  float reflected=pow(max(0.,dot(n,normalize(vec3(-.33,.34,1.)))),4.);
  float glint=(.29+.71*reflected)*(.055+1.03*band+.52*upper)*(.22+.91*strandLight+.33*ridge);
  float edgeFade=.85+.15*smoothstep(.0,.19,min(u,1.-u));
  float diffuse=.78+.20*nl+.099*n.z+.235*(broad-.5)+.185*(variation-.5)+.133*(strand-.5)+.042*(streak-.5);
  c=mix(c,vec3(dot(c,vec3(.28,.56,.16))),.24)*diffuse*edgeFade;
  c+=vec3(1.,.945,.89)*(.178*glint+.042*pow(shine,10.)+.025*r+.014*ridge);
  c*=1.-.35*s;
 }else if(k==4||k==5){
  float relief=k==4?(.68+.52*nl+.08*n.z):.75;
  float rim=min(min(info.x,1.-info.x),min(info.y,1.-info.y));
  float tile=k==4?smoothstep(.045,.16,rim):0.;
  c=mix(vec3(.137,.127,.154),mix(c,vec3(dot(c,vec3(.333))),.38)*relief*.94,tile);
  c+=.061*tile*bell((rim-.17)/.049)*smoothstep(.2,.8,nl);
  c+=vec3(.088,.084,.106)*tile*pow(shine,13.)+.025*r;
  c*=1.-.27*s;
 }else if(k==23){
  // Use a continuous inner-mouth gradient independent of cabin light.
  vec3 mucosa=mix(vec3(.144,.063,.071),vec3(.32,.16,.148),smoothstep(35.2,47.,orig.z));
  gl_FragColor=vec4(mix(mucosa,vec3(.415,.223,.187),smoothstep(6.4,9.35,x)*smoothstep(34.,43.,orig.z)),1.);
  return;
 }else if(k==21){
  c*=mix(.78,.92,smoothstep(120.35,122.65,t))*(.96+.04*nl)*(1.-.09*s);
  c*=1.-.75*smoothstep(3.15,8.94,x);
  c=mix(c,vec3(.185,.091,.075),.91*smoothstep(6.22,9.1,x));
 }else if(k==22){
  c*=(.81+.07*nl-.11*s)*(.55+.45*smoothstep(124.42,126.96,t))*(1.-.5*smoothstep(2.1,8.,x));
 }else if(k==6){
  c*=.72+.32*nl+.075*n.z;
  c+=vec3(.16,.135,.118)*pow(shine,21.)*bell((t-124.)/1.6);
  c*=1.-.14*s; c*=1.-.26*bell((t-122.13)/.57);
 }else if(k==7||k==8||k==9||k==15||k==17||k==18){
  c*=1.-.13*s;
  if(k==9||k==7)c*=1.-.13*a_warmth;
  if(k==7||k==9)c*=.84+.15*smoothstep(89.,93.,t);
  if(k==7){
   float span=clamp((x-11.02)/17.05,0.,1.);
   float rim=94.45-2.36*span-3.42*pow(max(0.,sin(3.141593*span)),.73)-.50*sin(6.283185*span)+.065*sin(9.42478*span);
   rim-=4.12*(orig.x>0.?a_wideL:a_wideR)*pow(max(0.,sin(3.141593*span)),.73);
   c*=.66+.34*smoothstep(-.32,2.08,t-rim);
   c*=1.-.14*smoothstep(.69,.99,span)-.11*(1.-smoothstep(.02,.22,span));
   if(a_noEyeHighlights<.5)c+=vec3(.082,.076,.065)*bell((t-93.71)/1.19)*bell((x-18.83)/3.01);
  }
  if(k==7){
   float duct=bell((x-11.05)/1.05)*bell((t-94.38)/.84);
   c=mix(c,vec3(.67,.41,.345),duct*.94);
  }
  if(k==8)c+=.08;
 }else if(k==10||k==11||k==12||k==16){
  float tuft=noise2(q*vec2(.72,.39));
  float strand=noise2(q*vec2(2.2,.83)+.41*tuft);
  float wool=.156*(tuft-.5)+.099*(strand-.5)+.12*(noise2(q*.21)-.5);
  c*=.775+.167*nl+.04*n.z+wool;
  c+=.025*(1.+r)*tuft;
  c*=1.-.23*s;
 }else if(k==13||k==20){
  c*=.55+.55*nl+.15*n.z;
  c+=vec3(.86,.78,.69)*pow(shine,24.)*(k==13?.93:.23)+.05*r;
  c*=1.-.16*s;
 }else{
  c*=d+.061*(noise2(.43*q)-.5);
  c*=1.-s*.22;
 }
 // Cabin lighting in camera space, after the skin and textile response.
 float side=clamp(orig.x/90.,-1.,1.);
 float fire=max(dot(n,normalize(vec3(-1.,-.31,.16))),0.);
 float ice=max(dot(n,normalize(vec3(1.,.29,-.32))),0.);
 float lamp=max(dot(n,normalize(vec3(.95,-.45,.05))),0.);
 float edge=pow(max(0.,1.-n.z),1.65);
 float left=1.-smoothstep(-.36,.24,side);
 float glow=(.26+.74*left)*mix(.92,.61,smoothstep(140.,190.,t))*fire*(1.-.32*s);
 float light=.84+.13*n.z-.055*max(n.x,0.);
 vec3 base=c*vec3(1.,.948,.925)*light;
 base+=glow*(vec3(.46,.238,.072)*c+vec3(.125,.052,.008));
 base+=left*edge*vec3(.32,.14,.036)*(.32+.68*fire);
 base+=(1.-left)*lamp*vec3(.128,.068,.022);
 base+=(1.-left)*(ice*.72+edge*.28)*vec3(.105,.171,.329);
 // Use one matte response along the liner and the fine lash ribbons.
 c=mix(c,base,(k==2||k==3)?.29:((k==15||k==18)?.28:(.84+.16*a_warmth)));
 gl_FragColor=vec4(c,1.);
}


