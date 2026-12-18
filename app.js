(()=>{
const $=(s,r=document)=>r.querySelector(s), app=$('#app'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const nowTime=(d=new Date())=>`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const fmtHora=h=>{if(!h)return'✔';const[H,M]=String(h).split(':').map(Number);if(isNaN(H)||isNaN(M))return esc(h);const ap=H>=12?'pm':'am',h12=H%12||12;return`${h12}:${pad(M)} ${ap}`};
const isLate=(h,sc)=>Boolean(h&&sc&&sc.hi&&sc.hf&&(h.slice(0,5)<sc.hi||h.slice(0,5)>sc.hf));
const DIAS=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const ROL={papa:'Papá',mama:'Mamá',hijo:'Hijo(a)'}, ORD={papa:0,mama:1,hijo:2,'':3};
const famName=k=>k?'Familia '+k:'Iglesia en general';
const cap=s=>s[0].toUpperCase()+s.slice(1);

const C=window.CONFIG||{};
if(!window.supabase){
  app.innerHTML='<div class="login"><div class="empty" style="color:#fff">No se pudo cargar la librería de Supabase. Revisa tu conexión e intenta de nuevo.</div></div>';return}
if(!C.SUPABASE_URL||C.SUPABASE_URL.includes('TU-PROYECTO')||!C.SUPABASE_ANON_KEY||C.SUPABASE_ANON_KEY.includes('TU-ANON')){
  app.innerHTML='<div class="login"><div class="empty" style="color:#fff">Falta configurar <b>config.js</b> con la URL y la key de Supabase.</div></div>';return}
const sb=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);

let M=[],ATT={},DRAFT={},SCHED={}; // ATT: 'fecha|grupo'->{id:{h,late}}; SCHED: 'fecha|coro'->{hi,hf}
function toast(t,ok){const e=document.createElement('div');e.className='toast'+(ok?' ok':'');e.textContent=t;document.body.append(e);setTimeout(()=>e.remove(),4000)}
const fail=(error,ctx)=>{if(error){console.error(error);toast('Error: '+(ctx||'')+' '+error.message);return true}};

/* ---------- Datos ---------- */
async function loadMembers(){
  const all=[];
  for(let o=0;;o+=1000){
    const {data,error}=await sb.from('miembros').select('id,nombre,tipo,estatus,rol,en_coro,familia_id,fecha_nacimiento,edad,activo_excel,estatus_miembro,ministerio,familias(nombre)').order('nombre').order('id').range(o,o+999);
    if(fail(error,'cargando miembros'))return;
    all.push(...data);
    if(data.length<1000)break;
  }
  M=all.map(x=>({id:x.id,n:x.nombre,t:x.tipo,st:x.estatus||'Activo',r:x.rol||'',c:x.en_coro,fid:x.familia_id,f:x.familias?.nombre||'',fn:x.fecha_nacimiento||'',ed:x.edad??'',ae:x.activo_excel||'',em:x.estatus_miembro||'',min:x.ministerio||''}));
}
async function loadAtt(from,to,g){
  const tmp={};
  for(let o=0;;o+=1000){
    const {data,error}=await sb.from('asistencias').select('miembro_id,fecha,hora_registro,fuera_de_horario').eq('grupo',g).gte('fecha',from).lte('fecha',to).order('id').range(o,o+999);
    if(fail(error,'cargando asistencias'))return false;
    data.forEach(a=>{(tmp[a.fecha+'|'+g]??={})[a.miembro_id]={h:a.hora_registro||'',late:!!a.fuera_de_horario}});
    if(data.length<1000)break;
  }
  if(g==='coro'){
    const {data:hs,error:he}=await sb.from('horarios_asistencia').select('fecha,hora_inicio,hora_fin').eq('grupo','coro').gte('fecha',from).lte('fecha',to);
    if(fail(he,'cargando horarios'))return false;
    Object.keys(SCHED).forEach(k=>{const[d,gr]=k.split('|');if(gr==='coro'&&d>=from&&d<=to)delete SCHED[k]});
    (hs||[]).forEach(s=>{SCHED[s.fecha+'|coro']={hi:String(s.hora_inicio).slice(0,5),hf:String(s.hora_fin).slice(0,5)}});
  }
  Object.keys(ATT).forEach(k=>{const[d,gr]=k.split('|');if(gr===g&&d>=from&&d<=to)delete ATT[k]});
  Object.assign(ATT,tmp);
  return true;
}

/* ---------- Login ---------- */
function login(){
  app.innerHTML=`<div class="login"><form id="lf"><h1>Control de Asistencia</h1><p>Ingresa para continuar.</p>
  <label class="f">Correo<input type="text" id="u" autocomplete="username" required></label>
  <label class="f">Contraseña<input type="password" id="p" autocomplete="current-password" required></label>
  <div class="err" id="e"></div><button class="btn gold" id="lb">Entrar</button></form></div>`;
  $('#lf').onsubmit=async ev=>{ev.preventDefault();$('#e').textContent='';const btn=$('#lb');btn.disabled=true;
    const {error}=await sb.auth.signInWithPassword({email:$('#u').value.trim(),password:$('#p').value});
    if(error){btn.disabled=false;$('#e').textContent=/confirm/i.test(error.message)?'Falta confirmar el correo del usuario en Supabase Auth.':'Correo o contraseña incorrectos.'}else start()};
}
async function start(){app.innerHTML='<div class="login"><div class="load" style="color:#fff">Cargando…</div></div>';await loadMembers();home()}

/* ---------- Estructura ---------- */
function shell(title,back,onBack){
  app.innerHTML=`<div class="top"><div class="wrap">${back?'<button id="bk">← Inicio</button>':''}<h2>${title}</h2><button id="out">Salir</button></div></div><main class="wrap" id="m"></main>`;
  if(back)$('#bk').onclick=()=>{if(!onBack||onBack()!==false)home()};
  $('#out').onclick=async()=>{if(onBack&&onBack()===false)return;await sb.auth.signOut();M=[];ATT={};DRAFT={};SCHED={};login()};
  return $('#m');
}
function groups(list){const g={};list.forEach(m=>(g[m.f||'']??=[]).push(m));
  return Object.keys(g).sort((a,b)=>!a?1:!b?-1:a.localeCompare(b,'es')).map(k=>({k,ms:g[k].sort((a,b)=>ORD[a.r||'']-ORD[b.r||'']||a.n.localeCompare(b.n,'es'))}))}
function filt(list,q){q=norm(q.trim());if(!q)return list;
  const fams=new Set(list.filter(m=>m.f&&norm(m.n).includes(q)).map(m=>m.f));
  return list.filter(m=>norm(m.n).includes(q)||(m.f&&fams.has(m.f)))}
const tags=m=>`${m.r?`<span class="tag">${ROL[m.r]}</span>`:''}${m.t==='Visita'?'<span class="tag v">Visita</span>':''}${m.c?'<span class="tag">Coro</span>':''}${m.st==='Inactivo'?'<span class="tag off">Inactivo</span>':''}`;
const pool=g=>M.filter(m=>m.st==='Activo'&&(g!=='coro'||m.c));

/* ---------- Inicio ---------- */
function home(){
  const m=shell('Panel principal');
  m.innerHTML=`<div class="home">
  <button class="tile" data-go="l"><i>✔</i><b>Pasar lista</b><span>Registrar quién vino al culto o al coro.</span></button>
  <button class="tile" data-go="r"><i>▦</i><b>Revisar actividad</b><span>Tabla por familia, jueves y domingos.</span></button>
  <button class="tile" data-go="e"><i>📊</i><b>Exportar reportes</b><span>Descargar asistencias a Excel por periodo.</span></button>
  <button class="tile" data-go="a"><i>＋</i><b>Dar de alta miembros</b><span>Agregar, editar y acomodar familias.</span></button></div>`;
  m.onclick=e=>{const t=e.target.closest('[data-go]');if(t)({l:vLista,r:vRev,e:vExp,a:vMiem})[t.dataset.go]()};
}

/* ---------- Pasar lista ---------- */
const L={d:iso(new Date()),g:'iglesia',q:'',hi:'21:00',hf:'21:30'};
const key=()=>L.d+'|'+L.g, has=id=>(DRAFT[key()]||[]).includes(id), savedIds=(k=key())=>Object.keys(ATT[k]||{}).map(Number);
function diffDraft(k=key()){
  const saved=new Set(savedIds(k)),draft=new Set(DRAFT[k]||[]);
  return {add:[...draft].filter(i=>!saved.has(i)),del:[...saved].filter(i=>!draft.has(i))};
}
function confirmLeave(){
  const {add,del}=diffDraft();
  return !(add.length||del.length)||confirm('Tienes cambios sin registrar en esta fecha. ¿Continuar sin guardar?');
}
function vLista(){
  const m=shell('Pasar lista',1,confirmLeave);
  m.innerHTML=`<div class="bar"><label class="f">Fecha<input type="date" id="d" value="${L.d}"></label>
  <div><div class="seg" id="sg"><button data-g="iglesia">Iglesia</button><button data-g="coro">Coro</button></div></div>
  <label class="f">Buscar<input type="text" id="q" placeholder="Nombre o apellido" value="${esc(L.q)}"></label>
  <button class="btn gold" id="reg">Registrar</button></div>
  <div class="bar sch" id="sch" hidden>
    <label class="f">Hora inicio (coro)<input type="time" id="hi" value="${L.hi}"></label>
    <label class="f">Hora fin (coro)<input type="time" id="hf" value="${L.hf}"></label>
  </div>
  <div id="inf"></div><div id="ls"></div>`;
  $('#d').onchange=e=>{const v=e.target.value;if(!v||v===L.d)return;if(!confirmLeave()){e.target.value=L.d;return}L.d=v;ldraw(1)};
  $('#q').oninput=e=>{L.q=e.target.value;ldraw()};
  $('#hi').onchange=e=>{if(e.target.value)L.hi=e.target.value};
  $('#hf').onchange=e=>{if(e.target.value)L.hf=e.target.value};
  $('#sg').onclick=e=>{const b=e.target.closest('button');if(!b||b.dataset.g===L.g)return;if(!confirmLeave())return;L.g=b.dataset.g;ldraw(1)};
  $('#reg').onclick=saveList;
  $('#ls').onchange=e=>{const c=e.target.closest('input[data-id]');if(c)toggleIds([+c.dataset.id],c.checked)};
  $('#ls').onclick=e=>{const b=e.target.closest('[data-fam]');if(!b)return;
    const ids=JSON.parse(b.dataset.fam),all=ids.every(has);toggleIds(ids,!all)};
  ldraw(1);
}
function toggleIds(ids,on){
  const k=key(),s=new Set(DRAFT[k]||[]);ids.forEach(i=>on?s.add(i):s.delete(i));DRAFT[k]=[...s];ldraw();
}
async function saveList(){
  const k=key(),{add,del}=diffDraft(k),btn=$('#reg');
  let hi=L.hi,hf=L.hf;
  if(L.g==='coro'){
    hi=$('#hi')?.value||L.hi; hf=$('#hf')?.value||L.hf;
    if(!hi||!hf||hi>hf){toast('Define una hora de inicio y fin válida para el coro.');return}
    L.hi=hi; L.hf=hf;
  }
  if(btn)btn.disabled=true;
  if(L.g==='coro'){
    const {error:se}=await sb.from('horarios_asistencia').upsert({fecha:L.d,grupo:'coro',hora_inicio:hi,hora_fin:hf},{onConflict:'fecha,grupo'});
    if(fail(se,'guardando horario')){if(btn)btn.disabled=false;return}
    SCHED[k]={hi,hf};
  }
  const hr=nowTime(),late=L.g==='coro'&&isLate(hr,{hi,hf});
  for(let i=0;i<add.length;i+=500){
    const {error}=await sb.from('asistencias').upsert(add.slice(i,i+500).map(id=>({miembro_id:id,fecha:L.d,grupo:L.g,hora_registro:hr,fuera_de_horario:late})),{onConflict:'miembro_id,fecha,grupo',ignoreDuplicates:true});
    if(fail(error,'registrando')){if(btn)btn.disabled=false;return}
  }
  for(let i=0;i<del.length;i+=100){
    const {error}=await sb.from('asistencias').delete().eq('fecha',L.d).eq('grupo',L.g).in('miembro_id',del.slice(i,i+100));
    if(fail(error,'actualizando')){if(btn)btn.disabled=false;return}
  }
  await loadAtt(L.d,L.d,L.g);
  DRAFT[k]=savedIds(k);
  if(btn)btn.disabled=false;
  ldraw();
  if(L.g==='coro'&&add.length>0&&late){
    toast(`Registro fuera de horario (${fmtHora(hr)}). Guardado en rojo.`,0);
    alert(`Aviso: el registro de ${add.length} integrante(s) se realizó fuera de horario (${fmtHora(hr)}). Se guardó la asistencia y se mostrará en rojo en Revisar actividad.`);
  }else{
    toast(`Asistencia registrada (${pool(L.g).filter(x=>has(x.id)).length} presentes).`,1);
  }
}
async function ldraw(reload){
  if(reload){
    const tk=ldraw.t=(ldraw.t||0)+1,k=key();
    $('#ls').innerHTML='<div class="load">Cargando…</div>';
    const ok=await loadAtt(L.d,L.d,L.g);
    if(tk!==ldraw.t)return;
    if(ok){
      DRAFT[k]=savedIds(k);
      if(L.g==='coro'&&SCHED[k]){L.hi=SCHED[k].hi;L.hf=SCHED[k].hf}
    }
  }
  const sch=$('#sch');
  if(sch){sch.hidden=L.g!=='coro';if(L.g==='coro'){$('#hi').value=L.hi;$('#hf').value=L.hf}}
  document.querySelectorAll('#sg button').forEach(b=>b.classList.toggle('on',b.dataset.g===L.g));
  const dt=parse(L.d),dow=dt.getDay(),list=filt(pool(L.g),L.q),tot=pool(L.g).filter(x=>has(x.id)).length;
  const {add,del}=diffDraft(),pend=add.length+del.length;
  const savedMap=ATT[key()]||{};
  $('#inf').innerHTML=`<b>${cap(DIAS[dow])} ${dt.getDate()} de ${MESES[dt.getMonth()]}</b> · ${L.g==='coro'?'Coro':'Iglesia'}: ${tot} presentes`+(pend?` <span class="tag v">${pend} sin registrar</span>`:'')+((dow!==0&&dow!==4)?`<div class="note" style="margin-top:6px">Ojo: esa fecha no es jueves ni domingo.</div>`:'');
  const gs=groups(list);
  $('#ls').innerHTML=gs.length?gs.map(g=>{const ids=g.ms.map(x=>x.id),n=ids.filter(has).length;
    return `<section class="fam ${g.k?'':'gen'}"><header><h3>${esc(famName(g.k))}</h3><small>${n}/${ids.length}</small>
    <button class="mini" data-fam='${JSON.stringify(ids)}'>${n===ids.length?'Quitar todos':'Todos'}</button></header>
    ${g.ms.map(x=>{const rec=savedMap[x.id];const hTag=L.g==='coro'&&rec?.h?`<span class="tag ${rec.late?'late':'ok'}">${fmtHora(rec.h)}</span>`:'';
      return `<div class="row ${has(x.id)?'on':''}"><label class="chk"><input type="checkbox" data-id="${x.id}" ${has(x.id)?'checked':''}><span class="nm">${esc(x.n)}</span></label>${hTag}${tags(x)}</div>`}).join('')}</section>`}).join(''):
    `<div class="empty">${L.g==='coro'&&!pool('coro').length?'Aún no hay integrantes del coro.':'Sin resultados.'}</div>`;
}

/* ---------- Revisar actividad ---------- */
const now=new Date();
const okDay=d=>d.getDay()===0||d.getDay()===4;
function pickDay(y,mo,fn){
  for(let i=1;i<=31;i++){const d=new Date(y,mo,i);if(d.getMonth()!==mo)break;if(fn(d))return d}
  return new Date(y,mo,1);
}
function initCur(d){
  for(let i=0;i<7;i++){const x=new Date(d);x.setDate(d.getDate()-i);if(x.getMonth()===d.getMonth()&&okDay(x))return x}
  return pickDay(d.getFullYear(),d.getMonth(),okDay);
}
const R={g:'iglesia',dia:'both',mode:'mes',q:'',cur:initCur(now),vm:new Date(now.getFullYear(),now.getMonth(),1)};
const allowed=d=>R.dia==='both'?okDay(d):d.getDay()===+R.dia;
function dates(){
  let a=[];
  if(R.mode==='mes'){const y=R.vm.getFullYear(),mo=R.vm.getMonth();for(let i=1;i<=31;i++){const d=new Date(y,mo,i);if(d.getMonth()!==mo)break;a.push(d)}}
  else if(R.mode==='semana'){const s=new Date(R.cur);s.setDate(s.getDate()-s.getDay());for(let i=0;i<7;i++){const d=new Date(s);d.setDate(s.getDate()+i);a.push(d)}}
  else a=[new Date(R.cur)];
  return a.filter(allowed);
}
function syncCur(){
  const y=R.vm.getFullYear(),mo=R.vm.getMonth();
  if(R.cur.getFullYear()!==y||R.cur.getMonth()!==mo||!allowed(R.cur))R.cur=pickDay(y,mo,allowed);
}
function calDraw(){
  const y=R.vm.getFullYear(),mo=R.vm.getMonth(),first=new Date(y,mo,1).getDay(),days=new Date(y,mo+1,0).getDate();
  let c=`<header><button data-n="-1" aria-label="Mes anterior">‹</button><b>${MESES[mo]} ${y}</b><button data-n="1" aria-label="Mes siguiente">›</button></header><div class="cg">`+'DLMMJVS'.split('').map(x=>`<span class="h">${x}</span>`).join('')+'<span></span>'.repeat(first);
  for(let i=1;i<=days;i++){const d=new Date(y,mo,i),k=iso(d);
    c+=okDay(d)?`<button data-d="${k}" class="${k===iso(R.cur)?'sel':''} ${Object.keys(ATT[k+'|'+R.g]||{}).length?'dot':''}">${i}</button>`:`<span>${i}</span>`}
  $('#cal').innerHTML=c+'</div>';
  [['sg1','g'],['sg2','dia'],['sg3','mode']].forEach(([id,k])=>document.querySelectorAll('#'+id+' button').forEach(b=>b.classList.toggle('on',b.dataset.v===R[k])));
}
function rtable(){
  const ds=dates(),y=R.vm.getFullYear(),mo=R.vm.getMonth();
  $('#rng').textContent=R.mode==='mes'?`Mostrando ${MESES[mo]} ${y}`:R.mode==='semana'?`Semana del ${iso(R.cur)}`:`Fecha elegida: ${iso(R.cur)}`;
  if(!ds.length){$('#tb').innerHTML='<div class="empty">No hay jueves/domingos en este rango.</div>';return}
  const base=pool(R.g),list=filt(base,R.q);
  if(!base.length){$('#tb').innerHTML=`<div class="empty">${R.g==='coro'?'Aún no hay integrantes del coro.':'Aún no hay miembros activos.'}</div>`;return}
  if(!list.length){$('#tb').innerHTML='<div class="empty">Sin resultados para esa búsqueda.</div>';return}
  const ps=ds.map(d=>({k:iso(d),map:ATT[iso(d)+'|'+R.g]||{},sc:SCHED[iso(d)+'|'+R.g]}));
  const gs=groups(list),isC=R.g==='coro',cols=ds.length+(isC?4:3);
  const head=ds.map(d=>{const k=iso(d),sc=isC?SCHED[k+'|coro']:null;
    return `<th>${d.getDay()?'Jue':'Dom'} ${d.getDate()}<br><small>${MESES[d.getMonth()].slice(0,3)}${sc?` · ${fmtHora(sc.hi)}-${fmtHora(sc.hf)}`:''}</small></th>`}).join('');
  const cell=(s,id)=>{
    const rec=s.map[id];
    if(!rec)return'<td class="n">·</td>';
    if(!isC)return'<td class="y">✔</td>';
    const late=rec.late||isLate(rec.h,s.sc);
    return `<td class="${late?'late':'ontime'}">${fmtHora(rec.h)}</td>`;
  };
  const body=gs.map(g=>`<tr class="fh ${g.k?'':'g'}"><td colspan="${cols}">${esc(famName(g.k))}</td></tr>`+g.ms.map(x=>{
    let n=0,ret=0;
    ps.forEach(s=>{const rec=s.map[x.id];if(rec){n++;if(isC&&(rec.late||isLate(rec.h,s.sc)))ret++}});
    const fal=ds.length-n;
    return `<tr><td>${esc(x.n)} ${tags(x)}</td>${ps.map(s=>cell(s,x.id)).join('')}<td><b>${n}</b>/${ds.length}</td>${isC?`<td class="${ret?'late':'ontime'}">${ret}</td>`:''}<td class="fal">${fal}</td></tr>`}).join('')).join('');
  $('#tb').innerHTML=`<div class="tw"><table><thead><tr><th>Nombre</th>${head}<th>Total</th>${isC?'<th>Retardos</th>':''}<th>Faltas</th></tr></thead><tbody>${body}</tbody>
  <tfoot><tr><td>Asistentes</td>${ps.map(s=>`<td>${list.filter(x=>Boolean(s.map[x.id])).length}</td>`).join('')}<td></td>${isC?'<td></td>':''}<td></td></tr></tfoot></table></div>`;
}
function vRev(){
  const m=shell('Revisar actividad',1);
  const seg=(id,opts)=>`<div class="seg" id="${id}">${opts.map(o=>`<button data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`;
  m.innerHTML=`<div class="rv"><div class="cal" id="cal"></div><div class="ctl">
  ${seg('sg1',[['iglesia','Iglesia'],['coro','Coro']])}${seg('sg2',[['both','Dom + Jue'],['0','Domingo'],['4','Jueves']])}${seg('sg3',[['mes','Mes'],['semana','Semana'],['dia','Fecha']])}
  <label class="f">Buscar<input type="text" id="rq" placeholder="Nombre o apellido" value="${esc(R.q)}"></label>
  <div id="rng" style="color:var(--mut)"></div></div></div><div id="tb"></div>`;
  [['sg1','g'],['sg2','dia'],['sg3','mode']].forEach(([id,k])=>$('#'+id).onclick=e=>{const b=e.target.closest('button');if(!b)return;R[k]=b.dataset.v;if((k==='dia'||k==='mode')&&R.mode==='dia'&&!allowed(R.cur))syncCur();rdraw()});
  $('#rq').oninput=e=>{R.q=e.target.value;rtable()};
  $('#cal').onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.n){R.vm=new Date(R.vm.getFullYear(),R.vm.getMonth()+ +b.dataset.n,1);syncCur()}
    else{R.cur=parse(b.dataset.d);R.vm=new Date(R.cur.getFullYear(),R.cur.getMonth(),1);if(R.mode==='mes')R.mode='dia';if(!allowed(R.cur))R.dia=R.mode==='semana'?'both':String(R.cur.getDay())}
    rdraw()};
  rdraw();
}
async function rdraw(){
  calDraw();
  const ds=dates(),y=R.vm.getFullYear(),mo=R.vm.getMonth();
  const all=[new Date(y,mo,1),new Date(y,mo+1,0),...ds].sort((a,b)=>a-b);
  const tk=rdraw.t=(rdraw.t||0)+1; $('#tb').innerHTML='<div class="load">Cargando…</div>';
  await loadAtt(iso(all[0]),iso(all.at(-1)),R.g);
  if(tk!==rdraw.t)return;
  calDraw();
  rtable();
}

/* ---------- Exportar reportes (Excel) ---------- */
const E={g:'iglesia',dia:'both',per:'mes',mo:now.getMonth(),yr:now.getFullYear(),sem:'1',d1:iso(new Date(now.getFullYear(),now.getMonth(),1)),d2:iso(new Date(now.getFullYear(),now.getMonth()+1,0))};
function expRange(){
  if(E.per==='mes')return[new Date(E.yr,E.mo,1),new Date(E.yr,E.mo+1,0),`${MESES[E.mo]} ${E.yr}`];
  if(E.per==='sem'){const s=+E.sem===1?0:6;return[new Date(E.yr,s,1),new Date(E.yr,s+6,0),`${+E.sem===1?'1er':'2do'} semestre ${E.yr} (${MESES[s].slice(0,3)}-${MESES[s+5].slice(0,3)})`]}
  const a=parse(E.d1),b=parse(E.d2);
  return[a,b,`Del ${E.d1} al ${E.d2}`];
}
function expDates(){
  const [a,b,lbl]=expRange(),ds=[];
  if(!a||!b||isNaN(a)||isNaN(b)||a>b)return{ds:[],lbl};
  for(let d=new Date(a);d<=b;d.setDate(d.getDate()+1)){
    const ok=E.dia==='both'?okDay(d):d.getDay()===+E.dia;
    if(ok)ds.push(new Date(d));
  }
  return{ds,lbl};
}
function vExp(){
  const m=shell('Exportar reportes',1);
  const seg=(id,opts)=>`<div class="seg" id="${id}">${opts.map(o=>`<button data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`;
  const yrs=[];for(let y=now.getFullYear()-2;y<=now.getFullYear()+1;y++)yrs.push(y);
  m.innerHTML=`<div class="fam"><header><h3>Configurar reporte Excel (.xlsx)</h3></header><div class="exp">
  <div class="row2">
    <div><label class="f">Grupo${seg('eg',[['iglesia','Iglesia'],['coro','Coro']])}</label></div>
    <div><label class="f">Días${seg('ed',[['both','Dom + Jue'],['0','Domingo'],['4','Jueves']])}</label></div>
  </div>
  <label class="f">Periodo${seg('ep',[['mes','Mes'],['sem','Medio año'],['rango','Personalizado']])}</label>
  <div id="ep_mes" class="row2">
    <label class="f">Mes<select id="emo">${MESES.map((m,i)=>`<option value="${i}" ${i===E.mo?'selected':''}>${m}</option>`).join('')}</select></label>
    <label class="f">Año<select id="eyr">${yrs.map(y=>`<option value="${y}" ${y===E.yr?'selected':''}>${y}</option>`).join('')}</select></label>
  </div>
  <div id="ep_sem" class="row2" hidden>
    <label class="f">Semestre<select id="esem"><option value="1" ${E.sem==='1'?'selected':''}>1er semestre (Ene – Jun)</option><option value="2" ${E.sem==='2'?'selected':''}>2do semestre (Jul – Dic)</option></select></label>
    <label class="f">Año<select id="eyr2">${yrs.map(y=>`<option value="${y}" ${y===E.yr?'selected':''}>${y}</option>`).join('')}</select></label>
  </div>
  <div id="ep_rango" class="row2" hidden>
    <label class="f">Desde<input type="date" id="ed1" value="${E.d1}"></label>
    <label class="f">Hasta<input type="date" id="ed2" value="${E.d2}"></label>
  </div>
  <div class="note" id="eprev"></div>
  <div class="acts"><button class="btn gold" id="goexp">⬇ Descargar Excel (.xlsx)</button></div>
  </div></div>`;
  [['eg','g'],['ed','dia'],['ep','per']].forEach(([id,k])=>$('#'+id).onclick=e=>{const b=e.target.closest('button');if(b){E[k]=b.dataset.v;edraw()}});
  $('#emo').onchange=e=>{E.mo=+e.target.value;edraw()};
  $('#eyr').onchange=e=>{E.yr=+e.target.value;$('#eyr2').value=E.yr;edraw()};
  $('#eyr2').onchange=e=>{E.yr=+e.target.value;$('#eyr').value=E.yr;edraw()};
  $('#esem').onchange=e=>{E.sem=e.target.value;edraw()};
  $('#ed1').onchange=e=>{if(e.target.value){E.d1=e.target.value;edraw()}};
  $('#ed2').onchange=e=>{if(e.target.value){E.d2=e.target.value;edraw()}};
  $('#goexp').onclick=exportExcel;
  edraw();
}
function edraw(){
  [['eg','g'],['ed','dia'],['ep','per']].forEach(([id,k])=>document.querySelectorAll('#'+id+' button').forEach(b=>b.classList.toggle('on',b.dataset.v===E[k])));
  $('#ep_mes').hidden=E.per!=='mes'; $('#ep_sem').hidden=E.per!=='sem'; $('#ep_rango').hidden=E.per!=='rango';
  const {ds,lbl}=expDates(),cnt=pool(E.g).length;
  $('#eprev').textContent=ds.length?`Reporte de ${E.g==='coro'?'Coro':'Iglesia'} · ${lbl} · ${ds.length} fecha(s) · ${cnt} integrante(s) activo(s).`:'No hay jueves/domingos en el rango elegido.';
  $('#goexp').disabled=!ds.length||!cnt;
}
async function exportExcel(){
  if(!window.ExcelJS){toast('No se pudo cargar el generador de Excel. Revisa tu conexión.');return}
  const {ds,lbl}=expDates(); if(!ds.length)return;
  const btn=$('#goexp'); btn.disabled=true; btn.textContent='Generando…';
  const ok=await loadAtt(iso(ds[0]),iso(ds.at(-1)),E.g);
  if(!ok){btn.disabled=false;btn.textContent='⬇ Descargar Excel (.xlsx)';return}
  const isC=E.g==='coro',list=pool(E.g),gs=groups(list),totalCols=ds.length+(isC?4:3);
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(isC?'Coro':'Iglesia');
  const brd={top:{style:'thin',color:{argb:'FFD5DDE8'}},left:{style:'thin',color:{argb:'FFD5DDE8'}},bottom:{style:'thin',color:{argb:'FFD5DDE8'}},right:{style:'thin',color:{argb:'FFD5DDE8'}}};
  const diaLbl=E.dia==='both'?'Dom + Jue':E.dia==='0'?'Domingos':'Jueves';

  ws.addRow([`CONTROL DE ASISTENCIA · ${isC?'CORO':'IGLESIA'}`]);
  ws.mergeCells(1,1,1,totalCols);
  const r1=ws.getRow(1); r1.height=28; r1.getCell(1).font={bold:true,size:14,color:{argb:'FFFFFFFF'}};
  r1.getCell(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1B2A49'}};
  r1.getCell(1).alignment={vertical:'middle',horizontal:'left',indent:1};

  ws.addRow([`Periodo: ${lbl} · Días: ${diaLbl} · Generado: ${iso(new Date())}`]);
  ws.mergeCells(2,1,2,totalCols);
  const r2=ws.getRow(2); r2.height=20; r2.getCell(1).font={italic:true,size:10,color:{argb:'FF3D5A80'}};
  r2.getCell(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE9EEF5'}};
  r2.getCell(1).alignment={vertical:'middle',horizontal:'left',indent:1};
  ws.addRow([]);

  const hdr=['Nombre',...ds.map(d=>`${d.getDay()?'Jue':'Dom'} ${d.getDate()} ${MESES[d.getMonth()].slice(0,3)}`),'Total',...(isC?['Retardos']:[]),'Faltas'];
  const hr=ws.addRow(hdr); hr.height=24;
  hr.eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1B2A49'}};c.alignment={vertical:'middle',horizontal:'center'};c.border=brd});
  hr.getCell(1).alignment={vertical:'middle',horizontal:'left',indent:1};

  if(isC){
    const srow=['Horario establecido',...ds.map(d=>{const sc=SCHED[iso(d)+'|coro'];return sc?`${fmtHora(sc.hi)} - ${fmtHora(sc.hf)}`:'—'}),'', '', ''];
    const sr=ws.addRow(srow); sr.height=19;
    sr.eachCell(c=>{c.font={bold:true,size:9,color:{argb:'FF3D5A80'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F8FC'}};c.alignment={vertical:'middle',horizontal:'center'};c.border=brd});
    sr.getCell(1).alignment={vertical:'middle',horizontal:'left',indent:1};
  }

  const freezeY=isC?5:4;
  ws.views=[{state:'frozen',xSplit:1,ySplit:freezeY}];

  const ps=ds.map(d=>({k:iso(d),map:ATT[iso(d)+'|'+E.g]||{},sc:SCHED[iso(d)+'|'+E.g]}));
  let sumRet=0,sumFal=0;
  gs.forEach(g=>{
    const fRow=ws.addRow([famName(g.k)]);
    ws.mergeCells(fRow.number,1,fRow.number,totalCols);
    fRow.height=20;
    const fc=fRow.getCell(1);
    fc.font={bold:true,color:{argb:'FF1B2A49'}};
    fc.fill={type:'pattern',pattern:'solid',fgColor:{argb:g.k?'FFF5F8FC':'FFFDF6E7'}};
    fc.alignment={vertical:'middle',horizontal:'left',indent:1};
    fc.border=brd;
    g.ms.forEach(x=>{
      let n=0,ret=0;
      const vals=[x.n];
      const states=[];
      ps.forEach(s=>{
        const rec=s.map[x.id];
        if(!rec){vals.push('·');states.push('n');return}
        n++;
        if(!isC){vals.push('✔');states.push('y');return}
        const late=rec.late||isLate(rec.h,s.sc);
        if(late)ret++;
        vals.push(fmtHora(rec.h)); states.push(late?'late':'ok');
      });
      const fal=ds.length-n; sumRet+=ret; sumFal+=fal;
      vals.push(`${n}/${ds.length}`); if(isC)vals.push(ret); vals.push(fal);
      const row=ws.addRow(vals); row.height=19;
      row.eachCell((c,idx)=>{
        c.border=brd;
        c.alignment={vertical:'middle',horizontal:idx===1?'left':'center'};
        if(idx===1)c.font={color:{argb:'FF1B2A49'}};
        else if(idx<=ds.length+1){
          const st=states[idx-2];
          if(st==='y')c.font={bold:true,color:{argb:'FF2A9D6F'}};
          else if(st==='ok')c.font={bold:true,color:{argb:'FF111827'}};
          else if(st==='late'){c.font={bold:true,color:{argb:'FFB3261E'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFDECEA'}}}
          else c.font={color:{argb:'FFB5C0CF'}};
        }else if(isC&&idx===ds.length+3){
          c.font={bold:ret>0,color:{argb:ret>0?'FFB3261E':'FF111827'}};
        }else if(idx===totalCols){
          c.font={bold:fal>0,color:{argb:'FF6B7A90'}};
        }else c.font={bold:true,color:{argb:'FF1B2A49'}};
      });
    });
  });

  const foot=['Asistentes',...ps.map(s=>list.filter(x=>Boolean(s.map[x.id])).length),'',...(isC?[sumRet]:[]),sumFal];
  const fr=ws.addRow(foot); fr.height=22;
  fr.eachCell((c,idx)=>{c.border=brd;c.font={bold:true,color:{argb:'FF1B2A49'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F8FC'}};c.alignment={vertical:'middle',horizontal:idx===1?'left':'center'}});

  ws.getColumn(1).width=32;
  for(let i=2;i<=totalCols;i++)ws.getColumn(i).width=isC&&i<=ds.length+1?16:12;

  const buf=await wb.xlsx.writeBuffer();
  const blob=new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=`Asistencia_${isC?'Coro':'Iglesia'}_${iso(ds[0])}_${iso(ds.at(-1))}.xlsx`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  btn.disabled=false; btn.textContent='⬇ Descargar Excel (.xlsx)';
  toast('Reporte Excel descargado.',1);
}

/* ---------- Miembros ---------- */
let Q='';
function vMiem(){
  const m=shell('Miembros',1);
  m.innerHTML=`<div class="bar"><label class="f">Buscar<input type="text" id="q" placeholder="Nombre o apellido" value="${esc(Q)}"></label>
  <button class="btn gold" id="add">＋ Nuevo miembro</button></div><div id="ls"></div>`;
  $('#q').oninput=e=>{Q=e.target.value;mdraw()};
  $('#add').onclick=()=>form();
  $('#ls').onclick=e=>{const b=e.target.closest('[data-e]');if(b)form(M.find(x=>x.id===+b.dataset.e))};
  mdraw();
}
function mdraw(){
  const gs=groups(filt(M,Q));
  $('#ls').innerHTML=gs.length?gs.map(g=>`<section class="fam ${g.k?'':'gen'}"><header><h3>${esc(famName(g.k))}</h3><small>${g.ms.length}</small></header>
  ${g.ms.map(x=>`<div class="row"><span class="nm">${esc(x.n)}${x.min?`<small class="sub"> · ${esc(x.min)}</small>`:''}</span>${tags(x)}<button class="mini" data-e="${x.id}">Editar</button></div>`).join('')}</section>`).join(''):'<div class="empty">Sin resultados.</div>';
}
function form(x){
  const fams=[...new Set(M.map(m=>m.f).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),e=x||{n:'',t:'Miembro',st:'Activo',f:'',r:'',c:false,fn:'',ed:'',em:'',min:''};
  dlg.innerHTML=`<form id="mf"><h2>${x?'Editar':'Nuevo'} miembro</h2>
  <label class="f">Nombre completo<input type="text" id="n" value="${esc(e.n)}" required></label>
  <div class="row2">
    <label class="f">Fecha de nacimiento<input type="date" id="fn" value="${esc(e.fn)}"></label>
    <label class="f">Edad<input type="number" id="ed" min="0" max="120" value="${esc(e.ed)}"></label>
  </div>
  <div class="row2">
    <label class="f">Tipo<select id="t"><option ${e.t==='Miembro'?'selected':''}>Miembro</option><option ${e.t==='Visita'?'selected':''}>Visita</option></select></label>
    <label class="f">Activo en lista<select id="st"><option ${e.st==='Activo'?'selected':''}>Activo</option><option ${e.st==='Inactivo'?'selected':''}>Inactivo</option></select></label>
  </div>
  <div class="row2">
    <label class="f">Estatus<input type="text" id="em" placeholder="Bautizado / Joven NO Bautizado" value="${esc(e.em)}"></label>
    <label class="f">Ministerio<input type="text" id="min" placeholder="Miembro / Obrero / Coro Local" value="${esc(e.min)}"></label>
  </div>
  <label class="f">Familia<select id="f"><option value="">Iglesia en general</option>${fams.map(f=>`<option ${f===e.f?'selected':''} value="${esc(f)}">Familia ${esc(f)}</option>`).join('')}<option value="__new">＋ Nueva familia…</option></select></label>
  <label class="f" id="nfw" hidden>Apellido(s) de la nueva familia<input type="text" id="nf"></label>
  <label class="f">Rol en la familia<select id="r">${[['','—'],['papa','Papá'],['mama','Mamá'],['hijo','Hijo(a)']].map(([v,t])=>`<option value="${v}" ${v===e.r?'selected':''}>${t}</option>`).join('')}</select></label>
  <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="c" ${e.c?'checked':''} style="width:22px;height:22px"> Pertenece al coro</label>
  <div class="acts">${x?'<button type="button" class="btn red" id="del">Eliminar</button>':''}<button type="button" class="btn alt" id="cx">Cancelar</button><button class="btn" id="sv">Guardar</button></div></form>`;
  dlg.showModal();
  $('#fn').onchange=()=>{const v=$('#fn').value;if(v){const d=parse(v),n=new Date();let a=n.getFullYear()-d.getFullYear();if(n.getMonth()<d.getMonth()||(n.getMonth()===d.getMonth()&&n.getDate()<d.getDate()))a--;if(a>=0)$('#ed').value=a}};
  $('#f').onchange=()=>{const nw=$('#f').value==='__new';$('#nfw').hidden=!nw;$('#nf').required=nw};
  $('#cx').onclick=()=>dlg.close();
  if(x)$('#del').onclick=async()=>{if(!confirm('¿Eliminar a '+x.n+'? Se borrará también su historial de asistencia.'))return;
    $('#del').disabled=true;
    const {error}=await sb.from('miembros').delete().eq('id',x.id);if(fail(error,'eliminando')){$('#del').disabled=false;return}
    dlg.close();await loadMembers();mdraw()};
  $('#mf').onsubmit=async ev=>{ev.preventDefault();
    const nombre=$('#n').value.trim();if(!nombre){$('#n').focus();return}
    let f=$('#f').value,fid=null;
    if(f==='__new'){f=$('#nf').value.trim();if(!f){$('#nf').focus();return}}
    $('#sv').disabled=true;
    if(f){let fm=M.find(m=>m.f===f);fid=fm?.fid;
      if(!fid){const {data,error}=await sb.from('familias').upsert({nombre:f},{onConflict:'nombre'}).select('id').single();if(fail(error,'creando familia')){$('#sv').disabled=false;return}fid=data.id}}
    const edv=$('#ed').value.trim();
    const row={nombre,tipo:$('#t').value,estatus:$('#st').value,familia_id:fid,rol:fid&&$('#r').value||null,en_coro:$('#c').checked,fecha_nacimiento:$('#fn').value||null,edad:edv!==''?+edv:null,estatus_miembro:$('#em').value.trim()||null,ministerio:$('#min').value.trim()||null,activo_excel:$('#st').value==='Activo'?'Si':'No'};
    const {error}=x?await sb.from('miembros').update(row).eq('id',x.id):await sb.from('miembros').insert(row);
    if(fail(error,'guardando')){$('#sv').disabled=false;return}
    dlg.close();await loadMembers();mdraw()};
}

sb.auth.getSession().then(({data})=>data.session?start():login());
})();
