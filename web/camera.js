import {sampleHands,stopHands} from './hands.js'
import {Euler,Matrix4} from './vendor/three.module.js'
import {expression,medianPose} from './expression.js'
let readySince=0
export const calibrated=()=>!!neutral
let recent=[],lastSeen=0,eyes={gazeX:0,gazeY:0}
let detector,stream,video=document.createElement('video'),last=-1,neutral=null,latest=null
video.muted=true;video.playsInline=true
export function stopCamera(){
 stopHands()
 if(stream)for(let t of stream.getTracks())t.stop()
 readySince=0;stream=null;video.srcObject=null;recent=[];lastSeen=0;eyes={gazeX:0,gazeY:0};neutral=null;latest=null;last=-1
}
export async function openCamera(onHidden){
 stopCamera()
 try{
  let s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:30},facingMode:'user'},audio:false})
  stream=s;video.srcObject=stream;await video.play()
  if(!detector){
   const {FilesetResolver,FaceLandmarker}=await import('./vendor/vision_bundle.mjs')
   const fs=await FilesetResolver.forVisionTasks(location.origin+'/vendor/wasm')
   detector=await FaceLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:'/vendor/face.task',delegate:'CPU'},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true,minFaceDetectionConfidence:.44,minFacePresenceConfidence:.41})
  }
  if(window.MediaStreamTrackProcessor){
   const reader=new MediaStreamTrackProcessor({track:s.getVideoTracks()[0]}).readable.getReader()
   ;(async()=>{
    try{
     while(s===stream){
      let {done,value}=await reader.read()
      if(done)break
      try{if(document.hidden && stream===s)onHidden(value)}
      finally{value.close()}
     }
    }finally{reader.releaseLock()}
   })().catch(e=>console.warn('后台捕捉',e))
  }
 }catch(e){stopCamera();throw e}
}
window.addEventListener('pagehide',stopCamera)
function parse(result){
 if(!result.faceLandmarks.length)return null
 const m=new Matrix4().fromArray(result.facialTransformationMatrixes[0].data)
 const e=new Euler().setFromRotationMatrix(m,'YXZ')
 const b=Object.fromEntries(result.faceBlendshapes[0].categories.map(({categoryName,score})=>[categoryName,score]))
 const pts=result.faceLandmarks[0]
 const aspect=video.videoHeight/video.videoWidth
 const vec=(i,j)=>[pts[i].x-pts[j].x,(pts[i].y-pts[j].y)*aspect,pts[i].z-pts[j].z]
 const len=v=>Math.max(.00001,Math.hypot(...v))
 const w=len(vec(61,291))
 const mouth=len(vec(13,14))/w
 const width=w/len(vec(33,263))
 const down=vec(168,10)
 const height=(i,j)=>vec(i,j).reduce((v,c,k)=>v+c*down[k],0)/len(down)
 const curve=(height(13,61)+height(13,291))*.5/w
 // Additional measurements for closed lips only. Leave the V4.4 curve intact.
 const seam=i=>(height(13,i)+height(14,i))*.5/len(vec(33,263))
 const bow=.32*(seam(61)+seam(291))+.18*(seam(78)+seam(308))
 const both=k=>.5*(b[k+'Left']+b[k+'Right'])
 // Interocular distance in camera coordinates, including the depth component.
 const scale=(len(vec(33,263))+.72*len(vec(127,356)))*.5
 const browMeasure=(i,j)=>height(j,i)/len(vec(33,263))
 const inL=browMeasure(285,362),inR=browMeasure(55,133),endL=browMeasure(334,263),endR=browMeasure(105,33)
 const gapL=len(vec(386,374))/len(vec(362,263)),gapR=len(vec(159,145))/len(vec(33,133))
 // Project the two brow heads on the eye axis and normalize by eye span.
 // A raised inner brow no longer counts as a horizontal squeeze.
 const axis=vec(263,33),d2=len(axis)**2
 const across=(i,j)=>vec(i,j).reduce((sum,v,k)=>sum+v*axis[k],0)/d2
 const browSpan=.55*across(285,55)+.32*across(336,107)+.13*across(295,65)
 return {mouth,width,curve,scale,browSpan,funnel:b.mouthFunnel,inL,inR,endL,endR,gapL,gapR,
  bow,pucker:b.mouthPucker,
  wideL:b.eyeWideLeft,wideR:b.eyeWideRight,inner:b.browInnerUp,
  outerL:b.browOuterUpLeft,outerR:b.browOuterUpRight,knitL:b.browDownLeft,knitR:b.browDownRight,
  press:both('mouthPress'),stretch:both('mouthStretch'),puff:b.cheekPuff,
  cheek:both('cheekSquint'),yaw:e.y,pitch:e.x,roll:e.z,jaw:b.jawOpen,smile:both('mouthSmile'),round:Math.max(b.mouthFunnel,b.mouthPucker),frown:both('mouthFrown'),brow:.68*b.browInnerUp+.32*both('browOuterUp')-both('browDown'),blinkL:b.eyeBlinkLeft,blinkR:b.eyeBlinkRight,gazeX:(b.eyeLookOutLeft+b.eyeLookInRight-b.eyeLookInLeft-b.eyeLookOutRight)*.5,gazeY:both('eyeLookUp')-both('eyeLookDown')}
}
export function calibrate(){if(latest&&performance.now()-lastSeen<380){
 const stable=recent.filter(f=>Math.max(f.blinkL,f.blinkR)<.42&&f.mouth<.15)
 if(stable.length<3)return false
 neutral=medianPose(stable)
 eyes={gazeX:0,gazeY:0}
 return true
 }return false}
export function track(gain,mirror,frame,joy=1,response={}){
 if(stream?.getVideoTracks()[0]?.readyState!=='live')throw Error('摄像头连接已断开')
 if(!frame&&(video.readyState<2||video.currentTime===last))return
 last=video.currentTime
 const result=detector.detectForVideo(frame||video,performance.now())
 sampleHands(frame||video,result.faceLandmarks[0],video.videoHeight/video.videoWidth,mirror)
 latest=parse(result)
 if(!latest){readySince=0;return null}
 const now=performance.now()
 if(now-lastSeen>410){recent=[];readySince=0}
 lastSeen=now
 recent.push(latest)
 if(recent.length>11)recent.shift()
 if(!neutral){
  const relaxed=Math.max(latest.blinkL,latest.blinkR)<.42&&latest.mouth<.115&&latest.smile<.55&&Math.abs(latest.yaw)<.36&&recent.every(r=>Math.abs(r.width-latest.width)<.036&&Math.abs(r.yaw-latest.yaw)<.12)
  if(!relaxed)readySince=0
  else if(!readySince)readySince=now
  else if(now-readySince>=640&&recent.length>=7)calibrate()
  if(!neutral)return {}
 }
 const out=expression(latest,neutral,gain,mirror,joy,response)
 if(Math.max(out.blinkL,out.blinkR)<.28)eyes={gazeX:out.gazeX,gazeY:out.gazeY}
 return {...out,...eyes}
}


