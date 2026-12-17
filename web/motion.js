import {hairParams} from './hair.js'
// Presets drive the same continuous controls as the local camera.
const pair=(k,v)=>({[k+'L']:v,[k+'R']:v})
const blink=pair('blink',1),lift=pair('lift',1),wide=pair('wide',1),knit=pair('knit',1)
const surprise={...lift,...wide,jaw:.44,round:.44}
const pout={puff:1,pout:1,round:.9,press:.51,frown:.47,blush:.93,...pair('knit',.55),...pair('wide',.13)}
const mad={...knit,...pair('blink',.14),frown:.7,blush:.22}
// Parameter targets for offline regression renders only.
export const presets={
 free:['跟随',{}],rest:['中性',{}],half:['半眯',pair('blink',.56)],blink:['闭眼',blink],
 winkL:['左眨',{blinkL:1}],winkR:['右眨',{blinkR:1}],
 talk:['张嘴',{jaw:1,...pair('lift',.13),...pair('wide',.06)}],
 smile:['微笑',{smile:.93,jaw:.26}],ask:['困惑',{inner:1,frown:.41,outerL:.08,...pair('wide',.04)}],
 angry:['愤怒',mad],grit:['咬牙',{...mad,jaw:.24,stretch:.54}],shout:['怒喊',{...mad,jaw:.98,stretch:.32}],
 surprise:['震惊',surprise],alert:['警觉',{...wide,...lift}],
 puff:['鼓腮',pout],sulk:['撇嘴',{...pout,frown:.95,round:.54,press:.47}],cute:['微翘',{...pout,round:.81,press:.69,frown:0,smile:.17}],
 A:['A',{jaw:1,round:.15}],I:['I',{jaw:.365,stretch:.91,smile:.45}],U:['U',{jaw:.45,round:1,press:.6}],E:['E',{jaw:.58,stretch:.52,smile:.34}],O:['O',{jaw:1,round:1,press:.12}]
}
export const controls=[
 ['眼睛与视线',{blinkL:'左眼眨眼',blinkR:'右眼眨眼',wideL:'左眼睁大',wideR:'右眼睁大',gazeX:'左右看',gazeY:'上下看'}],
 ['眉毛',{liftL:'左眉上抬',liftR:'右眉上抬',knitL:'左眉下压',knitR:'右眉下压',outerL:'左眉尾上挑',outerR:'右眉尾上挑',inner:'困惑眉形幅度'}],
 ['嘴唇与脸颊',{jaw:'张嘴',smile:'微笑',frown:'撇嘴',round:'嘴唇收圆',pout:'唇部前突',stretch:'横向拉伸',press:'抿唇',puff:'鼓腮',blush:'脸颊泛红'}],
 ['头部与上身',{yaw:'左右转头',pitch:'抬头低头',roll:'左右歪头',forward:'上身前倾',backward:'上身后仰',breath:'呼吸起伏'}]
]
// Default sensitivity gains initialized from the user's calibrated test-version settings.
export const defaultGains={
 gather:1,raise:1,
 blinkL:1.55,blinkR:1.5,wideL:1.5,wideR:1.5,gazeX:2.5,gazeY:2.5,
 liftL:1,liftR:1,knitL:1,knitR:1,outerL:1,outerR:1,inner:1,
 jaw:1.5,smile:1.5,frown:1.5,round:1.5,pout:1.5,stretch:1.5,press:1,puff:1,blush:1,
 yaw:1,pitch:1,roll:1,forward:1,backward:1,breath:1
}
const names=controls.flatMap(([,fields])=>Object.keys(fields))
const face=names.slice(0,names.indexOf('yaw')).filter(k=>!k.startsWith('gaze'))
const max={yaw:.86,pitch:.37,roll:.39}
export function compose(raw,settings={},id='free',amount=1,lean=0){
 const p={...raw},v=presets[id]?.[1]
 if(v&&id!=='free'){
  for(const k of face){
   if(k.startsWith('blink')&&!v[k]&&!['rest','half','winkL','winkR'].includes(id))continue
   p[k]=(p[k]||0)*(1-amount)+(v[k]||0)*amount
  }
 }
 p.lean=Math.max(-1,Math.min(1,(p.lean||0)+lean))
 for(const k of [...names,'lean']){
  if(k==='forward'||k==='backward')continue
  const key=k==='lean'?(p.lean>0?'forward':'backward'):k
  const cap=max[k]||1
  p[k]=Math.max(-cap,Math.min(cap,(p[k]||0)*(settings[key]??defaultGains[key]??1)))
 }
 p.press=Math.min(p.press,1-.88*p.jaw)
 p.stretch=Math.min(p.stretch,1-p.round)
 p.frown=Math.min(p.frown,1-p.smile)
 return p
}
const $=id=>document.getElementById(id)
const storeKey='dragon.tracking.v4'
const defaults={...defaultGains,...Object.fromEntries(Object.entries(hairParams).map(([k,s])=>[k,s.initial]))}
export function panel(response,hair){
 let settings={...defaults}
 try{
  const cached=JSON.parse(localStorage.getItem(storeKey))
  if(cached&&typeof cached==='object'){
   for(const k of Object.keys(defaults)){
    if(Number.isFinite(cached[k]))settings[k]=cached[k]
   }
  }
 }catch{}
 const inputs=new Map()
 const saveBtn=$('saveGains'),hint=$('gainHint'),defaultHint=hint.textContent
 let touched=false,saveTimer=0
 function markDirty(msg){
  touched=true
  if(saveBtn){saveBtn.classList.remove('saved');saveBtn.classList.add('dirty');saveBtn.textContent='保存参数 *'}
  if(hint){hint.classList.remove('saved');hint.textContent=msg||'参数已修改，点击「保存参数」即可永久保留。'}
 }
 function markSaved(msg){
  if(saveBtn){saveBtn.classList.remove('dirty');saveBtn.classList.add('saved');saveBtn.textContent='已保存 ✓'}
  if(hint){hint.classList.add('saved');hint.textContent=msg||'参数已保存到本机配置，下次启动自动保持。'}
  clearTimeout(saveTimer)
  saveTimer=setTimeout(()=>{
   if(saveBtn&&!saveBtn.classList.contains('dirty')){saveBtn.classList.remove('saved');saveBtn.textContent='保存参数'}
  },1800)
 }
 function setField(key,val,fromUser=false){
  const spec=hairParams[key]
  const clamped=Math.round(Math.max(spec?.min??0,Math.min(spec?.max??2.5,Number(val)))*100)/100
  const num=Number.isFinite(clamped)?clamped:defaults[key]
  settings[key]=num
  if(spec)hair[key]=num
  if(key==='raise'||key==='gather')response[key]=num
  const entry=inputs.get(key)
  if(entry){
   entry.input.value=spec?Math.round(num*100):num
   entry.out.value=spec?entry.input.value+'%':num.toFixed(2)+'×'
   entry.input.setAttribute('aria-valuetext',entry.out.value)
  }
  if(fromUser)markDirty()
 }
 function applyAll(values){
  if(!values||typeof values!=='object')return
  for(const key of Object.keys(defaults)){
   if(Number.isFinite(Number(values[key])))setField(key,values[key],false)
  }
  try{localStorage.setItem(storeKey,JSON.stringify(settings))}catch{}
 }
 function slider(box,key,label){
  const spec=hairParams[key],row=document.createElement('label')
  row.textContent=label
  const input=document.createElement('input'),out=document.createElement('output')
  input.type='range';input.id=spec?key:'sens-'+key
  input.min=spec?Math.round(spec.min*100):0
  input.max=spec?Math.round(spec.max*100):2.5
  input.step=spec?1:.05
  input.setAttribute('aria-label',label)
  out.setAttribute('for',input.id)
  inputs.set(key,{input,out})
  input.oninput=()=>setField(key,input.valueAsNumber/(spec?100:1),true)
  input.ondblclick=()=>setField(key,defaults[key],true)
  row.append(input,out);box.append(row)
  setField(key,settings[key])
 }
 for(const [key,spec] of Object.entries(hairParams))slider($('hairSliders'),key,spec.label)
 $('resetHair').onclick=()=>{
  for(const key of Object.keys(hairParams))setField(key,defaults[key])
  markDirty('已恢复头发默认值，其他参数保持不变。点击「保存参数」可保留设置。')
 }
 for(const [title,list] of [['眉部识别',{gather:'聚眉 → 困惑',raise:'抬眉 → 震惊'}],...controls]){
  const box=document.createElement('details')
  box.open=title==='眉部识别'
  const head=document.createElement('summary');head.textContent=title;box.append(head)
  for(const [key,label] of Object.entries(list))slider(box,key,label)
  $('sliders').append(box)
 }
 if(saveBtn){
  saveBtn.onclick=async()=>{
   saveBtn.disabled=true
   try{localStorage.setItem(storeKey,JSON.stringify(settings))}catch{}
   try{
    const r=await fetch('/api/tracking/params',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({params:settings})})
    if(!r.ok)throw Error('HTTP '+r.status)
    const data=await r.json()
    if(data?.params)applyAll(data.params)
    touched=false
    markSaved('参数已保存到本机配置，下次启动自动保持。')
   }catch(e){
    console.warn('保存参数到本机服务失败，已写入浏览器本地存储',e)
    markSaved('已暂存到浏览器本地（本机服务未响应，请确认服务已启动）。')
   }finally{saveBtn.disabled=false}
  }
 }
 $('resetGains').onclick=()=>{
  for(const key of Object.keys(defaults))setField(key,defaults[key])
  markDirty('已恢复默认参数，点击「保存参数」可写入本机配置。')
 }
 // Load authoritative saved parameters from local server on startup so settings persist across restarts & browsers.
 fetch('/api/tracking/params').then(r=>r.ok?r.json():null).then(data=>{
  if(!touched&&data?.params){
   applyAll(data.params)
   if(hint)hint.textContent=defaultHint
  }
 }).catch(()=>{})
 const button=$('manualPout')
 button.onclick=()=>{
  const active=button.getAttribute('aria-pressed')!=='true'
  button.setAttribute('aria-pressed',active)
  $('poutState').textContent=active?'已开启 · 再按恢复面捕':'已关闭 · 点击开启'
 }
 return p=>{
  if(button.getAttribute('aria-pressed')==='true'){
   // Only the mouth and cheeks are overridden. Eyes, brows and pose remain live.
   const {pout:tip,puff,blush,round,press,frown}=pout
   p={...p,pout:tip,puff,blush,round,press,frown,jaw:0,stretch:0,smile:0}
  }
  return compose(p,settings)
 }
}
const gauges=[
 ['左眨',p=>p.blinkL],['右眨',p=>p.blinkR],['睁大',p=>Math.max(p.wideL,p.wideR)],
 ['抬眉震惊',p=>Math.min(p.liftL,p.liftR)],['聚眉困惑',p=>p.inner],['单眉上挑',p=>Math.max(p.outerL,p.outerR)],
 ['微笑',p=>p.smile],['张嘴',p=>p.jaw],['嘴角下压',p=>p.frown],
 ['收圆',p=>p.round],['唇部前突',p=>p.pout],['鼓腮',p=>p.puff]
]
export function dashboard(){
 const bars=gauges.map(([name,read])=>{
  const box=document.createElement('div'),bar=document.createElement('progress')
  bar.max=1;bar.value=0;bar.setAttribute('aria-label',name)
  const title=document.createElement('span'),value=document.createElement('small')
  title.textContent=name;value.textContent='0%'
  box.append(title,value,bar);$('channels').append(box)
  return p=>{const v=read(p);bar.value=v;value.textContent=Math.round(100*v)+'%'}
 })
 let then=0
 return (p,ms,live)=>{
  if(ms-then<66&&ms>=then)return
  then=ms
  bars.forEach(fn=>fn(p))
  const manual=$('manualPout').getAttribute('aria-pressed')==='true'
  const shock=Math.min(p.liftL,p.liftR)
  const brow=shock>p.inner?['震惊',shock]:['困惑',p.inner]
  const cues=[brow,['微笑',p.smile],['左眨',p.blinkL-p.blinkR],['右眨',p.blinkR-p.blinkL],['闭眼',Math.min(p.blinkL,p.blinkR)],['张嘴',p.jaw],['收圆',manual?0:p.round]]
  if(!manual){
   if(p.pout>.25)cues.splice(-1,1,['嘟嘴',p.pout])
   if(p.frown>.25&&p.frown>.42*p.inner)cues.push(['倒 U 嘴',p.frown])
  }
  const active=cues.filter(([name,v])=>v>(name===brow[0]?.16:.25)).sort((a,b)=>b[1]-a[1])
  if(manual)active.unshift(['嘟嘴',1])
  $('recognition').textContent=live||manual?(active.slice(0,2).map(x=>x[0]).join(' · ')||'自然'):'等待输入'
 }
}
