import * as THREE from 'three';
import {Sky} from 'three/addons/objects/Sky.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const $=id=>document.getElementById(id);
function showErr(e){const d=$('err');d.style.display='block';d.textContent='Error: '+(e&&e.message||e)}
addEventListener('error',e=>showErr(e.error||e.message));
addEventListener('unhandledrejection',e=>showErr(e.reason));

const R=new THREE.WebGLRenderer({canvas:$('c'),antialias:true});
R.setPixelRatio(Math.min(devicePixelRatio,2));
R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
R.toneMapping=THREE.ACESFilmicToneMapping;
const scene=new THREE.Scene();
const cam=new THREE.PerspectiveCamera(60,1,.3,6000);
function rs(){R.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',rs);rs();

const WATER=-7,SZ=800,SEG=256;
const H=(x,z)=>Math.sin(x*.02)*8+Math.cos(z*.025)*8+Math.sin((x+z)*.05)*4+Math.sin(x*.1)*Math.cos(z*.1)*1.5+Math.sin(x*.007+z*.011)*14+Math.sin(x*.21+z*.17)*.5+Math.cos(x*.13-z*.19)*.6;
const mx=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const TL=new THREE.TextureLoader();
const lt=u=>new Promise(r=>TL.load(u,t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;r(t)},undefined,()=>r(null)));
$('hint').textContent='Loading...';

// ---------- terrain ----------
const tg=new THREE.PlaneGeometry(SZ,SZ,SEG,SEG);tg.rotateX(-Math.PI/2);
{const p=tg.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,H(p.getX(i),p.getZ(i)))}
tg.computeVertexNormals();
tg.setAttribute('color',new THREE.BufferAttribute(new Float32Array(tg.attributes.position.count*3),3));
tg.setAttribute('rockW',new THREE.BufferAttribute(new Float32Array(tg.attributes.position.count),1));
const tmat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0});
let rockTex=null;
tmat.onBeforeCompile=sh=>{
 sh.uniforms.rockMap={value:rockTex};
 sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float rockW;\nvarying float vRockW;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRockW=rockW;');
 sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vRockW;\nuniform sampler2D rockMap;')
  .replace('#include <map_fragment>','#ifdef USE_MAP\n vec4 gT=texture2D(map,vMapUv);vec4 rT=texture2D(rockMap,vMapUv);diffuseColor*=mix(gT,rT,vRockW);\n#endif');
};
function paint(hasTex){
 const p=tg.attributes.position,nr=tg.attributes.normal,col=tg.attributes.color,rw=tg.attributes.rockW,t=new THREE.Color();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),h=p.getY(i),z=p.getZ(i),sl=nr.getY(i);
  const n=Math.sin(x*.3)*Math.cos(z*.3)*.05,m=Math.max(0,Math.sin(x*.05)*Math.sin(z*.04));
  let c,r=0;
  if(h<WATER+1.2){c=hasTex?[1.35,1.2,.85]:[.76+n,.7+n,.5];r=1}
  else if(h<9.5){c=hasTex?[1+n*2+m*.35,1+n*2+m*.15,1+n*2-m*.3]:[.22+n+m*.28,.4+n+m*.08,.12+m*.1]}
  else if(h<16){c=hasTex?[1,1,1]:[.43,.4,.37];r=1}
  else{c=hasTex?[1.7,1.75,1.8]:[.93,.95,.97];r=1}
  if(sl<.88&&h>WATER+1.2&&h<17){const k=Math.min(1,(.88-sl)*6);r=Math.max(r,k);if(!hasTex)c=mx(c,[.42,.39,.35],k)}
  t.setRGB(c[0],c[1],c[2],THREE.SRGBColorSpace);col.setXYZ(i,t.r,t.g,t.b);rw.setX(i,hasTex?r:0)}
 col.needsUpdate=rw.needsUpdate=true}
const terrain=new THREE.Mesh(tg,tmat);terrain.receiveShadow=true;scene.add(terrain);

// ---------- water ----------
const wc=document.createElement('canvas');wc.width=wc.height=256;
{const g=wc.getContext('2d');g.fillStyle='#808080';g.fillRect(0,0,256,256);g.filter='blur(3px)';
 for(let i=0;i<500;i++){const v=Math.random()*255|0;g.fillStyle=`rgba(${v},${v},${v},.4)`;g.beginPath();g.arc(Math.random()*256,Math.random()*256,3+Math.random()*10,0,6.3);g.fill()}}
