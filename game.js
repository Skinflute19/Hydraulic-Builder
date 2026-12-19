import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
window.__HYDRO_BOOTED = true;

const $=id=>document.getElementById(id);
const canvas=$('world');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x061019);
scene.fog=new THREE.FogExp2(0x061019,0.018);
const camera=new THREE.PerspectiveCamera(48,1,.05,150);
camera.position.set(8,7,9);
const controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI*.49;controls.minDistance=2;controls.maxDistance=28;controls.target.set(0,1,0);

scene.add(new THREE.HemisphereLight(0xbfe9ff,0x17202a,2.4));
const sun=new THREE.DirectionalLight(0xffffff,2.8);sun.position.set(7,12,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
const rim=new THREE.PointLight(0x4edcff,18,16,2);rim.position.set(-5,4,-4);scene.add(rim);

const root3D=new THREE.Group();scene.add(root3D);
const roomGroup=new THREE.Group(),pipeGroup=new THREE.Group(),partGroup=new THREE.Group(),helperGroup=new THREE.Group(),flowGroup=new THREE.Group();
root3D.add(roomGroup,pipeGroup,partGroup,helperGroup,flowGroup);

const grid=new THREE.GridHelper(30,60,0x2e6e87,0x16303e);grid.material.opacity=.38;grid.material.transparent=true;scene.add(grid);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(30,30),new THREE.MeshStandardMaterial({color:0x09141d,roughness:.93,metalness:.02}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.position.y=-.012;scene.add(ground);

const catalog=[
 {id:'reservoir',name:'Reservoir / basin',cat:'Flow',icon:'▱',color:0x4da8c8,k:.4,variants:['80 L','150 L','300 L']},
 {id:'pump',name:'Circulation pump',cat:'Flow',icon:'◉',color:0x63d5ff,k:1.2,variants:['2,000 L/h','4,000 L/h','8,000 L/h']},
 {id:'strainer',name:'Intake strainer',cat:'Flow',icon:'▦',color:0x7cc9dc,k:2.0,variants:['Coarse','Fine']},
 {id:'waterfall',name:'Waterfall outlet',cat:'Flow',icon:'≋',color:0x52c7f4,k:1.5,variants:['Wide lip','Nozzle','Rock spillway']},
 {id:'filter',name:'Mechanical filter',cat:'Filtration',icon:'▤',color:0x74e2a7,k:3.0,variants:['Coarse','Dual stage','Canister']},
 {id:'biofilter',name:'Biofilter',cat:'Filtration',icon:'⬡',color:0x83d08b,k:2.2,variants:['Ceramic','Lava rock','Moving bed']},
 {id:'uv',name:'UV-C chamber',cat:'Filtration',icon:'✦',color:0xb582ff,k:2.8,variants:['9 W','18 W','36 W']},
 {id:'valve',name:'Isolation valve',cat:'Control',icon:'◇',color:0xffc45c,k:.9,variants:['Ball','Gate','Butterfly']},
 {id:'check',name:'Check valve',cat:'Control',icon:'▷|',color:0xffb15d,k:2.1,variants:['Swing','Spring']},
 {id:'union',name:'Union / cleanout',cat:'Control',icon:'⊣⊢',color:0xe9c66d,k:.2,variants:['Union','Cleanout cap']},
 {id:'tee',name:'Tee fitting',cat:'Control',icon:'T',color:0x9db3bd,k:1.4,variants:['Equal tee','Reducing tee']},
 {id:'manifold',name:'Manifold',cat:'Control',icon:'⋔',color:0x8fb5c7,k:2.0,variants:['2-way','3-way','4-way']},
 {id:'reducer',name:'Reducer',cat:'Control',icon:'><',color:0x9fb5bf,k:.7,variants:['100→75','75→50','50→40']},
 {id:'vent',name:'Air vent / purge',cat:'Safety',icon:'↑',color:0xff8b76,k:.3,variants:['Manual','Automatic']},
 {id:'overflow',name:'Emergency overflow',cat:'Safety',icon:'↧',color:0xff737d,k:.8,variants:['Standpipe','Weir']},
 {id:'drain',name:'Service drain',cat:'Safety',icon:'↓',color:0xff956a,k:.5,variants:['Ball drain','Hose drain']},
 {id:'gauge',name:'Pressure gauge',cat:'Safety',icon:'◴',color:0xf2d177,k:.15,variants:['0–1 bar','0–2 bar','Digital']},
 {id:'flowmeter',name:'Flow meter',cat:'Safety',icon:'⇥',color:0x72e0d6,k:1.0,variants:['Visual','Digital']}
];
const categories=[...new Set(catalog.map(x=>x.cat))];

let state={
 mode:'room',room:[],roomHeight:2.7,snap:.25,
 pipes:[],currentPipe:null,pipeElevation:2.4,pipeDiameter:75,targetFlow:1400,
 parts:[],selected:null,pumpMaxFlow:4000,pumpMaxHead:5.5,openReturn:true,
 cameraMode:'perspective',score:null,dirty:false
};
let history=[],drawing=false,drawPts=[],selectedPartType=null,dragInfo=null,ghostMesh=null,previewLine=null,roomClosed=false;
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),placePlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
let flowParticles=[];

function snap(v,s=state.snap){return Math.round(v/s)*s}
function pushHistory(){history.push(JSON.stringify(state));if(history.length>30)history.shift()}
function save(){localStorage.setItem('hydroBuilderV3',JSON.stringify(state));state.dirty=false;toast('Project saved')}
function load(){try{const s=JSON.parse(localStorage.getItem('hydroBuilderV3'));if(s){state={...state,...s};return true}}catch{}return false}
function toast(t){const el=$('toast');el.textContent=t;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),1700)}

