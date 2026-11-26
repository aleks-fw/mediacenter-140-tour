import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.module.js';
import {nearestWalkable,walkStep} from './navigation.mjs';

const get=(id)=>document.getElementById(id);
const canvas=get('room'), viewer=get('viewer'), welcome=get('welcome'), status=get('load-status');
const enter=get('enter'), walk=get('walk'), orbit=get('orbit'), hint=get('hint'), actions=get('tour-actions');
const dialog=get('controls'), retry=get('retry');
const mobileWindow=matchMedia('(pointer: coarse)');
const camera=new THREE.PerspectiveCamera(61,1,.028,74);
camera.rotation.order='YXZ';
const world=new THREE.Scene();
world.background=new THREE.Color('#282d26');
world.fog=new THREE.Fog('#282d26',24,49);
const state={mode:'walk',ready:false,engaged:false,yaw:0,pitch:0,pointer:null,lastPoint:null};
let renderer, controls, layout, model, ceiling;
let lastFrame=0;
const keys=new Set(), held=new Map();
const walkingCodes=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);

function fail(message){
  status.textContent=message;
  hint.textContent='Сцена недоступна';
  retry.hidden=false;
  enter.disabled=true;
}
retry.addEventListener('click',()=>location.reload());
get('help').addEventListener('click',()=>{
  if(document.pointerLockElement===canvas) document.exitPointerLock();
  clearInput();
  dialog.showModal();
});
get('close-help').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',(ev)=>{if(ev.target===dialog)dialog.close();});

function clearInput(){
  keys.clear();
  held.clear();
  state.pointer=null;
  viewer.querySelectorAll('.pressed').forEach(b=>b.classList.remove('pressed'));
}
function showHint(){
  if(!state.ready)return;
  if(state.mode==='orbit'){
    hint.textContent=mobileWindow.matches?'Проведи пальцем для вращения · Щипок для масштаба':'Перетащи модель для вращения · Колёсико для масштаба';
  }else if(mobileWindow.matches){
    hint.textContent='Проведи пальцем для обзора · Стрелки для ходьбы';
  }else if(document.pointerLockElement===canvas){
    hint.textContent='W/A/S/D или стрелки · Мышь для обзора · Esc для выхода';
  }else{
    hint.textContent='W/A/S/D или стрелки · Перетаскивай мышью для обзора';
  }
}
function resize(){
  if(!renderer)return;
  const {clientWidth:w,clientHeight:h}=viewer;
  if(!w||!h)return;
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  camera.fov=w/h<.86?68:61;
  camera.updateProjectionMatrix();
}
function putCamera(position,target){
  const [x,z]=nearestWalkable(...position,layout);
  state.yaw=Math.atan2(x-target[0],z-target[1]);
  state.pitch=-.055;
  camera.position.set(x,1.64,z);
  camera.rotation.set(state.pitch,state.yaw,0,'YXZ');
}
function startSpot(name='table'){
  const v=layout.views[name]??layout.views.table;
  putCamera(v.position,v.target);
}
function engage(){
  state.engaged=true;
  document.body.dataset.engaged='true';
  welcome.hidden=true;
  actions.hidden=false;
}
function lockMouse(){
  if(mobileWindow.matches||typeof canvas.requestPointerLock!=='function')return;
  try{
    const opening=canvas.requestPointerLock();
    opening?.catch(showHint);
  }catch{
    showHint();
  }
}
function setMode(mode,requestLock=false){
  if(!state.ready)return;
  const changed=state.mode!==mode;
  state.mode=mode;
  clearInput();
  engage();
  document.body.dataset.mode=mode;
  walk.setAttribute('aria-pressed',String(mode==='walk'));
  orbit.setAttribute('aria-pressed',String(mode==='orbit'));
  controls.enabled=mode==='orbit';
  if(ceiling)ceiling.visible=mode==='walk';
  if(mode==='orbit'){
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    const xs=layout.floor.map(p=>p[0]),zs=layout.floor.map(p=>p[1]);
    const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
    controls.target.set(x,.07,z);
    camera.position.set(x+7.7,11.6,z+8.2);
    controls.update();
  }else{
    if(changed)startSpot();
    canvas.focus({preventScroll:true});
    if(requestLock)lockMouse();
  }
  showHint();
}
enter.addEventListener('click',()=>setMode('walk',true));
walk.addEventListener('click',()=>setMode('walk',true));
orbit.addEventListener('click',()=>setMode('orbit'));
get('reset').addEventListener('click',()=>{
  if(!state.ready)return;
  if(state.mode==='orbit')setMode('orbit');
  else{
    startSpot();
    canvas.focus({preventScroll:true});
  }
});
actions.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{
  setMode('walk');
  startSpot(b.dataset.view);
}));
function rotate(dx,dy){
  state.yaw-=dx*.0025;
  state.pitch=THREE.MathUtils.clamp(state.pitch-dy*.0025,-1.46,1.46);
  camera.rotation.set(state.pitch,state.yaw,0,'YXZ');
}
canvas.addEventListener('pointerdown',(ev)=>{
  if(!state.ready||state.mode!=='walk'||!state.engaged||document.pointerLockElement===canvas)return;
  if(ev.pointerType==='mouse'&&ev.button!==0)return;
  if(state.pointer!==null)return;
  state.pointer=ev.pointerId;
  state.lastPoint=[ev.clientX,ev.clientY];
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove',(ev)=>{
  if(state.pointer!==ev.pointerId||state.mode!=='walk')return;
  const [x,y]=state.lastPoint;
  rotate(ev.clientX-x,ev.clientY-y);
  state.lastPoint=[ev.clientX,ev.clientY];
});
['pointerup','pointercancel','lostpointercapture'].forEach(name=>canvas.addEventListener(name,(ev)=>{
  if(state.pointer===ev.pointerId)state.pointer=null;
}));
document.addEventListener('mousemove',(ev)=>{
  if(state.mode==='walk'&&document.pointerLockElement===canvas)rotate(ev.movementX,ev.movementY);
});
document.addEventListener('pointerlockchange',()=>{clearInput();showHint();});
document.addEventListener('pointerlockerror',showHint);
mobileWindow.addEventListener('change',showHint);
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();});
document.addEventListener('keydown',(ev)=>{
  if(!state.engaged||state.mode!=='walk'||dialog.open||!walkingCodes.has(ev.code)||ev.ctrlKey||ev.altKey||ev.metaKey)return;
  if(ev.target instanceof HTMLInputElement||ev.target instanceof HTMLTextAreaElement||ev.target?.isContentEditable)return;
  ev.preventDefault();
  keys.add(ev.code);
});
document.addEventListener('keyup',(ev)=>keys.delete(ev.code));
get('pad').querySelectorAll('button').forEach(b=>{
  b.addEventListener('pointerdown',(ev)=>{
    ev.preventDefault();
    held.set(ev.pointerId,b.dataset.key);
    b.classList.add('pressed');
    b.setPointerCapture(ev.pointerId);
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(name=>b.addEventListener(name,(ev)=>{
    held.delete(ev.pointerId);
    b.classList.remove('pressed');
  }));
});

function move(dt){
  const pressed=(...set)=>set.some(code=>keys.has(code)||[...held.values()].includes(code));
  const f=Number(pressed('KeyW','ArrowUp'))-Number(pressed('KeyS','ArrowDown'));
  const r=Number(pressed('KeyD','ArrowRight'))-Number(pressed('KeyA','ArrowLeft'));
  if(!f&&!r)return;
  const step=(pressed('ShiftLeft','ShiftRight')?2.55:1.55)*dt/(f&&r?Math.SQRT2:1);
  const sin=Math.sin(state.yaw),cos=Math.cos(state.yaw);
  const dx=(r*cos-f*sin)*step;
  const dz=(-r*sin-f*cos)*step;
  const [x,z]=walkStep(camera.position.x,camera.position.z,dx,dz,layout);
  camera.position.set(x,1.64,z);
}
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(.045,(now-lastFrame)/1000);
  lastFrame=now;
  if(state.engaged&&state.mode==='walk'&&!dialog.open)move(dt);
  if(state.engaged&&state.mode==='orbit')controls.update();
  renderer.render(world,camera);
}
function fill(){
  const sky=new THREE.HemisphereLight('#fff3df','#9c978b',2.12);
  world.add(sky);
  const direction=new THREE.DirectionalLight('#fff2dd',2.05);
  direction.position.set(-2.7,7.8,-2.65);
  direction.target.position.set(.3,0,.4);
  world.add(direction,direction.target);
  direction.castShadow=true;
  direction.shadow.mapSize.set(1024,1024);
  Object.assign(direction.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:20});
  direction.shadow.bias=-.00018;
  direction.shadow.normalBias=.028;
  const side=new THREE.DirectionalLight('#d3e7ff',.45);
  side.position.set(-7,3,2);
  world.add(side);
}