const wbump=new THREE.CanvasTexture(wc);wbump.wrapS=wbump.wrapT=THREE.RepeatWrapping;wbump.repeat.set(70,70);
const wmesh=new THREE.Mesh(new THREE.PlaneGeometry(SZ,SZ),new THREE.MeshStandardMaterial({color:0x1d6a85,roughness:.06,metalness:.1,transparent:true,opacity:.86,bumpMap:wbump,bumpScale:1.2}));
wmesh.rotation.x=-Math.PI/2;wmesh.position.y=WATER;scene.add(wmesh);

// ---------- sky, light ----------
const sky=new Sky();sky.scale.setScalar(4500);
const su=sky.material.uniforms;su.mieCoefficient.value=.005;su.mieDirectionalG.value=.8;
const sceneEnv=new THREE.Scene(),pm=new THREE.PMREMGenerator(R);let envRT=null;
function updEnv(){if(envRT)envRT.dispose();sceneEnv.add(sky);envRT=pm.fromScene(sceneEnv);scene.add(sky);scene.environment=envRT.texture}
scene.add(sky);
const sun=new THREE.DirectionalLight(0xfff0dd,3);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
{const c=sun.shadow.camera;c.left=-50;c.right=50;c.top=50;c.bottom=-50;c.near=1;c.far=500;sun.shadow.bias=-.0004;sun.shadow.normalBias=.4}
scene.add(sun,sun.target);
const hemi=new THREE.HemisphereLight(0xbcd4ff,0x40502a,.3);scene.add(hemi);
scene.fog=new THREE.FogExp2(0xaec8e0,.002);

// clouds
const cc=document.createElement('canvas');cc.width=cc.height=128;
{const g=cc.getContext('2d'),gr=g.createRadialGradient(64,64,4,64,64,62);gr.addColorStop(0,'rgba(255,255,255,.9)');gr.addColorStop(.5,'rgba(255,255,255,.35)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128)}
const ctex=new THREE.CanvasTexture(cc),clouds=[];
for(let i=0;i<45;i++){const m=new THREE.SpriteMaterial({map:ctex,transparent:true,depthWrite:false,fog:false,opacity:.5});
 const s=new THREE.Sprite(m);const sc=350+Math.random()*450;s.scale.set(sc,sc*.45,1);s.userData={x:(Math.random()-.5)*3000,z:(Math.random()-.5)*3000,y:260+Math.random()*140};clouds.push(s);scene.add(s)}

// ---------- rain ----------
const RN=2500,rp=new Float32Array(RN*6);
for(let i=0;i<RN;i++){const x=(Math.random()-.5)*60,y=Math.random()*40,z=(Math.random()-.5)*60;rp.set([x,y,z,x,y-.8,z],i*6)}
const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.BufferAttribute(rp,3));
const rain=new THREE.LineSegments(rg,new THREE.LineBasicMaterial({color:0xaec6e0,transparent:true,opacity:0}));rain.frustumCulled=false;scene.add(rain);

// ---------- trees & rocks ----------
const spots=[];
for(let t=0,n=0;n<260&&t<9000;t++){const x=(Math.random()-.5)*SZ*.95,z=(Math.random()-.5)*SZ*.95,h=H(x,z);
 if(h<WATER+1.5||h>12||(Math.abs(x)<6&&Math.abs(z)<6))continue;spots.push([x,h,z,.7+Math.random()*.8,Math.random()*6.28]);n++}
const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_Y=new THREE.Vector3(0,1,0),_p=new THREE.Vector3(),_s=new THREE.Vector3();
const inst=(s,mul)=>{_q.setFromAxisAngle(_Y,s[4]);_p.set(s[0],s[1],s[2]);_s.setScalar(s[3]*(mul||1));return _m.compose(_p,_q,_s)};
function fallbackTrees(){
 const cols=[[0x1f4d25,2.2,3.6,3],[0x265a2b,1.7,3,5.2],[0x2d6a30,1.1,2.6,7.2]];
 const tr=new THREE.InstancedMesh(new THREE.CylinderGeometry(.22,.32,3.4,6),new THREE.MeshStandardMaterial({color:0x4a3220,roughness:1}),spots.length);
 spots.forEach((s,i)=>{tr.setMatrixAt(i,inst(s).multiply(new THREE.Matrix4().makeTranslation(0,1.7,0)))});tr.castShadow=true;scene.add(tr);
 cols.forEach(([c,r,h,y])=>{const im=new THREE.InstancedMesh(new THREE.ConeGeometry(r,h,8),new THREE.MeshStandardMaterial({color:c,roughness:.9}),spots.length);
  spots.forEach((s,i)=>im.setMatrixAt(i,inst(s).multiply(new THREE.Matrix4().makeTranslation(0,y+h/2-.8,0))));im.castShadow=true;scene.add(im)})}
async function loadTrees(){
 try{const g=await new GLTFLoader().loadAsync('tree.glb');g.scene.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(g.scene),k=8/(box.max.y-box.min.y),fix=new THREE.Matrix4().makeScale(k,k,k).multiply(new THREE.Matrix4().makeTranslation(0,-box.min.y,0));
  const ms=[];g.scene.traverse(o=>{if(o.isMesh)ms.push(o)});
  ms.forEach(m=>{const im=new THREE.InstancedMesh(m.geometry,m.material,spots.length);const base=fix.clone().multiply(m.matrixWorld);
   spots.forEach((s,i)=>im.setMatrixAt(i,inst(s).multiply(base)));im.castShadow=true;scene.add(im)});
 }catch(e){fallbackTrees()}}
{const rk=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:0x77736c,roughness:1,flatShading:true}),180);let n=0;
 for(let t=0;n<180&&t<4000;t++){const x=(Math.random()-.5)*SZ*.95,z=(Math.random()-.5)*SZ*.95,h=H(x,z);if(h<WATER+.5)continue;
  const s=.4+Math.random()*1.6;_q.setFromEuler(new THREE.Euler(Math.random()*3,Math.random()*3,Math.random()*3));_p.set(x,h+s*.2,z);_s.set(s,s*(.5+Math.random()*.4),s*(.7+Math.random()*.5));rk.setMatrixAt(n++,_m.compose(_p,_q,_s))}
 rk.count=n;rk.castShadow=rk.receiveShadow=true;scene.add(rk)}