function worldFromEvent(e,y=0){
 const r=canvas.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1;raycaster.setFromCamera(pointer,camera);placePlane.set(new THREE.Vector3(0,1,0),-y);const p=new THREE.Vector3();return raycaster.ray.intersectPlane(placePlane,p)?p:null;
}
function screenInside(x,y){const r=canvas.getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom}

function clearGroup(g){while(g.children.length){const o=g.children.pop();o.traverse?.(n=>{n.geometry?.dispose?.();if(n.material){(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose?.())}})}}
function cylBetween(a,b,r,mat){const d=new THREE.Vector3().subVectors(b,a),len=d.length();if(len<.001)return null;const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,16,1,false),mat);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());m.castShadow=true;return m}

function buildRoom(){
 clearGroup(roomGroup);if(state.room.length<3)return;
 const pts=state.room.map(p=>new THREE.Vector2(p.x,p.z));const shape=new THREE.Shape(pts);const floorMat=new THREE.MeshStandardMaterial({color:0x123444,roughness:.85,metalness:.05,transparent:true,opacity:.48,side:THREE.DoubleSide});
 const floor=new THREE.Mesh(new THREE.ShapeGeometry(shape),floorMat);floor.rotation.x=-Math.PI/2;floor.position.y=.008;floor.receiveShadow=true;roomGroup.add(floor);
 const wallMat=new THREE.MeshPhysicalMaterial({color:0x5f9db3,transparent:true,opacity:.18,roughness:.2,metalness:.02,side:THREE.DoubleSide,depthWrite:false});
 for(let i=0;i<state.room.length;i++){const a=state.room[i],b=state.room[(i+1)%state.room.length],va=new THREE.Vector3(a.x,state.roomHeight/2,a.z),vb=new THREE.Vector3(b.x,state.roomHeight/2,b.z),len=va.distanceTo(vb);const wall=new THREE.Mesh(new THREE.BoxGeometry(len,state.roomHeight,.055),wallMat.clone());wall.position.copy(va).add(vb).multiplyScalar(.5);wall.rotation.y=-Math.atan2(vb.z-va.z,vb.x-va.x);wall.castShadow=true;roomGroup.add(wall)}
}

