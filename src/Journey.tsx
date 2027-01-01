import {memo,useLayoutEffect,useRef} from 'react';
import type {ThemeId} from './themes';
import {sunsetSunY,type SceneSize} from './themePlayback';

const tau=Math.PI*2;
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
const ramp=(p:number,a:number,b:number)=>clamp((p-a)/(b-a));
const noise=(i:number)=>Math.abs(Math.sin(i*93.157+1)*193.73)%1;


type Scene={theme:ThemeId;p:number;size:SceneSize};

export default memo(function Journey({theme,p,size}:Scene){
 const ref=useRef<HTMLCanvasElement>(null);
 const latest=useRef<Scene>({theme,p,size});
 const invalidate=useRef<()=>void>(()=>{});

 useLayoutEffect(()=>{
  const canvas=ref.current!;
  const c=canvas.getContext('2d');
  if(!c)return;
  let pending=0,visible=true,lastKey='',renders=0;
  function draw(){
   pending=0;
   if(document.hidden||!visible||!c)return;
   const w=canvas.clientWidth,h=canvas.clientHeight;
   if(!w||!h)return;
   const {theme,p,size}=latest.current;
   const limits=size==='full'?{scale:1.5,pixels:155000}:size==='mini'?{scale:1,pixels:45000}:{scale:1,pixels:3500};
   const d=Math.min(window.devicePixelRatio||1,limits.scale,Math.sqrt(limits.pixels/(w*h)));
   const width=Math.max(1,Math.round(w*d)),height=Math.max(1,Math.round(h*d));
   const key=[theme,p,size,width,height].join(':');
   if(key===lastKey)return;
   if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
   const scale=height/200;
   c.setTransform(1,0,0,1,0,0);
   c.clearRect(0,0,width,height);
   c.setTransform(scale,0,0,scale,width/2,0);
   paint(c,theme,p,width/scale/2,size);
   lastKey=key;
   canvas.dataset.renderedProgress=String(p);
   canvas.dataset.renderedTheme=theme;
   canvas.dataset.renderCount=String(++renders);
  }
  function schedule(){if(!pending&&!document.hidden&&visible)pending=requestAnimationFrame(draw)}
  function suspend(){if(pending){cancelAnimationFrame(pending);pending=0}}
  const visibility=()=>{if(document.hidden)suspend();else schedule()};
  const resize=new ResizeObserver(schedule);
  const intersection=new IntersectionObserver(([entry])=>{visible=Boolean(entry?.isIntersecting);if(visible)schedule();else suspend()});
  resize.observe(canvas);
  intersection.observe(canvas);
  document.addEventListener('visibilitychange',visibility);
  invalidate.current=schedule;
  schedule();
  return ()=>{suspend();resize.disconnect();intersection.disconnect();document.removeEventListener('visibilitychange',visibility);invalidate.current=()=>{}};
 },[]);
 useLayoutEffect(()=>{latest.current={theme,p,size};invalidate.current()},[theme,p,size]);

 return <><canvas ref={ref} className="journey" aria-hidden="true"/>
 {theme==='signature'&&<span className="journey-logo" style={{maskImage:'url('+import.meta.env.BASE_URL+'kaisonic-mark.png)'}}/>}</>;
});
function paint(c:CanvasRenderingContext2D,theme:ThemeId,p:number,W:number,size:SceneSize){
 const detail=size==='full'?1:size==='mini'?.65:.35;
 type Ink=string|CanvasGradient;
 function rect(x:number,y:number,w:number,h:number,color:Ink){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function dot(x:number,y:number,r:number,color:Ink){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
 function line(x:number,y:number,u:number,v:number,color:Ink,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
 }
 function fade(a:string,b:string,y=0,end=200){const g=c.createLinearGradient(0,y,0,end);g.addColorStop(0,a);g.addColorStop(1,b);return g}
 function glow(x:number,y:number,r:number,color:string){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');dot(x,y,r,g);
 }
 function stars(count:number){
  for(let i=0;i<Math.ceil(count*detail);i++)dot((noise(i)-.5)*W*2,noise(200+i)*154,.22+noise(400+i)*.72,'#f5e9daca');
 }
 function hills(y:number,color:string,seed:number){
  c.beginPath();c.moveTo(-W,200);
  for(let x=-W;x<=W+8;x+=8)c.lineTo(x,y+12*Math.cos(x/53+seed)+6*Math.sin(x/29+seed)+noise(x+seed)*4);
  c.lineTo(W+8,200);c.fillStyle=color;c.fill();
 }
 const peak=Math.sin(p*Math.PI);
 c.globalAlpha=1;c.lineCap='round';
 rect(-W,0,2*W,200,fade('#0c111c','#233046'));
 switch(theme){
 case 'kingdom':{
  const fall=ramp(p,.23,.5),city=ramp(p,.5,1);
  rect(-W,0,2*W,200,fade('#1e1c29','#cb9566'));
  c.globalAlpha=fall;rect(-W,0,2*W,200,fade('#080e20','#435674'));stars(52);c.globalAlpha=1;
  glow(-68,61,90,'#ffce8060');dot(-68,61,22,'#ffdfaa');
  hills(105,'#544854',2);hills(121,'#373343',1);
  for(let i=-21;i<=21;i++){
   const x=i*10,r=noise(i+51),near=Math.abs(i)<6;
   const old=near||Math.abs(i)<7+p*40;
   const height=old?(near?65-Math.abs(i)*6+r*21:9+r*23):0;
   const ruin=height*(1-ramp(fall,r*.36,.65+r*.35)) + (old?3+r*9+fall*(1-city)*(near&&i%3===0?32*r+12:0):0);
   const rise=ramp(city,.28*r+Math.abs(i)*.012,.72+.28*r);
   const modern=rise*(24+r*91)*(1-Math.abs(i)*.023);
   const y=149-ruin-modern;
   if(!old&&!rise)continue;
   rect(x-5,y,10,149-y,'#191b29');rect(x-5,y,1,149-y,'#f2ca8745');
   if(fall>.65&&city<.45&&near){
    for(let j=0;j<4;j++)rect(x-5+j*2.5,y-8*noise(i*4+j),2.5,9,'#191b29');
    if(i%3===0){dot(x,y+6,1.7,'#675d61');rect(x-1.7,y+6,3.4,5,'#675d61')}
   }
   if(fall<.9&&old){
    c.fillStyle='#191b29';c.beginPath();c.moveTo(x-6,y);c.lineTo(x,y-(near?22:7)*(1-fall));c.lineTo(x+6,y);c.fill();
    if(near)line(x,y,x,y-29*(1-fall),'#e4b97c',.7);
   }else if(rise>.4)line(x,y,x,y-15*rise,'#b8cede',.7);
   for(let j=0;j<(148-y-4)/6;j++)if(noise(i*101+j)>.34){
    c.globalAlpha=(1-fall)*.9+rise*.94;rect(x-3,y+3+j*6,1.5,3,'#ffe0a0');rect(x+1,y+3+j*6,1,3,'#ffd98d');
   }
   c.globalAlpha=1;
  }
  rect(-W,149,2*W,51,fade('#293045','#101622',149));
  for(let i=0;i<Math.ceil(90*detail);i++)rect((noise(i)-.5)*W*2,150+noise(i+9)*36,noise(i+80)*14,.7,city>.35?'#ffdb9477':'#c9a87a45');
  break;
 }
 case 'forest':{
  const growth=.24+.76*ramp(p,0,.5),autumn=ramp(p,.5,.82);
  rect(-W,0,2*W,200,fade('#102b2c','#84987a'));
  c.globalAlpha=autumn;rect(-W,0,2*W,200,fade('#392a32','#c98a55'));c.globalAlpha=1;
  glow(12,73,133,'#ffe7a954');hills(136,'#15282ca0',2);hills(157,'#122126',0);
  let k=0;
  function branch(x:number,y:number,a:number,len:number,n:number){
   const u=x+Math.sin(a)*len,v=y-Math.cos(a)*len;
   line(x,y,u,v,'#211e1d',(.65+n*n*.19)*growth);
   if(n){branch(u,v,a-.25-noise(k+11)*.35,len*.76,n-1);branch(u,v,a+.25+noise(k+71)*.34,len*.76,n-1);return}
   for(let j=0;j<(size==='full'?5:size==='mini'?4:3);j++){
    const id=k++,t=ramp(p,.61+noise(id)*.27,.78+noise(id)*.21);
    const dx=(noise(id+14)-.5)*20*growth,dy=(noise(id+33)-.5)*19*growth;
    const leafX=u+dx+t*(24+noise(id)*64),leafY=v+dy+t*(165+noise(id+300)*10-v-dy),leafScale=(1-.43*t)*growth;
    c.fillStyle=autumn>noise(id)?['#e6ae5c','#bd6138','#ebcc8a'][id%3]:['#7aab75','#b5c987','#56866b'][id%3];
    c.beginPath();c.ellipse(leafX,leafY,5*leafScale,2.2*leafScale,noise(id)*6+t*5,0,tau);c.fill();
   }
  }
  rect(-W,165,2*W,35,'#122126');branch(0,167,0,41*growth,size==='full'?6:size==='mini'?5:3);break;
 }
 case 'ocean':case 'sunset':case 'night':{
  const ocean=theme==='ocean',sun=theme==='sunset';
  rect(-W,0,W*2,200,sun?fade('#a44638','#ffb663'):ocean?fade('#0a243a','#75b3b2'):fade('#080d22','#425382'));
  if(!sun)stars(47);
  const y=sun?sunsetSunY(p,1)*2:67;
  if(!ocean){
   glow(0,y,94,sun?'#ffbc67aa':'#a7ccff55');dot(0,y,32,sun?'#ffe1a1':'#f3f1df');
   if(!sun){c.save();c.beginPath();c.arc(0,y,32,0,tau);c.clip();dot(64*p,y,32,'#182644');c.restore()}
  }else glow(0,100,120,'#92f7ee55');
  if(!sun)hills(119,'#152838',.8);
  const horizon=sun?152:ocean?112:137;
  rect(-W,horizon,W*2,200-horizon,fade(sun?'#b85039':'#154159',sun?'#612f39':'#061420',horizon));
  for(let i=0;i<Math.ceil(22*detail);i++){
   c.beginPath();
   for(let x=-W;x<=W+4/detail;x+=4/detail){
    const swell=ocean?(1-p)*4+peak*30:1.5;
    const z=horizon+i*4/detail+swell*Math.sin(x/48+i*.26-p*12)*Math.exp(-i/15)+peak*Math.sin(x/21+i*.25)*3;
    c.lineTo(x,z);
   }
   c.strokeStyle=sun?'#ffbd8066':i%4?'#80c7cc44':'#c9f4e9b0';c.lineWidth=.75;c.stroke();
  }
  if(!ocean)for(let i=0;i<28;i++)rect((noise(i)-.5)*45,horizon+i*1.4,noise(i+13)*19,.7,'#fff0bf88');
  break;
 }
 case 'cosmos':{
  rect(-W,0,W*2,200,'#010207');
  if(p>=1){rect(-W,0,W*2,200,'#000000');return}
  const birth=ramp(p,.09,.34),pull=ramp(p,.18,.93),end=ramp(p,.81,1);
  const r=birth*(20+40*pull)+end**3*W;
  glow(-W*.55,40,W*.94,'#34335a69');
  for(let i=0;i<Math.ceil(158*detail);i++){
   const x=(noise(i)-.5)*W*2.25,y=noise(i+204)*205-94;
   const d=Math.hypot(x,y)*(1-pull**3);
   if(d<=r)continue;
   const a=Math.atan2(y,x)+pull*310/(d+35);
   dot(d*Math.cos(a),93+d*Math.sin(a),.22+noise(i+31)**5*.86,'#e2e9ffbf');
  }
  if(birth){
   c.save();c.translate(0,93);c.rotate(-.085);
   c.globalAlpha=birth;
   glow(0,0,r*3.5,'#ee893776');
   const band=c.createLinearGradient(-W,0,W,0);
   for(const [stop,color] of [[0,'#af542100'],[.22,'#e88438'],[.43,'#fff0bd'],[.59,'#ffe2a0'],[.8,'#d57334'],[1,'#9c471800']] as const)band.addColorStop(stop,color);
   // Two uninterrupted arcs bend the far side of the disk around the shadow.
   function arc(side:number,offset:number,width:number,opacity:number){
    const h=r*side*offset;
    c.beginPath();c.moveTo(-W,0);c.bezierCurveTo(-r*.91,0,-r*1.49,h,0,h);
    c.bezierCurveTo(r*1.49,h,r*.91,0,W,0);
    c.strokeStyle=band;c.lineWidth=width;c.globalAlpha=birth*opacity;c.stroke();
   }
   for(const side of [-1,1]){
    arc(side,1.25,18,.08);arc(side,1.21,8,.23);
    for(let i=0;i<Math.ceil(12*detail);i++)arc(side,1.09+i*.023,.55+noise(i),(.95-i*.064)*(side===1?.56:1));
   }
   c.globalAlpha=1;dot(0,0,r,'#000000');
   c.beginPath();c.arc(0,0,r+.5,0,tau);c.strokeStyle='#ffd9a0a0';c.lineWidth=.8;c.stroke();
   for(let i=0;i<Math.ceil(16*detail);i++){
    c.globalAlpha=birth*(i===Math.floor(8*detail)?.96:.16);
    c.beginPath();c.moveTo(-W,0);c.quadraticCurveTo(0,r*(.14+i*.021),W,0);
    c.strokeStyle=band;c.lineWidth=i===Math.floor(8*detail)?2:.85;c.stroke();
   }
   c.restore();
  }
  c.globalAlpha=end;rect(-W,0,W*2,200,'#000000');c.globalAlpha=1;
  break;
 }
 case 'cinema':{
  const show=ramp(p,.06,.34)*(1-ramp(p,.59,.83)),age=ramp(p,.56,.96);
  const beam=ramp(p,.04,.32)*(1-ramp(p,.8,1)),w=Math.min(101,W*.61);
  rect(-W,0,2*W,200,fade('#100c13','#34131c'));
  glow(0,70,170,'#da8c4536');
  for(const side of [-1,1]){
   const x=side*(W+w)*.5;
   c.globalAlpha=1-age;
   line(x,0,x,49,'#b88c61',.7);glow(x,52,36,'#ec79396b');dot(x,52,2.5,'#ffd295');
   c.globalAlpha=1;
  }
  rect(-w-3,25,w*2+6,98,'#9b7353');rect(-w-2,26,w*2+4,96,'#161017');
  rect(-w,28,w*2,92,fade('#5b4841','#32272c'));
  c.save();c.beginPath();c.rect(-w,28,w*2,92);c.clip();
  c.globalAlpha=show;rect(-w,28,2*w,92,fade('#583e58','#ffcb86',25,116));
  dot((p-.48)*w*1.4,49+p*46,14,'#fff1d1');
  hills(93,'#4c3543',2);hills(113,'#221b29',1);c.restore();
  c.globalAlpha=beam;
  c.beginPath();c.moveTo(-10,0);c.lineTo(10,0);c.lineTo(w,120);c.lineTo(-w,120);
  c.fillStyle=fade('#fff3cba0','#fff2ca12',0,120);c.fill();
  glow(0,0,39,'#ffe8b883');c.globalAlpha=1;
  for(const side of [-1,1])for(let j=0;j<2;j++)for(let i=0;i<9;i++){
   const gap=27+j*8,x=side*(gap*(i+1.15)),y=136+22*j,k=i+side*19+j*8;
   if(age>noise(k)*1.9)continue;
   c.save();c.translate(x,y);c.rotate(age*(noise(k+1)-.5)*.32);
   if(show>noise(k)*.94){dot(0,-4,6+j,'#100b13');dot(0,6,10+j,'#100b13')}
   c.beginPath();c.roundRect(-gap*.46,0,gap*.92,25,6);
   c.fillStyle=fade('#752636','#170e17',0,22);c.fill();
   c.restore();
  }
  c.globalAlpha=.76*age;rect(-W,0,W*2,200,'#080811');c.globalAlpha=1;
  break;
 }

 case 'aurora':{
  stars(70);glow(0,88,112,'#9c61dc80');
   for(let i=0;i<Math.ceil(42*detail);i++){
    c.beginPath();
    for(let x=-W;x<=W;x+=5/detail){
     const y=87+Math.sin(x/62+p*5)*23+Math.sin(x/31+p*3)*12+(i/detail-21)*(.4+.7*peak);
     c.lineTo(x,y);
    }
    c.globalAlpha=(.12+.7*peak)*Math.sin(i*Math.PI/(42*detail));
    c.strokeStyle=i/detail<22?'#816ee0':'#8adfcf';c.lineWidth=1.1;c.stroke();
   }
   c.globalAlpha=1;hills(151,'#0e1529',2);

  c.beginPath();c.arc(0,88,68,0,tau);c.strokeStyle='#d1c3ff80';c.lineWidth=1.2+peak;c.stroke();
  break;
 }
 case 'anime':case 'aesthetic':{
  const flower=theme==='aesthetic';
  rect(-W,0,2*W,200,fade(flower?'#442e3b':'#172042',flower?'#c98d86':'#ab7383'));
  if(flower){
   for(let i=0;i<18;i++){
    const t=ramp(p,.55+noise(i)*.2,.8+noise(i)*.2);
    c.save();c.translate(t*(noise(i)*180-90),87+t*77);c.rotate(i*tau/18+t*3);c.scale(.3+peak*.7,.3+peak*.7);
    c.beginPath();c.ellipse(0,-29,12,31,0,0,tau);c.fillStyle='#ffdfd14d';c.fill();c.strokeStyle='#ffe3d5a0';c.lineWidth=.8;c.stroke();c.restore();
   }
   dot(0,87,6,'#ffdb9f');
  }else{
   stars(47);dot(-62,54,22,'#ffe2b4');hills(111,'#312638',2);hills(140,'#171727',0);
   for(let i=0;i<13;i++){
    const x=(noise(i)-.5)*W*1.55,y=153+noise(i+21)*82-p*245;
    if(y>148)continue;
    glow(x,y,24,'#ff9e4099');rect(x-4,y-6,8,12,fade('#f59253','#ffe2a4',y-6,y+6));
   }
  }break;
 }
 case 'hourglass':{
  rect(-W,0,2*W,200,fade('#261c1b','#50362a'));glow(0,89,94,'#d1965355');
  for(const side of [-1,1]){
   c.beginPath();c.moveTo(-44,87+side*65);c.bezierCurveTo(-44,87+side*28,-4,87+side*18,-1,87);
   c.lineTo(1,87);c.bezierCurveTo(4,87+side*18,44,87+side*28,44,87+side*65);
   c.strokeStyle='#ffe6afbb';c.lineWidth=1;c.stroke();c.save();c.clip();
   rect(-45,side<0?22+65*p:152-65*p,90,65,'#e1b270');c.restore();
   line(-49,87+side*66,49,87+side*66,'#bc945d',4);
  }
  if(p>0&&p<1)line(0,87,0,152-65*p,'#ffe8ad');break;
 }
 case 'old-school':{
  rect(-W,0,2*W,200,fade('#211c19','#594335'));
  rect(-111,32,222,115,'#b79c73');rect(-108,35,216,109,'#261f1c');rect(-99,44,198,88,'#dac7a3');
  for(const side of [-1,1]){
   const x=side*51;dot(x,88,18+23*(side<0?1-p:p),'#49312a');dot(x,88,15,'#e5d8bf');dot(x,88,6,'#31282a');
   for(let i=0;i<6;i++)dot(x+11*Math.cos(i*tau/6+p*30),88+11*Math.sin(i*tau/6+p*30),2,'#56463a');
  }break;
 }
 default:{
  glow(0,88,110,'#e8c98934');
  for(let i=-34;i<=34;i++){
   const x=i*W*.023,h=2+peak*(10+noise(i)*45)*Math.cos(i/23);
   line(x,106-h*.68,x,106+h*.68,i%3===0?'#eddbb6':'#b7a58d',2);
  }
 }
 }

}
