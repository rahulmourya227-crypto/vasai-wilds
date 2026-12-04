import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {clone as skClone} from 'three/addons/utils/SkeletonUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const G=window.GAME,scene=G.scene,HK=G.hooks;
let grp=null,bld=[],roads=[],ox=1e9,oz=1e9,busy=false,stuck=false;
const people=[],cars=[],animals=[],glb={};

// ---------- optional real 3D models (.glb files) ----------
const LEN={car:4.4,jeep:4.1,truck:7,bike:2,boat:5.2,heli:10};
function fit(src,len){
 const m=skClone(src),box=new THREE.Box3().setFromObject(m),sz=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3());
 const inner=new THREE.Group();inner.add(m);m.position.set(-c.x,-box.min.y,-c.z);if(sz.x>sz.z)inner.rotation.y=-Math.PI/2;
 const g=new THREE.Group();g.add(inner);g.scale.setScalar(len/Math.max(sz.x,sz.z));g.rotation.order='YXZ';g.userData={wheels:[],rotor:null,rider:null};
 g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});return g}
HK.makeVehicle=type=>glb[type]?fit(glb[type].scene,LEN[type]):null;
(async()=>{
 const L=new GLTFLoader();
 await Promise.all(['car','jeep','truck','bike','boat','heli','cow','dog','horse'].map(n=>L.loadAsync(n+'.glb').then(g=>{glb[n]=g}).catch(()=>{})));
 const found=Object.keys(glb);if(found.length)G.toast('Real models loaded: '+found.join(', '));
 if(G.placed&&!G.drv)G.spawnInitial();
 if(roads.length){spawnCars();spawnAnimals()}
})();