function buildPipes(){
 clearGroup(pipeGroup);clearGroup(flowGroup);flowParticles=[];
 const outerMat=new THREE.MeshPhysicalMaterial({color:0x8ddfff,transparent:true,opacity:.28,roughness:.05,metalness:.0,clearcoat:1,depthWrite:false});
 const waterMat=new THREE.MeshStandardMaterial({color:0x19aee2,emissive:0x073b50,emissiveIntensity:1.7,transparent:true,opacity:.82});
 state.pipes.forEach((pipe,pi)=>{
   for(let i=1;i<pipe.points.length;i++){
     const a=new THREE.Vector3(pipe.points[i-1].x,pipe.points[i-1].y,pipe.points[i-1].z),b=new THREE.Vector3(pipe.points[i].x,pipe.points[i].y,pipe.points[i].z);const rr=Math.max(.025,pipe.diameter/2000);
     const outer=cylBetween(a,b,rr,outerMat.clone());const water=cylBetween(a,b,rr*.58,waterMat.clone());if(outer){outer.userData={kind:'pipe',pipeIndex:pi};pipeGroup.add(outer)}if(water)pipeGroup.add(water);
   }
   if(pipe.points.length>1){const count=Math.min(18,Math.max(5,Math.round(polylineLength(pipe.points)*1.2)));for(let j=0;j<count;j++){const mesh=new THREE.Mesh(new THREE.SphereGeometry(.025,8,8),new THREE.MeshBasicMaterial({color:0xbdf6ff}));mesh.userData={pipeIndex:pi,t:j/count};flowGroup.add(mesh);flowParticles.push(mesh)}}
 });
}
function polylineLength(points){let s=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];s+=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)}return s}
function pointAlong(points,t){if(points.length<2)return null;const total=polylineLength(points);let d=t*total;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],seg=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);if(d<=seg){const u=seg?d/seg:0;return new THREE.Vector3(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u,a.z+(b.z-a.z)*u)}d-=seg}const p=points.at(-1);return new THREE.Vector3(p.x,p.y,p.z)}

function partGeometry(type){
 switch(type){
  case'reservoir':return new THREE.BoxGeometry(1.1,.55,.8);
  case'pump':return new THREE.CylinderGeometry(.25,.25,.45,18);
  case'uv':return new THREE.CylinderGeometry(.12,.12,.9,14);
  case'valve':case'check':case'union':case'reducer':return new THREE.CylinderGeometry(.14,.14,.42,14);
  case'gauge':return new THREE.CylinderGeometry(.2,.2,.09,18);
  case'manifold':return new THREE.BoxGeometry(.7,.22,.28);
  case'waterfall':return new THREE.BoxGeometry(.8,.18,.35);
  default:return new THREE.BoxGeometry(.48,.4,.48);
 }
}
function createPartMesh(part,ghost=false){const c=catalog.find(x=>x.id===part.type)||catalog[0];const mat=new THREE.MeshStandardMaterial({color:c.color,roughness:.35,metalness:.25,transparent:ghost,opacity:ghost?.55:1});const m=new THREE.Mesh(partGeometry(part.type),mat);m.castShadow=true;m.receiveShadow=true;m.position.set(part.x,part.y,part.z);m.rotation.y=part.rot||0;m.userData={kind:'part',id:part.id,type:part.type};if(part.type==='uv')m.rotation.z=Math.PI/2;if(part.type==='gauge')m.rotation.x=Math.PI/2;return m}
function buildParts(){clearGroup(partGroup);state.parts.forEach(p=>partGroup.add(createPartMesh(p,false)))}
function rebuild(){buildRoom();buildPipes();buildParts();updateHUD()}

