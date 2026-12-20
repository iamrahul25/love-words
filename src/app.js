(async()=>{'use strict';
const SOURCE='<!DOCTYPE html>\n'+document.documentElement.outerHTML;   // pristine copy, used by "Save gift page"
const $=s=>document.querySelector(s), J=id=>JSON.parse($(id).textContent);
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t, smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const LANGS=J('#langs'), PHOTOS=J('#photos'), gift=Object.assign({to:'',from:'',msg:'',n:10000},J('#giftData'));
const LANGCOUNT=new Set(LANGS.map(l=>l[0])).size, CALM=matchMedia('(prefers-reduced-motion:reduce)').matches, B=document.body, cv=$('#c');
const PW=.8, PH=1;                       // portrait size in world units, centred on 0,0, y up

const gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
if(!gl){$('#nogl').hidden=false;return}
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();location.reload()});

/* ---------- small GL helpers ---------- */
function prog(v,f){const p=gl.createProgram();
  for(const [t,s] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;precision highp sampler2D;\n'+s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i).name;u[a.replace('[0]','')]=gl.getUniformLocation(p,a)}
  return{p,u}}
function tex(w,h,ifmt,fmt,data,min=gl.LINEAR){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texImage2D(gl.TEXTURE_2D,0,ifmt,w,h,0,fmt,gl.UNSIGNED_BYTE,data);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,min===gl.NEAREST?gl.NEAREST:gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
function target(w,h,ifmt=gl.RGBA8,fmt=gl.RGBA,min){const t=tex(w,h,ifmt,fmt,null,min),f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f,w,h}}
const freeT=o=>{if(o){gl.deleteTexture(o.t);gl.deleteFramebuffer(o.f)}};
const bind=(unit,t)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t)};
gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
const emptyVAO=gl.createVertexArray();
const FSQ='void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}';
const full=o=>{gl.bindFramebuffer(gl.FRAMEBUFFER,o?o.f:null);gl.viewport(0,0,o?o.w:cv.width,o?o.h:cv.height);gl.bindVertexArray(emptyVAO);gl.drawArrays(gl.TRIANGLES,0,3)};

/* ---------- glyph atlas: every phrase as a distance field, so letters stay sharp when you zoom ---------- */
const CELL=128, EM=70, PAD=14;
const SIZE={urdu:.60,tibt:.82,khmr:.80,mymr:.86,thaa:.95,arab:1.08,mtei:.95,cans:.92,cher:.92,ethi:.95,hans:1.02,hant:1.02,jpan:1.02,kore:1.0};
const RANGE=10;                          // reach of the distance field in atlas pixels, measured at 2x and averaged down
const pDistH=prog(FSQ,`uniform sampler2D s;out vec4 o;
vec2 pk(float v){v=clamp(v/22.,0.,1.)*255.;return vec2(floor(v)/255.,fract(v));}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int W=textureSize(s,0).x;float a=1e3,b=1e3;
for(int i=-20;i<=20;i++){int x=p.x+i;float c=x<0||x>=W?0.:texelFetch(s,ivec2(x,p.y),0).r;float d=float(i*i);
 if(c>.02){float e=max(0.,.5-c);a=min(a,d+e*e);} if(c<.98){float e=max(0.,c-.5);b=min(b,d+e*e);}}
o=vec4(pk(sqrt(a)),pk(sqrt(b)));}`);
const pDistV=prog(FSQ,`uniform sampler2D s,h;out vec4 o;float un(vec2 v){return(floor(v.x*255.+.5)+v.y)/255.*22.;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int H=textureSize(h,0).y;float a=1e3,b=1e3;
for(int i=-20;i<=20;i++){int y=p.y+i;if(y<0||y>=H)continue;vec4 t=texelFetch(h,ivec2(p.x,y),0);float d=float(i*i),e=un(t.xy),f=un(t.zw);a=min(a,e*e+d);b=min(b,f*f+d);}
float v=clamp(.5+(sqrt(b)-sqrt(a))/40.,0.,1.)*255.;o=vec4(floor(v)/255.,fract(v),texelFetch(s,p,0).r,1);}`);
const pDown=prog(FSQ,`uniform sampler2D s;uniform ivec2 org;out vec4 o;void main(){ivec2 p=(ivec2(gl_FragCoord.xy)-org)*2;vec2 t=vec2(0);
for(int i=0;i<4;i++){vec4 c=texelFetch(s,p+ivec2(i&1,i>>1),0);t+=vec2((floor(c.r*255.+.5)+c.g)/255.,c.b);}o=vec4(t*.25,0,1);}`);
let atlas=null, phrases=[];
const famOf=s=>s==='own'?`Display,'W-latn','W-deva','Nirmala UI','Noto Serif Devanagari',Georgia,serif`:`'W-${s}','W-latn',serif`;
function buildAtlas(){
  const list=LANGS.map(([lang,text,say,s])=>({lang,text,say,s}));
  const own=gift.to.trim();if(own)list.push({lang:gift.from.trim()?'From '+gift.from.trim():'Written for you',text:own,say:'',s:'own'});
  const AW=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE)), m=document.createElement('canvas').getContext('2d');
  let x=0,y=0;
  for(const p of list){p.px=EM*(SIZE[p.s]||1);p.font=`${p.s==='own'?'italic 600':'700'} ${p.px}px ${famOf(p.s)}`;m.font=p.font;let b=m.measureText(p.text);
    const ih=b.actualBoundingBoxAscent+b.actualBoundingBoxDescent,room=CELL-2*PAD+10;
    if(ih>room){p.px*=room/ih;p.font=p.font.replace(/[\d.]+px/,p.px+'px');m.font=p.font;b=m.measureText(p.text)}
    p.l=b.actualBoundingBoxLeft;p.iw=p.l+b.actualBoundingBoxRight;
    const as=b.actualBoundingBoxAscent,ds=b.actualBoundingBoxDescent;
    p.base=clamp(p.s==='latn'||p.s==='own'?84:CELL/2+(as-ds)/2,as+PAD-8,CELL-ds-PAD+8);
    p.cw=Math.ceil(p.iw)+2*PAD;if(x+p.cw>AW){x=0;y+=CELL}p.x=x;p.y=y;x+=p.cw+2}
  const AH=y+CELL, TW=Math.min(2048,AW), TH=CELL*5, c=document.createElement('canvas');c.width=TW*2;c.height=TH*2;const g=c.getContext('2d',{willReadFrequently:true});
  const o=target(AW,AH,gl.RG8,gl.RG),src=gl.createTexture(),h=target(TW*2,TH*2,gl.RGBA8,gl.RGBA,gl.NEAREST),v=target(TW*2,TH*2,gl.RGBA8,gl.RGBA,gl.NEAREST);gl.disable(gl.BLEND);
  for(let ty=0;ty<AH;ty+=TH)for(let tx=0;tx<AW;tx+=TW){
    g.setTransform(1,0,0,1,0,0);g.fillStyle='#000';g.fillRect(0,0,TW*2,TH*2);g.setTransform(2,0,0,2,-tx*2,-ty*2);g.fillStyle='#fff';
    for(const p of list){if(p.y+CELL<=ty||p.y>=ty+TH||p.x+p.cw<tx||p.x>tx+TW)continue;g.font=p.font;g.fillText(p.text,p.x+PAD+p.l,p.y+p.base)}
    bind(0,src);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,gl.RED,gl.UNSIGNED_BYTE,c);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
    gl.useProgram(pDistH.p);gl.uniform1i(pDistH.u.s,0);full(h);
    gl.useProgram(pDistV.p);bind(1,h.t);gl.uniform1i(pDistV.u.s,0);gl.uniform1i(pDistV.u.h,1);full(v);bind(1,null);
    gl.useProgram(pDown.p);bind(0,v.t);gl.uniform1i(pDown.u.s,0);gl.uniform2i(pDown.u.org,tx,ty);
    gl.enable(gl.SCISSOR_TEST);gl.scissor(tx,ty,Math.min(TW,AW-tx),Math.min(TH,AH-ty));full(o);gl.disable(gl.SCISSOR_TEST)}
  bind(0,o.t);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  freeT(h);freeT(v);gl.deleteTexture(src);c.width=c.height=0;
  freeT(atlas);atlas={...o,AW,AH};phrases=list;
}