// ---------- player ----------
const player=new THREE.Group();scene.add(player);
let mixer=null;const act={};let curA=null;
function fallbackPlayer(){const m=new THREE.MeshStandardMaterial({color:0x2d6c8a,roughness:.8}),b=new THREE.Mesh(new THREE.CapsuleGeometry(.3,1,4,10),m);b.position.y=.9;b.castShadow=true;
 const hd=new THREE.Mesh(new THREE.SphereGeometry(.17,12,10),new THREE.MeshStandardMaterial({color:0xb48560}));hd.position.y=1.62;hd.castShadow=true;player.add(b,hd)}
async function loadPlayer(){
 try{const L=new FBXLoader(),m=await L.loadAsync('player.fbx');
  const box=new THREE.Box3().setFromObject(m),k=1.8/(box.max.y-box.min.y);m.scale.setScalar(k);m.position.y=-box.min.y*k;
  m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});player.add(m);mixer=new THREE.AnimationMixer(m);
  const files={idle:['idle','block'],walk:['walk','jog'],run:['run'],jump:['jump'],punch:['punch'],kick:['kick'],hit:['hit'],fly:['fly']};
  for(const n in files)for(const fn of files[n]){try{const f=await L.loadAsync(fn+'.fbx'),c=f.animations[0];if(!c)continue;
   c.tracks.forEach(t=>{if(/Hips\.position$/.test(t.name)){const v=t.values,x0=v[0],z0=v[2];for(let i=0;i<v.length;i+=3){v[i]=x0;v[i+2]=z0}}});
   const a=mixer.clipAction(c);if(['jump','punch','kick','hit'].includes(n)){a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true}if(fn==='block')a.timeScale=0;act[n]=a;break}catch(e){}}
  play('idle')}catch(e){fallbackPlayer()}}
function play(n){if(!act[n]||curA===n)return;const a=act[n];a.reset().fadeIn(.25).play();if(curA&&act[curA])act[curA].fadeOut(.25);curA=n}