// ---------- OpenStreetMap: real roads and buildings ----------
const EP=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
async function fetchOSM(q){for(const e of EP){try{const r=await fetch(e,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'}});if(r.ok)return await r.json()}catch(x){}}return null}
const RD={motorway:[12,.15],trunk:[11,.15],primary:[9,.16],secondary:[8,.17],tertiary:[7,.18],residential:[5.5,.2],unclassified:[5,.2],living_street:[4,.22],service:[3.5,.22],track:[3,.35],pedestrian:[3,.5],footway:[1.8,.55],path:[1.5,.5]};
function query(cx,cz){
 const ll=G.toLatLon(cx,cz),R0=500,dLa=R0/111320,dLo=R0/(111320*Math.cos(ll[0]*Math.PI/180)),bb=`${ll[0]-dLa},${ll[1]-dLo},${ll[0]+dLa},${ll[1]+dLo}`;
 return `[out:json][timeout:25];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|living_street|pedestrian|footway|path|track)$"](${bb}););out geom 1200;(way["building"](${bb}););out geom 1600;`}
const pathLen=p=>{let s=0;for(let i=0;i<p.length-1;i++)s+=Math.hypot(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1]);return s};
function along(p,d){let acc=0;for(let i=0;i<p.length-1;i++){const L=Math.hypot(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1]);if(d<=acc+L||i===p.length-2){const t=Math.min(1,Math.max(0,(d-acc)/(L||1)));return[p[i][0]+(p[i+1][0]-p[i][0])*t,p[i][1]+(p[i+1][1]-p[i][1])*t,Math.atan2(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1])]}acc+=L}return[p[0][0],p[0][1],0]}
function inPoly(p,x,z){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
function bldAt(x,z){for(const b of bld){if(x<b.a||x>b.b||z<b.c||z>b.d)continue;if(inPoly(b.pts,x,z))return true}return false}
HK.blocked=(x,z)=>!stuck&&bldAt(x,z);

function rebuild(js){
 if(grp){scene.remove(grp);grp.traverse(o=>{if(o.geometry)o.geometry.dispose()})}
 grp=new THREE.Group();bld=[];roads=[];
 const ways=js.elements.filter(e=>e.type==='way'&&e.geometry&&e.geometry.length>1);
 const geos=[],pal=[[.78,.74,.68],[.85,.8,.7],[.7,.72,.75],[.8,.56,.46],[.9,.88,.82],[.66,.6,.55]];
 for(const w of ways){
  if(!w.tags||!w.tags.building)continue;if(geos.length>=1400)break;
  let pts=w.geometry.map(p=>G.fromLL(p.lat,p.lon));
  if(pts.length>1&&pts[0][0]===pts[pts.length-1][0]&&pts[0][1]===pts[pts.length-1][1])pts.pop();
  if(pts.length<3)continue;
  let ar=0;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];ar+=a[0]*(-b[1])-b[0]*(-a[1])}
  if(ar<0)pts=pts.reverse();
  const hs=pts.map(p=>G.H(p[0],p[1])),base=Math.min(...hs)-.3,top0=Math.max(...hs);
  let h=parseFloat(w.tags.height);if(!isFinite(h))h=(parseFloat(w.tags['building:levels'])||0)*3.2;if(!(h>2))h=4+Math.random()*4;h=Math.min(h,80);
  const sh=new THREE.Shape();pts.forEach((p,i)=>i?sh.lineTo(p[0],-p[1]):sh.moveTo(p[0],-p[1]));
  let g;try{g=new THREE.ExtrudeGeometry(sh,{depth:top0-base+h,bevelEnabled:false})}catch(e){continue}
  g.rotateX(-Math.PI/2);g.translate(0,base,0);
  const cl=pal[Math.floor(Math.random()*pal.length)],n=g.attributes.normal,col=new Float32Array(n.count*3);
  for(let i=0;i<n.count;i++){const k=n.getY(i)>.9?.55:1;col[i*3]=cl[0]*k;col[i*3+1]=cl[1]*k;col[i*3+2]=cl[2]*k}
  g.setAttribute('color',new THREE.BufferAttribute(col,3));geos.push(g);
  let a=1e9,b=-1e9,c=1e9,d=-1e9;pts.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1])});bld.push({pts,a,b,c,d});
 }
 if(geos.length){const mg=mergeGeometries(geos,false);geos.forEach(g=>g.dispose());
  if(mg){const m=new THREE.Mesh(mg,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0}));m.castShadow=m.receiveShadow=true;grp.add(m)}}
 const rp=[],rc=[],ri=[];let vi=0;
 for(const w of ways){
  const hw=w.tags&&w.tags.highway;if(!hw||!RD[hw])continue;const wd=RD[hw][0],gr=RD[hw][1];
  const pts=w.geometry.map(p=>G.fromLL(p.lat,p.lon));roads.push({hw,pts,wd,len:pathLen(pts)});
  for(let i=0;i<pts.length-1;i++){
   const a=pts[i],b=pts[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<.5)continue;
   const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L,nx=-dz*wd/2,nz=dx*wd/2,n=Math.max(1,Math.ceil(L/10));
   for(let k=0;k<n;k++){
    const x0=a[0]+(b[0]-a[0])*k/n,z0=a[1]+(b[1]-a[1])*k/n,x1=a[0]+(b[0]-a[0])*(k+1)/n,z1=a[1]+(b[1]-a[1])*(k+1)/n,y0=G.H(x0,z0)+.35,y1=G.H(x1,z1)+.35;
    rp.push(x0-nx,y0,z0-nz,x0+nx,y0,z0+nz,x1-nx,y1,z1-nz,x1+nx,y1,z1+nz);
    for(let q=0;q<4;q++)rc.push(gr,gr,gr*1.03);
    ri.push(vi,vi+1,vi+2,vi+1,vi+3,vi+2);vi+=4}}}
 if(vi){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(rp),3));g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(rc),3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(ri),1));g.computeVertexNormals();
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));m.receiveShadow=true;grp.add(m)}
 scene.add(grp)}

// ---------- public (people), traffic and animals ----------
function clearNPC(){[...people,...cars,...animals].forEach(n=>scene.remove(n.g));people.length=cars.length=animals.length=0}
function spawnPeople(){
 people.forEach(p=>scene.remove(p.g));people.length=0;
 if(!G.playerModel||!G.act.walk)return;
 const clip=G.act.walk.getClip(),cand=roads.filter(r=>/footway|path|pedestrian|residential|living_street|service|tertiary/.test(r.hw)&&r.len>30);
 if(!cand.length)return;
 for(let i=0;i<8;i++){
  const r=cand[Math.floor(Math.random()*cand.length)],m=skClone(G.playerModel),g=new THREE.Group();g.add(m);m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});
  const mixer=new THREE.AnimationMixer(m),a=mixer.clipAction(clip);a.play();a.time=Math.random()*clip.duration;g.scale.setScalar(.93+Math.random()*.12);scene.add(g);
  people.push({g,mixer,pts:r.pts,len:r.len,d:Math.random()*r.len,dir:Math.random()<.5?1:-1,sp:1.2+Math.random()*.5})}}
