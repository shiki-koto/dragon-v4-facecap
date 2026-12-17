import {jointAngles,jointFields,presetAngles} from './fingers.js'
import {mapHand,placeHands} from './hand-contact.js'
import {Vector3,Matrix4,Quaternion,MathUtils} from './vendor/three.module.js'

const {clamp}=MathUtils
const sides=[-1,1]
const fingers=['Thumb','Index','Middle','Ring','Pinky']
const tracks=new Map()
let worker,ready=false,busy=false,lastFrame=-Infinity,anchor,failed=false
let toggle,label,mode='idle',mirrored=true

function status(){
 const count=[...tracks.values()].filter(t=>performance.now()-t.seen<320).length
 const text=!toggle.checked?'已关闭':mode==='demo'?'挥手演示':mode!=='cam'?'等待摄像头':
  failed?'识别失败，请重新打开':!ready?'加载中…':count===2?'双手跟踪中':count?'单手跟踪中':'请将手举入画面'
 if(label.textContent!==text)label.textContent=text
 label.classList.toggle('good',toggle.checked&&(mode==='demo'||(mode==='cam'&&count>0)))
}
export function setupHands(){
 toggle=document.getElementById('hands')
 label=document.getElementById('handStatus')
 toggle.onchange=()=>setHandMode(mode)
 status()
}
export function stopHands(){
 worker?.terminate()
 worker=null;ready=busy=failed=false;lastFrame=-Infinity
 anchor=null;tracks.clear()
}
function fail(error){
 console.warn('手部跟踪不可用',error)
 stopHands();failed=true;status()
}
export function setHandMode(next){
 mode=next
 stopHands()
 if(toggle.checked&&mode==='cam'){
  try{
   const current=worker=new Worker('./hand-worker.js')
   current.onerror=e=>{if(worker===current)fail(e.message)}
   current.onmessage=({data})=>{
    if(current!==worker)return
    if(data.error){fail(data.error);return}
    if(data.ready)ready=true
    else{
     busy=false
     if(data.anchor.mirror===mirrored)receive(data)
    }
   }
  }catch(e){fail(e)}
 }
 status()
}

// Keep only one frame in flight. A slow hand detector must never queue up face frames.
export function sampleHands(source,face,aspect,mirror){
 if(!ready)return
 const time=performance.now()
 if(mirrored!==mirror){tracks.clear();mirrored=mirror}
 if(face){
  const a=face[33],b=face[263]
  const span=clamp(Math.hypot(a.x-b.x,(a.y-b.y)*aspect,a.z-b.z),.065,.55)
  const k=anchor ? .28 : 1
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2
  anchor={face:true,x:MathUtils.lerp(anchor?.x??x,x,k),y:MathUtils.lerp(anchor?.y??y,y,k),
          span:MathUtils.lerp(anchor?.span??span,span,k)}
 }
 if(busy||time-lastFrame<32)return
 const current=worker,ref={...(anchor||{x:.5,y:.38,span:.19}),aspect,mirror}
 lastFrame=time;busy=true
 async function submit(){
  const frame=await createImageBitmap(source)
  if(current!==worker){frame.close();return}
  current.postMessage({frame,time,anchor:ref},[frame])
 }
 submit().catch(e=>{if(current===worker)fail(e)})
}