function setMode(mode){
 state.mode=mode;document.querySelectorAll('.tool').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
 $('partsDrawer').classList.toggle('hidden',mode!=='parts');$('elevationHud').classList.toggle('hidden',mode!=='pipe');$('inspectDrawer').classList.add('hidden');controls.enabled=mode==='inspect';
 if(mode==='room'){setTopCamera();$('hint').textContent='Draw the room footprint with one finger. Lift to build the walls.'}
 if(mode==='pipe'){$('hint').textContent='Draw a pipe route. Use PIPE HEIGHT to move it vertically.'}
 if(mode==='parts'){$('hint').textContent='Drag equipment from the inventory into the room.'}
 if(mode==='inspect'){$('hint').textContent='Orbit with one finger. Pinch to zoom. Tap equipment to inspect.'}
}
function setTopCamera(){camera.position.set(0,15,.01);controls.target.set(0,0,0);camera.lookAt(0,0,0);controls.update()}
function setPerspective(){camera.position.set(8,6.2,8);controls.target.set(0,1,0);camera.lookAt(0,1,0);controls.update()}
function toggleCamera(){if(state.cameraMode==='perspective'){state.cameraMode='top';setTopCamera()}else{state.cameraMode='perspective';setPerspective()}toast(state.cameraMode==='top'?'Top camera':'Perspective camera')}

function simplify(points,min=.18){const out=[];for(const p of points){const q=out.at(-1);if(!q||p.distanceTo(q)>=min)out.push(p)}return out}
function smartOrthogonal(points){if(points.length<2)return points;const out=[points[0].clone()];for(let i=1;i<points.length;i++){const prev=out.at(-1),p=points[i].clone();const dx=Math.abs(p.x-prev.x),dz=Math.abs(p.z-prev.z);if(dx>dz)p.z=prev.z;else p.x=prev.x;if(p.distanceTo(prev)>.12)out.push(p)}return out}
function drawPreview(points,color=0x55d9ff){if(previewLine){helperGroup.remove(previewLine);previewLine.geometry.dispose();previewLine.material.dispose();previewLine=null}if(points.length<2)return;const geo=new THREE.BufferGeometry().setFromPoints(points);previewLine=new THREE.Line(geo,new THREE.LineBasicMaterial({color,linewidth:2}));previewLine.position.y+=.015;helperGroup.add(previewLine)}

canvas.addEventListener('pointerdown',e=>{
 if(state.mode==='inspect'){selectAt(e);return}
 if(state.mode==='parts'&&selectedPartType){placeSelectedAt(e);return}
 if(!['room','pipe'].includes(state.mode))return;
 pushHistory();drawing=true;drawPts=[];canvas.setPointerCapture?.(e.pointerId);const y=state.mode==='pipe'?state.pipeElevation:0;const p=worldFromEvent(e,y);if(p){p.x=snap(p.x);p.z=snap(p.z);p.y=y;drawPts=[p];drawPreview(drawPts,state.mode==='room'?0x67e3a0:0x55d9ff)}
});
canvas.addEventListener('pointermove',e=>{
 if(!drawing)return;const y=state.mode==='pipe'?state.pipeElevation:0,p=worldFromEvent(e,y);if(!p)return;p.x=snap(p.x);p.z=snap(p.z);p.y=y;const q=drawPts.at(-1);if(!q||p.distanceTo(q)>.14){drawPts.push(p);drawPreview(drawPts,state.mode==='room'?0x67e3a0:0x55d9ff)}
});
function finishDraw(){
 if(!drawing)return;drawing=false;
 let pts=simplify(drawPts,.2);if(state.mode==='room'){
   if(pts.length>=3){pts=smartOrthogonal(pts);if(pts.length>=3){state.room=pts.map(p=>({x:p.x,z:p.z}));roomClosed=true;state.dirty=true;setPerspective();rebuild();toast('Room built')}}
 }else if(state.mode==='pipe'){
   if(pts.length>=2){pts=smartOrthogonal(pts);const pipe={id:crypto.randomUUID?.()||String(Date.now()),diameter:state.pipeDiameter,flow:state.targetFlow,points:pts.map(p=>({x:p.x,y:state.pipeElevation,z:p.z}))};state.pipes.push(pipe);state.currentPipe=pipe.id;state.dirty=true;rebuild();toast('Pipe run added')}
 }
 drawPts=[];drawPreview([]);
}
canvas.addEventListener('pointerup',finishDraw);canvas.addEventListener('pointercancel',finishDraw);

