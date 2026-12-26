/*! Giriş animasyonu Servera'dan uyarlandı (github.com/servera-build/servera, web/src: features/auth/door.ts,
 * components/markPicture.ts, components/markRoad.ts). Copyright 2026 The Servera Authors, Apache-2.0 (door-LICENSE.txt).
 * Değişiklik: Servera işareti yerine WPOS logosu, düz JS, React Router ve Tailwind bağımlılığı yok. */
const logo = './simge.svg';
// Simgenin dört parçası (iki turuncu, iki mavi), 1024'lük kutuda, saat yönünde. Noktalar parçaların içinde durur, aradaki boşluk yoldur.
const WARM=[[[60,217],[218,217],[404.5,631.44],[325.5,807]],[[433,217],[591,217],[777.5,631.44],[698.5,807]]],COOL=[[[421,243.67],[500,419.22],[416.5,604.78],[337.5,429.22]],[[806,217],[964,217],[789.5,604.78],[710.5,429.22]]];
const MID=512,BOX=1024,GAP=8,STEP=950,ARRIVAL=1.8,SWAY=32,PATIENCE=120000;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)};
// Ortadaki mavi ile sağındaki turuncu arasındaki yolun orta çizgisi: aşağıdan (0) yukarı (1)
const roadX=y=>471.9+.45*(y-330),onRoad=(t,v)=>{const y=485-310*clamp(t);return{x:v.x+(roadX(y)-MID)*v.unit,y:v.y+(y-MID)*v.unit}},roadAt=(py,v)=>clamp((485-((py-v.y)/v.unit+MID))/310);
const roadView=(w,h)=>{const wide=smooth(480,900,w),unit=mix(Math.max(5,w/78),Math.max(17.5,w/78),wide);return{x:w/2-(roadX(330)-MID)*unit,y:h/2-(330-MID)*unit,unit}};
const lightAlong=(s,v,h)=>{const top=roadAt(h*.06,v);return s<ARRIVAL?mix(top,0,(1-clamp(s/ARRIVAL))**3):mix(top,roadAt(h*.32,v),(1-Math.cos((s-ARRIVAL)/SWAY*2*Math.PI))/2)};
const f=n=>n.toFixed(5);
const edges=q=>q.map((a,i)=>{const b=q[(i+1)%q.length],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),nx=-dy/l,ny=dx/l;return`dot(p,vec2(${f(nx)},${f(ny)}))-(${f((a[0]-MID)*nx+(a[1]-MID)*ny)})`}).reduce((a,b)=>`min(${a},${b})`);
const VERTEX=`
attribute vec2 at;
uniform vec2 size;
uniform float ratio,lit,rest,opacity,clearing;
uniform mediump float solid;
uniform vec3 view,light;
uniform vec4 clear;
varying float side,point,tone,warm;
void main(){
  vec2 p=(at-view.xy)/view.z;
  float hot=max(${edges(WARM[0])},${edges(WARM[1])}),cold=max(${edges(COOL[0])},${edges(COOL[1])});
  float road=max(hot,cold)*view.z;
  warm=step(cold,hot);
  float far=max(road,0.),soft=light.z/300.;
  vec2 v=(at-light.xy)/light.z;
  float l=exp(-dot(v,v))*lit;
  float dots=rest*(.034*min(1.,.28+l)+.05*min(1.,.35+l)*exp(-far/40.))+l*(.62*exp(-far/(110.*soft))+.12*exp(-far/(420.*soft)));
  vec2 o=max(max(clear.xy-at,at-clear.zw),0.);
  dots=min(dots,.62)*mix(1.,smoothstep(20.,110.,length(o)),clearing);
  float t=mix(dots,1.,solid)*smoothstep(-1.,8.,road);
  side=${GAP}.*sqrt(t)*ratio;
  tone=opacity*(.6+.4*min(1.,t*3.));
  point=ceil(side)+2.;
  gl_Position=t<.0004?vec4(2.,2.,2.,1.):vec4(at/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  gl_PointSize=point;
}`,FRAGMENT=`
precision mediump float;
uniform vec3 ink;
uniform float solid;
varying float side,point,tone,warm;
void main(){
  vec2 c=clamp(side*.5+.5-abs(gl_PointCoord-.5)*point,0.,1.);
  float a=c.x*c.y*tone;
  vec3 k=mix(ink,mix(vec3(.18,.49,1.),vec3(1.,.51,.16),warm),solid);
  gl_FragColor=vec4(k*a,a);
}`;
function createPen(gl,canvas){
  const pr=gl.createProgram();
  for(const[t,s]of[[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]]){const sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);gl.attachShader(pr,sh)}
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr)||'WebGL');
  gl.useProgram(pr);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  const at=gl.getAttribLocation(pr,'at');gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,2,gl.FLOAT,false,0,0);
  const u=n=>gl.getUniformLocation(pr,n),S={};for(const n of['size','ratio','lit','rest','solid','opacity','clearing','view','light','clear','ink'])S[n]=u(n);let count=0;
  return{
    resize(w,h){const r=Math.min(devicePixelRatio||1,2),d=[];canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);canvas.style.width=w+'px';canvas.style.height=h+'px';gl.viewport(0,0,canvas.width,canvas.height);gl.uniform2f(S.size,w,h);gl.uniform1f(S.ratio,r);for(let y=GAP/2;y<h+GAP;y+=GAP)for(let x=GAP/2;x<w+GAP;x+=GAP)d.push(x,y);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(d),gl.STATIC_DRAW);count=d.length/2},
    draw({view:v,light:l,clear:c,ink,...p}){gl.uniform3f(S.ink,ink[0]/255,ink[1]/255,ink[2]/255);gl.uniform3f(S.view,v.x,v.y,v.unit);gl.uniform3f(S.light,l.x,l.y,l.reach);gl.uniform4f(S.clear,c.left,c.top,c.right,c.bottom);for(const n of['lit','rest','solid','opacity','clearing'])gl.uniform1f(S[n],p[n]);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.POINTS,0,count)},
    end:()=>gl.getExtension('WEBGL_lose_context')?.loseContext()};
}
// Yazı rengi oklch de olabilir; tek piksel boyayıp rgb okunur
const rgb=c=>{const x=document.createElement('canvas').getContext('2d',{willReadFrequently:true});x.fillStyle=c;x.fillRect(0,0,1,1);return[...x.getImageData(0,0,1,1).data].slice(0,3)};
const wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>Promise.race([new Promise(requestAnimationFrame),wait(120).then(()=>performance.now())]);
const glide=(t,a,b)=>{const p=1/(1-(a+b)/2);return t<a?p*t*t/(2*a):t<1-b?p*(t-a/2):1-p*(1-t)**2/(2*b)};
// Logonun içinden geri çekilip menüdeki yerine oturma; t 0'dan 1'e
function stepBack(t,from,to,w,h){const back=glide(t,.35,.25),up=glide(Math.max(0,(t-.25)/.75),.45,.55),aside=1-(1-up)**2,unit=from.unit*(to.unit/from.unit)**back,near=(unit-to.unit)/(from.unit-to.unit);
  return{view:{x:mix(w/2,to.x,aside)+(from.x-w/2)*near,y:mix(h/2,to.y,up)+(from.y-h/2)*near,unit},solid:smooth(.06,.4,back),mark:smooth(.28,.42,back),dots:1-smooth(.42,.52,back),clearing:1-smooth(0,.22,t),ground:1-smooth(.38,.85,back)}}