export function measure(points,world,ref,side){
 const sign=ref.mirror?-1:1
 // World landmarks supply joint depth. Preserve the measured 2D directions
 // when the monocular 3D reconstruction drifts, especially at contact.
 const span=(i,j)=>Math.hypot(points[i].x-points[j].x,(points[i].y-points[j].y)*ref.aspect)
 const dist=(i,j)=>Math.hypot(world[i].x-world[j].x,world[i].y-world[j].y)
 const scale=(dist(5,17)+dist(0,9))/Math.max(.001,span(5,17)+span(0,9))
 const v=world.map((p,i)=>new Vector3(
  sign*MathUtils.lerp(p.x-world[0].x,scale*(points[i].x-points[0].x),.56),
  -MathUtils.lerp(p.y-world[0].y,scale*ref.aspect*(points[i].y-points[0].y),.56),
  -(p.z-world[0].z)))
 const diff=(i,j)=>v[i].clone().sub(v[j])
 const up=diff(9,0).normalize(),across=diff(5,17).normalize()
 const outward=across.clone().cross(up).normalize()
 across.crossVectors(up,outward).normalize()
 const rot=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(outward,up.negate(),across)).normalize()
 const j=jointAngles(v,rot,side)
 const target={rot,j,view:mapHand(points,ref)}
 for(let i=0;i<5;i++)target[fingers[i]]=clamp((j[i*4]+j[i*4+1]+j[i*4+2])/(i?3.85:1.85),0,1)
 target.Spread=clamp((j[7]-j[19])*1.95,0,1)
 return target
}
function receive({landmarks,worldLandmarks,handedness,anchor:ref,time}){
 const now=performance.now()
 if(now-time>450||!landmarks.length)return
 // Assign both detections together. Recent wrist positions break ambiguous labels.
 function cost(i,side){
  const cat=handedness[i][0],w=landmarks[i][0],prev=tracks.get(side)
  const expected=(cat.categoryName==='Right'?1:-1)*(ref.mirror?1:-1)
  let penalty=side===expected?0:Math.max(0,cat.score-.5)
  if(prev&&now-prev.seen<300)penalty+=Math.min(.84,3.4*Math.hypot(w.x-prev.wrist.x,w.y-prev.wrist.y))
  else penalty-=.35*(w.x-ref.x)*side*(ref.mirror?-1:1)
  return penalty
 }
 const score=s=>cost(0,s)+(landmarks.length>1?cost(1,-s):0)
 const first=score(1)<score(-1)?1:-1
 landmarks.forEach((points,i)=>{
  const side=i?-first:first
  const target=measure(points,worldLandmarks[i],ref,side)
  if(target.j.every(Number.isFinite)&&Number.isFinite(target.rot.w))
   tracks.set(side,{wrist:points[0],target,seen:now,time})
 })
}
function demo(side,t){
 const wave=Math.sin(4.6*t+side)*.36
 const rot=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),wave)
 rot.multiply(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(0,0,-side),new Vector3(0,-1,0),new Vector3(-side,0,0))))
 const curl=side<0?.5+.5*Math.sin(t*2.6):0
 return {x:side*(95+9*Math.sin(t*2.3)),y:-150+24*Math.cos(t*2+side),z:120,rot,
  Thumb:curl,Index:curl,Middle:curl,Ring:curl,Pinky:curl,Spread:.85}
}
const smoothed=new Map()
function smoothView(v,next,k){
 v.arc.forEach((point,i)=>point.lerp(next.arc[i],k))
 v.base.lerp(next.base,k)
 v.targets.forEach((point,i)=>point.lerp(next.targets[i],k))
 v.scale=MathUtils.lerp(v.scale,next.scale,k)
 v.hasFace=next.hasFace
}
export function updateHands(pose,dt){
 const now=performance.now(),pair={},views={}
 for(const side of sides){
  const track=tracks.get(side)
  const target=toggle.checked&&(mode==='demo'?demo(side,now*.001):
   mode==='cam'&&track&&now-track.seen<320?track.target:null)
  let p=smoothed.get(side)
  if(!target&&!p)continue
  if(!p){p={...target,rot:target.rot.clone(),weight:0};smoothed.set(side,p)}
  if(target){
   const k=1-Math.exp(-dt*26)
   for(const field of [...fingers,'Spread'])p[field]+=k*(target[field]-p[field])
   p.rot.slerp(target.rot,k)
   const j=target.j||presetAngles(target)
   p.j=p.j?p.j.map((v,i)=>MathUtils.lerp(v,j[i],k)):j.slice()
   if(target.view){
    if(!p.view||p.view===target.view){
     p.view={...target.view,arc:target.view.arc.map(t=>t.clone()),base:target.view.base.clone(),targets:target.view.targets.map(t=>t.clone())}
    }else smoothView(p.view,target.view,k)
    views[side]=p.view
    pair[side]={rot:p.rot.clone(),j:p.j.slice()}
   }else{
    p.view=null
    p.solved={...target,rot:p.rot.clone()}
   }
  }
  p.weight+=((target?1:0)-p.weight)*(1-Math.exp(-dt*(target?19:10)))
 }
 placeHands(pair,views,pose)
 for(const [side,p] of smoothed){
  const key=side===1?'handL':'handR'
  if(pair[side]){
   const next=pair[side],old=p.solved
   // Smooth the final IK correction too, including entry/exit from contact.
   if(old&&p.weight>.25){
    const k=1-Math.exp(-dt*39)
    for(const name of ['x','y','z'])next[name]=MathUtils.lerp(old[name],next[name],k)
    next.rot=old.rot.clone().slerp(next.rot,k)
    if(old.j)next.j=next.j.map((v,i)=>MathUtils.lerp(old.j[i],v,k))
   }
   p.solved=next
  }
  const {x,y,z,rot,fix}=p.solved
  const values={Weight:p.weight,X:x,Y:y,Z:z,Qx:rot.x,Qy:rot.y,Qz:rot.z,Qw:rot.w,
    FixX:fix?.x||0,FixY:fix?.y||0,FixZ:fix?.z||0}
  for(const field of [...fingers,'Spread'])values[field]=p[field]
  jointFields.forEach((field,i)=>values[field]=(p.solved.j||p.j)[i])
  if(p.weight<.005&&!pair[side]&&(!toggle.checked||mode!=='demo'))smoothed.delete(side)
  for(const [field,value] of Object.entries(values)){
   if(smoothed.has(side))pose[key+field]=Math.round(value*10000)/10000
   else delete pose[key+field]
  }
 }
 status()
}