/* ---------- layout: exactly N phrases, line by line, like a handwritten page ---------- */
const FL=14, DUST=110; let words=null; const vao=gl.createVertexArray(), vbo=gl.createBuffer();
const FOCUS={x:0,y:.045};
function layout(N){
  const R=rng(N+7), P=phrases, nL=LANGS.length, own=P.length>nL?nL:-1, seq=new Uint16Array(N), LH=.86, SP=15;
  let bag=[];
  for(let i=0;i<N;i++){if(own>=0&&R()<.03){seq[i]=own;continue}
    if(!bag.length){bag=[...Array(nL).keys()];for(let j=nL-1;j>0;j--){const k=R()*(j+1)|0;[bag[j],bag[k]]=[bag[k],bag[j]]}}seq[i]=bag.pop()}
  const adv=i=>(P[i].iw+SP)/EM; let S=0;for(let i=0;i<N;i++)S+=adv(seq[i]);
  const rows=Math.round(Math.sqrt(S*PH/(LH*PW))), h=PH/rows, em=h/LH, data=new Float32Array((N+DUST)*FL);   // h = line pitch, em = type size
  const fr=clamp(Math.round((.5-.045)*rows-.5),0,rows-1), rowStart=new Uint32Array(rows+1), X=new Float32Array(N), HW=new Float32Array(N);
  // line breaks fall at equal shares of the total length; one line near the middle gets "I love you" at its centre
  let i=0,acc=0,focus=0;
  for(let r=0;r<rows;r++){rowStart[r]=i;const lim=S*(r+1)/rows;let j=i,w=0;
    while(j<N&&(r===rows-1||acc+adv(seq[j])/2<lim)){acc+=adv(seq[j]);w+=adv(seq[j]);j++}
    if(r===fr){let x=0,bi=i,bd=9;for(let k=i;k<j;k++){const c=x+adv(seq[k])/2;if(Math.abs(c/w-.5)<bd){bd=Math.abs(c/w-.5);bi=k}x+=adv(seq[k])}w+=adv(0)-adv(seq[bi]);seq[bi]=0;focus=bi}
    const k0=PW/(w*em);let x=-PW/2;
    for(let k=i;k<j;k++){const a=adv(seq[k])*em*k0;X[k]=x+a/2;HW[k]=a/2;x+=a}i=j}
  rowStart[rows]=N;
  const y0=r=>.5-(r+.5)*h;
  const put=(o,x,y,id,scale,kind)=>{const p=P[id],s=em*scale/EM;data.set([x,y,p.cw/2*s,CELL/2*s,p.x/atlas.AW,p.y/atlas.AH,(p.x+p.cw)/atlas.AW,(p.y+CELL)/atlas.AH,R(),R(),kind,id===0?1:0,p.cw,0],o*FL)};
  for(let r=0;r<rows;r++)for(let k=rowStart[r];k<rowStart[r+1];k++)put(k,X[k],y0(r),seq[k],1,seq[k]===own?1:0);
  for(let d=0;d<DUST;d++){const side=R()<.5?-1:1;put(N+d,side*(.40+R()*.95),d/DUST*1.5-.75,(R()*nL)|0,2+R()*R()*8,2)}       // a few loose words drifting around the portrait
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  [[4,0],[4,4],[4,8],[2,12]].forEach(([n,off],l)=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,FL*4,off*4);gl.vertexAttribDivisor(l,1)});
  words={N,total:N+DUST,rows,h,em,rowStart,X,HW,seq};FOCUS.x=X[focus];FOCUS.y=y0(fr);
}
function wordAt(x,y){const w=words,r=Math.floor((.5-y)/w.h);if(r<0||r>=w.rows||Math.abs(x)>PW/2)return-1;
  let a=w.rowStart[r],b=w.rowStart[r+1]-1;while(a<b){const m=a+b>>1;if(w.X[m]+w.HW[m]<x)a=m+1;else b=m}return a}

/* ---------- photos ---------- */
const load=src=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=src});
const GX=64,GY=80;
async function preparePhoto(p){const[a,d]=await Promise.all([load(p.src),load(p.depth)]);
  const up=(im,mip)=>{bind(0,null);const t=tex(1,1,gl.RGBA8,gl.RGBA,null,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,im);if(mip)gl.generateMipmap(gl.TEXTURE_2D);return t};
  p.tex=up(a,1);p.dep=up(d);
  const c=document.createElement('canvas');c.width=GX;c.height=GY;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(a,0,0,GX,GY);const q=g.getImageData(0,0,GX,GY).data;
  p.lum=new Float32Array(GX*GY);p.sum=0;for(let i=0;i<GX*GY;i++){const l=(q[i*4]*.3+q[i*4+1]*.59+q[i*4+2]*.11)/255;p.lum[i]=l>.12?1:0;p.sum+=p.lum[i]}
  c.width=96;c.height=120;g.drawImage(a,0,0,96,120);p.thumb=c.toDataURL('image/jpeg',.8)}

