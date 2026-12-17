import {digits,pivots,rotations,jointFields,presetAngles} from './fingers.js'
import {Vector3,Vector4,Quaternion,MathUtils} from './vendor/three.module.js'

const V=(x,y,z)=>new Vector3(x,y,z)
const align=(a,b)=>new Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())
export function armUniforms(){
 const pairs=()=>({value:[new Vector4(),new Vector4()]})
 return {upperQ:pairs(),foreQ:pairs(),twistQ:pairs(),palmQ:pairs(),handMix:pairs(),
  centers:{value:[...pivots(-1),...pivots(1)]},
  fingerQ:{value:Array.from({length:30},()=>new Vector4())},
  tipShift:{value:Array.from({length:4},()=>new Vector3())}}
}
// Decompose q = twist * swing. Roll the radius along the forearm axis,
// and use the carpal joint only for flexion and lateral deviation.
function swingTwist(q,axis){
 const dot=q.x*axis.x+q.y*axis.y+q.z*axis.z
 const twist=new Quaternion(axis.x*dot,axis.y*dot,axis.z*dot,q.w)
 if(twist.lengthSq()<1e-8)twist.identity()
 else twist.normalize()
 const swing=twist.clone().invert().multiply(q).normalize()
 return [twist,swing]
}
export function poseArms(u,p){
 for(const i of [0,1]){
  const s=i?1:-1,key=i?'handL':'handR'
  const read=k=>p[key+k]||0,weight=MathUtils.clamp(read('Weight'),0,1)
  u.handMix.value[i].set(weight,read('Thumb'),read('Spread'),0)
  if(!weight)continue
  // Two-bone IK. Project an outward/downward elbow pole onto the plane
  // perpendicular to the shoulder-wrist line and preserve both bone lengths.
  const shoulder=V(59*s,-188,-2),upper=V(40*s,-134,2),lower=V(28*s,-134,4.14)
  const aim=V(read('X'),read('Y'),read('Z')).sub(shoulder)
  const a=upper.length(),b=lower.length(),d=MathUtils.clamp(aim.length(),32,a+b-1)
  aim.normalize()
  const palm=new Quaternion(read('Qx'),read('Qy'),read('Qz'),read('Qw')).normalize()
  // Elbow position follows the wrist target. Rotation about the forearm
  // axis is applied below and has no effect on this elbow position.
  const pole=V(.28*s,-1,-.24)
  pole.addScaledVector(aim,-pole.dot(aim)).normalize()
  const along=(a*a-b*b+d*d)/(2*d)
  const elbow=aim.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  const fore=aim.multiplyScalar(d).sub(elbow)
  const q1=align(upper,elbow)
  const q2=align(lower,fore.applyQuaternion(q1.clone().invert()))
  const q3=q1.clone().multiply(q2).invert().multiply(palm)
  const [tw,sw]=swingTwist(q3,lower.clone().normalize())
  for(const [name,q] of [['upperQ',q1],['foreQ',q2],['twistQ',tw],['palmQ',sw]]){
   const r=new Quaternion().slerp(q,weight)
   u[name].value[i].set(r.x,r.y,r.z,r.w)
  }
  const j=key+'J0' in p ? jointFields.map(read) :
   presetAngles(Object.fromEntries([...digits,'Spread'].map(k=>[k,read(k)])))
  // Open the saddle between thumb and index as the first metacarpal
  // moves away from the palm. Fists and opposed thumbs keep the rest shape.
  u.handMix.value[i].w=weight*MathUtils.smoothstep(j[3]-.55*j[0],.14,.61)
  for(const [idx,q] of rotations(j,s).entries()){
   const r=new Quaternion().slerp(q,weight)
   u.fingerQ.value[15*i+idx].set(r.x,r.y,r.z,r.w)
  }
  const shift=u.tipShift.value[2*i]
  shift.set(read('FixX'),read('FixY'),read('FixZ')).applyQuaternion(palm.invert()).multiplyScalar(weight)
  u.tipShift.value[2*i+1].copy(shift).negate()
 }
}

export const armShader=`

uniform vec4 upperQ[2],foreQ[2],twistQ[2],palmQ[2],handMix[2],fingerQ[30];
uniform vec3 centers[30],tipShift[4];
void bend(inout vec3 p,inout vec3 n,vec3 center,vec4 q,float share){
 vec4 r=normalize(mix(vec4(0.,0.,0.,1.),q,share));
 p=center+spin(r,p-center);
 n=spin(r,n);
}
void articulate(inout vec3 p,inout vec3 n){
 int i=position.x>0.?1:0;
 float s=sign(position.x),t=-position.y,w=handMix[i].x;
 float armPart=-10.-tag.y;
 if(armPart<.5)return;
 info.w=-10.;

 // The tag is exported per vertex with each finger's nail sharing its chain.
 if(armPart>=3.)info.z=14.;
 if(w<=0.)return;
 if(armPart>4.5){
  int j=int(armPart)-5;
  int h=i*15+(j+1)*3;
  float base=-centers[h].y;
  float len=vec4(29.8,33.,30.,22.8)[j];
  float u=(t-base)/len;
  // A shared web vertex also follows its neighbour. The sign selects the adjacent ray.
  bend(p,n,centers[h+2],fingerQ[h+2],smoothstep(.63,.81,u));
  bend(p,n,centers[h+1],fingerQ[h+1],smoothstep(.34,.54,u));
  bend(p,n,centers[h],fingerQ[h],uv.x);
  if(abs(uv.y)>.00001){
   int nearH=h+(uv.y<0.?-3:3);
   bend(p,n,centers[nearH],fingerQ[nearH],abs(uv.y));
  }
  if(j==0)p+=tipShift[i*2+1]*smoothstep(.02,.86,u);
 }
 if(armPart>=3.&&armPart<4.5&&uv.x>0.){
  int h=i*15;
  // Thumb CMC and MCP weights are baked across the web in Blender.
  // Measure the distal hinge and pad correction along the phalanx.
  vec3 base=centers[h],mcp=centers[h+1],ip=centers[h+2];
  float end=dot(position-ip,normalize(ip-mcp));
  bend(p,n,ip,fingerQ[h+2],smoothstep(-3.2,3.2,end)*uv.y);
  bend(p,n,mcp,fingerQ[h+1],uv.y);
  bend(p,n,base,fingerQ[h],uv.x);
  p+=tipShift[i*2]*smoothstep(-8.,6.,end)*uv.y;
 }
 if(armPart==2.)p.y+=w*10.*smoothstep(371.,450.,t);
 if(armPart>=3.){
  vec3 pivot=vec3(127.*s,-456.,4.14);
  vec3 axis=vec3(28.*s/134.,-1.,4.14/134.);
  // Sweep the transition around the wrist center. Preserve each section's
  // radius and the rigid fingertip transform used by the contact solver.
  if(t>=466.)bend(p,n,pivot,palmQ[i],1.);
  else if(t>446.){
   vec3 rest=pivot+(t-456.)*axis;
   float u=(t-446.)/20.;
   bend(p,n,rest,palmQ[i],mix(u,smoothstep(0.,1.,u),.38));
   p+=10.*u*u*(spin(palmQ[i],axis)-axis);
  }
  // Pronation/supination is complete by the wrist. The sleeve has its
  // own tag and follows the elbow without inheriting skin twist.
  bend(p,n,pivot,twistQ[i],smoothstep(355.,450.,t));
 }
 bend(p,n,vec3(99.*s,-322.,0.),foreQ[i],smoothstep(288.,354.,t));
 bend(p,n,vec3(59.*s,-188.,-2.),upperQ[i],smoothstep(173.,225.,t));
}
`
