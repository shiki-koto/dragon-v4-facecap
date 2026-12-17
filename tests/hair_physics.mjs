// Run with node tests/hair_physics.mjs. Exercise the actual exported head.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {InterleavedBuffer,Matrix3,Quaternion,Vector3} from '../web/vendor/three.module.js'
import {createHair} from '../web/hair.js'

const read=name=>readFileSync(new URL('../web/'+name,import.meta.url))
const [meta]=JSON.parse(read('actor.json'))
assert.equal(meta.name,'head')
const bin=read('actor.bin')
const data=new Float32Array(bin.buffer,bin.byteOffset,meta.vertices*meta.stride)
const base=data.slice()
const buffer=new InterleavedBuffer(data,meta.stride)
const hair=createHair(buffer)
assert.equal(hair.count,175)
const identity=new Matrix3(),axis=new Vector3(0,0,1)
function sample(t,roll,params={}){
  const rot=new Quaternion().setFromAxisAngle(axis,roll)
  const shift=new Vector3(0,140,0).applyQuaternion(rot)
  shift.y-=140
  hair.update(rot,shift,identity,{breath:0,lean:0,...params},t)
  buffer.clearUpdateRanges()
}
function maxTipShift(other){
  let max=0
  for(let i=0;i<data.length;i+=meta.stride){
    const d=Math.hypot(data[i]-other[i],data[i+1]-other[i+1],data[i+2]-other[i+2])
    assert.ok(Number.isFinite(d))
    if(base[i+11]!==2||base[i+10]>.96){
      for(let j=0;j<6;j++)assert.equal(data[i+j],base[i+j])
    }else if(base[i+10]<.04&&base[i+1]<-80)max=Math.max(max,d)
  }
  return max
}

sample(0,0)
const neutral=data.slice()
for(let i=1;i<=12;i++)sample(i/30,.39*i/12)
const moving=data.slice()
const previous=buffer.version
sample(12/30,.39)
assert.equal(buffer.version,previous)
assert.deepEqual(data,moving)
for(let i=13;i<=90;i++)sample(i/30,.39)
const settled=data.slice()
assert.ok(maxTipShift(neutral)>5)
assert.ok(maxTipShift(moving)>.2)
sample(91/30,.39)
assert.ok(maxTipShift(settled)<.001)
sample(4000,.39,{hairGravity:0})
assert.ok(maxTipShift(base)<.001)
for(let i=1;i<=150;i++){
  sample(4000+i/30,.39*Math.sin(i*.5),{lean:Math.cos(i*.2),hairStrength:1.7,hairGravity:1.8,hairDamping:.18})
}
assert.ok(maxTipShift(base)<60)
sample(4006,.39,{hairStrength:0})
assert.deepEqual(data,base)
sample(4006.04,.39)
assert.ok(maxTipShift(settled)<.001)
console.log('175 locks: anchored roots, inertia, gravity, duplicate frames, settling, lean, reset and off passed')