/* ---------- shaders ---------- */
const pWord=prog(`layout(location=0)in vec4 aPH;layout(location=1)in vec4 aUv;layout(location=2)in vec4 aS;layout(location=3)in vec2 aC;
uniform vec2 uCam,uScale,uOff,uFocus,uTilt;uniform vec4 uLens,uRip[3];uniform float uHero,uRW,uTime,uGather,uShuf,uH,uLive;uniform sampler2D uDep;
out vec2 vUv,vRest,vQ;out float vMix,vGlow,vA,vCw;flat out vec4 vS;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec2 P=aPH.xy,hs=aPH.zw;float size=1.,kind=aS.z;vS=aS;vCw=aC.x;vGlow=0.;vMix=0.;
if(kind>1.5){ // loose words
 float z=.35+.65*aS.x;P.x+=sin(uTime*.05*z+aS.y*6.3)*.06;P.y=mod(P.y+uTime*.006+.75,1.5)-.75;P+=uTilt*z*1.6;vA=uLive*smoothstep(.75,.45,abs(P.y));vRest=vec2(9.);
}else{
 float dd=length(P-uFocus),delay=clamp(dd/.64,0.,1.)*.72+aS.x*.28*smoothstep(0.,.08,dd);
 float tt=max(clamp((uGather*1.32-delay)/.32,0.,1.),1.-smoothstep(.010,.026,length((P-uFocus)*vec2(.8,1.5))));float e=1.-pow(1.-tt,3.);
 if(tt<1.){vec2 d=normalize(P-uFocus+(aS.xy-.5)*.12+1e-5);float a=(1.-e)*(aS.y-.3)*1.9;d=mat2(cos(a),sin(a),-sin(a),cos(a))*d;P+=d*(1.-e)*(.12+.45*aS.x);size=mix(3.2,1.,e);vGlow+=(1.-e)*.8;}
 vA=tt;
 float lp=clamp(uShuf*1.7-(aPH.x/.8+.5)*.5-aS.x*.2,0.,1.),am=sin(3.14159*lp);vMix=smoothstep(.3,.7,lp);
 P+=(aS.xy-.5)*am*vec2(.05,.09);size*=1.+am*.45;vGlow+=am*.12;vA*=1.-am*.62;
 P+=uH*.07*vec2(sin(uTime*.8+aS.x*6.28),cos(uTime*.66+aS.y*6.28));
 for(int i=0;i<3;i++){if(uRip[i].w<=0.)continue;vec2 d=aPH.xy-uRip[i].xy;float l=length(d),w=exp(-pow((l-uRip[i].z)/uRW,2.))*uRip[i].w;P+=d/max(l,1e-4)*w*uRW*.35;size*=1.+w*.8;vGlow+=w*1.1;}
 vec2 mv=vec2(0);float ls=1.;vec2 d=P-uLens.xy;float r=length(d)/uLens.z;
 if(r<1.&&uLens.w>0.){float k=uLens.w,q1=1.-r,tang=1.+k*q1*q1,rad=1.+k*q1*(1.-3.*r);mv=d*(tang-1.);P+=mv;ls=mix(rad,tang,.42);size*=ls;P.y+=sin(uTime*2.1+aS.x*6.28)*uH*.3*(1.-r);}
 vec2 uv=vec2(aPH.x/.8+.5,.5-aPH.y);P+=uTilt*(texture(uDep,uv).r-.35);
 vRest=aPH.xy+mv+q*hs*ls;vA*=1.-uHero*.68*step(1e-5,dd);}
vQ=q;vUv=vec2(mix(aUv.x,aUv.z,q.x*.5+.5),mix(aUv.w,aUv.y,q.y*.5+.5));
vec2 W=P+q*hs*size;gl_Position=vec4((W-uCam)*uScale+uOff,0,1);if(vA<=.001)gl_Position=vec4(2,2,2,1);}`,
`in vec2 vUv,vRest,vQ;in float vMix,vGlow,vA,vCw;flat in vec4 vS;uniform sampler2D uAtlas,uA,uB,uPaint;uniform vec4 uSpot,uHole;uniform float uNeon,uAll,uAlpha,uTime,uBright;uniform vec2 uAtlasSize;out vec4 o;
const vec3 GOLD=vec3(1.,.83,.49),ROSE=vec3(1.,.45,.67),LILAC=vec3(.77,.66,1.);
void main(){vec2 uv=vec2(vRest.x/.8+.5,.5-vRest.y);vec4 s=texture(uAtlas,vUv);
 vec2 fw=fwidth(vUv)*uAtlasSize;float ppa=1./max(1e-5,.5*(fw.x+fw.y));
 float ph=fract(vS.x*3.+vS.y);vec3 neon=ph<.36?mix(GOLD,ROSE,smoothstep(.2,1.,vQ.x*.5+.6)):ph<.7?mix(ROSE,LILAC,vQ.x*.5+.5):mix(LILAC,GOLD,smoothstep(.2,1.,vQ.x*.5+.5));
 if(vS.w>.5)neon=mix(GOLD,ROSE,smoothstep(.22,.30,vQ.x));
 vec3 col;float L,rev=0.,near=0.;
 if(vS.z>1.5){L=.5;col=neon*mix(.07,.22,vS.y*vS.x);}
 else{vec3 ph3=mix(texture(uA,uv).rgb,texture(uB,uv).rgb,vMix);L=dot(ph3,vec3(.299,.587,.114));
  rev=max(texture(uPaint,uv).r,uAll);float r=length(vRest-uSpot.xy)/uSpot.z;near=exp(-r*r*2.6)*uSpot.w;rev=clamp(max(rev,near*1.25),0.,1.);
  float T=pow(L,.96)*1.03;vec2 ed=smoothstep(vec2(0.),vec2(.16,.10),min(uv,1.-uv));float fl=mix(ed.x*ed.y,1.,uNeon);vec3 bw=vec3(1.,.975,.945)*(T+.028*fl);vec3 c=ph3*1.04+vec3(.030,.014,.022)*fl;c=mix(vec3(dot(c,vec3(.333))),c,1.22);
  col=mix(bw,max(c,0.),rev);col*=1.+near*.16;
  float tw=step(.985,vS.y)*pow(max(0.,sin(uTime*(.6+vS.x)+vS.x*40.)),12.);col+=tw*(T+.1)*neon*.9;
  if(vS.z>.5)col=mix(col,ROSE*(T*1.15+.10),.75);
  col=mix(col,neon*(.50+.62*L),uNeon*(1.-.35*near));col+=neon*vGlow*(.12+.5*L);}
 float sd=(s.r-.5)*20.+(L-.42)*2.4;float sharp=clamp(sd*ppa+.5,0.,1.),soft=clamp(s.g*mix(1.6,2.6,L),0.,1.);
 float a=mix(soft,sharp,smoothstep(.3,.75,ppa));
 float halo=exp(min(sd,0.)*.30)*smoothstep(-9.4,-6.,sd)*(1.-sharp);a+=halo*(.10+.34*uNeon+.30*near+.3*min(vGlow,1.))*smoothstep(.3,.9,ppa);
 float hole=1.-uHole.w*exp(-dot(vRest-uHole.xy,vRest-uHole.xy)/(uHole.z*uHole.z));
 col=min(col*a,1.)*vA*uAlpha*hole*uBright;o=vec4(col,1.);}`);
const pBright=prog(FSQ,`uniform sampler2D s;uniform vec2 t;out vec4 o;void main(){vec2 u=gl_FragCoord.xy*t;vec3 c=vec3(0);for(int i=0;i<4;i++)c+=texture(s,u+(vec2(i&1,i>>1)-.5)*t*.5).rgb;c*=.25;o=vec4(c*smoothstep(.05,.75,max(c.r,max(c.g,c.b))),1);}`);
const pBlur=prog(FSQ,`uniform sampler2D s;uniform vec2 t,d;out vec4 o;void main(){vec2 u=gl_FragCoord.xy*t;vec3 c=texture(s,u).rgb*.19648;
c+=(texture(s,u+d*1.41176).rgb+texture(s,u-d*1.41176).rgb)*.29691;c+=(texture(s,u+d*3.29412).rgb+texture(s,u-d*3.29412).rgb)*.09447;c+=(texture(s,u+d*5.17647).rgb+texture(s,u-d*5.17647).rgb)*.01038;o=vec4(c,1);}`);
const pPost=prog(FSQ,`uniform sampler2D s,b,b2;uniform vec2 t;uniform vec3 v;uniform vec2 ctr;uniform float time,fade;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 u=gl_FragCoord.xy*t,d=(u-ctr)*v.z+v.xy;vec3 c;
 if(dot(d,d)<2e-7)c=texture(s,u).rgb;else{c=vec3(0);float j=h(gl_FragCoord.xy+time);for(int i=0;i<10;i++)c+=texture(s,u+d*((float(i)+j)/10.-.5)).rgb;c*=.1;}
 vec3 g=texture(b,u).rgb*.42+texture(b2,u).rgb*.62;c=1.-(1.-min(c,1.))*(1.-min(g,1.));
 vec2 q=u-.5;c*=1.-dot(q,q)*.75;vec3 base=mix(vec3(.026,.010,.016),vec3(.010,.005,.008),length(q)*1.6);c=c+base*(1.-c);
 c*=fade;c+=(h(gl_FragCoord.xy+fract(time)*61.)-.5)*.022;o=vec4(c,1);}`);

/* ---------- state ---------- */
let vw=0,vh=0,res=1,rt={};
let mode='cover', levels=[{p:0}], li=0, cam={x:0,y:0}, lz=0, tlz=0, piv={x:0,y:0}, vel={x:0,y:0};
let time=0, gather=1, gatherTo=1, shuf=null, all=0, allUntil=0, done=false, bright=1, hero=0;
let spot={x:0,y:0,w:0,tx:0,ty:0,tw:0}, tilt={x:0,y:0}, ripples=[], lastInput=-99, pointer=null, blur=[0,0,0];
const paint=new Float32Array(GX*GY), paint8=new Uint8Array(GX*GY), paintT=tex(GX,GY,gl.R8,gl.RED,paint8), blackT=tex(1,1,gl.R8,gl.RED,new Uint8Array([0]));
const photo=()=>PHOTOS[levels[li].p];
const fit=()=>Math.min(vh*1.02,vw/PW*1.16), shiftY=()=>vw<=640?vh*.055:vh*.02;          // px per world unit at zoom 1
const deepZ=()=>Math.min(vw*.62/4.7,vh*.145)/(words.h*fit());                             // zoom at which one phrase fills the view
const centre=()=>{const k=1-smooth(1,2.2,Math.exp(lz));return{x:vw/2,y:vh/2-(mode==='cover'?vh*.11:shiftY()*k)}};
const toWorld=(px,py)=>{const s=fit()*Math.exp(lz),c=centre();return{x:cam.x+(px-c.x)/s,y:cam.y-(py-c.y)/s}};
const toScreen=(x,y)=>{const s=fit()*Math.exp(lz),c=centre();return{x:c.x+(x-cam.x)*s,y:c.y-(y-cam.y)*s}};
function resize(w=innerWidth,h=innerHeight,k=Math.min(devicePixelRatio||1,2)*res){vw=w;vh=h;k=Math.min(k,Math.sqrt(5e6/(w*h)));const W=Math.round(w*k),H=Math.round(h*k);
  cv.width=W;cv.height=H;Object.values(rt).forEach(freeT);const q=n=>target(Math.max(2,W/n|0),Math.max(2,H/n|0));rt={main:target(W,H),a:q(4),b:q(4),c:q(12),d:q(12)}}

