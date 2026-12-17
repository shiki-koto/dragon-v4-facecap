import {Vector3,Matrix3,Quaternion,MathUtils,DynamicDrawUsage} from './vendor/three.module.js'

// Stored and transmitted as fractions. The console displays percentages.
export const hairParams={
  hairStrength:{label:'摆动幅度',min:0,max:1.7,initial:1},
  hairGravity:{label:'重力',min:0,max:1.8,initial:1},
  hairDamping:{label:'阻尼',min:.18,max:1,initial:.43}
}

// The head receives the full weight of these X hinges in draw.vert.
// Compose them once per sample so lean moves the probes with the actual skull.
const hinges=[[241,.085,.066],[310,.105,.11],[372,.17,.155],
              [390,.161,-.061],[555,-.208,.173],[790,.047,-.112]]
const xAxis=new Vector3(1,0,0)

const vec=()=>new Vector3()
const sat=(v,limit)=>limit*Math.tanh(v/limit)
const smooth=MathUtils.smoothstep

// V4 exports one contiguous set of loops per lock. UV.v runs from 1 at
// the scalp to 0 at the tip. Subdivision adds two cap centres per lock.
function readLock(base,stride,start,end,id){
  const count=end-start
  const sides=(count-2)%24===0?24:28
  const n=(count-2)/sides-1
  if(!Number.isInteger(n)||n<2)throw Error('无法识别发束截面 '+id)
  const rings=Array.from({length:n+1},()=>({indices:[],center:vec(),dir:vec(),distance:0}))
  for(let i=start*stride;i<end*stride;i+=stride){
    const t=(1-base[i+10])*n
    const j=t<.65?0:t>n-.65?n:Math.round(t)
    const r=rings[j]
    r.indices.push(i)
    r.center.add(vec().fromArray(base,i))
  }
  let length=0
  for(const [j,r] of rings.entries()){
    if(!r.indices.length)throw Error('发束截面缺失 '+id)
    r.center.divideScalar(r.indices.length)
    if(j){
      r.dir.subVectors(r.center,rings[j-1].center)
      r.size=r.dir.length()
      length+=r.size
      r.dir.normalize()
      r.distance=length
    }
  }
  const tip=rings[n].center,depth=-tip.y
  const fringe=tip.z>41 && depth>59
  const cheek=tip.z>10 && depth>82 && Math.abs(tip.x)>19
  const back=tip.z<10 && depth>82
  const loose=fringe||cheek||back
  const mobility=loose?1:.32
  const w=(loose?MathUtils.clamp(25-.12*length,13.5,22):27)*(1+.082*Math.sin(id*4.18))
  const hold=cheek?.42:fringe?.37:back?.32:.47
  for(const r of rings)r.weight=smooth(r.distance/length,hold,1)
  return {rings,tip,fringe,cheek,back,mobility,w,hold,length,
    probe:tip.clone().lerp(rings[Math.floor(n*.57)].center,.35),
    last:vec(),velocity:vec(),mid:vec(),midV:vec(),tail:vec(),tailV:vec()}
}

// World-space velocity changes supply an impulse. Two damped bend modes
// give the ends a longer settling time than the middle of the same lock.
function integrate(x,v,w,zeta,g,dv,dt){
  const steps=Math.max(1,Math.ceil(dt*150)),h=dt/steps
  for(let i=0;i<steps;i++){
    v.addScaledVector(dv,-1.12/steps)
    v.addScaledVector(g,h).addScaledVector(x,-w*w*h)
    v.multiplyScalar(Math.exp(-2*zeta*w*h))
    x.addScaledVector(v,h)
  }
}