// ---------- weather ----------
const W=[{n:'Saaf',o:0,r:0,f:.0016},{n:'Badal',o:.6,r:0,f:.0035},{n:'Baarish',o:1,r:1,f:.009},{n:'Kohra',o:.8,r:0,f:.024}];
let wi=0;const cur={o:0,r:0,f:.0016};
const wx=$('wx');W.forEach((w,i)=>{const b=document.createElement('button');b.textContent=w.n;b.onclick=()=>{wi=i;upd()};wx.appendChild(b)});
function upd(){[...wx.children].forEach((b,i)=>b.classList.toggle('on',i===wi))}upd();

// ---------- input ----------
const mv={x:0,y:0},st=$('stick'),kn=$('knob');let sid=null;
function sm(e){const r=st.getBoundingClientRect();let dx=e.clientX-(r.left+65),dy=e.clientY-(r.top+65);const d=Math.hypot(dx,dy);
 if(d>50){dx*=50/d;dy*=50/d}kn.style.left=40+dx+'px';kn.style.top=40+dy+'px';mv.x=dx/50;mv.y=dy/50}
st.addEventListener('pointerdown',e=>{sid=e.pointerId;st.setPointerCapture(sid);sm(e);hideHint()});
st.addEventListener('pointermove',e=>{if(e.pointerId===sid)sm(e)});
const se=e=>{if(e.pointerId===sid){sid=null;mv.x=mv.y=0;kn.style.left=kn.style.top='40px'}};
st.addEventListener('pointerup',se);st.addEventListener('pointercancel',se);
let yaw=0,pitch=.28,lid=null,lx=0,ly=0;const cv=$('c');
cv.addEventListener('pointerdown',e=>{lid=e.pointerId;cv.setPointerCapture(lid);lx=e.clientX;ly=e.clientY});
cv.addEventListener('pointermove',e=>{if(e.pointerId!==lid)return;yaw-=(e.clientX-lx)*.006;pitch=Math.max(-.12,Math.min(1.2,pitch+(e.clientY-ly)*.005));lx=e.clientX;ly=e.clientY});
cv.addEventListener('pointerup',()=>lid=null);
let attackT=0;$('atk').addEventListener('pointerdown',()=>{if(attackT<=0&&act.punch)attackT=act.punch.getClip().duration*.9});
let px=0,pz=0,py=H(0,0),vy=0,face=0,tf=0,ground=true,run=false;
$('jump').addEventListener('pointerdown',()=>{if(ground){vy=8;ground=false}});
const rbn=$('run');rbn.addEventListener('pointerdown',()=>{run=!run;rbn.classList.toggle('on',run)});
const keys={};addEventListener('keydown',e=>{keys[e.code]=1;if(e.code==='Space'&&ground){vy=8;ground=false}});addEventListener('keyup',e=>keys[e.code]=0);
function hideHint(){$('hint').style.opacity=0}

// ---------- start ----------
const [gTex,rTex]=await Promise.all([lt('grass.jpg'),lt('rock.jpg')]);
const hasTex=!!(gTex&&rTex);
if(hasTex){rockTex=rTex;gTex.repeat.set(110,110);rTex.repeat.set(110,110);tmat.map=gTex}
paint(hasTex);
await Promise.all([loadTrees(),loadPlayer()]);
$('hint').innerHTML='Left stick se chalo<br>Screen drag karke dekho<br>Mukka button se maaro';setTimeout(hideHint,8000);
updEnv();

