// Classic worker: the bundled MediaPipe WASM loader uses importScripts.
async function start(){
 const {FilesetResolver,HandLandmarker}=await import('./vendor/vision_bundle.mjs')
 const files=await FilesetResolver.forVisionTasks(location.origin+'/vendor/wasm')
 const detector=await HandLandmarker.createFromOptions(files,{
  baseOptions:{modelAssetPath:'/vendor/hand.task',delegate:'CPU'},
  runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.48,
  minHandPresenceConfidence:.45,minTrackingConfidence:.48
 })
 self.onmessage=({data:{frame,time,anchor}})=>{
  try{
   const {landmarks,worldLandmarks,handedness}=detector.detectForVideo(frame,time)
   self.postMessage({landmarks,worldLandmarks,handedness,time,anchor})
  }catch(e){self.postMessage({error:String(e)})}
  finally{frame.close()}
 }
 self.postMessage({ready:true})
}
start().catch(e=>self.postMessage({error:String(e)}))
