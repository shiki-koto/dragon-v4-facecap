import {setupHands,setHandMode,updateHands} from './hands.js'
import {panel,dashboard} from './motion.js'
import {idle,stage} from './stage.js'
import {openCamera,stopCamera,calibrate,calibrated,track} from './camera.js'

const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas')
const {sin,cos,exp}=Math
const rest='摄像头画面仅在本机处理，不采集音频。'
const FILTER_NOTES=[
 '原版：默认轻微柔化，无显像管与蒸汽波滤镜',
 'C0 经典 480i：索尼特丽珑显像管、16-bit 抖动与 S-Video 渗色',
 'C1 霓虹夜影：特丽珑 480i × 克制蒸汽波，紫暮暗部与柔和暖青辉光',
 'C2 午夜幻梦：浓郁蒸汽波 × VHS/CRT 梦核，紫青霓虹辉光与轻微扫描波动',
 'C3 樱紫暖炉：暖调特丽珑 × 轻熏衣草 Lo-Fi，柔和耐看'
]

const response={},hair={}
let applyMotion,report,announced=false
let mode='idle',framing=1,filterMode=2,pose={...idle,filter:2},hit=0,target={},ticks=0,previous=0,stamp=0

function state(s,ok=false){
 $('status').textContent=s
 $('status').classList.toggle('good',ok)
}

function notice(msg){
 $('notice').textContent=msg
}

function automatic(t,act){
 const blink=exp(-1*(((t%4.9)-2.42)/.082)**2)
 const jaw=Math.max(0,.252+.234*sin(t*10)+.17*sin(t*15.8))*Math.min(1,Math.max(0,1.08+1.32*sin(t*1.85)))
 const round=.53*Math.pow(Math.max(0,cos(t*5)),4)
 const smile=.76*Math.pow(.5-.5*cos(t*1.55),2)*(1-.63*round)
 return {
  yaw:act?.51*sin(t*1.23):0,pitch:act?.118*cos(t*1.86):0,roll:act?.09*sin(t*1.28):0,
  smile:act?smile:0,round:act?round:0,jaw:act?jaw:0,
  blinkL:blink,blinkR:blink,
  gazeX:act?.5*cos(t*1.3):0,gazeY:act?.3*sin(t*1.8):0,
  liftL:act?.57*Math.max(0,sin(t*1.22)):0,liftR:act?.49*Math.max(0,sin(t*1.22)):0,
  wideL:act?.76*Math.max(0,sin(t*1.22))**6:0,wideR:act?.76*Math.max(0,sin(t*1.22))**6:0,
  lean:act?.75*sin(t*.93):0
 }
}

function reset(msg=rest){
 announced=false;stopCamera();mode='idle';setHandMode(mode);target={};hit=0
 $('camera').textContent='开启摄像头';$('camera').classList.remove('active')
 $('cal').disabled=true;$('demo').disabled=false;$('demo').classList.remove('on');$('demo').textContent='动作演示'
 state('待机');notice(msg)
}