let T=.3,last=performance.now(),fl=0,envT=0;
const clock=$('clock'),info=$('info'),flash=$('flash'),sunDir=new THREE.Vector3(),fogC=new THREE.Color();
const NH=[.04,.05,.1],DH=[.72,.85,.97],UH=[.98,.58,.32],GH=[.58,.6,.64];
function frame(now){
 requestAnimationFrame(frame);
 const dt=Math.min((now-last)/1000,.05);last=now;T=(T+dt/180)%1;
 const ix=mv.x+(keys.KeyD?1:0)-(keys.KeyA?1:0),iy=mv.y+(keys.KeyS?1:0)-(keys.KeyW?1:0),mag=Math.min(1,Math.hypot(ix,iy)),moving=mag>.05,inW=py<WATER-.2;
 if(moving){const sp=(run?6.5:1.7)*(inW?.5:1)*(run?1:Math.max(mag,.5))*(run?mag:1)*(run?1:1.6),dir=yaw+Math.atan2(-ix,-iy),fx=-Math.sin(dir),fz=-Math.cos(dir);px+=fx*sp*dt;pz+=fz*sp*dt;tf=Math.atan2(fx,fz)}
 let df=tf-face;df=Math.atan2(Math.sin(df),Math.cos(df));face+=df*Math.min(1,dt*10);
 px=Math.max(-380,Math.min(380,px));pz=Math.max(-380,Math.min(380,pz));
 const gy=H(px,pz);vy-=22*dt;py+=vy*dt;if(py<=gy){py=gy;vy=0;ground=true}else if(py-gy>.15)ground=false;
 player.position.set(px,py,pz);player.rotation.y=face;
 attackT=Math.max(0,attackT-dt);
 if(mixer){play(attackT>0?'punch':!ground?'jump':moving?(run&&act.run?'run':(act.walk?'walk':'run')):'idle');if(act.walk&&curA==='walk')act.walk.timeScale=Math.max(.6,mag*1.1);mixer.update(dt)}
 const D=6.5,cx=px+Math.sin(yaw)*Math.cos(pitch)*D,cz=pz+Math.cos(yaw)*Math.cos(pitch)*D,cy=Math.max(py+1.7+Math.sin(pitch)*D,H(cx,cz)+1);
 cam.position.set(cx,cy,cz);cam.lookAt(px,py+1.5,pz);
 const w=W[wi],l=Math.min(1,dt*.5);cur.o+=(w.o-cur.o)*l;cur.r+=(w.r-cur.r)*l;cur.f+=(w.f-cur.f)*l;const o=cur.o;
 const ang=T*6.2832-1.5708,sh=Math.sin(ang);sunDir.set(Math.cos(ang),sh,.3).normalize();
 const dl=Math.max(0,Math.min(1,sh*2.2+.15)),hz=Math.max(0,1-Math.abs(sh)*4)*(1-o);
 su.sunPosition.value.copy(sunDir);su.turbidity.value=2+9*o;su.rayleigh.value=1.6-1.1*o;
 let hor=mx(NH,DH,dl);hor=mx(hor,UH,hz*.7);hor=mx(hor,GH.map(v=>v*(.2+.8*dl)),o*.85);
 fogC.setRGB(hor[0],hor[1],hor[2],THREE.SRGBColorSpace);scene.fog.color.copy(fogC);scene.fog.density=cur.f;
 const day=sh>-.05;
 if(day){sun.color.setRGB(1,.95-hz*.3,.85-hz*.45);sun.intensity=3.2*Math.max(0,Math.min(1,sh*3+.1))*(1-o*.7);sun.position.set(px+sunDir.x*150,py+sunDir.y*150,pz+sunDir.z*150)}
 else{sun.color.setRGB(.55,.65,1);sun.intensity=.5;sun.position.set(px-sunDir.x*150,py-sunDir.y*150,pz-sunDir.z*150)}
 sun.target.position.set(px,py,pz);
 hemi.intensity=.1+.3*dl;R.toneMappingExposure=.3+.3*dl*(1-.3*o);
 clouds.forEach(s=>{const u=s.userData;u.x+=dt*6;if(u.x>1500)u.x-=3000;s.position.set(px+u.x,u.y,pz+u.z);s.material.opacity=.3+.55*o;s.material.color.setScalar(.12+.88*dl)});
 wbump.offset.x+=dt*.004;wbump.offset.y+=dt*.003;
 rain.material.opacity=cur.r*.55;rain.visible=cur.r>.02;
 if(rain.visible){rain.position.set(px,py-4,pz);const a=rg.attributes.position.array;
  for(let i=0;i<RN;i++){const j=i*6,v=dt*32*(.8+(i%5)*.1);a[j+1]-=v;a[j+4]-=v;if(a[j+4]<0){a[j+1]+=40;a[j+4]+=40}}rg.attributes.position.needsUpdate=true}
 if(wi===2&&Math.random()<dt*.07)fl=1;fl=Math.max(0,fl-dt*3);flash.style.opacity=fl>.5?fl*.5:fl*.1;
 envT+=dt;if(envT>5){envT=0;updEnv()}
 const hh=Math.floor(T*24),mm=Math.floor((T*24-hh)*60);
 clock.textContent=String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');
 info.textContent=W[wi].n+(inW?' · Tair rahe ho':'');
 R.render(scene,cam);
}
requestAnimationFrame(frame);