/* ---------- drawing ---------- */
function drawLevel(o){const u=pWord.u,s=fit()*o.z,c=centre();
  gl.uniform2f(u.uCam,o.x,o.y);gl.uniform2f(u.uScale,2*s/vw,2*s/vh);gl.uniform2f(u.uOff,(c.x/vw-.5)*2,(.5-c.y/vh)*2);
  gl.uniform2f(u.uFocus,FOCUS.x,FOCUS.y);const tk=1/Math.max(1,o.z);gl.uniform2f(u.uTilt,tilt.x*tk,tilt.y*tk);
  const R=Math.min(vw,vh)*.19/s,S=o.spot;gl.uniform4f(u.uLens,S?S.x:99,S?S.y:99,R*1.35,S?S.w*(.35+1.35/Math.max(1,o.z))*(1-smooth(4,14,o.z)):0);gl.uniform4f(u.uSpot,S?S.x:99,S?S.y:99,R,S?S.w:0);
  const rp=new Float32Array(12);if(S)ripples.forEach((r,i)=>{rp[i*4]=r.x;rp[i*4+1]=r.y;rp[i*4+2]=r.r;rp[i*4+3]=r.w});gl.uniform4fv(u.uRip,rp);gl.uniform1f(u.uRW,.05/Math.max(1,Math.sqrt(o.z)));
  gl.uniform1f(u.uTime,time);gl.uniform1f(u.uGather,o.gather);gl.uniform1f(u.uShuf,o.shuf||0);gl.uniform1f(u.uH,words.h);gl.uniform1f(u.uLive,o.dust);gl.uniform1f(u.uHero,o.spot?hero:0);
  const rowPx=words.h*s;gl.uniform1f(u.uNeon,smooth(.028,.10,rowPx/Math.min(vw*.9,vh)));gl.uniform1f(u.uAll,o.all||0);gl.uniform1f(u.uAlpha,o.alpha);gl.uniform1f(u.uBright,bright);
  gl.uniform4f(u.uHole,...(o.hole||[0,0,1,0]));gl.uniform2f(u.uAtlasSize,atlas.AW,atlas.AH);
  const A=PHOTOS[o.p],Bp=PHOTOS[o.pb??o.p];bind(0,atlas.t);bind(1,A.tex);bind(2,Bp.tex);bind(3,S?paintT:blackT);bind(4,(o.shuf>.5?Bp:A).dep);
  ['uAtlas','uA','uB','uPaint','uDep'].forEach((n,i)=>gl.uniform1i(u[n],i));
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,words.total)}
function draw(fade=1){
  gl.bindFramebuffer(gl.FRAMEBUFFER,rt.main.f);gl.viewport(0,0,rt.main.w,rt.main.h);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_COLOR);gl.useProgram(pWord.p);gl.bindVertexArray(vao);
  const z=Math.exp(lz),D=deepZ(),ch=levels[li+1],L=levels[li],l2=Math.log(z/D);
  const pa=ch?1-smooth(Math.log(2.6),Math.log(6.5),l2):1, ca=ch?smooth(Math.log(1.8),Math.log(3.8),l2):0;
  if(pa>.002)drawLevel({x:cam.x,y:cam.y,z,p:shuf?shuf.from:L.p,pb:L.p,shuf:shuf?shuf.t:0,spot,gather,all,alpha:pa,dust:(1-smooth(1.2,3.5,z))*(li||mode==='cover'?0:gather),hole:ch?[ch.ax,ch.ay,.62/ch.K,ca]:null});
  if(ca>.002){const cz=z/ch.K;drawLevel({x:(cam.x-ch.ax)*ch.K,y:(cam.y-ch.ay)*ch.K,z:cz,p:ch.p,gather:mix(.45,1,smooth(Math.log(1.8),Math.log(6),l2)),alpha:ca,dust:0})}
  gl.disable(gl.BLEND);
  const pass=(p,src,dst,f)=>{gl.useProgram(p.p);bind(0,src.t);gl.uniform1i(p.u.s,0);gl.uniform2f(p.u.t,1/dst.w,1/dst.h);f&&f(p.u);full(dst)};
  const bl=(a,b)=>{pass(pBlur,a,b,u=>gl.uniform2f(u.d,1/a.w,0));pass(pBlur,b,a,u=>gl.uniform2f(u.d,0,1/a.h))};
  bind(1,null);bind(2,null);
  pass(pBright,rt.main,rt.a);bl(rt.a,rt.b);pass(pBright,rt.a,rt.c);bl(rt.c,rt.d);bl(rt.c,rt.d);
  gl.useProgram(pPost.p);bind(0,rt.main.t);bind(1,rt.a.t);bind(2,rt.c.t);const u=pPost.u,c=centre();gl.uniform1i(u.s,0);gl.uniform1i(u.b,1);gl.uniform1i(u.b2,2);
  gl.uniform2f(u.t,1/cv.width,1/cv.height);gl.uniform3f(u.v,...(CALM?[0,0,0]:blur));gl.uniform2f(u.ctr,piv.x/vw+c.x/vw,1-c.y/vh+piv.y/vh);gl.uniform1f(u.time,time%100);gl.uniform1f(u.fade,fade);full(null);
  bind(0,null);bind(1,null);bind(2,null)}

/* ---------- painting the colour back ---------- */
function brush(x,y,rad,str){const cx=(x/PW+.5)*GX-.5,cy=(.5-y)*GY-.5,r=Math.max(.6,rad*GY),n=Math.ceil(r*1.7);
  for(let j=Math.max(0,Math.ceil(cy-n));j<=Math.min(GY-1,cy+n);j++)for(let i=Math.max(0,Math.ceil(cx-n));i<=Math.min(GX-1,cx+n);i++){const d=((i-cx)**2+(j-cy)**2)/(r*r);paint[j*GX+i]=Math.max(paint[j*GX+i],Math.min(1.15,str*1.25*Math.exp(-d*1.3)))}}
function stepPaint(dt){const k=Math.exp(-dt/(mode==='film'?9:26)),lum=photo().lum;let s=0;for(let i=0;i<paint.length;i++){const v=paint[i]*=k;paint8[i]=Math.min(255,v*255);if(lum&&lum[i])s+=Math.min(1,v*1.6)}
  bind(5,paintT);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,GX,GY,gl.RED,gl.UNSIGNED_BYTE,paint8);return s/Math.max(1,photo().sum)}

/* ---------- captions ---------- */
const cap=$('#caption');let capKey='',capT=0;
const nf=n=>n.toLocaleString('en-US');
const lastLine=()=>gift.msg.trim()||`I wrote it ${nf(words.N)} times, and I would write it all again.`;
function caption(key,text='',sub=''){if(key===capKey)return;capKey=key;clearTimeout(capT);cap.classList.remove('on');if(!key)return;
  capT=setTimeout(()=>{cap.textContent=text;if(sub){const s=document.createElement('small');s.textContent=sub;cap.append(s)}cap.classList.toggle('hint',key==='hint');cap.classList.add('on')},cap.textContent?420:60)}
const finale=()=>caption('end',lastLine(),gift.from.trim()&&'From '+gift.from.trim());
const say=(key,text,ms)=>{caption(key,text);setTimeout(()=>capKey===key&&caption(''),ms)};

