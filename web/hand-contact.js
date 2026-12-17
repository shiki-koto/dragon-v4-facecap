import {Vector3,Quaternion,MathUtils,Euler} from './vendor/three.module.js'
import {tips,pivots,wrist,rotations} from './fingers.js'
const {clamp,lerp,smoothstep}=MathUtils
const V=(x,y,z=0)=>new Vector3(x,y,z)
const keys=[4,8,12,16,20]
const length2D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const half=(a,b)=>a.clone().lerp(b,.5)

// Coordinates are in the torso frame, before global lean, breathing and spine yaw.
// The three neck pivots and scale match stage.js. Keep the last face frame
// through partial occlusion instead of jumping back to the camera center.
function head(p){
 const lean=p.lean||0, pitch=(p.pitch||0)-(lean>0?.259:.231)*lean
 const q=new Quaternion(),center=V(0,-92,41)
 for(const [y,k] of [[130,.44],[145,.33],[159,.23]]){
  q.setFromEuler(new Euler(pitch*k,(p.yaw||0)*k,(p.roll||0)*k,'YXZ'))
  const pivot=V(0,-y,-3)
  center.sub(pivot).applyQuaternion(q).add(pivot)
 }
 return center
}
function relative(v,ref){
 const k=54/ref.span
 return V((v.x-ref.x)*k*(ref.mirror?-1:1),(ref.y-v.y)*ref.aspect*k)
}
export function mapHand(points,ref){
 const targets=keys.map(i=>relative(points[i],ref))
 const base=relative(points[0],ref),mcp=relative(points[9],ref)
 targets.push(half(base,mcp))
 const scale=clamp(length2D(base,mcp)/30,.64,2.1)
 return {base,targets,scale,arc:points.slice(0,9).map(pt=>relative(pt,ref)),hasFace:!!ref.face}
}
function addRoot(h,v){
 h.x+=v.x;h.y+=v.y;h.z+=v.z
}
function projected(v,p){
 const power=1/Math.max(775,(p.height||302)*2.48)
 return V(v.x,v.y+122).multiplyScalar(1/(1-(v.z-26)*power)).add(V(0,-122))
}
function unproject(point,z,p){
 const power=1/Math.max(775,(p.height||302)*2.48)
 return V(point.x,point.y+122).multiplyScalar(1-(z-26)*power).add(V(0,-122,z))
}
function alignFace(h,s,view,p,eye){
 const {base,targets,hasFace}=view
 const offsets=tips(h,s)
 const screen=projected(eye,p)
 // Outside the contact zone, wrist translation alone moves the arm.
 const z=clamp(102+.12*Math.hypot(base.x,base.y),100,143)
 const root=unproject(screen.clone().add(base),z,p)
 // Prioritize the actual point of contact. A palm covering the face must
 // work even if the wrist is outside the face oval.
 if(hasFace){
  let best=-1,strength=0
  for(const i of [1,5,2,0,3,4]){
   const point=targets[i]
   const radius=Math.hypot(point.x/43,(point.y+5)/53)
   const proximity=1-smoothstep(radius,.91,1.49)
   const score=proximity*(i===1?1:i===5?.96:.89)
   if(score>strength){strength=score;best=i}
  }
  if(best>=0){
   const near=offsets[best],surface=eye.z+20
   const depth=clamp(Math.max(surface-near.z,eye.z+25),66,122)
   const contact=unproject(screen.clone().add(targets[best]),depth+near.z,p).sub(near)
   root.lerp(contact,strength)
  }
 }
 h.x=clamp(root.x,-204,204);h.y=clamp(root.y,-330,-30);h.z=root.z
}

