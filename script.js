"use strict";
// 11회차 보완: Vishay 1N4148, 81857 Rev. 1.6, p.2 Fig.2 시각 판독(근사).
// 실제 측정값이 아니며, 표의 보증 규격과도 구분한다.
const REF = Object.freeze([
  {i:0.1,v25:0.49,v75:0.39,old25:0.55,old75:0.50},
  {i:1,v25:0.60,v75:0.51,old25:0.70,old75:0.65},
  {i:10,v25:0.74,v75:0.66,old25:0.82,old75:0.80}
]);
const BASE = Object.freeze({threshold:0.7,is:1e-7,n:1.5,vt:0.026,supply:5,resistor:1000});
const C={ideal:"#3974c8",drop:"#cb790f",exp:"#0e9c83",ref:"#8756c5",warm:"#e55f3e",ink:"#273b4b",muted:"#647886",grid:"#e2eaec"};
const state={...BASE,scale:"log",tab:"models",series:{ideal:true,drop:true,exp:true,ref:true},show25:true,show75:true,showFixed:true,probe:1,temp:10,fit:false};
const $=id=>document.getElementById(id);
const modelNames={ideal:"이상적 모델",drop:"일정 전압강하 모델",exp:"지수형 모델"};
const fixed=(v,d=2)=>Number(v).toFixed(d);
const voltage=v=>fixed(v,3)+" V";
const ampsToMilli=a=>a*1000;
const milliToAmps=m=>m/1000;
function calcVoltage(currentA,is=state.is,n=state.n,vt=state.vt){
  if(currentA<0||is<=0||n<=0||vt<=0) throw new RangeError("양의 모델 매개변수가 필요합니다.");
  return n*vt*Math.log1p(currentA/is);
}
function calcCurrent(v,is=state.is,n=state.n,vt=state.vt){
  return is*Math.expm1(v/(n*vt)); // Shockley 식, 결과 A
}
function calcErrors(settings=state){
  const rows=REF.map(r=>{
    const values={ideal:0,drop:settings.threshold,exp:calcVoltage(milliToAmps(r.i),settings.is,settings.n,settings.vt)};
    return {...r,values,errors:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Math.abs(v-r.v25)*1000]))};
  });
  const means=Object.fromEntries(["ideal","drop","exp"].map(k=>[k,rows.reduce((s,r)=>s+r.errors[k],0)/rows.length]));
  return {rows,means};
}
// 순방향의 가상 회로 작동점. 전류 I의 범위 [0, Vs/R]에서 이분법으로 찾는다.
function solveCircuit(vs,r,settings=state){
  if(!Number.isFinite(vs)||!Number.isFinite(r)||vs<0||r<=0)throw new RangeError("전원은 0 이상, 저항은 0 초과");
  let low=0,high=vs/r;
  for(let i=0;i<70;i++){
    const mid=(low+high)/2;
    if(mid*r+calcVoltage(mid,settings.is,settings.n,settings.vt)>vs)high=mid;else low=mid;
  }
  const current=(low+high)/2;
  return {ideal:{a:vs/r,vd:0},drop:{a:Math.max(0,vs-settings.threshold)/r,vd:Math.min(vs,settings.threshold)},exp:{a:current,vd:calcVoltage(current,settings.is,settings.n,settings.vt)}};
}
function fitAtOne(settings=state){
  const r=REF.find(x=>x.i===1);
  return milliToAmps(r.i)/Math.expm1(r.v25/(settings.n*settings.vt));
}
// Canvas의 해상도와 CSS 크기를 일치시켜 모바일에서도 선명하게 표현한다.
function getCanvas(id){
  const el=$(id), rect=el.getBoundingClientRect();if(rect.width<10||rect.height<10)return null;
  const w=rect.width,h=rect.height,dpr=Math.min(window.devicePixelRatio||1,3);
  el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);
  const ctx=el.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  return {el,ctx,w,h};
}
function text(ctx,s,x,y,opt={}){
  ctx.save();ctx.fillStyle=opt.color||C.muted;ctx.font=(opt.weight||"500")+" "+(opt.size||11)+"px Arial, 'Malgun Gothic', sans-serif";
  ctx.textAlign=opt.align||"left";ctx.textBaseline=opt.baseline||"middle";ctx.fillText(s,x,y);ctx.restore();
}
function line(ctx,x1,y1,x2,y2,color,width=1,dash=[]){
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.restore();
}
function path(ctx,pts,color,width=2,dash=[]){
  if(pts.length<2)return;ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.lineJoin="round";ctx.lineCap="round";
  ctx.beginPath();pts.forEach((p,i)=>i===0?ctx.moveTo(p[0],p[1]):ctx.lineTo(p[0],p[1]));ctx.stroke();ctx.restore();
}
function point(ctx,x,y,color,r=4){
  ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1.7;ctx.strokeStyle="#fff";ctx.stroke();ctx.restore();
}
function makeAxes(canvas,mode="log",opts={}){
  const {ctx,w,h}=canvas;const left=w<380?46:55,right=w-15,top=15,bottom=h-43;
  const xMin=opts.xMin??-.10,xMax=opts.xMax??1;
  const yMin=mode==="log"?.01:0,yMax=mode==="log"?100:20;
  const yTransform=v=>mode==="log"?Math.log10(v):v;
  const x=v=>left+(v-xMin)/(xMax-xMin)*(right-left);
  const y=i=>bottom-(yTransform(i)-yTransform(yMin))/(yTransform(yMax)-yTransform(yMin))*(bottom-top);
  const xTicks=w<380?[0,.2,.4,.6,.8,1]:[0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1];
  if(xMin<0&&w>=380)xTicks.unshift(-.1);
  const yTicks=mode==="log"?[.01,.1,1,10,100]:[0,5,10,15,20];
  ctx.fillStyle="#fbfdfd";ctx.fillRect(left,top,right-left,bottom-top);
  xTicks.filter(v=>v>=xMin&&v<=xMax).forEach(v=>{line(ctx,x(v),top,x(v),bottom,C.grid);text(ctx,v.toFixed(1).replace(/^-0.0$/,"0.0"),x(v),bottom+15,{align:"center",size:10});});
  if(mode==="log"){
    for(let d=-2;d<2;d++)for(let m=2;m<10;m++){const i=m*10**d;line(ctx,left,y(i),right,y(i),"#eff3f4");}
  }
  yTicks.forEach(v=>{line(ctx,left,y(v),right,y(v),C.grid);text(ctx,String(v),left-8,y(v),{align:"right",size:10});});
  line(ctx,left,top,left,bottom,"#9badb4",1.1);line(ctx,left,bottom,right,bottom,"#9badb4",1.1);
  text(ctx,"다이오드 전압 Vᴅ (V)",(left+right)/2,h-10,{align:"center",size:11,weight:"600",color:C.ink});
  ctx.save();ctx.translate(12,(top+bottom)/2);ctx.rotate(-Math.PI/2);text(ctx,"전류 I (mA)",0,0,{align:"center",size:11,weight:"600",color:C.ink});ctx.restore();
  return {ctx,x,y,left,right,top,bottom,yMin,yMax,xMin,xMax,mode,clip:()=>{ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();},unclip:()=>ctx.restore()};
}
let modelPointPositions=[];
function drawIV(axis,kind,value,color){
  const {ctx,x,y,yMin,yMax,mode,xMin}=axis;
  if(kind==="ideal"||kind==="drop"){
    if(mode==="linear")path(ctx,[[x(xMin),y(0)],[x(value),y(0)]],color,2,[6,4]);
    path(ctx,[[x(value),y(yMin)],[x(value),y(yMax)]],color,2.8,kind==="ideal"?[6,4]:[]);
  }else{
    const pts=[];
    for(let j=0;j<=420;j++){
      const p=j/420;
      const current=mode==="log"?10**(Math.log10(yMin)+p*(Math.log10(yMax)-Math.log10(yMin))):yMin+p*(yMax-yMin);
      pts.push([x(calcVoltage(milliToAmps(current))),y(current)]);
    }
    path(ctx,pts,color,3);
  }
}
function drawData(axis,key,color,connect=false){
  const {ctx,x,y}=axis;const pts=REF.map(r=>[x(r[key]),y(r.i)]);
  if(connect)path(ctx,pts,color,2,[5,4]);
  for(let j=0;j<pts.length;j++){point(ctx,pts[j][0],pts[j][1],color,5);}
  return pts;
}
function renderModel(){
  const c=getCanvas("model-chart");if(!c)return;const a=makeAxes(c,state.scale);a.clip();
  modelPointPositions=[];
  if(state.series.ideal)drawIV(a,"ideal",0,C.ideal);
  if(state.series.drop)drawIV(a,"drop",state.threshold,C.drop);
  if(state.series.exp)drawIV(a,"exp",0,C.exp);
  if(state.series.ref)modelPointPositions=drawData(a,"v25",C.ref).map((p,j)=>({x:p[0],y:p[1],r:REF[j]}));
  const i=state.probe;line(a.ctx,a.left,a.y(i),a.right,a.y(i),"#9daeb4",1,[2,4]);
  a.unclip();
  const r=REF.find(r=>r.i===i);
  $("probe-ideal").textContent=voltage(0);
  $("probe-drop").textContent=voltage(state.threshold);
  $("probe-exp").textContent=voltage(calcVoltage(milliToAmps(i)));
  $("probe-ref").textContent=voltage(r.v25);
  $("model-note").textContent=state.scale==="log"?"로그 눈금: 0mA는 표시되지 않습니다. 세로선은 순방향 도통 상태를 나타내며, 전류가 무한하다는 뜻이 아닙니다.":"선형 눈금: 0mA의 수평선은 두 단순 모델의 차단 상태입니다. 지수형의 음의 전류는 표시 범위 밖입니다.";
}
function renderTemperature(){
  const c=getCanvas("temperature-chart");if(c){
    const a=makeAxes(c,"log",{xMin:0,xMax:1});a.clip();
    if(state.showFixed)drawIV(a,"drop",state.threshold,C.drop);
    if(state.show25)drawData(a,"v25",C.ref,true);
    if(state.show75)drawData(a,"v75",C.warm,true);
    line(a.ctx,a.left,a.y(state.temp),a.right,a.y(state.temp),"#8b9fa5",1,[2,4]);a.unclip();
  }
  const r=REF.find(r=>r.i===state.temp);
  $("temp-v25").textContent=fixed(r.v25)+" V";$("temp-v75").textContent=fixed(r.v75)+" V";$("temp-delta").textContent=(r.v75-r.v25<0?"−":"+")+fixed(Math.abs(r.v75-r.v25)*1000,0)+" mV";
}
function renderError(){
  const {rows,means}=calcErrors();
  const min=Math.min(...Object.values(means)),best=Object.keys(means).filter(k=>Math.abs(means[k]-min)<1e-8);
  for(const k of Object.keys(means)){$("mae-"+k).textContent=fixed(means[k],1)+" mV";$("mae-"+k).closest(".metric").classList.toggle("best",best.includes(k));}
  $("best-model").textContent=best.map(k=>modelNames[k]).join(" / ")+"의 오차가 가장 작습니다.";
  $("error-interpretation").textContent="현재 선택한 가정값과 25°C의 3개 참조점에서 평균 "+fixed(min,1)+" mV입니다. 다른 온도·전류 범위에서 항상 같은 순위인 것은 아닙니다.";
  $("error-table").innerHTML=rows.map(r=>"<tr><td>"+r.i+"</td><td>"+fixed(r.v25)+"</td>"+["ideal","drop","exp"].map(k=>'<td class="error-cell">'+fixed(r.values[k],3)+"<small>("+fixed(r.errors[k],1)+")</small></td>").join("")+"</tr>").join("");
  $("fit-status").textContent=state.fit?"1 mA 참조점에 맞춘 Iₛ = "+state.is.toExponential(3)+" A. 이 점은 맞춤에 사용했으므로 독립적인 평가점이 아닙니다.":"현재 Iₛ, n, Vγ 설정을 그대로 사용하고 있습니다.";
  const c=getCanvas("error-chart");if(!c)return;
  const {ctx,w,h}=c,left=52,right=w-12,top=16,bottom=h-45;
  const maxRaw=Math.max(...rows.flatMap(r=>Object.values(r.errors)),100);
  const tick=Math.ceil(maxRaw/4/50)*50,max=tick*4;
  const y=v=>bottom-v/max*(bottom-top);
  for(let i=0;i<=4;i++){const v=i*tick;line(ctx,left,y(v),right,y(v),C.grid);text(ctx,String(v),left-8,y(v),{align:"right",size:10});}
  line(ctx,left,top,left,bottom,"#9badb4");line(ctx,left,bottom,right,bottom,"#9badb4");
  ctx.save();ctx.translate(12,(top+bottom)/2);ctx.rotate(-Math.PI/2);text(ctx,"절대오차 (mV)",0,0,{align:"center"});ctx.restore();
  const groupW=(right-left)/3,bw=Math.min(31,groupW/5),keys=["ideal","drop","exp"];
  rows.forEach((r,i)=>{
    const center=left+groupW*(i+.5);
    keys.forEach((k,j)=>{const v=r.errors[k],x=center+(j-1)*bw*1.26-bw/2;ctx.fillStyle=C[k];ctx.fillRect(x,y(v),bw,bottom-y(v));if(w>490&&v>20)text(ctx,fixed(v,0),x+bw/2,y(v)-7,{align:"center",size:10,color:C.ink});});
    text(ctx,r.i+" mA",center,bottom+17,{align:"center",size:11,weight:"600",color:C.ink});
  });
  text(ctx,"동일 순방향 전류에서 비교",(left+right)/2,h-8,{align:"center",size:10});
}
function drawCircuit(result){
  const c=getCanvas("circuit-diagram");if(!c)return;const {ctx,w,h}=c;
  const xL=Math.max(32,w*.13),xR=w-xL,yT=h*.26,yB=h*.82,yM=(yT+yB)/2,span=xR-xL;
  const resStart=xL+span*.17,resEnd=xL+span*.48,dCenter=xL+span*.72,dSize=Math.min(21,span*.08);
  const wire="#365c6b";
  path(ctx,[[xL,yM-17],[xL,yT],[resStart,yT]],wire,2.7);
  const zig=[[resStart,yT]];for(let i=1;i<=7;i++)zig.push([resStart+(resEnd-resStart)*i/8,yT+(i%2?-10:10)]);zig.push([resEnd,yT]);path(ctx,zig,wire,2.7);
  path(ctx,[[resEnd,yT],[dCenter-dSize,yT]],wire,2.7);
  ctx.fillStyle="#0c9183";ctx.beginPath();ctx.moveTo(dCenter-dSize,yT-dSize);ctx.lineTo(dCenter-dSize,yT+dSize);ctx.lineTo(dCenter+dSize*.3,yT);ctx.closePath();ctx.fill();
  line(ctx,dCenter+dSize*.3,yT-dSize-3,dCenter+dSize*.3,yT+dSize+3,"#0b8074",3.2);
  path(ctx,[[dCenter+dSize*.3,yT],[xR,yT],[xR,yB],[xL,yB],[xL,yM+17]],wire,2.7);
  line(ctx,xL,yM-17,xL,yM-6,wire,2.7);line(ctx,xL-20,yM-6,xL+20,yM-6,wire,3.5);line(ctx,xL-12,yM+8,xL+12,yM+8,wire,3.5);line(ctx,xL,yM+8,xL,yM+17,wire,2.7);
  text(ctx,"+",xL+25,yM-7,{color:"#c84c3f",weight:"800",size:15});text(ctx,"−",xL+19,yM+10,{color:"#386aac",weight:"800",size:15});
  text(ctx,"R = "+state.resistor+" Ω",(resStart+resEnd)/2,yT-29,{align:"center",color:C.ink,weight:"700",size:12});
  text(ctx,"다이오드",dCenter,yT-29,{align:"center",color:C.ink,weight:"700",size:12});
  text(ctx,"A",dCenter-dSize-12,yT+25,{align:"center",size:10});text(ctx,"K",dCenter+dSize+12,yT+25,{align:"center",size:10});
  text(ctx,"Vₛ = "+fixed(state.supply)+" V",Math.min(w-60,xL+53),yM+35,{align:"left",color:C.ink,weight:"700",size:12});
  const mid=(xL+xR)/2;line(ctx,mid-24,yB-13,mid+24,yB-13,C.exp,2);path(ctx,[[mid-16,yB-19],[mid-24,yB-13],[mid-16,yB-7]],C.exp,2);
  text(ctx,"관습적 전류 방향",mid,yB+20,{align:"center",color:C.exp,weight:"700",size:11});
}
function renderCircuit(){
  const result=solveCircuit(state.supply,state.resistor);
  for(const k of ["ideal","drop","exp"]){
    $("circuit-"+k).textContent=fixed(ampsToMilli(result[k].a),3)+" mA";
    $("circuit-v"+k).textContent="다이오드 전압 "+fixed(result[k].vd,3)+" V";
  }
  $("circuit-state").textContent=state.supply<=state.threshold?"일정 전압강하 모델: 차단":"일정 전압강하 모델: 도통";
  $("circuit-explanation").textContent=state.supply<=state.threshold?"전원 전압이 기준 전압 이하이므로 이 모델의 전류는 0mA입니다. 실제 소자는 작은 전류가 흐를 수 있습니다.":"전원 전압에서 기준 전압을 뺀 나머지가 저항에 걸립니다. 저항을 높이면 전류가 감소합니다.";
  drawCircuit(result);
}
function drawHero(){
  const c=getCanvas("hero-chart");if(!c)return;
  const {ctx,w,h}=c,left=18,right=w-17,top=12,bottom=h-12;
  const x=v=>left+v*(right-left);const y=v=>bottom-v*(bottom-top);
  for(let i=0;i<=8;i++)line(ctx,x(i/8),top,x(i/8),bottom,"#b7e5e21a");
  for(let i=0;i<=5;i++)line(ctx,left,y(i/5),right,y(i/5),"#b7e5e21a");
  line(ctx,left,top,left,bottom,"#d5f2ed75");line(ctx,left,bottom,right,bottom,"#d5f2ed75");
  path(ctx,[[x(.08),y(0)],[x(.08),y(.96)]],"#88b7ff",2,[5,4]);
  path(ctx,[[x(.7),y(0)],[x(.7),y(.96)]],"#e9bd72",2);
  const p=[];for(let j=0;j<=150;j++){const a=j/150,v=.05+a*.86,I=(Math.exp(a*6)-1)/(Math.exp(6)-1);p.push([x(v),y(I)]);}path(ctx,p,"#91e4ca",3);
  // Hero는 실제 축 값을 생략한 개념도, 데이터 비교는 본 그래프에서 제공.
  const pts=[[.49,.2],[.60,.43],[.74,.77]];pts.forEach(p=>point(ctx,x(p[0]),y(p[1]),"#d4b6fb",4.5));
  if(h>120){text(ctx,"개념도",right-2,top+5,{align:"right",color:"#b8d9d8",size:10});text(ctx,"I",left+7,top+8,{color:"#e0f6f2",size:12,weight:"700"});text(ctx,"V",right-7,bottom-10,{color:"#e0f6f2",size:12,weight:"700"});}
}
function syncControls(){
  $("threshold").value=state.threshold;$("circuit-threshold").value=state.threshold;
  $("is-slider").value=Math.max(-15,Math.min(-5,Math.log10(state.is)));
  $("n-slider").value=state.n;$("supply").value=state.supply;$("resistor").value=state.resistor;
  $("threshold-out").textContent=fixed(state.threshold)+" V";$("circuit-threshold-out").textContent=fixed(state.threshold)+" V";
  $("is-out").textContent=state.is.toExponential(2)+" A";$("n-out").textContent=fixed(state.n);
  $("supply-out").textContent=fixed(state.supply)+" V";$("resistor-out").textContent=state.resistor.toLocaleString("en-US")+" Ω";
  const current=calcCurrent(.7);
  $("model-07").textContent="I(0.7 V) = "+(current>=1?fixed(current,3)+" A":fixed(ampsToMilli(current),3)+" mA");
}
function renderActive(){syncControls();drawHero();switch(state.tab){case "models":renderModel();break;case "temperature":renderTemperature();break;case "errors":renderError();break;case "circuit":renderCircuit();break;}}
function update(){
  syncControls();
  // 숨겨진 화면의 표/출력은 업데이트되며 Canvas는 표시된 화면에서 그린다.
  renderModel();renderTemperature();renderError();renderCircuit();
}
function setTab(name,scroll=true,writeHash=true){
  if(!["models","temperature","errors","circuit","theory"].includes(name))name="models";
  state.tab=name;
  document.querySelectorAll(".panel").forEach(el=>{el.hidden=el.id!==name;});
  document.querySelectorAll("[data-tab]").forEach(el=>{const active=el.dataset.tab===name;el.setAttribute("aria-selected",String(active));el.tabIndex=active?0:-1;});
  if(writeHash&&location.hash!=="#"+name){ try{history.replaceState(null,"","#"+name);}catch(_){} }
  update();
  if(scroll){const hero=document.querySelector(".hero");const y=hero.getBoundingClientRect().bottom+window.scrollY+12;window.scrollTo({top:Math.max(0,y),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
}
function resetModels(){state.threshold=BASE.threshold;state.is=BASE.is;state.n=BASE.n;state.fit=false;update();}
function initTables(){
  $("temperature-table").innerHTML=REF.map(r=>"<tr><td>"+r.i+" mA</td><td>"+fixed(r.v25)+" V</td><td>"+fixed(r.v75)+" V</td><td>−"+fixed((r.v25-r.v75)*1000,0)+" mV</td></tr>").join("");
  $("revision-table").innerHTML=REF.map(r=>"<tr><td>"+r.i+" mA</td><td>"+fixed(r.old25)+" V</td><td>"+fixed(r.v25)+" V</td><td>"+fixed(r.old75)+" V</td><td>"+fixed(r.v75)+" V</td></tr>").join("");
}
function setupQuiz(){
  const questions=[
    {q:"1. 일정 전압강하 모델의 0.7V는 무엇을 의미할까?",options:["실제 다이오드의 정확한 켜짐 경계","도통 중 전압강하를 일정하게 가정한 근사값"],correct:1,ex:"실제 전류는 연속적으로 변하며 0.7V는 단순 모델의 근사값입니다."},
    {q:"2. 지수형 모델이 항상 더 정확할까?",options:["항상 그렇다","가정값과 비교 조건에 따라 달라진다"],correct:1,ex:"매개변수에 따라 지수형 모델의 오차는 단순 모델보다 커질 수 있습니다."},
    {q:"3. 데이터시트 그래프에서 눈으로 읽은 수치는?",options:["직접 측정한 정밀 원시 데이터","제조사 대표 그래프의 근사 판독값"],correct:1,ex:"그래프의 선 두께와 눈금에 따른 판독 오차가 있으므로 실제 측정값과 구분해야 합니다."}
  ];
  questions.forEach((q,index)=>{
    const item=document.createElement("section");item.className="quiz-item";
    const heading=document.createElement("h4");heading.textContent=q.q;item.appendChild(heading);
    const choices=document.createElement("div");choices.className="quiz-choices";
    const fb=document.createElement("p");fb.className="quiz-feedback";fb.setAttribute("aria-live","polite");fb.textContent="";
    q.options.forEach((option,j)=>{const b=document.createElement("button");b.type="button";b.textContent=option;b.setAttribute("aria-pressed","false");b.addEventListener("click",()=>{choices.querySelectorAll("button").forEach(x=>{x.classList.remove("correct","incorrect");x.setAttribute("aria-pressed","false");});b.classList.add(j===q.correct?"correct":"incorrect");b.setAttribute("aria-pressed","true");fb.textContent=(j===q.correct?"정답입니다. ":"다시 생각해 보세요. ")+q.ex;});choices.appendChild(b);});
    item.append(choices,fb);$("quiz-list").appendChild(item);
  });
}
function downloadData(){
  const lines=["current_mA,V25_V,V75_V,delta_V_75_minus_25",...REF.map(r=>[r.i,fixed(r.v25),fixed(r.v75),fixed(r.v75-r.v25)].join(","))];
  const blob=new Blob(["\ufeff"+lines.join("\n")],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download="1N4148_reference_approx.csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function bind(){
  document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
  document.querySelectorAll("[data-jump]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.jump)));
  document.querySelector(".brand").addEventListener("click",e=>{e.preventDefault();setTab("models",false);window.scrollTo({top:0,behavior:"smooth"});});
  const tabs=[...document.querySelectorAll("[data-tab]")];document.querySelector(".tabs").addEventListener("keydown",e=>{
    if(!["ArrowRight","ArrowLeft","Home","End"].includes(e.key))return;e.preventDefault();let i=tabs.indexOf(document.activeElement);
    i=e.key==="Home"?0:e.key==="End"?tabs.length-1:(i+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;tabs[i].focus();setTab(tabs[i].dataset.tab,false);
  });
  document.querySelectorAll("[data-scale]").forEach(b=>b.addEventListener("click",()=>{state.scale=b.dataset.scale;document.querySelectorAll("[data-scale]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));renderModel();}));
  document.querySelectorAll("[data-series]").forEach(el=>el.addEventListener("change",()=>{state.series[el.dataset.series]=el.checked;renderModel();}));
  const slider=(id,key,convert=Number)=>$(id).addEventListener("input",e=>{state[key]=convert(e.target.value);if(key==="is"||key==="n")state.fit=false;update();});
  slider("threshold","threshold");slider("circuit-threshold","threshold");slider("is-slider","is",v=>10**Number(v));slider("n-slider","n");slider("supply","supply");slider("resistor","resistor");
  $("probe-current").addEventListener("change",e=>{state.probe=Number(e.target.value);renderModel();});
  $("temp-current").addEventListener("change",e=>{state.temp=Number(e.target.value);renderTemperature();});
  [["show-25","show25"],["show-75","show75"],["show-fixed","showFixed"]].forEach(([id,key])=>$(id).addEventListener("change",e=>{state[key]=e.target.checked;renderTemperature();}));
  $("reset-model").addEventListener("click",resetModels);$("baseline-model").addEventListener("click",resetModels);
  $("fit-model").addEventListener("click",()=>{state.is=fitAtOne();state.fit=true;update();});
  $("reset-circuit").addEventListener("click",()=>{state.supply=BASE.supply;state.resistor=BASE.resistor;state.threshold=BASE.threshold;update();});
  document.querySelectorAll("[data-circuit-preset]").forEach(el=>el.addEventListener("click",()=>{state.supply=Number(el.dataset.circuitPreset);state.resistor=1000;state.threshold=.7;update();}));
  $("download-data").addEventListener("click",downloadData);
  const chart=$("model-chart"),tip=$("model-tooltip");
  chart.addEventListener("pointermove",e=>{const rect=chart.getBoundingClientRect();const x=e.clientX-rect.left,y=e.clientY-rect.top;
    const p=modelPointPositions.find(p=>Math.hypot(p.x-x,p.y-y)<14);if(p){tip.textContent="25°C · "+p.r.i+" mA · ≈ "+fixed(p.r.v25)+" V";tip.hidden=false;tip.style.left=Math.min(x+9,Math.max(0,rect.width-198))+"px";tip.style.top=Math.max(2,y-35)+"px";}else tip.hidden=true;});
  chart.addEventListener("pointerleave",()=>{tip.hidden=true;});
  window.addEventListener("hashchange",()=>setTab(location.hash.slice(1),false,false));
  let timer;window.addEventListener("resize",()=>{clearTimeout(timer);timer=setTimeout(renderActive,70);});
}
initTables();setupQuiz();bind();setTab(location.hash.slice(1)||"models",false,false);drawHero();
// 테스트용 순수 함수. 외부 네트워크 요청이나 라이브러리 의존성 없음.
window.DiodeLab=Object.freeze({REF,BASE,calcVoltage,calcCurrent,calcErrors,solveCircuit,fitAtOne});
