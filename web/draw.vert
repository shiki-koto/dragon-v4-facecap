attribute vec3 pigment;
attribute vec2 tag;
uniform mat3 spine;
uniform vec4 joints[3],dual[3];
vec3 spin(vec4 q,vec3 v){
 return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
}
uniform mat4 lp;
uniform float a_lean,passID,a_breath,a_gazeX,a_gazeY;
vec3 look(vec3 p) {
 float h=.195*a_gazeX,v=.113*a_gazeY;
 p.yz=mat2(cos(v),-sin(v),sin(v),cos(v))*p.yz;
 p.xz=mat2(cos(h),-sin(h),sin(h),cos(h))*p.xz;
 return p;
}
varying vec3 colorV,nor,orig,shadow;
varying vec4 info;
void hinge(inout vec3 p,inout vec3 n,float t,float theta,float share){
 float co=cos(theta),si=sin(theta);
 mat2 m=mat2(co,si,-si,co);
 vec2 pivot=vec2(-t,0.);
 p.yz=mix(p.yz,m*(p.yz-pivot)+pivot,share);
 n.yz=mix(n.yz,m*n.yz,share);
}
//INPUT
void main(){
 vec3 p=position,n=normal;
 //POSE
 orig=position;
 info=vec4(uv,tag.x,tag.y>=50.?tag.y-50.:tag.y);
 colorV=pigment;
 vec3 back=vec3(0.,-345.,0.);
 if(abs(tag.x-7.5)<.6){
  vec3 center=vec3(sign(position.x)*18.83,-91.78,24.32);
  p=look(p-center)+center;
  n=look(n);orig=p;
 }
 #if ATTACHED
 // Blend rigid transforms in dual-quaternion space so twists keep their volume.
 vec3 w=abs(tag.x-1.)<.4?vec3(uv,tag.y):vec3(0.,0.,1.);
 vec4 q=joints[0]*w.x+joints[1]*w.y+joints[2]*w.z;
 q.w+=max(0.,1.-w.x-w.y-w.z);
 vec4 d=dual[0]*w.x+dual[1]*w.y+dual[2]*w.z;
 float invLen=inversesqrt(dot(q,q));
 q*=invLen;d*=invLen;
 p=spin(q,p)+2.*(q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
 n=spin(q,n);
 #endif
 #ifdef HAND_RIG
 articulate(p,n);
 #endif
 float t=-position.y;
 float f=max(0.,a_lean),b=min(0.,a_lean);
 bool arm=tag.y< -5.;
 float hipWeight=arm?1.:1.-smoothstep(334.,410.,t);
 #if !BAG
 // Local-to-parent rotations, from the forearm through the shoulder to the hips.
 if(arm){
  float freeArm=1.;
  #ifdef HAND_RIG
  freeArm-=handMix[position.x>0.?1:0].x;
  #endif
  hinge(p,n,322.,(-.115*f-.11*b)*freeArm,smoothstep(290.,356.,t));
  hinge(p,n,188.,(-.285*f-.355*b)*freeArm,smoothstep(178.,238.,t));
 }
 hinge(p,n,241.,.085*f+.066*b,arm?1.:1.-smoothstep(197.,285.,t));
 hinge(p,n,310.,.105*f+.11*b,arm?1.:1.-smoothstep(262.,358.,t));
 hinge(p,n,372.,.17*f+.155*b,hipWeight);
 #endif
 // Feet stay planted. The knee comes forward as the pelvis counterbalances.
 bool pelvisPart=arm||tag.y>=50.;
 hinge(p,n,390.,.161*f-.061*b,pelvisPart?1.:1.-smoothstep(391.,452.,t));
 hinge(p,n,555.,-.208*f+.173*b,pelvisPart?1.:1.-smoothstep(521.,589.,t));
 hinge(p,n,790.,.047*f-.112*b,1.-smoothstep(748.,789.,t));
 float follow=arm?1.:smoothstep(-460.,-250.,position.y);
 p=mix(p,spine*(p-back)+back,follow);
 p.y+=follow*a_breath;
 nor=mix(n,spine*n,follow);
 shadow=(lp*vec4(p,1.)).xyz*.5+.5;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}