function spawnCars(){
 cars.forEach(c=>scene.remove(c.g));cars.length=0;
 const cand=roads.filter(r=>/motorway|trunk|primary|secondary|tertiary|residential|unclassified/.test(r.hw)&&r.len>80);
 if(!cand.length)return;
 for(let i=0;i<8;i++){
  const r=cand[Math.floor(Math.random()*cand.length)],g=G.makeVehicle(Math.random()<.2?'jeep':'car');scene.add(g);
  cars.push({g,pts:r.pts,len:r.len,d:Math.random()*r.len,dir:Math.random()<.5?1:-1,sp:6+Math.random()*5})}}
function spawnAnimals(){
 animals.forEach(a=>scene.remove(a.g));animals.length=0;
 for(const[nm,len,cnt]of[['cow',2.3,5],['dog',1,3],['horse',2.4,3]]){
  const s=glb[nm];if(!s)continue;
  for(let i=0;i<cnt;i++){
   let x,z,t=0;do{const a=Math.random()*6.28,r=40+Math.random()*220;x=G.px+Math.sin(a)*r;z=G.pz+Math.cos(a)*r;t++}while(t<30&&(G.Hn(x,z)===null||G.H(x,z)<1.5||bldAt(x,z)));
   const g=fit(s.scene,len);scene.add(g);let mixer=null;if(s.animations&&s.animations[0]){mixer=new THREE.AnimationMixer(g);mixer.clipAction(s.animations[0]).play()}
   animals.push({g,mixer,x,z,tx:x,tz:z,wait:Math.random()*5,sp:.6+Math.random()*.5,yaw:0})}}}

async function load(){
 busy=true;const cx=G.px,cz=G.pz,g0=G.gen;
 const js=await fetchOSM(query(cx,cz));busy=false;
 if(g0!==G.gen)return;
 ox=cx;oz=cz;
 if(!js){G.toast('Roads and buildings could not load (map server busy). Retrying...');setTimeout(()=>{ox=1e9},20000);return}
 rebuild(js);spawnPeople();spawnCars();spawnAnimals();
 G.toast('Real map loaded: '+bld.length+' buildings, '+roads.length+' roads')}

HK.teleport=()=>{ox=oz=1e9;clearNPC();if(grp){scene.remove(grp);grp=null}bld=[];roads=[]};
HK.update=(dt,now)=>{
 stuck=bldAt(G.px,G.pz);
 if(G.placed&&!busy&&G.tilesReady()>=9&&Math.hypot(G.px-ox,G.pz-oz)>300)load();
 for(const p of people){
  p.d+=p.dir*p.sp*dt;if(p.d>p.len){p.d=p.len;p.dir=-1}if(p.d<0){p.d=0;p.dir=1}
  const q=along(p.pts,p.d),near=Math.hypot(q[0]-G.px,q[1]-G.pz)<150;p.g.visible=near;
  if(near){p.g.position.set(q[0],G.H(q[0],q[1]),q[1]);p.g.rotation.y=q[2]+(p.dir<0?Math.PI:0);p.mixer.update(dt)}}
 for(const c of cars){
  c.d+=c.dir*c.sp*dt;if(c.d>c.len){c.d=c.len;c.dir=-1}if(c.d<0){c.d=0;c.dir=1}
  const q=along(c.pts,c.d),near=Math.hypot(q[0]-G.px,q[1]-G.pz)<300;c.g.visible=near;
  if(near){c.g.position.set(q[0],G.H(q[0],q[1]),q[1]);c.g.rotation.y=q[2]+(c.dir<0?Math.PI:0);c.g.userData.wheels.forEach(w=>{w.rotation.x+=c.sp*dt/w.userData.r})}}
 for(const a of animals){
  if(a.wait>0){a.wait-=dt}else{
   const dx=a.tx-a.x,dz=a.tz-a.z,d=Math.hypot(dx,dz);
   if(d<1){a.wait=2+Math.random()*6;const an=Math.random()*6.28,r=5+Math.random()*15;a.tx=a.x+Math.sin(an)*r;a.tz=a.z+Math.cos(an)*r}
   else{const nx=a.x+dx/d*a.sp*dt,nz=a.z+dz/d*a.sp*dt;if(!bldAt(nx,nz)&&G.H(nx,nz)>1){a.x=nx;a.z=nz;a.yaw=Math.atan2(dx,dz)}else a.wait=1}}
  const near=Math.hypot(a.x-G.px,a.z-G.pz)<250;a.g.visible=near;
  if(near){a.g.position.set(a.x,G.H(a.x,a.z),a.z);a.g.rotation.y=a.yaw;if(a.mixer)a.mixer.update(dt)}}
};