async function init(){
  try{
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  }catch{
    fail('Этот браузер не смог включить 3D. Попробуй открыть ссылку в другом браузере.');
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobileWindow.matches?1.35:1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  renderer.shadowMap.enabled=!mobileWindow.matches;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  controls=new OrbitControls(camera,canvas);
  controls.enabled=false;
  controls.enableDamping=true;
  controls.enablePan=false;
  controls.minDistance=6.5;
  controls.maxDistance=24;
  controls.maxPolarAngle=1.52;
  new ResizeObserver(resize).observe(viewer);
  canvas.addEventListener('webglcontextlost',(ev)=>{
    ev.preventDefault();
    state.ready=false;
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    welcome.hidden=false;
    actions.hidden=true;
    document.body.dataset.ready='false';
    fail('Пропало соединение с 3D-графикой. Попробуй загрузить сцену снова.');
  });
  resize();
  fill();
  try{
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const sceneRequest=loader.loadAsync('./assets/room.glb',(ev)=>{
      if(ev.total>0)status.textContent='Загружаю модель… '+Math.min(99,Math.round(100*ev.loaded/ev.total))+'%';
    });
    const mapRequest=fetch('./assets/room.json').then(r=>{
      if(!r.ok)throw new Error('Room layout unavailable');
      return r.json();
    });
    const [gltf,config]=await Promise.all([sceneRequest,mapRequest]);
    layout=config;
    model=gltf.scene;
    ceiling=model.getObjectByName('Ceiling');
    model.traverse((o)=>{
      if(!o.isMesh)return;
      o.receiveShadow=true;
      o.castShadow=o.parent!==ceiling&&!o.material.transparent;
    });
    world.add(model);
    startSpot();
    state.ready=true;
    document.body.dataset.ready='true';
    status.textContent=mobileWindow.matches?'Проведи пальцем, чтобы осмотреться.':'Мышь для обзора, W/A/S/D или стрелки для ходьбы.';
    enter.disabled=walk.disabled=orbit.disabled=false;
    showHint();
    renderer.render(world,camera);
    requestAnimationFrame(animate);
  }catch(error){
    console.error(error);
    fail('Модель не загрузилась. Проверь подключение и попробуй ещё раз.');
  }
}
init();