// Two simultaneous contacts constrain the palm roll and the aperture between
// index and thumb. Fit the remaining freedom to the observed finger arc.
// Only run this small bounded search when both pairs of pads are close.
function fitArc(h,s,view,line,midpoint,amount){
 const centers=pivots(s),origin=wrist(s),initial=h.j.slice()
 const pad=[V(119.3*s,-486.4,26.3),V(126.7*s,-506.5,12.15)]
 const gain=clamp(1/view.scale,.56,1.28)
 const goals=view.arc.map(v=>v.clone().sub(midpoint).multiplyScalar(gain))
 const aperture=clamp(length2D(view.targets[1],view.targets[0])*gain,17,45)
 function candidate(params){
  const j=params.slice(0,8)
  const q=rotations(j,s)
  const points=[origin,centers[0],centers[1],centers[2],pad[0],centers[3],centers[4],centers[5],pad[1]]
    .map((v,i)=>{
     const pt=v.clone()
     const base=i<5?0:3
     for(let k=base+((i-1)%4)-1;k>=base;k--)
      pt.sub(centers[k]).applyQuaternion(q[k]).add(centers[k])
     return pt.sub(origin)
    })
  const axis=points[8].clone().sub(points[4])
  const center=half(points[4],points[8])
  const rot=new Quaternion().setFromUnitVectors(axis.clone().normalize().applyQuaternion(h.rot),line)
    .multiply(h.rot).premultiply(new Quaternion().setFromAxisAngle(line,params[8]))
  let cost=3.5*(axis.length()-aperture)**2+24*h.rot.angleTo(rot)**2
  const weights=[1.35,.5,1,.9,0,1.2,2.3,1.35,0]
  points.forEach((pt,i)=>{
   pt.sub(center).applyQuaternion(rot)
   const d=length2D(pt,goals[i])
   cost+=weights[i]*(d*d+.095*pt.z*pt.z)
  })
  for(let i=0;i<8;i++)cost+=22*(j[i]-initial[i])**2
  return {rot,cost}
 }
 const params=[...initial.slice(0,8),0]
 const bounds=[[-.62,1.14],[0,.98],[0,1.24],[-.32,.92],[-.14,1.6],[0,1.8],[0,1.18],[-.48,.53],[-1.3,1.3]]
 let best=candidate(params)
 for(const step of [.42,.31,.20,.12,.07,.035]){
  for(const k of [8,0,3,7,4,5,6,1,2]){
   const before=params[k]
   let chosen=before
   for(const d of [-step,step]){
    params[k]=clamp(before+d,...bounds[k])
    const test=candidate(params)
    if(test.cost<best.cost){best=test;chosen=params[k]}
   }
   params[k]=chosen
  }
 }
 h.rot.slerp(best.rot,amount)
 for(let j=0;j<8;j++)h.j[j]=lerp(initial[j],params[j],amount)
}


// Resolve contacts together, in 3D, before shoulder/elbow IK. Only attract
// measured fingertips that are already almost touching in the image.
export function joinHands(a,b,va,vb,p,eye=head(p)){
 const points=[va.targets,vb.targets]
 const palmSize=clamp((va.scale+vb.scale)*.5,.75,1.7)
 const gap=i=>length2D(points[0][i],points[1][i])/palmSize
 const close=i=>1-smoothstep(gap(i),7,15)
 const thumb=close(0),index=close(1)
 const center=i=>half(points[0][i],points[1][i])
 const span=center(1).sub(center(0))
 const both=Math.min(thumb,index)*smoothstep(span.length()/palmSize,6,12)
 if(!thumb&&!index)return
 const screen=projected(eye,p)
 const depth=clamp((a.z+b.z)*.5,85,146)
 const goal=i=>unproject(center(i).add(screen),depth,p)
 const mid=half(goal(0),goal(1))
 const hands=[a,b],sides=[-1,1]
 const line=span.clone().normalize()
 if(both>0)hands.forEach((h,i)=>{
  fitArc(h,sides[i],i?vb:va,line,half(center(0),center(1)),both)
 })
 const ends=hands.map((h,i)=>tips(h,sides[i]))
 const padSpan=ends.map(([t,f])=>f.distanceTo(t))
 const length=(padSpan[0]+padSpan[1])*.5
 hands.forEach((h,i)=>{
  const [t,f]=ends[i],s=sides[i]
  const pair=mid.clone().sub(half(t,f))
  const single=thumb>index?goal(0).sub(t):goal(1).sub(f)
  const target=single.lerp(pair,both)
  // Leave the pads touching instead of letting the two meshes interpenetrate.
  target.x+=s*1.05
  const root=V(h.x,h.y,h.z)
  addRoot(h,target.sub(root).multiplyScalar(Math.max(thumb,index)))
  h.fix=line.clone().multiplyScalar(clamp((padSpan[i]-length)*.5,-4,4)*both)
 })
}
export function placeHands(pair,views,p){
 const eye=head(p)
 for(const s of [-1,1])if(pair[s])alignFace(pair[s],s,views[s],p,eye)
 if(pair[-1]&&pair[1])joinHands(pair[-1],pair[1],views[-1],views[1],p,eye)
}