export function createHair(buffer){
  const {array:dst,stride}=buffer,base=dst.slice(),locks=[]
  let first=buffer.count,end=0
  for(let i=0;i<buffer.count;){
    if(base[i*stride+11]!==2){i++;continue}
    const start=i,seed=base[i*stride+12]
    while(i<buffer.count&&base[i*stride+11]===2&&base[i*stride+12]===seed)i++
    locks.push(readLock(base,stride,start,i,locks.length))
    first=Math.min(first,start);end=i
  }
  if(!locks.length)throw Error('没有找到 V4 发束')
  buffer.setUsage(DynamicDrawUsage)
  function upload(){
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(first*stride,(end-first)*stride)
    buffer.needsUpdate=true
  }
  const world=vec(),vel=vec(),impulse=vec(),gravity=vec(),inv=new Matrix3()
  const delta=vec(),point=vec(),tangent=vec(),rot=new Quaternion(),tmp=vec()
  const head=new Quaternion(),inverse=new Quaternion(),hinge=new Quaternion(),offset=vec()
  let previous=null

  function bend(l,strength){
    point.copy(l.rings[0].center)
    for(let j=1;j<l.rings.length;j++){
      const r=l.rings[j]
      if(r.weight===0){point.copy(r.center);continue}
      // Keep every segment at its authored length and rotate its cross
      // section and shading normals together, before both shadow and colour passes.
      const gain=strength*l.mobility*2/(l.length*(1-l.hold))
      delta.copy(l.mid).lerp(l.tail,r.weight).multiplyScalar(gain)
      delta.x=sat(delta.x,l.fringe?.62:.82)
      delta.z=sat(delta.z,.62)
      delta.y=sat(delta.y,.42)
      // Rounded collision limits: avoid driving the fringe through the glasses,
      // and slide cheek locks forward if they swing towards the face.
      if(l.fringe)delta.z=Math.max(-.045,delta.z)
      if(l.cheek){
        const s=Math.sign(l.tip.x)
        const inward=Math.max(0,-delta.x*s)
        delta.x=s*Math.max(delta.x*s,-sat(inward,.26))
        delta.z=Math.max(-.075,delta.z)+inward*.39
      }
      if(l.back && l.tip.z< -12)delta.z=Math.min(.12,delta.z)
      tangent.copy(r.dir).addScaledVector(delta,r.weight).normalize()
      point.addScaledVector(tangent,r.size)
      rot.setFromUnitVectors(r.dir,tangent)
      for(const i of r.indices){
        tmp.fromArray(base,i).sub(r.center).applyQuaternion(rot).add(point).toArray(dst,i)
        tmp.fromArray(base,i+3).applyQuaternion(rot).toArray(dst,i+3)
      }
    }
  }

  function update(turn,shift,spine,p,time){
    const strength=p.hairStrength??hairParams.hairStrength.initial
    if(strength===0){
      if(previous!==null){dst.set(base);upload();previous=null}
      return
    }
    // OBS and the TV poll independently. Don't turn duplicate samples into
    // alternating stop/start impulses. Re-anchor after a pause or reconnect.
    const dt=previous===null?0:time-previous
    if(previous!==null&&dt===0)return
    const reset=dt<=0||dt>.2
    previous=time
    const damp=p.hairDamping??hairParams.hairDamping.initial
    head.copy(turn);offset.copy(shift)
    if(p.lean){
      for(const [pivot,f,b] of hinges){
        hinge.setFromAxisAngle(xAxis,p.lean*(p.lean>0?f:b))
        head.premultiply(hinge)
        offset.y+=pivot
        offset.applyQuaternion(hinge)
        offset.y-=pivot
      }
    }
    inv.copy(spine).transpose()
    inverse.copy(head).invert()
    gravity.set(0,-5100*(p.hairGravity??hairParams.hairGravity.initial),0).applyMatrix3(inv).applyQuaternion(inverse)
    for(const l of locks){
      world.copy(l.probe).applyQuaternion(head).add(offset)
      world.y+=345
      world.applyMatrix3(spine)
      world.y+=p.breath-345
      if(reset){
        l.last.copy(world)
        l.velocity.setScalar(0)
        l.tail.copy(gravity).multiplyScalar(1/l.w**2)
        l.mid.copy(l.tail).multiplyScalar(1/1.52**2)
        l.tailV.setScalar(0);l.midV.setScalar(0)
      }else if(dt>0){
        vel.subVectors(world,l.last).divideScalar(dt)
        impulse.subVectors(vel,l.velocity).applyMatrix3(inv).applyQuaternion(inverse).clampLength(0,380)
        l.last.copy(world);l.velocity.copy(vel)
        integrate(l.mid,l.midV,l.w*1.52,damp+.08,gravity,impulse,dt)
        integrate(l.tail,l.tailV,l.w,damp,gravity,impulse,dt)
      }
      bend(l,strength)
    }
    upload()
  }
  return {update,count:locks.length}
}
