// Synthetic landmark fixtures, in camera coordinates. No camera or server required.
import assert from 'node:assert/strict'
import {Vector3,Quaternion} from '../web/vendor/three.module.js'
import {measure} from '../web/hands.js'
import {placeHands} from '../web/hand-contact.js'
import {armUniforms,poseArms} from '../web/hand-rig.js'
import {tips} from '../web/fingers.js'

const heart=[
 [39,-209,0],[28,-205,-7],[18,-207,-12],[9,-209,-13],[1,-211,-13],
 [22,-182,-9],[12,-175,-10],[5,-177,-11],[1,-182,-12],
 [26,-177,-3],[13,-170,-3],[6,-173,-4],[2,-180,-5],
 [29,-178,3],[18,-171,4],[10,-174,4],[5,-181,3],
 [32,-182,9],[24,-176,10],[17,-178,10],[12,-184,8]
]
const point=[
 [34,-163,0],[25,-151,1],[20,-144,6],[24,-139,10],[30,-139,12],
 [25,-134,1],[25,-121,1],[25,-113,0],[25,-105,0],
 [32,-132,1],[32,-123,10],[32,-130,16],[32,-138,15],
 [39,-134,0],[40,-125,10],[40,-134,16],[39,-140,14],
 [46,-138,-1],[47,-132,9],[46,-138,14],[46,-144,11]
]
function sample(fixture,s,dx=0,mirror=true){
 const ref={span:.18,x:.5,y:.4,aspect:.75,mirror,face:true}
 const world=fixture.map(([x,y,z])=>({x:(s*x+dx)*(mirror?-1:1)/320,y:-y/320,z:-z/320}))
 const points=world.map(({x,y,z})=>({x:ref.x+x*320/300,y:ref.y+(y*320-92)/225,z}))
 const h=measure(points,world,ref,s)
 assert(h.j.every(Number.isFinite))
 return h
}
function solve(hands){
 const pose={height:320,center:157,filter:0},ends={}
 placeHands(hands,Object.fromEntries(Object.entries(hands).map(([s,h])=>[s,h.view])),pose)
 for(const [side,h] of Object.entries(hands)){
  const s=+side,key=s===1?'handL':'handR'
  const fix=h.fix||new Vector3()
  const entries={Weight:1,X:h.x,Y:h.y,Z:h.z,Qx:h.rot.x,Qy:h.rot.y,Qz:h.rot.z,Qw:h.rot.w,
   FixX:fix.x,FixY:fix.y,FixZ:fix.z}
  h.j.forEach((v,i)=>entries['J'+i]=v)
  for(const [k,v] of Object.entries(entries))pose[key+k]=v
  ends[s]=tips(h,s).map((pt,i)=>pt.addScaledVector(fix,i===0?1:i===1?-1:0).add(new Vector3(h.x,h.y,h.z)))
 }
 return {pose,ends}
}
const touch=solve({1:sample(point,1)})
const heartPose=solve({1:sample(heart,1),[-1]:sample(heart,-1)})
const other=solve({1:sample(heart,1,21,false),[-1]:sample(heart,-1,21,false)})
const apart=solve({1:sample(heart,1,40),[-1]:sample(heart,-1,-40)})
const gap=(pair,i)=>pair.ends[1][i].distanceTo(pair.ends[-1][i])
for(const pose of [heartPose,other]){
 assert(gap(pose,0)<3.2&&gap(pose,1)<3.2)
 assert(pose.ends[1][1].y>pose.ends[1][0].y+10)
}
assert(gap(apart,1)>48)
const tip=touch.ends[1][1]
assert(Math.abs(tip.x-25)<3&&Math.abs(tip.y+105)<3&&tip.z>50)
assert(other.ends[1][1].x>16)
// The thenar correction is driven per hand, and must fade out on tracking loss.
const shape=armUniforms()
poseArms(shape,{...heartPose.pose,handRJ0:.6,handRJ3:0})
assert.equal(shape.handMix.value[1].w,1)
assert.equal(shape.handMix.value[0].w,0)
poseArms(shape,{})
assert.equal(shape.handMix.value[1].w,0)
// The elbow position stays fixed. The radius follows the axial part of the rotation.
const bounds=[]
for(let a=-1.35;a<=1.35;a+=.09){
 const u=armUniforms()
 poseArms(u,{...touch.pose,handLQx:Math.sin(a/2),handLQy:0,handLQz:0,handLQw:Math.cos(a/2)})
 const arm=[...u.upperQ.value[1].toArray(),...u.foreQ.value[1].toArray()]
 if(bounds.length)assert.deepEqual(arm,bounds[0])
 bounds.push(arm)
}
for(const [key,side] of [['handL',1],['handR',-1]]){
 const u=armUniforms(),i=side>0?1:0
 const get=name=>new Quaternion().fromArray(u[name].value[i].toArray())
 poseArms(u,heartPose.pose)
 const fore=get('upperQ').multiply(get('foreQ'))
 const axis=new Vector3(28*side,-134,4.14).normalize()
 const normal=new Vector3().crossVectors(axis,new Vector3(0,0,1)).normalize()
 for(const angle of [-2.4,-1,0,1,2.4]){
  const roll=new Quaternion().setFromAxisAngle(axis,angle)
  const swing=new Quaternion().setFromAxisAngle(normal,.5)
  const target=fore.clone().multiply(roll).multiply(swing)
  const pose={...heartPose.pose}
  for(const k of 'xyzw')pose[key+'Q'+k]=target[k]
  poseArms(u,pose)
  assert(get('twistQ').angleTo(roll)<1e-6)
  assert(get('palmQ').angleTo(swing)<1e-6)
  assert(fore.clone().multiply(get('twistQ')).multiply(get('palmQ')).angleTo(target)<1e-6)
 }
}
console.log(JSON.stringify({touch:touch.pose,heart:heartPose.pose,apart:apart.pose,
 gaps:[gap(heartPose,0),gap(heartPose,1)],tip:tip.toArray()}))
