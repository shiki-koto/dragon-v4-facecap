// Neutral-relative face measurements. A rising corner is measured against
// the upper lip, so lowering the jaw alone cannot register as a smile.
const clip=(v,r=1)=>Math.max(-r,Math.min(r,v))
const sat=v=>Math.max(0,Math.min(1,v))
function smooth(t){t=sat(t);return t*t*(3-2*t)}
function signed(v,dead,scale){return Math.sign(v)*sat((Math.abs(v)-dead)*scale)}
export function expression(a,neutral,gain,mirror,joy=1,response={}){
 const n=neutral||{pitch:.02,brow:.07,mouth:.017,curve:.028,smile:.035,jaw:.013}
 const dir=mirror?-1:1
 const val=k=>(a[k]||0)-(n[k]||0)
 const width=Math.max(.7,Math.min(1.36,(a.width||1)/(n.width||a.width||1)))
 const gap=Math.max(0,(val('mouth')-.009)*width)
 const hinge=Math.max(0,val('jaw')-.015)
 // Landmarks carry lip separation. JawOpen supplies motion when the inner lip is occluded.
 const opening=(.70*gap*2.60+.30*hinge*1.48)*gain
 const jaw=sat(opening/(1+.26*opening))*smooth(gap/.032+hinge/.10)
 const rounded=sat(Math.max((val('round')-.055)*1.18,(val('funnel')-.055)*1.22))
 const frontal=1-smooth((Math.abs(val('yaw'))-.27)/.46)
 // Keep the original V4.4 vowel articulation during speech.
 const narrowed=frontal*sat((1-width-.062)*8.95)
 const round=Math.max(rounded,.78*narrowed)*smooth((gap-.018)/.077+hinge*2.1)
 const cheek=sat((val('cheek')-.035)*1.8)
 const spread=sat((width-1.012)*5.3)
 const corners=sat((val('curve')-.018-.028*jaw)*5.2)
 const classifier=sat((val('smile')-.038)*1.21)
 const intent=.89*classifier+.11*corners+.045*spread*classifier
 const evidence=smooth((classifier+.35*spread+.32*cheek-.045)/.36)
 // Some faces return low classifier scores even for a clear closed-mouth smile.
 // Require both widening and rising corners for the geometric fallback.
 const rise=sat((val('curve')+.16*gap-.012)*7.7)
 const shape=rise*smooth((spread-.03)/.5)*(.96-.38*jaw)
 const smile=sat(joy*Math.max(shape,intent*(.30+.70*evidence))*(1-.60*round)*(1-.22*jaw*(1-cheek)))
 const frown=sat((val('frown')-.05)*1.14)*(1-smile)*(1-.45*round)
 function blink(k){
  const baseline=Math.min(.32,n[k]||0)
  const partial=baseline+.095+.105*smile
  return smooth(((a[k]||0)-partial)/(Math.max(.64,baseline+.49)-partial))
 }
 let l=blink('blinkL'),r=blink('blinkR')
 // Preserve deliberate winks while suppressing low-amplitude left/right jitter.
 const unify=.46*(1-smooth((Math.abs(l-r)-.11)/.36)),dif=(l-r)*unify
 l-=dif;r+=dif
 // Horizontal convergence and vertical elevation are independent measurements.
 // Normalize before thresholding. Tiny changes around calibration stay inside the dead zone.
 const stable=frontal*(1-smooth((Math.max(l,r)-.19)/.49))
 const innerHeight=.5*(val('inL')+val('inR'))
 const outerHeight=.5*(val('endL')+val('endR'))
 const innerUp=val('inner'),bothUp=Math.min(val('outerL'),val('outerR'))
 const fall=.5*(val('knitL')+val('knitR'))
 const squeeze=n.browSpan&&a.browSpan?stable*(n.browSpan-a.browSpan):0
 const pupilOpen=Math.min(val('wideL'),val('wideR'))
 const eyeCue=sat((pupilOpen-.04)*2.1)
 const upSignal=Math.max(
  (innerUp-.055)*2.12,(bothUp-.046)*2.35,
  stable*(.66*innerHeight+.34*outerHeight-.007)*26,
  .78*eyeCue*sat((innerUp+bothUp)*5))
 const raised=sat(upSignal*(response.raise??1))*(1-.73*smile)*(.35+.65*stable)
 // A weak browDown score is common. Inward travel alone can produce confusion.
 // Secondary cues support occluded brow heads, but never turn a lift into confusion.
 const pinch=Math.max(0,(squeeze-.004)*47)
 const tension=Math.max(0,(fall-.018)*3.4)
 const centerDrop=stable*sat((-innerHeight-.005)*47)*sat((-innerUp-.03)*8)
 const slant=stable*sat((Math.abs(innerHeight-outerHeight)-.005)*38)*sat((-innerUp+.012)*10)
 const evidenceIn=Math.max(pinch,tension,.51*pinch+.72*tension,centerDrop,slant)
 const isRising=smooth(Math.max((innerUp-.025)/.12,(bothUp-.027)/.12,(innerHeight-.003)/.015))
 const knitted=sat(evidenceIn*(response.gather??1))*(1-isRising*(1-sat(tension)))*(1-.65*smile)
 const puzzled=knitted*(1-smooth((raised-knitted-.01)/.23))
 const surprise=raised*(1-smooth((knitted-raised+.02)/.31))
 const arch={}
 for(const side of ['L','R']){
  const k=mirror?(side==='L'?'R':'L'):side
  const other=k==='L'?'R':'L'
  const outer=sat((val('outer'+k)-.056)*1.36)
  arch['lift'+side]=surprise
  arch['outer'+side]=outer*(1-surprise)*(1-puzzled)
  // Leave single-brow asymmetry available without applying the paired angry shape.
  arch['knit'+side]=sat((val('knit'+k)-val('knit'+other)-.07)*1.25)*(1-puzzled)*(1-surprise)
  const lid=n['gap'+k]?sat((val('gap'+k)-.024)*6.6):0
  const open=Math.max((val('wide'+k)-.036)*1.89,lid*.86,.93*surprise,.04*puzzled)
  arch['wide'+side]=sat(open)*(1-sat(val('blink'+k)*3))
 }
 const press=sat((val('press')-.045)*1.63)*(1-jaw)
 const stretch=sat(Math.max((val('stretch')-.035)*1.6,spread*.70))*(1-smile)*(1-round)
 // Let speech control the aperture whenever the user is already speaking.
 const accent=surprise*(1-smile)*(1-smooth(jaw/.24))
 const lipDrop=Math.max(frown,.41*puzzled*(1-smile))
 // Add only the two closed-lip poses after the original expression mix.
 // The seam midpoint ignores small jaw openings that move the upper lip.
 const closed=(1-smooth((gap+.14*hinge-.031)/.078))*(1-smooth(jaw/.23))
 const ready=closed*frontal*(1-smooth((Math.abs(val('pitch'))-.18)/.26))*(1-smile)
 const shrink=sat((1-width-.039)*6.8)
 const pucker=sat((val('pucker')-.065)*1.35)
 const pout=ready*(1-smooth((width-1.005)/.04))*Math.max(shrink,pucker*(.54+.46*smooth(shrink*3)))
 const down=-val('bow')/Math.max(.3,n.width||.5)
 const inverted=ready*(1-smooth(pout/.45))*sat((down-.011)*26)
 // No uncalibrated translation. A dead zone suppresses small changes during turns.
 const dz=n.scale&&a.scale?Math.log(a.scale/n.scale):0
 const lean=signed(dz,.037,dz>0?4.8:5.6)
 return {
  yaw:clip(val('yaw')*dir*1.09,.86),pitch:clip(val('pitch')*.85,.37),roll:clip(val('roll')*dir,.39),
  gazeX:signed(val('gazeX'),.025,1.46)*dir,gazeY:signed(val('gazeY'),.034,1.36),
  blinkL:mirror?r:l,blinkR:mirror?l:r,
  jaw:Math.max(jaw,.33*accent)*(1-smooth(pout/.64)),smile,round:Math.max(round,.35*accent,.62*pout),
  frown:Math.max(lipDrop,inverted),press,stretch,lean,puff:0,pout,blush:0,...arch,inner:puzzled,brow:0
 }
}
export function medianPose(frames){
 const o={}
 for(const key of Object.keys(frames[0])){
  const samples=frames.map(a=>a[key]).sort((a,b)=>a-b)
  o[key]=samples[Math.floor(samples.length/2)]
 }
 return o
}