function selectAt(e){const r=canvas.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1;raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(partGroup.children,true)[0];if(!hit)return;const id=hit.object.userData.id;state.selected=id;openInspector(id)}
function openInspector(id){const p=state.parts.find(x=>x.id===id);if(!p)return;const c=catalog.find(x=>x.id===p.type);$('inspectName').textContent=c.name.toUpperCase();$('inspectSub').textContent=c.cat+' · '+(p.variant||c.variants[0]);$('inspectDrawer').classList.remove('hidden');$('inspectBody').innerHTML=`<div class="inspectHero">${c.icon}</div><div class="field"><label><span>Elevation</span><b id="partElevVal">${p.y.toFixed(2)} m</b></label><input id="partElev" type="range" min="0" max="${state.roomHeight}" step="0.05" value="${p.y}"></div><div class="field"><label><span>Variant</span></label><div class="chips">${c.variants.map(v=>`<button data-variant="${v}" class="${v===(p.variant||c.variants[0])?'active':''}">${v}</button>`).join('')}</div></div><div class="actionRow"><button id="rotatePart">Rotate 45°</button><button id="snapPipe">Snap to pipe</button></div><div class="actionRow"><button id="deletePart" class="danger">Delete</button></div>`;
 $('partElev').addEventListener('input',ev=>{p.y=Number(ev.target.value);$('partElevVal').textContent=p.y.toFixed(2)+' m';state.dirty=true;buildParts()});
 $('inspectBody').querySelectorAll('[data-variant]').forEach(b=>b.addEventListener('click',()=>{p.variant=b.dataset.variant;state.dirty=true;openInspector(id);toast('Variant changed')}));
 $('rotatePart').addEventListener('click',()=>{p.rot=(p.rot||0)+Math.PI/4;state.dirty=true;buildParts()});
 $('snapPipe').addEventListener('click',()=>{const nearest=findNearestPipePoint(p);if(nearest){p.x=nearest.x;p.y=nearest.y;p.z=nearest.z;state.dirty=true;buildParts();openInspector(id);toast('Snapped to nearest pipe')}});
 $('deletePart').addEventListener('click',()=>{pushHistory();state.parts=state.parts.filter(x=>x.id!==id);$('inspectDrawer').classList.add('hidden');state.dirty=true;rebuild();toast('Part removed')});
}
function findNearestPipePoint(p){let best=null,dist=Infinity;for(const pipe of state.pipes)for(const q of pipe.points){const d=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);if(d<dist){dist=d;best=q}}return best}