/** Girişin arkasındaki resim: içinden bakılan logo ve yolunda gezen ışık. Hareket istenmiyorsa ya da ekran kartı yoksa durur. */
export class Door{
  constructor(){
    const L=this.layer=document.createElement('div'),c=this.canvas=document.createElement('canvas');
    L.className='door';L.setAttribute('aria-hidden','true');this.ground=document.createElement('i');L.append(this.ground,c);document.body.append(L);
    const o={antialias:false,depth:false,stencil:false,powerPreference:'low-power'};let gl=c.getContext('webgl',{...o,failIfMajorPerformanceCaveat:true});this.fast=!!gl;this.gl=gl||c.getContext('webgl',o);this.pen=this.make();
    this.calm=matchMedia('(prefers-reduced-motion: reduce)');this.began=this.touched=performance.now();this.drawn=0;this.frame=0;this.ends=[];if(!this.pen)return;
    const on=(t,e,fn,op)=>{t.addEventListener(e,fn,op);this.ends.push(()=>t.removeEventListener(e,fn,op))},wake=()=>{this.touched=performance.now();if(!this.frame)this.play()};
    this.sizes=new ResizeObserver(()=>{this.resize();if(!this.moves&&!this.leaving)this.draw()});this.sizes.observe(L);
    const th=new MutationObserver(()=>this.paint());th.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});this.ends.push(()=>this.sizes.disconnect(),()=>th.disconnect());
    for(const e of['pointermove','pointerdown','keydown','focus'])on(window,e,wake,{passive:true,capture:true});on(this.calm,'change',wake);
    on(c,'webglcontextlost',e=>e.preventDefault());on(c,'webglcontextrestored',()=>{this.pen=this.make();this.pen?.resize(this.w,this.h);this.paint()});
    this.resize();this.play();
  }
  get moves(){return!!this.pen&&this.fast&&!this.calm.matches&&this.w>0}
  make(){try{return this.gl?createPen(this.gl,this.canvas):undefined}catch{return undefined}}
  keepAwayFrom(el,column){if(!this.pen)return;this.column=column;if(this.around)this.sizes.unobserve(this.around);this.around=el;if(el)this.sizes.observe(el)}
  resize(){const w=this.layer.clientWidth,h=this.layer.clientHeight;if(!this.pen||(w===this.w&&h===this.h))return;this.w=w;this.h=h;this.view=roadView(w,h);this.pen.resize(w,h);this.paint()}
  paint(){this.ink=rgb(getComputedStyle(this.layer).color);if(!this.leaving)this.draw()}
  play(){if(!this.pen||this.leaving)return;cancelAnimationFrame(this.frame);this.frame=0;this.draw();if(!this.moves)return;
    const loop=now=>{if(now-this.touched>PATIENCE){this.frame=0;return}this.frame=requestAnimationFrame(loop);if(now-this.drawn>30||now-this.began<ARRIVAL*1000)this.draw(now)};this.frame=requestAnimationFrame(loop)}
  draw(now=performance.now()){if(!this.pen||!this.w)return;const s=this.moves?Math.max(0,(now-this.began)/1000):ARRIVAL,to=this.clearance(),k=Math.min(1,(now-this.drawn)/120);
    this.box=this.box&&this.moves?Object.fromEntries(Object.keys(to).map(n=>[n,mix(this.box[n],to[n],k)])):to;this.drawn=now;
    this.last={view:this.view,light:{...onRoad(lightAlong(s,this.view,this.h),this.view),reach:Math.min(460,Math.max(190,this.w*.21,this.view.unit*27))},lit:smooth(0,.9,s),rest:smooth(.2,1.6,s),solid:0,opacity:1,clear:this.box,clearing:1,ink:this.ink};this.pen.draw(this.last)}
  clearance(){if(this.around){if(!this.around.isConnected&&this.box)return this.box;const r=this.around.getBoundingClientRect();return{left:r.left,top:this.column?0:r.top,right:r.right,bottom:this.column?this.h:r.bottom}}const h=Math.min(240,this.w/2-16);return{left:this.w/2-h,top:this.h*.14,right:this.w/2+h,bottom:this.h*.86}}
  /** Logo geri çekilir, `place` görünüyorsa tam onun yerine oturur; altındaki ekran açılır. */
  async leave(place){if(this.leaving)return;const go=this.moves;this.leaving=true;cancelAnimationFrame(this.frame);
    try{if(!go){await this.layer.animate({opacity:[1,0]},{duration:150,fill:'forwards'}).finished;return}
      const r=place?.getBoundingClientRect(),there=r?.width>0,from=this.view,to=there?{x:r.x+r.width/2,y:r.y+r.height/2,unit:r.width/BOX}:{...from,unit:from.unit*.9},m=new Image(BOX,BOX);
      if(there){m.src=logo;m.alt='';m.style.opacity=0;this.layer.append(m);place.style.visibility='hidden'}
      await wait(140);const t0=performance.now();
      try{for(let t=0;t<1;){t=clamp((await frame()-t0)/STEP);const s=stepBack(t,from,to,this.w,this.h);this.ground.style.opacity=s.ground;
        this.pen.draw({...this.last,view:s.view,solid:there?s.solid:0,opacity:there?s.dots:s.ground,clearing:s.clearing});
        if(there){m.style.opacity=s.mark;m.style.transform=`translate(${s.view.x-MID*s.view.unit}px,${s.view.y-MID*s.view.unit}px) scale(${s.view.unit})`}}}
      finally{if(there)place.style.visibility=''}
    }finally{this.end()}}
  end(){cancelAnimationFrame(this.frame);this.ends.forEach(x=>x());this.ends=[];this.pen?.end();this.layer.remove()}
}