/* ---------- the film: every frame is a pure function of t, so it can be scrubbed ---------- */
const FILM=31;let ft=0;
function film(t){const D=deepZ(),pts=photo().pts.map(([x,y])=>({x:(x-.5)*PW,y:.5-y}));
  const z0=Math.log(D),m=ease(clamp((t-1.6)/7.4));let x=FOCUS.x,y=FOCUS.y,l=mix(z0+.06-.03*t,0,m);
  const back=1-Math.exp(l-z0);x*=mix(1,0,smooth(.9,1,back));y*=mix(1,0,smooth(.9,1,back));
  gather=mix(.16,1,smooth(.6,9,t));
  if(t>9)l+=.05*smooth(9,12,t);
  const keys=[[12,{x:0,y:0},.05],[14.4,pts[0],1.12],[15.6,pts[0],1.16],[17.8,pts[1],1.1],[19,pts[1],1.16],[21.2,pts[2],1.02],[22.2,pts[2],1.06],[25.4,{x:0,y:0},0]];
  let sx=0,sy=-.46,sw=0;
  if(t>12){let i=0;while(i<keys.length-2&&t>keys[i+1][0])i++;const a=keys[i],b=keys[i+1],k=ease(clamp((t-a[0])/(b[0]-a[0])));x=mix(a[1].x,b[1].x,k)*.92;y=mix(a[1].y,b[1].y,k)*.92;l=mix(a[2],b[2],k);
    const k2=ease(clamp((t-a[0])/(b[0]-a[0])*1.12));sx=mix(a[1].x,b[1].x,k2);sy=mix(a[1].y,b[1].y,k2);if(i===0){sx=mix(.3,b[1].x,k2);sy=mix(-.42,b[1].y,k2)}
    sx+=Math.sin(t*1.7)*.018;sy+=Math.cos(t*2.1)*.016;sw=smooth(12,13.2,t)*(1-smooth(23,24.6,t))}
  cam.x=x;cam.y=y;lz=tlz=l;piv.x=piv.y=0;spot.x=sx;spot.y=sy;spot.w=sw;all=smooth(23.4,26.4,t);
  tilt.x=Math.sin(t*.5)*.018*smooth(8,10,t);tilt.y=Math.cos(t*.41)*.010*smooth(8,10,t);
  if(t>=3.2&&t<8.4)caption('f1','Every word, a different language…');else if(t>=8.8&&t<12.4)caption('f2','…until the letter became you.');
  else if(t>=16&&t<21)caption('f3','Every glow is “I love you”, said another way.');else if(t>=25)finale();else caption('')}
function startFilm(){mode='film';ft=CALM?9:0;levels=[{p:levels[li].p}];li=0;shuf=null;pointer=null;paint.fill(0);ripples=[];done=false;tip(-1);B.classList.remove('cover');B.classList.add('filming','quiet');music.start();hush()}
function endFilm(skip){if(mode!=='film')return;mode='explore';gatherTo=1;B.classList.remove('filming','quiet');spot.tw=0;vel.x=vel.y=0;lastInput=time;
  if(skip){caption('');tlz=0;allUntil=0;hint()}else{gather=1;allUntil=time+7;setTimeout(()=>{if(mode==='explore'&&capKey==='end'){caption('');hint()}},6500)}}
let hinted=false;function hint(){if(hinted)return;hinted=true;const touch=matchMedia('(pointer:coarse)').matches;
  setTimeout(()=>mode==='explore'&&say('hint',touch?'Paint the colour back with your finger. Pinch to fall into the words.':'Move to bring the colour back. Scroll to fall into the words, as deep as you like.',6500),900)}

/* ---------- each frame ---------- */
let last=performance.now(),slow=0,frames=0,prevCam={x:0,y:0,l:0},fadeIn=0,lastWord=-1;
// Zooming past a word opens the next portrait inside it. Coordinates are re-based each time, so there is no bottom.
function rebase(){const z=Math.exp(lz),D=deepZ();let next=levels[li+1];
  if(z>D*1.45&&!next){next={p:(levels[li].p+1)%PHOTOS.length,ax:cam.x,ay:cam.y,K:D*9};levels.push(next)}
  if(next){if(z<D*1.75){next.ax=cam.x;next.ay=cam.y}if(z<D*1.35)levels.length=li+1;
    else if(z>=next.K){cam.x=(cam.x-next.ax)*next.K;cam.y=(cam.y-next.ay)*next.K;lz-=Math.log(next.K);tlz-=Math.log(next.K);li++;arrive()}}
  if(Math.exp(lz)<1&&li>0){const L=levels[li];cam.x=L.ax+cam.x/L.K;cam.y=L.ay+cam.y/L.K;lz+=Math.log(L.K);tlz+=Math.log(L.K);li--;arrive()}}
function arrive(){paint.fill(0);ripples=[];done=false;all=0;allUntil=0;spot.w=0;prevCam.l=99;syncUI()}
function frame(now){requestAnimationFrame(frame);const raw=(now-last)/1000;last=now;if(document.hidden)return;const dt=Math.min(.05,raw);time+=dt;fadeIn=Math.min(1,fadeIn+dt*.9);
  if(raw<.2){slow=mix(slow,raw,.05);if(++frames>90&&slow>.026&&res>.55){res*=.8;frames=0;resize()}}
  if(mode==='cover'){cam.x=FOCUS.x;cam.y=FOCUS.y;lz=tlz=Math.log(deepZ())+.06+Math.sin(time*.5)*.02*(CALM?0:1);gather=.16;spot.w=0;hero=1}
  else if(mode==='film'){ft+=dt;film(Math.min(ft,FILM));const sk=$('#seek');if(!seeking)sk.value=ft/FILM*1000;sk.style.setProperty('--p',ft/FILM*100+'%');if(spot.w>.1)brush(spot.x,spot.y,.085,spot.w);if(ft>=FILM)endFilm()}
  else explore(dt);
  if(mode==='explore'&&capKey&&Math.exp(lz)>2.2)caption('');
  if(mode!=='cover')hero=mode==='film'?1-smooth(.8,4,ft):0;
  if(shuf){shuf.t+=dt/1.5;if(shuf.t>=1)shuf=null}
  ripples.forEach(r=>{r.r+=dt*r.v;r.w=Math.max(0,1-(time-r.t0)/r.life)});ripples=ripples.filter(r=>r.w>0);
  const got=stepPaint(dt);
  if(mode==='explore'&&got>.62&&!done&&!shuf){done=true;allUntil=time+10;const c=photo().pts[0];ripple((c[0]-.5)*PW,.5-c[1],1);finale();music.bloom();setTimeout(()=>capKey==='end'&&caption(''),9000)}
  if(mode!=='film')all+=((time<allUntil?1:0)-all)*(1-Math.exp(-dt*1.6));
  if(mode==='explore'&&gather<gatherTo)gather=Math.min(gatherTo,gather+dt*.55);
  // motion blur follows the camera
  const s=fit()*Math.exp(lz),bx=clamp((cam.x-prevCam.x)*s/vw*.5,-.05,.05),by=clamp((cam.y-prevCam.y)*s/vh*.5,-.05,.05),bz=clamp((lz-prevCam.l)*.6,-.09,.09);
  blur=Math.abs(lz-prevCam.l)>1?[0,0,0]:[mix(blur[0],bx,.5),mix(blur[1],by,.5),mix(blur[2],bz,.5)];prevCam={x:cam.x,y:cam.y,l:lz};
  draw(fadeIn);
  if(mode!=='cover')labelSpot();if(mode==='explore')zoomText()}
function explore(dt){
  const idle=time-lastInput;
  const z0=Math.exp(lz);lz+=(tlz-lz)*(1-Math.exp(-dt*8));const z=Math.exp(lz),f=fit();cam.x+=piv.x/f*(1/z0-1/z);cam.y+=piv.y/f*(1/z0-1/z);
  if(!drag){cam.x+=vel.x*dt;cam.y+=vel.y*dt;const k=Math.exp(-dt*4.5);vel.x*=k;vel.y*=k}
  const b=1-1/Math.max(1,z),mx=PW/2*b,my=PH/2*b,pull=1-Math.exp(-dt*10);cam.x+=(clamp(cam.x,-mx,mx)-cam.x)*pull;cam.y+=(clamp(cam.y,-my,my)-cam.y)*pull;
  const n=levels[li+1];if(n){const t=smooth(Math.log(1.75),Math.log(3.5),Math.log(z/deepZ()));cam.x+=(n.ax-cam.x)*t*(1-Math.exp(-dt*7));cam.y+=(n.ay-cam.y)*t*(1-Math.exp(-dt*7));if(t>0){piv.x*=1-t*.2;piv.y*=1-t*.2}}
  if(!pinch&&tlz<0&&li===0)tlz+=(0-tlz)*(1-Math.exp(-dt*8));
  rebase();
  if(pointer){const w=toWorld(pointer.x,pointer.y);spot.tx=w.x;spot.ty=w.y;spot.tw=1}
  else if(idle>5&&z<6&&capKey!=='hint'){const p=photo().pts,k=time*.16,i=Math.floor(k)%p.length,a=p[i],e=p[(i+1)%p.length],m=ease(k%1);spot.tx=(mix(a[0],e[0],m)-.5)*PW+Math.sin(time*.9)*.05;spot.ty=.5-mix(a[1],e[1],m)+Math.cos(time*.7)*.05;spot.tw=.85}
  else if(idle>.8)spot.tw=0;
  if(spot.w<.02){spot.x=spot.tx;spot.y=spot.ty}
  const q=1-Math.exp(-dt*(pointer?16:2.5));spot.x+=(spot.tx-spot.x)*q;spot.y+=(spot.ty-spot.y)*q;spot.w+=(spot.tw-spot.w)*(1-Math.exp(-dt*5));
  if(spot.w>.15)brush(spot.x,spot.y,Math.min(vw,vh)*.13/(f*Math.exp(lz)),spot.w);
  const tx=pointer?clamp((pointer.x/vw-.5)*2,-1,1):Math.sin(time*.35),ty=pointer?clamp((.5-pointer.y/vh)*2,-1,1):Math.cos(time*.29),am=CALM?0:.030;
  tilt.x+=(tx*am-tilt.x)*(1-Math.exp(-dt*3));tilt.y+=(ty*am*.6-tilt.y)*(1-Math.exp(-dt*3));
  B.classList.toggle('quiet',idle>9&&!$('#gift').open&&!crop.open&&!$('#dock').matches(':focus-within,:hover'))}