function setup(){
 setupHands()
 applyMotion=panel(response,hair)
 report=dashboard()
 $('camera').disabled=false
 $('demo').disabled=false
 $('fps').textContent='已就绪'

 $('camera').onclick=async()=>{
  if(mode==='cam'){reset();return}
  reset();state('正在连接');$('camera').disabled=true;$('demo').disabled=true
  notice('请允许摄像头访问，正在加载本地面捕。')
  try{
   await openCamera(()=>{})
   mode='cam';setHandMode(mode);state('寻找人脸');$('cal').disabled=false
   $('camera').classList.add('active');$('camera').textContent='关闭摄像头'
   notice('请正视镜头，睁眼并放松闭嘴约一秒，自动校准后即可跟随。')
  }catch(e){
   console.error(e)
   reset(({
    NotAllowedError:'未获得摄像头权限，请在浏览器地址栏允许访问。',
    NotFoundError:'未找到摄像头，请检查设备连接。',
    NotReadableError:'摄像头可能被其他应用占用，请关闭占用程序。'
   })[e.name]||'面捕启动失败，请使用新版 Chrome 或 Edge 重试。')
  }finally{$('camera').disabled=false}
 }

 $('demo').onclick=()=>{
  if(mode==='demo'){reset();return}
  mode='demo';setHandMode(mode);state('演示中',true)
  $('demo').textContent='停止演示';$('demo').classList.add('on')
  notice('演示转头、眨眼和说话。开启摄像头会自动结束演示。')
 }

 $('cal').onclick=()=>notice(calibrate()?'已将当前姿态设为正脸。':'请睁眼、放松闭嘴并正视镜头约半秒，再点校准。')

 function group(id,fn){
  const list=Array.from($(id).children)
  list.forEach((b,i)=>b.onclick=()=>{list.forEach(a=>a.classList.toggle('on',a===b));fn(i,b)})
 }

 group('framing',i=>framing=i)
 group('ps2filter',(i,b)=>{
  filterMode=Number(b.dataset.id||i)
  $('filterNote').textContent=FILTER_NOTES[filterMode]||''
  $('retro').disabled=filterMode===0
 })
 group('swatches',(i,b)=>{
  const checked=i===3
  $('monitor').classList.toggle('checked',checked)
  $('monitor').style.backgroundColor=checked?'':b.style.getPropertyValue('--ink')
 })

 for(const id of ['warmth','retro','offset']){
  $(id).oninput=()=>{
   const v=+$(id).value
   $(id).nextElementSibling.value=id==='offset'?v:v+'%'
  }
 }
 $('filterNote').textContent=FILTER_NOTES[filterMode]
}

function controller(ms,dt){
 if(mode==='cam'){
  try{
   const out=track(1,$('mirror').checked,undefined,1,response)
   if(out){
    target=out;hit=ms
    state(calibrated()?'跟踪中':'正在校准',calibrated())
    if(calibrated()&&!announced){
     announced=true
     notice('已自动校准。表情实时跟随，若中性时仍有动作，可重新校准正脸。')
    }
   }else if(!hit||ms-hit>410){
    target={};state('寻找人脸')
   }
  }catch(e){
   console.error(e)
   reset('摄像头连接中断，请重新开启。')
  }
 }

 const t=ms/1000
 let motion=mode==='cam'&&hit&&ms-hit<=410?target:automatic(t,mode==='demo')
 if(!$('autoBody').checked)motion={...motion,lean:0}
 const p=applyMotion({...idle,...motion,breath:.72*sin(t*1.96)})

 for(const k in p){
  if(k==='filter'||k==='retro'||k==='noEyeHighlights')continue
  const rate=k==='lean'?4.6:['pout','puff','blush','press'].includes(k)?(p[k]>pose[k]?12:22):k.startsWith('blink')?54:k==='jaw'?(p[k]>pose[k]?27:36):k==='smile'?(p[k]>pose[k]?11:8):k==='round'?20:k.startsWith('gaze')?12:16
  pose[k]+=(p[k]-pose[k])*(1-exp(-dt*rate))
  if(p[k]===0&&Math.abs(pose[k])<1e-4)pose[k]=0
 }

 report(pose,ms,mode==='demo'||(mode==='cam'&&calibrated()&&hit&&ms-hit<=410))
 pose.height=[256,302,498,950][framing]
 pose.center=[128,151,243,459][framing]+Number($('offset').value)
 pose.warmth=+$('warmth').value*.01
 pose.filter=filterMode
 pose.retro=+$('retro').value*.01
 pose.noEyeHighlights=$('noEyeHighlights').checked?1:0
 Object.assign(pose,hair)
 pose.poseTime=t
 updateHands(pose,dt)
}

async function start(){
 const draw=await stage(canvas)
 setup()
 function loop(ms){
  requestAnimationFrame(loop)
  if(ms-previous<30)return
  const dt=Math.min(.12,(ms-previous)*.001)
  previous=ms
  controller(ms,dt)
  ticks++
  if(ms-stamp>1200){
   $('fps').textContent=Math.round(ticks*1000/(ms-stamp))+' FPS'
   ticks=0;stamp=ms
  }
  draw(pose)
 }
 requestAnimationFrame(loop)
}

start().catch(e=>{
 console.error(e)
 $('error').hidden=false
 $('error').textContent='画面加载失败，请检查浏览器的 WebGL 2 和硬件加速。'
})