function setupParts(){
 $('partTabs').innerHTML=categories.map((c,i)=>`<button class="${i?'':'active'}" data-cat="${c}">${c}</button>`).join('');let cat=categories[0];
 const render=()=>{$('partsGrid').innerHTML=catalog.filter(p=>p.cat===cat).map(p=>`<button class="partCard" data-type="${p.id}"><span class="partIcon">${p.icon}</span><b>${p.name}</b><small>${p.variants[0]}</small></button>`).join('');$('partsGrid').querySelectorAll('.partCard').forEach(b=>{b.addEventListener('pointerdown',startPartDrag);b.addEventListener('click',()=>{selectedPartType=b.dataset.type;toast('Tap the room to place '+catalog.find(x=>x.id===selectedPartType).name)})})};
 $('partTabs').addEventListener('click',e=>{const b=e.target.closest('[data-cat]');if(!b)return;cat=b.dataset.cat;$('partTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));render()});render();
}
function startPartDrag(e){e.preventDefault();const card=e.currentTarget,type=card.dataset.type,c=catalog.find(x=>x.id===type);card.classList.add('dragging');const g=document.createElement('div');g.className='dragGhost';g.textContent=c.icon;document.body.appendChild(g);dragInfo={type,card,ghost:g};moveGhost(e);window.addEventListener('pointermove',moveGhost);window.addEventListener('pointerup',finishPartDrag,{once:true})}
function moveGhost(e){if(!dragInfo)return;dragInfo.ghost.style.left=e.clientX+'px';dragInfo.ghost.style.top=e.clientY+'px';if(screenInside(e.clientX,e.clientY)){const p=worldFromClient(e.clientX,e.clientY,0);show3DGhost(dragInfo.type,p)}else hide3DGhost()}
function worldFromClient(x,y,height){const r=canvas.getBoundingClientRect();pointer.x=((x-r.left)/r.width)*2-1;pointer.y=-((y-r.top)/r.height)*2+1;raycaster.setFromCamera(pointer,camera);placePlane.set(new THREE.Vector3(0,1,0),-height);const p=new THREE.Vector3();return raycaster.ray.intersectPlane(placePlane,p)?p:null}
function show3DGhost(type,p){if(!p)return;if(ghostMesh)helperGroup.remove(ghostMesh);const temp={type,x:snap(p.x),y:.22,z:snap(p.z),rot:0};ghostMesh=createPartMesh(temp,true);helperGroup.add(ghostMesh)}
function hide3DGhost(){if(ghostMesh){helperGroup.remove(ghostMesh);ghostMesh=null}}
function finishPartDrag(e){if(!dragInfo)return;dragInfo.card.classList.remove('dragging');dragInfo.ghost.remove();window.removeEventListener('pointermove',moveGhost);if(screenInside(e.clientX,e.clientY)){const p=worldFromClient(e.clientX,e.clientY,0);if(p)placePart(dragInfo.type,p)}hide3DGhost();dragInfo=null}
function placeSelectedAt(e){const p=worldFromEvent(e,0);if(p)placePart(selectedPartType,p)}
function placePart(type,p){pushHistory();const c=catalog.find(x=>x.id===type);state.parts.push({id:crypto.randomUUID?.()||String(Date.now()+Math.random()),type,x:snap(p.x),y:type==='vent'?Math.min(state.roomHeight,state.pipeElevation):.22,z:snap(p.z),rot:0,variant:c.variants[0]});state.dirty=true;buildParts();updateHUD();toast(c.name+' installed')}

function metrics(){
 let len=0,vol=0,weightedV=0,flows=0,fric=0,maxY=0;const partK=state.parts.reduce((s,p)=>s+(catalog.find(c=>c.id===p.type)?.k||0),0);
 state.pipes.forEach(pipe=>{const L=polylineLength(pipe.points),d=pipe.diameter/1000,q=pipe.flow/1000/3600,A=Math.PI*d*d/4,v=A?q/A:0;len+=L;vol+=L*A*1000;weightedV+=v*pipe.flow;flows+=pipe.flow;fric+=.02*(L/Math.max(d,.001))*(v*v/(2*9.81));pipe.points.forEach(p=>maxY=Math.max(maxY,p.y))});
 const avgV=flows?weightedV/flows:0;const kLoss=partK*(avgV*avgV/(2*9.81));const staticHead=state.openReturn?maxY:0;const head=fric+kLoss+staticHead;const op=operatingFlow(head,flows||state.targetFlow);return{len,vol,avgV,flows,fric,kLoss,staticHead,head,op,maxY}
}
function operatingFlow(head,target){const maxF=state.pumpMaxFlow,maxH=state.pumpMaxHead;if(maxF<=0||maxH<=0)return 0;const pump=Math.max(0,maxF*(1-head/maxH));return Math.min(Math.max(0,pump),target||pump)}
function runTest(){
 const m=metrics(),has=t=>state.parts.some(p=>p.type===t),req=['reservoir','pump','strainer','filter','valve','check','union','overflow','vent'],missing=req.filter(x=>!has(x));let score=100-missing.length*7;const msgs=[];
 if(state.room.length<3){score-=8;msgs.push(['bad','No enclosed room has been built.'])}
 if(!state.pipes.length){score-=22;msgs.push(['bad','No pipe network exists.'])}
 if(m.avgV>2){score-=10;msgs.push(['bad','Flow velocity is high; expect noise, pressure loss and aggressive movement.'])}else if(m.avgV>0.15&&m.avgV<1.5)msgs.push(['good','Pipe velocity is in a comfortable conceptual range.']);
 if(m.avgV>0&&m.avgV<.08){score-=6;msgs.push(['','Very low velocity may allow debris and biofilm to settle.'])}
 if(!has('overflow'))msgs.push(['bad','No emergency overflow path.']);if(!has('vent'))msgs.push(['','No high-point air purge. Air locking is possible.']);if(!has('union'))msgs.push(['','No cleanout/union. Future-you will hate current-you.']);if(!has('strainer'))msgs.push(['','No intake strainer before the pump.']);
 if(has('uv'))msgs.push(['good','UV-C stage is installed for water-column algae control.']);if(has('flowmeter'))msgs.push(['good','Flow monitoring is installed.']);if(has('gauge'))msgs.push(['good','Pressure monitoring is installed.']);
 if(m.head>=state.pumpMaxHead){score-=18;msgs.push(['bad','Selected pump cannot overcome estimated total dynamic head.'])}else if(m.op>0)msgs.push(['good',`Estimated operating flow ≈ ${Math.round(m.op)} L/h.`]);
 if(state.openReturn)msgs.push(['',`Open waterfall return adds roughly ${m.staticHead.toFixed(1)} m of static elevation head.`]);else msgs.push(['good','Flooded closed-loop mode removes most elevation head after priming.']);
 score=Math.max(0,Math.min(100,Math.round(score)));state.score=score;const grade=score>=90?'STABLE CONCEPT':score>=75?'PROMISING':score>=55?'NEEDS WORK':'HIGH RISK';
 $('bigScore').textContent=score;$('testGrade').textContent=grade;$('testLen').textContent=m.len.toFixed(1)+' m';$('testVol').textContent=m.vol.toFixed(0)+' L';$('testVel').textContent=m.avgV.toFixed(2)+' m/s';$('testOpFlow').textContent=Math.round(m.op)+' L/h';$('testMessages').innerHTML=(missing.length?`<div class="msg bad"><b>Missing:</b> ${missing.map(x=>catalog.find(c=>c.id===x).name).join(', ')}</div>`:'')+msgs.map(([cl,t])=>`<div class="msg ${cl}">${t}</div>`).join('');$('testPanel').classList.remove('hidden');updateHUD();
}
function updateHUD(){const m=metrics();$('flowRead').textContent=Math.round(m.op||m.flows)+' L/h';$('headRead').textContent=m.head.toFixed(1)+' m';$('scoreRead').textContent=state.score==null?'—':state.score+'/100';$('elevRead').textContent=state.pipeElevation.toFixed(2)+' m';$('elevSlider').max=state.roomHeight.toFixed(2);$('elevSlider').value=Math.min(state.pipeElevation,state.roomHeight)}

function loadDemo(){
 state={...state,mode:'inspect',roomHeight:2.8,room:[{x:-4.7,z:-3.2},{x:4.8,z:-3.2},{x:4.8,z:3.3},{x:-4.7,z:3.3}],pipes:[
  {id:'main',diameter:100,flow:1800,points:[{x:-3.8,y:.25,z:2.5},{x:-3.8,y:2.45,z:2.5},{x:3.7,y:2.45,z:2.5},{x:3.7,y:2.45,z:-2.4},{x:2.6,y:.7,z:-2.4},{x:-2.6,y:.35,z:-2.4},{x:-3.8,y:.25,z:2.5}]},
  {id:'cab',diameter:75,flow:700,points:[{x:-1.6,y:2.15,z:2.5},{x:1.8,y:2.15,z:2.5},{x:1.8,y:2.15,z:.7}]}
 ],parts:[
  {id:'r',type:'reservoir',x:-3.1,y:.28,z:2.3,rot:0,variant:'150 L'},{id:'p',type:'pump',x:-2.1,y:.24,z:2.3,rot:0,variant:'4,000 L/h'},{id:'s',type:'strainer',x:-2.65,y:.22,z:2.3,rot:0,variant:'Coarse'},{id:'c',type:'check',x:-1.45,y:.25,z:2.3,rot:Math.PI/2,variant:'Swing'},{id:'f',type:'filter',x:-.7,y:.25,z:2.3,rot:0,variant:'Dual stage'},{id:'u',type:'uv',x:.15,y:.32,z:2.3,rot:0,variant:'18 W'},{id:'v',type:'valve',x:-3.8,y:1.2,z:2.5,rot:0,variant:'Ball'},{id:'un',type:'union',x:0,y:2.45,z:2.5,rot:Math.PI/2,variant:'Union'},{id:'ve',type:'vent',x:2.4,y:2.5,z:2.5,rot:0,variant:'Automatic'},{id:'o',type:'overflow',x:2.9,y:.25,z:-2.35,rot:0,variant:'Weir'},{id:'fm',type:'flowmeter',x:1.0,y:2.45,z:2.5,rot:0,variant:'Digital'},{id:'g',type:'gauge',x:-2.2,y:2.45,z:2.5,rot:0,variant:'Digital'},{id:'w',type:'waterfall',x:2.9,y:.65,z:-2.35,rot:0,variant:'Rock spillway'}
 ],score:null,dirty:true};
 rebuild();setMode('inspect');setPerspective();controls.enabled=true;runTest();$('testPanel').classList.add('hidden');toast('Aquascape demo loaded')
}

function newProject(){state={...state,room:[],pipes:[],parts:[],selected:null,score:null,dirty:false,mode:'room'};history=[];rebuild();setMode('room');setTopCamera();toast('New project')}
function exportJSON(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='HydroBuilder-V3-project.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function importJSON(file){try{const obj=JSON.parse(await file.text());state={...state,...obj,dirty:true};rebuild();setMode('inspect');setPerspective();toast('Project imported')}catch{toast('Could not import project')}}

function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
window.addEventListener('resize',resize);resize();

function animate(t){requestAnimationFrame(animate);controls.update();const secs=t*.001;for(const p of flowParticles){const pipe=state.pipes[p.userData.pipeIndex];if(!pipe)continue;const speed=Math.max(.03,Math.min(.35,(pipe.flow||1000)/7000));p.userData.t=(p.userData.t+speed/180)%1;const pos=pointAlong(pipe.points,(p.userData.t+secs*speed)%1);if(pos)p.position.copy(pos)}renderer.render(scene,camera)}requestAnimationFrame(animate);

// HUD events
$('cameraBtn').addEventListener('click',toggleCamera);$('undoBtn').addEventListener('click',()=>{if(!history.length)return;state=JSON.parse(history.pop());rebuild();setMode(state.mode||'inspect');toast('Undone')});$('saveBtn').addEventListener('click',save);
document.querySelectorAll('.tool').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.mode==='test'){runTest();return}setMode(b.dataset.mode)}));
$('closeParts').addEventListener('click',()=>setMode('inspect'));$('closeInspect').addEventListener('click',()=>$('inspectDrawer').classList.add('hidden'));$('closeTest').addEventListener('click',()=>$('testPanel').classList.add('hidden'));
$('elevSlider').addEventListener('input',e=>{state.pipeElevation=Number(e.target.value);updateHUD()});document.querySelectorAll('[data-e]').forEach(b=>b.addEventListener('click',()=>{state.pipeElevation=Math.min(state.roomHeight,Number(b.dataset.e));updateHUD()}));
$('menuBtn').addEventListener('click',()=>$('projectMenu').classList.remove('hidden'));$('closeMenu').addEventListener('click',()=>$('projectMenu').classList.add('hidden'));$('newBtn').addEventListener('click',()=>{newProject();$('projectMenu').classList.add('hidden')});$('demoBtn').addEventListener('click',()=>{loadDemo();$('projectMenu').classList.add('hidden')});$('exportBtn').addEventListener('click',exportJSON);$('importFile').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importJSON(f);e.target.value=''});$('clearSaveBtn').addEventListener('click',()=>{localStorage.removeItem('hydroBuilderV3');toast('Saved project deleted')});
$('newProject').addEventListener('click',()=>{$('splash').classList.add('hidden');newProject()});$('demoProject').addEventListener('click',()=>{$('splash').classList.add('hidden');loadDemo()});

setupParts();
if(load()){$('splash').classList.add('hidden');rebuild();setMode('inspect');setPerspective();toast('Saved project restored')}else{rebuild();setTopCamera();setMode('room')}
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
