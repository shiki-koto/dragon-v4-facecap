import {armUniforms,poseArms,armShader} from './hand-rig.js'
import * as T from './vendor/three.module.js'
import {createHair} from './hair.js'

export const idle={wideL:0,wideR:0,liftL:0,liftR:0,knitL:0,knitR:0,inner:0,outerL:0,outerR:0,puff:0,pout:0,stretch:0,press:0,lean:0,blush:0,center:151,height:302,warmth:.78,filter:2,retro:.88,noEyeHighlights:0,blinkL:0,blinkR:0,jaw:0,smile:0,round:0,frown:0,gazeX:0,gazeY:0,brow:0,yaw:0,pitch:0,roll:0,breath:0}

// Vertical internal resolution target per filter preset.
const PRESET_H=[820,512,512,480,520]
const BLOOM_CFG=[
 {thresh:.62,knee:.30,wide:2.0},
 {thresh:.62,knee:.26,wide:2.0}, // 1: C0 经典 480i
 {thresh:.56,knee:.28,wide:2.5}, // 2: C1 霓虹夜影
 {thresh:.50,knee:.30,wide:3.0}, // 3: C2 午夜幻梦
 {thresh:.58,knee:.28,wide:2.4}  // 4: C3 樱紫暖炉
]

export async function stage(canvas){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:false})
 renderer.autoClear=false

 const [meta,data,vert,frag,bloomFrag,post]=await Promise.all(['actor.json','actor.bin','draw.vert','draw.frag','bloom.frag','analog.frag'].map(async f=>{
  const r=await fetch('/'+f)
  if(!r.ok)throw Error(f+' 加载失败')
  return f.endsWith('bin')?r.arrayBuffer():f.endsWith('json')?r.json():r.text()
 }))

 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,1200)
 const rt=new T.WebGLRenderTarget(4,4,{depthTexture:new T.DepthTexture(4,4)})
 const bloomA=new T.WebGLRenderTarget(4,4,{depthBuffer:false,stencilBuffer:false})
 const bloomB=new T.WebGLRenderTarget(4,4,{depthBuffer:false,stencilBuffer:false})
 const shadow=new T.WebGLRenderTarget(768,768,{depthTexture:new T.DepthTexture(768,768)})
 const lamp=new T.OrthographicCamera(-170,170,170,-170,1,1200)

 const axes=[159,145,130],fractions=[.23,.33,.44]
 const joints=axes.map(()=>new T.Vector4()),dual=axes.map(()=>new T.Vector4())
 const turn=new T.Quaternion(),step=new T.Quaternion(),slide=new T.Quaternion()
 const origin=new T.Vector3(),shift=new T.Vector3()
 const rot=new T.Matrix4(),euler=new T.Euler(0,0,0,'YXZ')

 function neckPose(p,still){
  turn.identity();shift.set(0,0,0)
  for(let j=0;j<3;j++){
   const f=still*fractions[j]
   step.setFromEuler(euler.set((p.pitch-(p.lean>0?.259:.231)*p.lean)*f,p.yaw*f,p.roll*f))
   shift.add(origin.set(0,-axes[j],-3).applyQuaternion(turn))
   turn.multiply(step)
   shift.sub(origin.set(0,-axes[j],-3).applyQuaternion(turn))
   slide.set(shift.x,shift.y,shift.z,0).multiply(turn)
   joints[j].set(turn.x,turn.y,turn.z,turn.w)
   dual[j].set(slide.x,slide.y,slide.z,slide.w).multiplyScalar(.5)
  }
 }

 const uniforms={...armUniforms(),joints:{value:joints},dual:{value:dual},spine:{value:new T.Matrix3},shade:{value:null},lp:{value:new T.Matrix4},passID:{value:0},unit:{value:1}}
 for(const k in idle)uniforms['a_'+k]={value:idle[k]}

 let offset=0,hair
 for(const part of meta){
  const {name,vertices,stride,indices,keys}=part,g=new T.BufferGeometry()
  let arr=new T.InterleavedBuffer(new Float32Array(data,offset,vertices*stride),stride)
  offset+=vertices*stride*4
  g.setIndex(new T.BufferAttribute(new Uint32Array(data,offset,indices),1))
  offset+=indices*4

  // Keep the vertex layout below WebGL's attribute and stride limits.
  // A separate floating-point texture holds one plane per shape key.
  const materialUniforms={...uniforms}
  if(keys.length){
   const rows=Math.ceil(vertices/1024),plane=1024*rows
   const base=new Float32Array(vertices*13),morph=new Float32Array(plane*keys.length*4)
   const src=arr.array
   for(let j=0;j<vertices;j++){
    let a=j*stride
    for(let i=0;i<13;i++)base[j*13+i]=src[a++]
    for(let k=0;k<keys.length;k++){
     const at=(k*plane+j)*4
     morph[at]=src[a++];morph[at+1]=src[a++];morph[at+2]=src[a++]
    }
   }
   arr=new T.InterleavedBuffer(base,13)
   const tex=new T.DataTexture(morph,1024,rows*keys.length,T.RGBAFormat,T.FloatType)
   tex.needsUpdate=true
   materialUniforms.morphMap={value:tex}
  }

  function bind(n,i,s=3){g.setAttribute(n,new T.InterleavedBufferAttribute(arr,s,i))}
  bind('position',0);bind('normal',3);bind('pigment',6);bind('uv',9,2);bind('tag',11,2)
  if(name==='head')hair=createHair(arr)

  const products={vowelRound:'jaw*a_round',vowelWide:'jaw*a_stretch',grinOpen:'jaw*a_smile',lidLiftL:'blinkL*a_smile',lidLiftR:'blinkR*a_smile',nSmile:'smile',nJaw:'jaw',nPuff:'puff',nPout:'pout',nWideL:'wideL',nWideR:'wideR',nRound:'round'}
  // Left and right webs share one pair of morph planes. Each hand has
  // its own abduction weight, and the sleeve never samples the sculpt.
  if(name==='body'&&keys.includes('thumbWeb')){
   products.thumbWeb=products.nThumbWeb='webAmount'
  }
  const attrs=keys.filter(k=>!products[k]).map(k=>'uniform float a_'+k+';')
  if(keys.length)attrs.push('uniform highp sampler2D morphMap;')
  const apply=keys.map((k,i)=>(k.startsWith('n')?'n':'p')+'+=texelFetch(morphMap,ivec2(gl_VertexID%1024,gl_VertexID/1024+'+i*Math.ceil(vertices/1024)+'),0).xyz*a_'+(products[k]||k)+';')
  if(products.thumbWeb){
   apply.unshift('float a_webAmount=handMix[position.x>0.?1:0].w; if(tag.y<=-13. && a_webAmount>0.){')
   apply.push('}')
  }
  if(name==='body'){attrs.push('#define HAND_RIG 1\n'+armShader)}

  const v=vert.replace('//INPUT',attrs.join('\n')).replace('//POSE',apply.join('\n'))
  const mat=new T.ShaderMaterial({uniforms:materialUniforms,vertexShader:v,fragmentShader:frag,side:T.DoubleSide,defines:{BAG:name==='bag'?1:0,ATTACHED:['head','eyes','face'].includes(name)?1:0}})
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.name=name;scene.add(mesh)
 }
 if(offset!==data.byteLength)throw Error('模型数据不完整')

 const quadVert='varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}'
 const quadGeo=new T.PlaneGeometry(2,2)

 const bloomScene=new T.Scene()
 const bloomMat=new T.ShaderMaterial({
  vertexShader:quadVert,fragmentShader:bloomFrag,depthTest:false,depthWrite:false,
  uniforms:{src:{value:rt.texture},dir:{value:new T.Vector2},extract:{value:1},thresh:{value:.56},knee:{value:.28}}
 })
 const bloomQuad=new T.Mesh(quadGeo,bloomMat);bloomQuad.frustumCulled=false;bloomScene.add(bloomQuad)

 const output=new T.Scene()
 const display=new T.ShaderMaterial({
  vertexShader:quadVert,fragmentShader:post,depthTest:false,depthWrite:false,
  uniforms:{
   pic:{value:rt.texture},zbuf:{value:rt.depthTexture},bloomTex:{value:bloomB.texture},
   stepPx:{value:new T.Vector2},outSize:{value:new T.Vector2},unit:uniforms.unit,
   warmth:uniforms.a_warmth,preset:uniforms.a_filter,retro:uniforms.a_retro,
   uTime:{value:0},hasBg:{value:0}
  }
 })
 const outQuad=new T.Mesh(quadGeo,display);outQuad.frustumCulled=false;output.add(outQuad)

 let lastTargetH=0
 function frame(c,r,s){c.top=s*.5;c.bottom=-s*.5;c.left=-s*r*.5;c.right=s*r*.5;c.updateProjectionMatrix();c.updateMatrixWorld()}

 return function draw(pose,w,h){
  const bare=!!pose.bare
  scene.getObjectByName('head').visible=!bare
  const still=pose.study?0:1
  w=Math.round(w||canvas.clientWidth);h=Math.round(h||canvas.clientHeight)
  if(!w||!h)return

  const p={...idle,...pose},ratio=w/h,sz=Math.max(p.height,Math.min(260,p.height*.7)/ratio),cy=sz>p.height?p.center+(sz-p.height)*.3:p.center
  for(const side of ['L','R']){
   const b=p['blink'+side],aperture=p['wide'+side]*(1-b)-b
   p['wide'+side]=Math.max(0,aperture)
   p['blink'+side]=Math.max(0,-aperture)
  }

  const presetId=Math.max(0,Math.min(4,Math.round(p.filter||0)))
  const targetH=PRESET_H[presetId]||820
  if(canvas.width!==w||canvas.height!==h||lastTargetH!==targetH){
   renderer.setSize(w,h,false)
   lastTargetH=targetH
   const scale=Math.min(1,targetH/h)
   const rw=Math.max(4,Math.round(w*scale)),rh=Math.max(4,Math.round(h*scale))
   rt.setSize(rw,rh)
   const bw=Math.max(4,Math.round(rw/3)),bh=Math.max(4,Math.round(rh/3))
   bloomA.setSize(bw,bh);bloomB.setSize(bw,bh)
   display.uniforms.stepPx.value.set(1/rt.width,1/rt.height)
   display.uniforms.outSize.value.set(w,h)
  }

  uniforms.unit.value=sz/rt.height
  for(const k in idle)uniforms['a_'+k].value=p[k]
  display.uniforms.preset.value=presetId
  display.uniforms.uTime.value=typeof pose.time==='number'?pose.time:performance.now()*.001

  neckPose(p,still)
  poseArms(uniforms,p)
  uniforms.spine.value.setFromMatrix4(rot.makeRotationFromEuler(euler.set(.065*still*p.pitch,pose.study?p.yaw:.18*p.yaw,.095*still*p.roll)))
  if(!bare)hair.update(turn,shift,uniforms.spine.value,p,p.poseTime??display.uniforms.uTime.value)

  // Off-axis pinhole projection preserving a fixed focal length per framing.
  const amount=T.MathUtils.smoothstep(p.height,170,255),angle=pose.viewYaw||0
  camera.position.set((pose.cx||0)+600*Math.sin(angle),-cy,600*Math.cos(angle))
  camera.rotation.set(0,angle,0)
  frame(camera,ratio,sz)
  const proj=camera.projectionMatrix.elements
  const power=amount/Math.max(775,sz*2.48)
  proj[11]=-power;proj[15]=1-574*power
  proj[9]=2*power*(122-cy)/sz
  proj[13]=574*proj[9]+2*(pose.cyAdjust||0)/sz
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()

  lamp.position.set(-182,258-cy,490);lamp.lookAt(0,-cy,0);frame(lamp,1,sz+40)
  uniforms.lp.value.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)

  uniforms.shade.value=null;uniforms.passID.value=1
  renderer.setRenderTarget(shadow);renderer.clear();renderer.render(scene,lamp)

  uniforms.shade.value=shadow.depthTexture;uniforms.passID.value=0
  renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,camera)

  if(presetId>0&&(p.retro||0)>0.001){
   const cfg=BLOOM_CFG[presetId],bx=1/bloomA.width,by=1/bloomA.height
   bloomMat.uniforms.thresh.value=cfg.thresh;bloomMat.uniforms.knee.value=cfg.knee
   bloomMat.uniforms.src.value=rt.texture;bloomMat.uniforms.extract.value=1;bloomMat.uniforms.dir.value.set(bx*1.25,0)
   renderer.setRenderTarget(bloomA);renderer.clear();renderer.render(bloomScene,camera)
   bloomMat.uniforms.src.value=bloomA.texture;bloomMat.uniforms.extract.value=0;bloomMat.uniforms.dir.value.set(0,by*1.25)
   renderer.setRenderTarget(bloomB);renderer.clear();renderer.render(bloomScene,camera)
   bloomMat.uniforms.src.value=bloomB.texture;bloomMat.uniforms.dir.value.set(bx*cfg.wide,0)
   renderer.setRenderTarget(bloomA);renderer.clear();renderer.render(bloomScene,camera)
   bloomMat.uniforms.src.value=bloomA.texture;bloomMat.uniforms.dir.value.set(0,by*cfg.wide)
   renderer.setRenderTarget(bloomB);renderer.clear();renderer.render(bloomScene,camera)
  }

  renderer.setRenderTarget(null);renderer.clear();renderer.render(output,camera)
 }
}
