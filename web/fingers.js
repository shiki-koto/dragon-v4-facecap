import {Vector3,Quaternion,MathUtils} from './vendor/three.module.js'
const {clamp,lerp}=MathUtils
const V=(x,y,z)=>new Vector3(x,y,z)
const axis=(x,y,z,a)=>new Quaternion().setFromAxisAngle(V(x,y,z).normalize(),a)
export const digits=['Thumb','Index','Middle','Ring','Pinky']
export const jointFields=Array.from({length:20},(_,i)=>'J'+i)
export const wrist=s=>V(s*127,-456,4.14)

// Four values per ray: base flexion, two hinge angles and sideways motion.
// The palm basis removes camera roll and foreshortening from each measurement.
export function jointAngles(points,rotation,s){
 const inv=rotation.clone().invert()
 const diff=(i,j)=>points[i].clone().sub(points[j]).applyQuaternion(inv)
 const bend=(a,b,max)=>clamp(a.angleTo(b)-.055,0,max)
 const width=Math.max(.01,diff(5,17).length())
 const thumb=diff(2,1),tip=diff(4,3),prox=diff(3,2)
 const folded=clamp((1.24-diff(4,17).length()/width)/.72,0,1)
 const radial=Math.atan2(thumb.z,-thumb.y)
 const inward=Math.asin(clamp(-s*thumb.x/thumb.length(),-1,1))
 const j=[clamp(.66*folded+.38*(.51-radial),-.39,1.08),
  lerp(bend(thumb,prox,.88),.48*folded,.46),
  lerp(bend(prox,tip,1.14),.59*folded,.27),clamp(inward-.22,-.24,.55)]
 for(let i=5;i<=17;i+=4){
  const a=diff(i+1,i),b=diff(i+2,i+1),c=diff(i+3,i+2)
  const base=Math.asin(clamp(-s*a.x/Math.max(.00001,a.length()),-1,1))
  const flex=clamp(base-.025,-.23,1.64)
  const lateral=clamp(Math.atan2(a.z,-a.y),-.52,.52)
  const spread=lerp(lateral,[.10,0,-.07,-.14][(i-5)/4],MathUtils.smoothstep(flex,.72,1.37))
  j.push(flex,bend(a,b,1.88),bend(b,c,1.32),spread)
 }
 return j
}

export function presetAngles(p){
 const k=p.Thumb
 const j=[.58*k,.73*k,.51*k,-.035*k]
 for(let i=0;i<4;i++){
  const f=p[digits[i+1]]
  const open=[.28,.01,-.115,-.29][i]*(.09+.89*p.Spread)
  j.push(1.46*f,1.66*f,1.08*f,lerp(open,[-.028,-.01,.014,.045][i],f))
 }
 return j
}

// Share local rotations between the contact solver and GPU skinning.
export function rotations(j,s){
 const q=[
  axis(0,0,s,-j[3]).multiply(axis(.88,-.30*s,-.36*s,j[0])),
  axis(.93,-.18*s,-.32*s,j[1]),axis(.91,-.15*s,-.39*s,j[2])
 ]
 for(let n=4;n<j.length;n+=4)q.push(
  axis(1,0,0,-j[n+3]).multiply(axis(0,0,s,-j[n])),
  axis(0,0,s,-j[n+1]),axis(0,0,s,-j[n+2]))
 return q
}
const rays=[[127.6,11.7,478.2,29.8,.45],[128.4,4.8,479.8,33,-.05],
 [127.8,-1.9,478.4,30,-.45],[126.5,-8,474.8,22.8,-.68]]
export function pivots(s){
 const list=[V(124.1*s,-456.8,11.8),V(119.3*s,-471,20),V(118.6*s,-479.2,23)]
 for(const [x,z,base,len] of rays)
  for(const u of [0,.44,.72])list.push(V(x*s,-base-u*len,z))
 return list
}
export function tips(hand,s){
 const q=rotations(hand.j,s),centers=pivots(s)
 // Use pad centers slightly behind each tip, leaving room for the fingertip radius.
 const pts=[V(119.3*s,-486.4,26.3),...rays.map(([x,z,b,l,d])=>V((x-.9)*s,-b-l+1.5,z+d))]
 for(let i=0;i<5;i++){
  for(let k=3*i+2;k>=3*i;k--)pts[i].sub(centers[k]).applyQuaternion(q[k]).add(centers[k])
  pts[i].sub(wrist(s)).applyQuaternion(hand.rot)
 }
 pts.push(V(0,-10,.15).applyQuaternion(hand.rot))
 return pts
}
