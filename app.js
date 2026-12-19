(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('designCanvas');
  const ctx = canvas.getContext('2d');
  const wrap = $('canvasWrap');
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const catalog = [
    ['reservoir','Reservoir','▰',3],['pump','Pump','◉',3],['strainer','Intake strainer','⌗',2],['filter','Mechanical filter','▤',2],
    ['uv','UV-C chamber','✦',1],['valve','Isolation valve','◇',2],['check','Check valve','▷|',2],['union','Union / cleanout','⊣⊢',2],
    ['overflow','Emergency overflow','↧',3],['vent','Air vent','↑',2],['gauge','Pressure gauge','◴',1],['flowmeter','Flow meter','⇥',1],
    ['reducer','Reducer','><',1],['tee','Tee','⊥',1],['manifold','Manifold','≡',2],['drain','Drain','⌄',2],['bypass','Bypass valve','↪',2]
  ].map(([id,name,icon,weight])=>({id,name,icon,weight}));

  let state = {
    mode:'room', view:'2d', room:[], runs:[], currentRun:0, parts:[], selectedPart:null, selectedObject:null,
    roomHeight:2.7, gridScale:0.5, yaw:32, pitch:38, openReturn:true, pumpMaxFlow:4000, pumpMaxHead:5.5,
    dirty:false
  };
  const history=[];
  let drawing=false, stroke=[], pointerId=null, dragPartType=null, draggingPlacedPart=null, lastTap=0;

  function cloneState(){ return JSON.parse(JSON.stringify(state)); }
  function pushHistory(){ history.push(cloneState()); if(history.length>50) history.shift(); }
  function markDirty(){ state.dirty=true; $('saveState').textContent='Unsaved changes'; }
  function saveLocal(silent=false){ localStorage.setItem('hydroHomeV2', JSON.stringify(state)); state.dirty=false; $('saveState').textContent='Saved on this iPad'; if(!silent) toast('Project saved locally'); }
  function loadLocal(){ try{const raw=localStorage.getItem('hydroHomeV2'); if(raw){state={...state,...JSON.parse(raw)}; return true;}}catch{} return false; }

  function currentRun(){
    if(!state.runs.length){ state.runs.push({name:'Run 1',points:[],diameterMM:75,flowLh:1200,elevationM:2.4}); state.currentRun=0; }
    return state.runs[Math.max(0,Math.min(state.currentRun,state.runs.length-1))];
  }

  function setupPalette(){
    const p=$('partsPalette'); p.innerHTML='';
    catalog.forEach(item=>{
      const b=document.createElement('button'); b.type='button'; b.className='partButton'; b.dataset.id=item.id;
      b.innerHTML=`<span class="icon">${item.icon}</span><span class="name">${item.name}</span>`;
      b.addEventListener('click',()=>{state.selectedPart=item.id; setMode('parts'); refreshControls(); toast(`${item.name}: tap canvas to place`);});
      b.addEventListener('pointerdown',ev=>{
        if(ev.pointerType==='mouse' && ev.button!==0) return;
        dragPartType=item.id; b.setPointerCapture?.(ev.pointerId);
      });
      b.addEventListener('pointerup',ev=>{
        if(!dragPartType) return; const r=canvas.getBoundingClientRect(); const x=ev.clientX-r.left, y=ev.clientY-r.top;
        if(x>=0&&y>=0&&x<=r.width&&y<=r.height){ pushHistory(); state.parts.push({type:dragPartType,x:x/r.width,y:y/r.height,z:0}); markDirty(); draw(); updateInspector(); }
        dragPartType=null;
      });
      p.appendChild(b);
    });
  }

  function setMode(m){ state.mode=m; refreshControls(); draw(); }
  function setView(v){ state.view=v; $('view3DControls').classList.toggle('hidden',v!=='3d'); refreshControls(); draw(); }

  function refreshControls(){
    document.querySelectorAll('#modeButtons button').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode));
    $('view2DBtn').classList.toggle('active',state.view==='2d'); $('view3DBtn').classList.toggle('active',state.view==='3d');
    document.querySelectorAll('.partButton').forEach(b=>b.classList.toggle('selected',b.dataset.id===state.selectedPart));
    const titles={room:['Room draw','Draw one continuous room footprint with your finger or Apple Pencil.'],pipe:['Plumbing draw','Draw one pipe run at the selected elevation.'],parts:['Parts install','Tap a component, then tap the canvas to place it.'],select:['Select / move','Drag installed parts. Tap a pipe run to make it current.']};
    $('modeTitle').textContent=titles[state.mode][0]; $('modeHint').textContent='— '+titles[state.mode][1];
    $('canvasBadge').textContent=`${state.view.toUpperCase()} · ${titles[state.mode][0]}`;
    $('roomHeight').value=state.roomHeight; $('gridScale').value=state.gridScale; $('yawInput').value=state.yaw; $('pitchInput').value=state.pitch;
    $('openReturn').checked=state.openReturn; $('pumpMaxFlow').value=state.pumpMaxFlow; $('pumpMaxHead').value=state.pumpMaxHead;
    const run=currentRun(); $('pipeDiameter').value=String(run.diameterMM); $('targetFlow').value=run.flowLh;
    const presets=[0.15,0.8,1.4,2.4]; const near=presets.find(v=>Math.abs(v-run.elevationM)<0.01); $('pipeElevationPreset').value=near!=null?String(near):'custom';
    $('customElevationWrap').hidden=near!=null; $('customElevation').value=run.elevationM;
  }

  function resize(){
    const r=wrap.getBoundingClientRect(); const w=Math.max(300,r.width), h=Math.max(300,r.height);
    canvas.width=Math.floor(w*DPR); canvas.height=Math.floor(h*DPR); canvas.style.width=w+'px'; canvas.style.height=h+'px';
    ctx.setTransform(DPR,0,0,DPR,0,0); draw();
  }

  function canvasPoint(ev){ const r=canvas.getBoundingClientRect(); return {x:(ev.clientX-r.left)/r.width, y:(ev.clientY-r.top)/r.height}; }
  function screen(p){ const r=canvas.getBoundingClientRect(); return {x:p.x*r.width,y:p.y*r.height}; }
  function metersPerNorm(){ const r=canvas.getBoundingClientRect(); const pxPerGrid=40; return {mx:(r.width/pxPerGrid)*state.gridScale,my:(r.height/pxPerGrid)*state.gridScale}; }
  function normDistMeters(a,b){ const m=metersPerNorm(); return Math.hypot((b.x-a.x)*m.mx,(b.y-a.y)*m.my); }

  function project3D(p,z=0){
    const r=canvas.getBoundingClientRect(); const m=metersPerNorm(); const xM=(p.x-.5)*m.mx, yM=(p.y-.5)*m.my;
    const yaw=state.yaw*Math.PI/180, pitch=state.pitch*Math.PI/180;
    const xr=xM*Math.cos(yaw)-yM*Math.sin(yaw), yr=xM*Math.sin(yaw)+yM*Math.cos(yaw);
    const scale=Math.min(r.width/Math.max(m.mx,1), r.height/Math.max(m.my+state.roomHeight,1))*0.82;
    return {x:r.width/2+xr*scale, y:r.height*.58-(yr*Math.sin(pitch)+z*Math.cos(pitch))*scale};
  }

  function grid(){
    const r=canvas.getBoundingClientRect(); ctx.clearRect(0,0,r.width,r.height); ctx.fillStyle='#081016'; ctx.fillRect(0,0,r.width,r.height);
    ctx.strokeStyle='rgba(92,123,139,.20)'; ctx.lineWidth=1;
    if(state.view==='2d'){
      const s=40; for(let x=0;x<=r.width;x+=s){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,r.height);ctx.stroke();}
      for(let y=0;y<=r.height;y+=s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(r.width,y);ctx.stroke();}
    }else{
      const extent=12; for(let i=-extent;i<=extent;i++){
        let a=project3D({x:0,y:.5+i/extent/2},0),b=project3D({x:1,y:.5+i/extent/2},0); ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        a=project3D({x:.5+i/extent/2,y:0},0);b=project3D({x:.5+i/extent/2,y:1},0);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      }
    }
  }

  function polygonAreaMeters(points){ if(points.length<3)return 0; const m=metersPerNorm(); let s=0; for(let i=0;i<points.length;i++){const j=(i+1)%points.length;s+=(points[i].x*m.mx)*(points[j].y*m.my)-(points[j].x*m.mx)*(points[i].y*m.my);} return Math.abs(s)/2; }

  function drawRoom(){ if(state.room.length<2)return; ctx.lineJoin='round'; ctx.lineCap='round';
    if(state.view==='2d'){
      ctx.beginPath(); state.room.forEach((p,i)=>{const q=screen(p); i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)}); if(state.room.length>2)ctx.closePath();
      ctx.fillStyle='rgba(120,211,157,.10)';ctx.fill();ctx.strokeStyle='#78d39d';ctx.lineWidth=3;ctx.stroke();
    }else{
      const floor=state.room.map(p=>project3D(p,0)), ceil=state.room.map(p=>project3D(p,state.roomHeight));
      ctx.fillStyle='rgba(120,211,157,.05)';ctx.strokeStyle='rgba(120,211,157,.75)';ctx.lineWidth=2;
      ctx.beginPath();floor.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fill();ctx.stroke();
      ctx.setLineDash([7,6]);ctx.beginPath();ceil.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<floor.length;i++){ctx.beginPath();ctx.moveTo(floor[i].x,floor[i].y);ctx.lineTo(ceil[i].x,ceil[i].y);ctx.strokeStyle='rgba(120,211,157,.3)';ctx.stroke();}
    }
  }

  function drawRuns(){
    state.runs.forEach((run,ri)=>{ if(run.points.length<2)return; ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=ri===state.currentRun?11:8;ctx.strokeStyle=ri===state.currentRun?'#65c9ff':'rgba(101,201,255,.55)';ctx.beginPath();
      run.points.forEach((p,i)=>{const q=state.view==='2d'?screen(p):project3D(p,p.z??run.elevationM);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)});ctx.stroke();
      ctx.lineWidth=3;ctx.strokeStyle='rgba(8,16,22,.8)';ctx.stroke();
    });
  }

  function partScreen(part){ return state.view==='2d'?screen(part):project3D(part,part.z||0); }
  function drawParts(){
    state.parts.forEach((p,i)=>{const q=partScreen(p),item=catalog.find(x=>x.id===p.type);if(!item)return;ctx.fillStyle=state.selectedObject===i?'#234f5d':'#101a21';ctx.strokeStyle=state.selectedObject===i?'#4ac0d8':'#a8bcc6';ctx.lineWidth=2;roundRect(q.x-22,q.y-18,44,36,9,true,true);ctx.fillStyle='#edf4f7';ctx.font='700 15px -apple-system';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(item.icon,q.x,q.y);});
  }
  function roundRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):(ctx.rect(x,y,w,h));if(fill)ctx.fill();if(stroke)ctx.stroke();}

  function drawStroke(){ if(stroke.length<2)return; ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=state.mode==='room'?'rgba(120,211,157,.9)':'rgba(101,201,255,.9)';ctx.lineWidth=state.mode==='room'?4:10;ctx.beginPath();stroke.forEach((p,i)=>{const q=state.view==='2d'?screen(p):project3D(p,state.mode==='pipe'?currentRun().elevationM:0);i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y)});ctx.stroke(); }

  function draw(){ grid(); drawRoom(); drawRuns(); drawParts(); drawStroke(); }

  function simplify(points,minPx=7){ const r=canvas.getBoundingClientRect(); const out=[]; for(const p of points){const q=out[out.length-1]; if(!q||Math.hypot((p.x-q.x)*r.width,(p.y-q.y)*r.height)>=minPx)out.push(p);} return out; }
  function nearestPart(p){ let best=-1,d=999; state.parts.forEach((part,i)=>{const q=partScreen(part),s=screen(p),dd=Math.hypot(q.x-s.x,q.y-s.y); if(dd<d){d=dd;best=i;}}); return d<32?best:-1; }
  function nearestRun(p){ const s=state.view==='2d'?screen(p):project3D(p,currentRun().elevationM); let best=-1,d=999; state.runs.forEach((run,ri)=>run.points.forEach(pt=>{const q=state.view==='2d'?screen(pt):project3D(pt,pt.z??run.elevationM),dd=Math.hypot(q.x-s.x,q.y-s.y);if(dd<d){d=dd;best=ri;}})); return d<30?best:-1; }

  canvas.addEventListener('pointerdown',ev=>{
    if(ev.pointerType==='mouse'&&ev.button!==0)return; ev.preventDefault(); pointerId=ev.pointerId; canvas.setPointerCapture?.(ev.pointerId); const p=canvasPoint(ev); $('coords').textContent=`x ${(p.x*100).toFixed(0)}% · y ${(p.y*100).toFixed(0)}%`;
    if(state.mode==='parts'){ if(state.selectedPart){pushHistory();state.parts.push({type:state.selectedPart,x:p.x,y:p.y,z:0});markDirty();draw();updateInspector();}return; }
    if(state.mode==='select'){ const partIdx=nearestPart(p); if(partIdx>=0){pushHistory();state.selectedObject=partIdx;draggingPlacedPart=partIdx;draw();return;} const runIdx=nearestRun(p); if(runIdx>=0){state.currentRun=runIdx;state.selectedObject=null;refreshControls();draw();return;} return; }
    pushHistory(); drawing=true; stroke=[p];
  },{passive:false});
  canvas.addEventListener('pointermove',ev=>{
    if(ev.pointerId!==pointerId)return; ev.preventDefault(); const p=canvasPoint(ev); $('coords').textContent=`x ${(p.x*100).toFixed(0)}% · y ${(p.y*100).toFixed(0)}%`;
    if(draggingPlacedPart!=null){state.parts[draggingPlacedPart].x=p.x;state.parts[draggingPlacedPart].y=p.y;markDirty();draw();return;}
    if(!drawing)return; const last=stroke[stroke.length-1]; const r=canvas.getBoundingClientRect(); if(Math.hypot((p.x-last.x)*r.width,(p.y-last.y)*r.height)>4){stroke.push(p);draw();}
  },{passive:false});
  function pointerEnd(ev){ if(ev.pointerId!==pointerId)return; ev.preventDefault(); if(draggingPlacedPart!=null){draggingPlacedPart=null;updateInspector();} if(drawing){drawing=false;const pts=simplify(stroke); if(pts.length>2){ if(state.mode==='room'){state.room=pts;} else if(state.mode==='pipe'){const run=currentRun();run.points=pts.map(p=>({...p,z:run.elevationM}));} markDirty(); } stroke=[];draw();updateInspector();} pointerId=null; }
  canvas.addEventListener('pointerup',pointerEnd,{passive:false}); canvas.addEventListener('pointercancel',pointerEnd,{passive:false});

  function pipeMetrics(){
    let totalLength=0,totalVol=0,weightedV=0,flowTotal=0,maxZ=0,minZ=999;
    const details=[];
    state.runs.forEach(run=>{let len=0;for(let i=1;i<run.points.length;i++){len+=normDistMeters(run.points[i-1],run.points[i]);const dz=Math.abs((run.points[i].z??run.elevationM)-(run.points[i-1].z??run.elevationM));len=Math.sqrt(len*len+dz*dz);} const d=run.diameterMM/1000,A=Math.PI*d*d/4,q=run.flowLh/1000/3600,v=A>0?q/A:0,vol=len*A*1000; const re=v*d/1e-6; const eps=1.5e-6; let f=.02; if(re>2300){f=.25/Math.pow(Math.log10(eps/(3.7*d)+5.74/Math.pow(re,.9)),2);} else if(re>0){f=64/re;} const hf=f*(len/Math.max(d,.001))*(v*v/(2*9.81)); totalLength+=len;totalVol+=vol;weightedV+=v*run.flowLh;flowTotal+=run.flowLh;maxZ=Math.max(maxZ,run.elevationM);minZ=Math.min(minZ,run.elevationM);details.push({...run,len,v,hf,vol});});
    const fittingCount=state.parts.filter(p=>['valve','check','filter','uv','reducer','tee','manifold','bypass','strainer','flowmeter'].includes(p.type)).length; const avgV=flowTotal?weightedV/flowTotal:0; const minor=fittingCount*0.55*(avgV*avgV/(2*9.81)); const friction=details.reduce((s,d)=>s+d.hf,0)+minor; const staticHead=state.openReturn?(maxZ||0):0; const tdh=friction+staticHead; return {totalLength,totalVol,avgV,friction,staticHead,tdh,details};
  }
  function pumpFlowAtHead(head){ const H=Number(state.pumpMaxHead)||0,Q=Number(state.pumpMaxFlow)||0;if(H<=0||Q<=0||head>=H)return 0;return Q*Math.sqrt(Math.max(0,1-head/H)); }
  function estimateOperatingPoint(){ const m=pipeMetrics(); let lo=0,hi=Math.max(100,state.pumpMaxFlow||0),best=0; for(let k=0;k<30;k++){const q=(lo+hi)/2;const old=state.runs.map(r=>r.flowLh);const totalTarget=old.reduce((a,b)=>a+b,0)||1;state.runs.forEach((r,i)=>r.flowLh=q*(old[i]/totalTarget));const head=pipeMetrics().tdh;const pump=pumpFlowAtHead(head);state.runs.forEach((r,i)=>r.flowLh=old[i]); if(pump>q){best=q;lo=q}else hi=q;}return best; }

  function updateInspector(){
    const area=polygonAreaMeters(state.room),m=pipeMetrics(); $('roomArea').textContent=area.toFixed(1)+' m²';$('roomVolume').textContent=(area*state.roomHeight).toFixed(1)+' m³';$('pipeLength').textContent=m.totalLength.toFixed(1)+' m';$('pipeWater').textContent=m.totalVol.toFixed(1)+' L';$('velocity').textContent=m.avgV.toFixed(2)+' m/s';$('frictionHead').textContent=m.friction.toFixed(2)+' m';$('staticHead').textContent=m.staticHead.toFixed(2)+' m';$('tdh').textContent=m.tdh.toFixed(2)+' m';
    const counts={};state.parts.forEach(p=>counts[p.type]=(counts[p.type]||0)+1);$('installedParts').innerHTML=Object.keys(counts).length?Object.entries(counts).map(([id,n])=>`${catalog.find(x=>x.id===id)?.name||id}: <strong>${n}</strong>`).join('<br>'):'None yet.';
    $('runSummary').innerHTML=state.runs.some(r=>r.points.length>1)?m.details.filter(d=>d.points.length>1).map((d,i)=>`Run ${i+1}: <strong>${d.len.toFixed(1)} m</strong> · ${d.diameterMM} mm · ${d.flowLh} L/h · ${d.v.toFixed(2)} m/s`).join('<br>'):'No pipe runs yet.';
  }

  function runCheck(){
    const has=t=>state.parts.some(p=>p.type===t), required=['reservoir','pump','filter','valve','check','union','overflow','vent'], missing=required.filter(x=>!has(x)); const m=pipeMetrics(),op=estimateOperatingPoint(); let score=100-missing.length*8; const warnings=[],goods=[];
    if(!state.room.length){score-=8;warnings.push('No room footprint.');}
    if(!state.runs.some(r=>r.points.length>1)){score-=22;warnings.push('No usable pipe run.');}
    if(m.avgV>2){score-=12;warnings.push('Average velocity is high for a quiet decorative loop.');} else if(m.avgV>.15&&m.avgV<1.5)goods.push('Average velocity is in a comfortable conceptual range.');
    if(m.avgV>0&&m.avgV<.08){score-=6;warnings.push('Very low velocity may allow debris to settle.');}
    if(!has('overflow'))warnings.push('No emergency overflow path shown.'); if(!has('vent'))warnings.push('No high-point air vent / purge point shown.'); if(!has('union'))warnings.push('No union or cleanout for service isolation.'); if(!has('valve'))warnings.push('No isolation valve for maintenance zones.'); if(!has('strainer'))warnings.push('No intake strainer before the pump.');
    if(has('uv'))goods.push('UV-C stage included for water-column algae control.'); if(has('flowmeter'))goods.push('Flow monitoring included.'); if(has('gauge'))goods.push('Pressure monitoring included.'); if(has('drain'))goods.push('Drain point included for maintenance.');
    if(op<300&&state.runs.some(r=>r.points.length>1)){score-=15;warnings.push('Selected pump model appears too weak for the estimated system curve.');} else if(op>0)goods.push(`Estimated pump/system operating flow ≈ ${Math.round(op)} L/h.`);
    if(state.openReturn)warnings.push(`Open waterfall return adds about ${m.staticHead.toFixed(1)} m of static head.`); else goods.push('Flooded closed-loop mode removes most static elevation head after priming.');
    const pipeLiters=m.totalVol; const basinPresent=has('reservoir'); if(basinPresent&&pipeLiters>0)warnings.push(`Power-loss drain-back planning should reserve at least the drainable portion of ~${pipeLiters.toFixed(0)} L contained in the pipe network.`);
    score=Math.max(0,Math.min(100,Math.round(score))); const grade=score>=90?'Stable concept':score>=75?'Promising':score>=55?'Needs work':'High risk';
    $('scoreBox').innerHTML=`<div class="scoreHead"><div><div class="muted">V2 stability score</div><div class="scoreNum">${score}/100</div></div><strong>${grade}</strong></div>${missing.length?`<div class="warn" style="margin-top:8px"><strong>Missing:</strong> ${missing.map(id=>catalog.find(x=>x.id===id)?.name).join(', ')}</div>`:''}${warnings.length?`<ul class="warn">${warnings.map(x=>`<li>${x}</li>`).join('')}</ul>`:''}${goods.length?`<ul class="good">${goods.map(x=>`<li>${x}</li>`).join('')}</ul>`:''}`;
  }

  function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),1800);}

  function newRun(){pushHistory();state.runs.push({name:`Run ${state.runs.length+1}`,points:[],diameterMM:Number($('pipeDiameter').value)||75,flowLh:Number($('targetFlow').value)||1200,elevationM:getElevation()});state.currentRun=state.runs.length-1;setMode('pipe');markDirty();refreshControls();draw();updateInspector();toast(`Run ${state.currentRun+1} created`);}
  function getElevation(){const v=$('pipeElevationPreset').value;return v==='custom'?Math.max(0,Number($('customElevation').value)||0):Number(v);}

  function clearCurrent(){pushHistory();if(state.mode==='room')state.room=[]; else if(state.mode==='pipe')currentRun().points=[]; else if(state.mode==='parts')state.parts=[]; else {state.selectedObject=null;}markDirty();draw();updateInspector();}
  function undo(){const prev=history.pop();if(!prev)return;state=prev;markDirty();refreshControls();draw();updateInspector();}
  function exportProject(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='HydroHomeDesigner-project.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);toast('Project exported');}
  async function importProject(file){try{const txt=await file.text(),obj=JSON.parse(txt);pushHistory();state={...state,...obj,dirty:true};refreshControls();draw();updateInspector();toast('Project imported');}catch{toast('Could not import that project file');}}
  function demo(){pushHistory();state.room=[{x:.11,y:.18},{x:.84,y:.17},{x:.88,y:.76},{x:.14,y:.8}];state.runs=[{name:'Main ceiling loop',diameterMM:100,flowLh:1800,elevationM:2.45,points:[{x:.16,y:.73,z:0.2},{x:.16,y:.25,z:2.45},{x:.74,y:.23,z:2.45},{x:.82,y:.55,z:2.45},{x:.76,y:.71,z:.8},{x:.29,y:.74,z:.35},{x:.16,y:.73,z:.2}]},{name:'Cabinet branch',diameterMM:75,flowLh:850,elevationM:2.15,points:[{x:.34,y:.24,z:2.15},{x:.56,y:.24,z:2.15},{x:.62,y:.43,z:2.15},{x:.48,y:.48,z:2.15}]}];state.currentRun=0;state.parts=[{type:'reservoir',x:.23,y:.74,z:0},{type:'pump',x:.31,y:.74,z:0},{type:'strainer',x:.27,y:.74,z:0},{type:'check',x:.39,y:.74,z:0},{type:'filter',x:.47,y:.74,z:0},{type:'uv',x:.55,y:.74,z:0},{type:'valve',x:.16,y:.52,z:.6},{type:'union',x:.46,y:.23,z:2.45},{type:'vent',x:.70,y:.23,z:2.45},{type:'overflow',x:.78,y:.66,z:.3},{type:'flowmeter',x:.61,y:.23,z:2.45},{type:'gauge',x:.28,y:.25,z:2.45},{type:'drain',x:.67,y:.74,z:0},{type:'manifold',x:.34,y:.24,z:2.15}];state.view='3d';state.mode='select';state.openReturn=true;markDirty();refreshControls();draw();updateInspector();runCheck();toast('Demo loaded');}

  $('modeButtons').addEventListener('click',e=>{const b=e.target.closest('button[data-mode]');if(b)setMode(b.dataset.mode)});
  $('view2DBtn').addEventListener('click',()=>setView('2d'));$('view3DBtn').addEventListener('click',()=>setView('3d'));
  $('yawInput').addEventListener('input',e=>{state.yaw=Number(e.target.value);draw()});$('pitchInput').addEventListener('input',e=>{state.pitch=Number(e.target.value);draw()});
  $('roomHeight').addEventListener('input',e=>{state.roomHeight=Math.max(1.8,Number(e.target.value)||2.7);markDirty();draw();updateInspector()});
  $('gridScale').addEventListener('change',e=>{state.gridScale=Number(e.target.value)||.5;markDirty();draw();updateInspector()});
  $('pipeElevationPreset').addEventListener('change',()=>{$('customElevationWrap').hidden=$('pipeElevationPreset').value!=='custom';const r=currentRun();r.elevationM=getElevation();r.points=r.points.map(p=>({...p,z:r.elevationM}));markDirty();draw();updateInspector()});
  $('customElevation').addEventListener('input',()=>{if($('pipeElevationPreset').value==='custom'){const r=currentRun();r.elevationM=getElevation();r.points=r.points.map(p=>({...p,z:r.elevationM}));markDirty();draw();updateInspector()}});
  $('pipeDiameter').addEventListener('change',e=>{currentRun().diameterMM=Number(e.target.value);markDirty();updateInspector()});
  $('targetFlow').addEventListener('input',e=>{currentRun().flowLh=Math.max(0,Number(e.target.value)||0);markDirty();updateInspector()});
  $('pumpMaxFlow').addEventListener('input',e=>{state.pumpMaxFlow=Math.max(0,Number(e.target.value)||0);markDirty()});$('pumpMaxHead').addEventListener('input',e=>{state.pumpMaxHead=Math.max(0,Number(e.target.value)||0);markDirty()});$('openReturn').addEventListener('change',e=>{state.openReturn=e.target.checked;markDirty();updateInspector()});
  $('newRunBtn').addEventListener('click',newRun);$('clearCurrentBtn').addEventListener('click',clearCurrent);$('undoBtn').addEventListener('click',undo);$('saveBtn').addEventListener('click',()=>saveLocal(false));$('exportBtn').addEventListener('click',exportProject);$('importInput').addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importProject(f);e.target.value=''});$('demoBtn').addEventListener('click',demo);$('simulateBtn').addEventListener('click',runCheck);

  window.addEventListener('resize',resize); window.addEventListener('orientationchange',()=>setTimeout(resize,150));
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&state.dirty)saveLocal(true)});
  setupPalette(); const had=loadLocal(); currentRun(); refreshControls(); requestAnimationFrame(()=>{resize();updateInspector();if(had)toast('Saved project restored');});
  if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));}
})();