function ripple(x,y,big){if(ripples.length>2)ripples.shift();const z=Math.exp(lz);ripples.push({x,y,r:0,w:1,t0:time,v:(big?.42:.5)/Math.sqrt(z),life:big?2.8:1.5})}

/* ---------- the little label that names the language ---------- */
const tipE=$('#tip');let tipW=0,tipH=0,tipId=-1;
function tip(id){if(id===tipId)return;tipId=id;tipE.classList.toggle('on',id>=0);if(id<0)return;const p=phrases[id];tipE.firstChild.textContent=p.text;tipE.firstChild.style.setProperty('--f',famOf(p.s).replace(/,serif$/,''));tipE.firstChild.dir='auto';
  tipE.lastChild.textContent=p.say?`${p.lang}, “${p.say}”`:p.lang;tipW=tipE.offsetWidth;tipH=tipE.offsetHeight}
let tipHold=0;
function labelSpot(){const z=Math.exp(lz),deep=levels[li+1]&&z>deepZ()*1.9,show=spot.w>.45&&!deep&&!pinch&&gather>.98&&(mode==='film'||pointer||time-lastInput>5);
  if(!show){tip(-1);lastWord=-1;return}
  const w=wordAt(spot.x,spot.y);if(w>=0&&w!==lastWord&&time>tipHold){lastWord=w;tipHold=time+(mode==='film'||!pointer?.75:.11);tip(words.seq[w]);if(pointer)music.pluck(w)}else if(w<0)tip(-1);
  const p=toScreen(spot.x,spot.y);let x=p.x+22,y=p.y+20;if(pointer?.touch){x=p.x-tipW/2;y=p.y-tipH-58}if(x+tipW>vw-12)x=p.x-tipW-22;if(y+tipH>vh-12)y=p.y-tipH-20;
  tipE.style.transform=`translate(${Math.round(clamp(x,10,vw-tipW-10))}px,${Math.round(Math.max(10,y))}px)`}

/* ---------- mouse, touch, keys ---------- */
const pts=new Map();let drag=null,pinch=null,moved=0,tapT=0,tapP=null;
const active=()=>{lastInput=time;B.classList.remove('quiet')};
const setPiv=(x,y)=>{const c=centre();piv.x=x-c.x;piv.y=c.y-y};
const zoomBy=(k,x,y)=>{if(x!=null)setPiv(x,y);tlz=Math.min(Math.max(tlz+k,li?-99:-.16),lz+2.4)};
const takeOver=()=>{if(mode==='film')endFilm(true)};
cv.addEventListener('pointerdown',e=>{if(mode==='cover')return;try{cv.setPointerCapture(e.pointerId)}catch{}pts.set(e.pointerId,{x:e.clientX,y:e.clientY});active();moved=0;
  if(pts.size===2){const[a,b]=[...pts.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2};drag=null;pointer=null;spot.tw=0;takeOver()}
  else if(pts.size===1){drag={x:e.clientX,y:e.clientY,t:performance.now()};vel.x=vel.y=0;if(mode==='explore')pointer={x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'}}});
addEventListener('pointermove',e=>{if(mode==='cover')return;if(mode==='film'){B.classList.remove('quiet');hush();if(!pts.size)return}
  const p=pts.get(e.pointerId);
  if(p){const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;moved+=Math.hypot(dx,dy);active();if(mode==='film'&&moved>14)takeOver();
    if(pinch&&pts.size>=2){const[a,b]=[...pts.values()],d=Math.hypot(a.x-b.x,a.y-b.y),x=(a.x+b.x)/2,y=(a.y+b.y)/2,s=fit()*Math.exp(lz);setPiv(x,y);tlz=Math.max(tlz+Math.log(d/pinch.d)*1.25,li?-99:-.3);cam.x-=(x-pinch.x)/s;cam.y+=(y-pinch.y)/s;pinch={d,x,y};return}
    const touchPaint=e.pointerType!=='mouse'&&Math.exp(lz)<1.35&&!li;
    if(drag&&mode==='explore'&&!touchPaint&&moved>4){const s=fit()*Math.exp(lz),t=performance.now(),q=Math.max(8,t-drag.t)/1000;drag.t=t;cam.x-=dx/s;cam.y+=dy/s;vel.x=mix(vel.x,-dx/s/q,.35);vel.y=mix(vel.y,dy/s/q,.35);cv.classList.add('drag')}}
  if(mode==='explore'&&!pinch){if(e.target===cv||p){pointer={x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'};active()}else if(pointer){pointer=null;lastInput=time}}});
const up=e=>{const had=pts.delete(e.pointerId);cv.classList.remove('drag');if(pts.size<2)pinch=null;if(!had)return;
  if(pts.size===0){if(drag&&moved<7&&e.type==='pointerup'&&mode==='explore'){const n=performance.now(),w=toWorld(e.clientX,e.clientY);
      if(n-tapT<320&&Math.hypot(tapP.x-e.clientX,tapP.y-e.clientY)<34){zoomBy(1.35,e.clientX,e.clientY);tapT=0}else{ripple(w.x,w.y);music.chord();tapT=n;tapP={x:e.clientX,y:e.clientY}}}
    if(drag&&performance.now()-drag.t>90)vel.x=vel.y=0;drag=null;if(e.pointerType!=='mouse'){pointer=null;spot.tw=0}}};
addEventListener('pointerup',up);addEventListener('pointercancel',up);document.documentElement.addEventListener('pointerleave',()=>{pointer=null});
cv.addEventListener('wheel',e=>{e.preventDefault();if(mode==='cover')return;takeOver();active();const d=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?400:1);zoomBy(clamp(-d*(e.ctrlKey?.011:.0021),-.6,.6),e.clientX,e.clientY)},{passive:false});
addEventListener('gesturestart',e=>e.preventDefault());
addEventListener('keydown',e=>{if($('#gift').open||crop.open||mode==='cover'||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;const k=e.key;
  if(k===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();mode==='film'?endFilm(true):startFilm();return}
  if(k==='Escape'&&mode==='film')return endFilm(true);if(mode!=='explore')return;
  const s=80/(fit()*Math.exp(lz)),near=Math.exp(lz)<1.2;let hit=1;
  if(k==='+'||k==='=')zoomBy(.6,vw/2,centre().y);else if(k==='-'||k==='_')zoomBy(-.6,vw/2,centre().y);else if(k==='0'||k==='Escape')home();
  else if(k==='ArrowRight')near?go(1):vel.x+=s*5;else if(k==='ArrowLeft')near?go(-1):vel.x-=s*5;else if(k==='ArrowUp')vel.y+=s*5;else if(k==='ArrowDown')vel.y-=s*5;else hit=0;if(hit){e.preventDefault();active()}});
let hushT;function hush(){clearTimeout(hushT);hushT=setTimeout(()=>mode==='film'&&B.classList.add('quiet'),2200)}
function home(){active();const p=levels[li].p;if(li){levels=[{p}];li=0}else levels.length=1;const top=Math.log(deepZ()*2);if(lz>top)lz=top;setPiv(vw/2,centre().y);tlz=0;vel.x=vel.y=0}
const go=d=>show((levels[li].p+d+PHOTOS.length)%PHOTOS.length);
function show(i){if(i===levels[li].p)return;active();const from=levels[li].p;home();levels=[{p:i}];li=0;shuf={from,t:0};paint.fill(0);done=false;allUntil=0;caption('');music.chord();syncUI()}

/* ---------- controls ---------- */
function thumbs(){const h=$('#thumbs');h.textContent='';PHOTOS.forEach((p,i)=>{const t=document.createElement('div'),b=document.createElement('button');b.className='pic';b.style.backgroundImage=`url(${p.thumb})`;b.setAttribute('aria-label',p.own?'Your photo':'Portrait '+(i+1));b.onclick=()=>show(i);t.append(b);
    if(p.own&&!gift.sealed){const x=document.createElement('button');x.className='rm';x.textContent='×';x.setAttribute('aria-label','Remove your photo');x.onclick=()=>dropPhoto(i);t.append(x)}h.append(t)});h.hidden=PHOTOS.length<2}
function syncUI(){const i=levels[li].p,h=$('#thumbs');[...h.querySelectorAll('.pic')].forEach((b,k)=>{const on=k===i;if(on&&b.getAttribute('aria-pressed')!=='true')h.scrollTo({left:b.offsetLeft-h.offsetLeft-h.clientWidth/2+24,behavior:'smooth'});b.setAttribute('aria-pressed',on)});
  [...$('#num').children].forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===words.N));
  $('#count').textContent=`${nf(words.N)} times, in ${LANGCOUNT} languages`;const by=photo().by;$('#by').textContent=by?`Photo by ${by}, Unsplash`:'';
  $('#coverFor').textContent=gift.to.trim()?'For '+gift.to.trim():'';$('#coverLine').textContent=`I wrote it ${nf(words.N)} times, in ${LANGCOUNT} languages.`;$('#fMsg').placeholder=`I wrote it ${nf(words.N)} times, and I would write it all again.`;
  document.title=gift.to.trim()?`For ${gift.to.trim()}, with love`:'I love you, in every language'}
let zt='';function zoomText(){let t=lz/Math.LN10;for(let i=1;i<=li;i++)t+=Math.log10(levels[i].K);const z=10**t,units=[[15,'quadrillion'],[12,'trillion'],[9,'billion'],[6,'million']];let s=z<10?z.toFixed(1):nf(Math.round(z<1000?z:+z.toPrecision(3)));for(const[e,n]of units)if(t>=e){s=t>=18?'10^'+Math.floor(t):(10**(t-e)).toFixed(1)+' '+n;break}s+='×';if(s!==zt)$('#zval').textContent=zt=s}
$('#open').onclick=startFilm;$('#play').onclick=startFilm;$('#stop').onclick=()=>endFilm(true);
let seeking=false;$('#seek').oninput=e=>{seeking=true;ft=e.target.value/1000*FILM;paint.fill(0);hush()};$('#seek').onchange=()=>{seeking=false;$('#seek').blur()};
$('#zin').onclick=()=>{active();zoomBy(.9,vw/2,centre().y)};$('#zout').onclick=()=>{active();zoomBy(-.9,vw/2,centre().y)};$('#zfit').onclick=home;
$('#num').onclick=e=>{const n=+e.target.dataset?.n;if(!n||n===words.N)return;gift.n=n;home();lz=tlz=0;cam.x=cam.y=0;layout(n);gather=.12;syncUI();music.chord()};
$('#sound').onclick=e=>{const on=e.currentTarget.getAttribute('aria-pressed')!=='true';e.currentTarget.setAttribute('aria-pressed',on);music.set(on)};

/* ---------- make it yours ---------- */
const dlg=$('#gift'),note=$('#giftNote');
if(gift.sealed)$('#make').remove();else $('#make').onclick=()=>{note.textContent='';$('#fTo').value=gift.to;$('#fFrom').value=gift.from;$('#fMsg').value=gift.msg;dlg.showModal()};
function readForm(){const to=$('#fTo').value.trim(),from=$('#fFrom').value.trim(),re=to!==gift.to||from!==gift.from;gift.to=to;gift.from=from;gift.msg=$('#fMsg').value.trim();if(re){const n=words.N;home();lz=tlz=0;cam.x=cam.y=0;buildAtlas();layout(n);gather=.12}syncUI()}
dlg.addEventListener('close',readForm);dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
$('#gift form').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();dlg.close()}});
// Import: choose a file, frame the face, then it is relit here in the browser. Nothing is uploaded.
const crop=$('#crop'),cc=$('#cropC'),cs=$('#cropS'),cd=$('#cropD');let im=null,cx=.5,cy=.5,cz=1,cq=0;
function relight(g,W,H,dark){const d=g.getImageData(0,0,W,H),q=d.data,hist=new Uint32Array(256),lum=i=>q[i]*.299+q[i+1]*.587+q[i+2]*.114;
  for(let y=H*.07|0;y<H*.85;y+=2)for(let x=W*.13|0;x<W*.87;x+=2)hist[lum((y*W+x)*4)|0]++;
  const n=hist.reduce((a,b)=>a+b),pc=f=>{let a=0;for(let i=0;i<256;i++)if((a+=hist[i])>=n*f)return i;return 255},lo=pc(.03),hi=Math.max(lo+40,pc(.985)),mid=clamp((pc(.5)-lo)/(hi-lo),.08,.9),gm=clamp(Math.log(.40)/Math.log(mid),.6,1.9),r0=mix(1,.42,dark),r1=mix(1.5,.92,dark);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4,l=lum(i),t=Math.pow(clamp((l-lo)/(hi-lo)),gm),u=x/W,v=y/H;
    const vg=1-smooth(r0,r1,Math.hypot((u-.5)/.5,(v-.46)/.6))*.94,e=smooth(0,.12,Math.min(u,1-u))*smooth(0,.07,v)*smooth(0,.2,1-v),k=t*255/Math.max(l,6)*vg*e;q[i]*=k;q[i+1]*=k;q[i+2]*=k}
  g.putImageData(d,0,0)}
function framed(g,W,H){const s=Math.max(W/im.width,H/im.height)*cz,w=im.width*s,h=im.height*s;cx=clamp(cx,W/2/w,1-W/2/w);cy=clamp(cy,H/2/h,1-H/2/h);g.fillStyle='#000';g.fillRect(0,0,W,H);g.imageSmoothingQuality='high';g.drawImage(im,W/2-cx*w,H/2-cy*h,w,h);relight(g,W,H,+cd.value);return{w,h}}
function cropDraw(){if(cq)return;cq=requestAnimationFrame(()=>{cq=0;if(im)framed(cc.getContext('2d',{willReadFrequently:true}),cc.width,cc.height)})}
async function addPhoto(file){note.textContent='';const fail=t=>{note.textContent=t;if(!dlg.open)say('err',t,5000)};
  if(!file||!/^image\//.test(file.type)&&!/\.(heic|jpe?g|png|webp)$/i.test(file.name))return fail('That file is not a photo. Choose a JPG, PNG or WebP image.');
  const url=URL.createObjectURL(file);let pic;try{pic=await load(url)}catch{return fail('This browser cannot open that photo. Try a JPG or PNG copy of it.')}
  if(mode==='film')endFilm(true);im=pic;cz=1;cx=.5;cy=im.height/im.width>1.3?.40:.5;cs.value=0;cd.value=.5;if(!crop.open)crop.showModal();cropDraw()}
const setZ=z=>{cz=clamp(z,1,5);cs.value=Math.log(cz)/Math.log(5);cropDraw()};
cs.oninput=()=>setZ(5**+cs.value);cd.oninput=cropDraw;
cc.addEventListener('wheel',e=>{e.preventDefault();setZ(cz*Math.exp(-e.deltaY*.0016))},{passive:false});
{const f=new Map();const gap=()=>{const[a,b]=[...f.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
  cc.addEventListener('pointerdown',e=>{try{cc.setPointerCapture(e.pointerId)}catch{}f.set(e.pointerId,{x:e.clientX,y:e.clientY})});
  cc.addEventListener('pointermove',e=>{const o=f.get(e.pointerId);if(!o||!im)return;const g0=f.size>1?gap():0,k=cc.width/cc.clientWidth,s=Math.max(cc.width/im.width,cc.height/im.height)*cz,dx=(e.clientX-o.x)*k,dy=(e.clientY-o.y)*k;o.x=e.clientX;o.y=e.clientY;
    cx-=dx/f.size/(im.width*s);cy-=dy/f.size/(im.height*s);if(g0)setZ(cz*gap()/Math.max(g0,1));cropDraw()});
  for(const t of['pointerup','pointercancel'])cc.addEventListener(t,e=>f.delete(e.pointerId))}
cc.addEventListener('keydown',e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(d){e.preventDefault();cx+=d[0]*.02;cy+=d[1]*.02;cropDraw()}});
$('#cropOk').onclick=async()=>{const W=880,H=1100,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});framed(g,W,H);
  const src=c.toDataURL('image/jpeg',.85);c.width=64;c.height=80;const a=g.createRadialGradient(32,36,2,32,36,40);a.addColorStop(0,'#fff');a.addColorStop(1,'#000');g.fillStyle=a;g.fillRect(0,0,64,80);
  const p={id:'own'+Date.now(),own:1,by:'',pts:[[.42,.38],[.5,.56],[.6,.36]],src,depth:c.toDataURL('image/png')};await preparePhoto(p);PHOTOS.unshift(p);levels.forEach(l=>l.p++);if(shuf)shuf.from++;thumbs();
  if(mode==='cover')levels[0].p=0;else show(0);syncUI();note.textContent='Your photo is in. Press Done to see it written.';crop.close()};
$('#cropNo').onclick=()=>crop.close();crop.addEventListener('close',()=>{im=null});
function dropPhoto(i){const cur=photo(),p=PHOTOS[i];if(!p.own)return;home();lz=tlz=0;cam.x=cam.y=0;shuf=null;PHOTOS.splice(i,1);gl.deleteTexture(p.tex);gl.deleteTexture(p.dep);const k=PHOTOS.indexOf(cur);levels=[{p:k<0?0:k}];li=0;if(k<0){paint.fill(0);gather=.12}thumbs();syncUI()}
for(const id of['#fPhoto','#fImport'])$(id).onchange=e=>{addPhoto(e.target.files[0]);e.target.value=''};
if(gift.sealed)$('#import').remove();
addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();if(!gift.sealed&&e.dataTransfer.files[0])addPhoto(e.dataTransfer.files[0])});
addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].find(f=>/^image\//.test(f.type));if(f&&!gift.sealed)addPhoto(f)});
function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
const slug=()=>gift.to.trim().replace(/[\\/:*?"<>|\s]+/g,'-').toLowerCase()||'you';
function giftPage(){const own=PHOTOS.filter(p=>p.own),cur=photo(),keep=own.length?(cur.own?[cur,...own.filter(p=>p!==cur)]:own):[cur,...PHOTOS.filter(p=>p!==cur)];
  const set=(h,id,o)=>{const tag=`id="${id}">`,a=h.indexOf(tag)+tag.length,b=h.indexOf('<\/script>',a);return h.slice(0,a)+JSON.stringify(o).replace(/</g,'\\u003c')+h.slice(b)};
  const h=set(SOURCE,'photos',keep.map(({id,by,pts,src,depth,own})=>({id,by,pts,src,depth,own})));return set(h,'giftData',{to:gift.to,from:gift.from,msg:gift.msg,n:words.N,sealed:1})}
$('#saveGift').onclick=()=>{readForm();save(new Blob([giftPage()],{type:'text/html'}),`love-letter-for-${slug()}.html`);
  note.textContent=PHOTOS.some(p=>p.own)?'Saved. Send the file; it opens in any browser, with only your photos inside.':'Saved. Send the file; it opens in any browser.'};
$('#savePic').onclick=()=>{readForm();const k=[cam.x,cam.y,lz,spot.w,gather,blur,tilt.x,tilt.y,mode,levels,li,shuf];cam.x=cam.y=0;lz=0;spot.w=0;gather=1;blur=[0,0,0];tilt.x=tilt.y=0;levels=[{p:levels[li].p}];li=0;mode='explore';shuf=null;
  resize(900,1125,2.2);draw(1);cv.toBlob(b=>b&&save(b,`i-love-you-${slug()}.png`),'image/png');
  [cam.x,cam.y,lz,spot.w,gather,blur,tilt.x,tilt.y,mode,levels,li,shuf]=k;requestAnimationFrame(()=>resize());note.textContent='Picture saved.'};

/* ---------- music: a small music box, made here, no files ---------- */
const music=(()=>{let ac,out,wet,on=true,timer,next=0,step=0,lastP=0;const C=[[48,55,64,71,74],[45,52,60,67,71],[41,53,60,64,69],[43,50,59,62,69]],f=m=>440*2**((m-69)/12);
  function init(){if(ac)return;const A=window.AudioContext||window.webkitAudioContext;if(!A)return;ac=new A;out=ac.createGain();out.gain.value=0;const lim=ac.createDynamicsCompressor();out.connect(lim).connect(ac.destination);
    const n=ac.sampleRate*3.2|0,b=ac.createBuffer(2,n,ac.sampleRate);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.8)}const cv=ac.createConvolver();cv.buffer=b;wet=ac.createGain();wet.gain.value=.5;wet.connect(cv).connect(out)}
  function bell(m,t,v){for(const[k,g,d]of[[1,1,2.4],[2.001,.28,1.3],[4.01,.10,.5]]){const o=ac.createOscillator(),e=ac.createGain();o.frequency.value=f(m)*k;e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(v*g,t+.006);e.gain.exponentialRampToValueAtTime(1e-4,t+d);o.connect(e);e.connect(out);e.connect(wet);o.start(t);o.stop(t+d+.05)}}
  function pad(ch,t,len){const lp=ac.createBiquadFilter();lp.frequency.value=620;lp.connect(wet);for(const m of ch.slice(0,4)){const o=ac.createOscillator(),e=ac.createGain();o.type='triangle';o.frequency.value=f(m);o.detune.value=(Math.random()-.5)*10;e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(.055,t+1.6);e.gain.linearRampToValueAtTime(0,t+len+1.2);o.connect(e).connect(lp);o.start(t);o.stop(t+len+1.3)}}
  const PAT=[2,3,4,3,2,4,1,3];
  function tick(){while(next<ac.currentTime+.5){const ch=C[(step>>3)%4],s=step&7;if(!s)pad(ch,next,3.4);if(s!==5||step%3)bell(ch[PAT[s]]+(s===2&&step>>5&1?24:12),next+Math.random()*.012,.05+.03*Math.random());step++;next+=.43}}
  return{start(){init();if(!ac)return;ac.resume();if(!timer){next=ac.currentTime+.1;timer=setInterval(()=>{if(on&&ac.state==='running')tick();else next=ac.currentTime+.1},120)}this.set(on)},
    set(v){on=v;if(ac){out.gain.cancelScheduledValues(ac.currentTime);out.gain.setTargetAtTime(v?.75:0,ac.currentTime,v?.8:.15)}},
    pluck(w){if(!ac||!on||ac.currentTime-lastP<.09)return;lastP=ac.currentTime;const s=[72,74,76,79,81,84,86,88];bell(s[w*7%8],ac.currentTime,.022)},
    chord(){if(!ac||!on)return;C[step>>3&3].forEach((m,i)=>bell(m+12,ac.currentTime+i*.05,.045))},
    bloom(){if(!ac||!on)return;[60,64,67,71,74,79,83,88].forEach((m,i)=>bell(m,ac.currentTime+i*.11,.07))},
    hide(h){if(ac)h?ac.suspend():ac.resume()}}})();
document.addEventListener('visibilitychange',()=>{music.hide(document.hidden);last=performance.now()});

/* ---------- start ---------- */
addEventListener('resize',()=>resize());
resize();
await Promise.all([...document.fonts].map(f=>f.load().catch(()=>{})));
buildAtlas();layout([5000,10000,20000].includes(gift.n)?gift.n:10000);
await preparePhoto(PHOTOS[0]);
B.classList.add('cover');syncUI();
requestAnimationFrame(t=>{last=t;frame(t)});
for(const p of PHOTOS.slice(1))await preparePhoto(p);
thumbs();syncUI();B.classList.remove('loading');
window.loveDebug={get s(){return{mode,lz,tlz,li,levels,cam,spot,gather,all,ft,N:words.N,D:deepZ(),slow,res,rows:words.rows,h:words.h,atlas:[atlas.AW,atlas.AH]}},seek(t){ft=t},giftPage,addPhoto,wordsIn:()=>words};
})();
