(()=>{
const $=(s,r=document)=>r.querySelector(s), app=$('#app'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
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

let M=[],ATT={},DRAFT={}; // M: miembros; ATT: guardado en DB; DRAFT: edición en pantalla
function toast(t,ok){const e=document.createElement('div');e.className='toast'+(ok?' ok':'');e.textContent=t;document.body.append(e);setTimeout(()=>e.remove(),4000)}
const fail=(error,ctx)=>{if(error){console.error(error);toast('Error: '+(ctx||'')+' '+error.message);return true}};

/* ---------- Datos ---------- */
async function loadMembers(){
  const all=[];
  for(let o=0;;o+=1000){
    const {data,error}=await sb.from('miembros').select('id,nombre,tipo,rol,en_coro,familia_id,familias(nombre)').eq('estatus','Activo').order('nombre').order('id').range(o,o+999);
    if(fail(error,'cargando miembros'))return;
    all.push(...data);
    if(data.length<1000)break;
  }
  M=all.map(x=>({id:x.id,n:x.nombre,t:x.tipo,r:x.rol||'',c:x.en_coro,fid:x.familia_id,f:x.familias?.nombre||''}));
}
async function loadAtt(from,to,g){
  const tmp={};
  for(let o=0;;o+=1000){
    const {data,error}=await sb.from('asistencias').select('miembro_id,fecha').eq('grupo',g).gte('fecha',from).lte('fecha',to).order('id').range(o,o+999);
    if(fail(error,'cargando asistencias'))return false;
    data.forEach(a=>(tmp[a.fecha+'|'+g]??=[]).push(a.miembro_id));
    if(data.length<1000)break;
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
  $('#out').onclick=async()=>{if(onBack&&onBack()===false)return;await sb.auth.signOut();M=[];ATT={};DRAFT={};login()};
  return $('#m');
}
function groups(list){const g={};list.forEach(m=>(g[m.f||'']??=[]).push(m));
  return Object.keys(g).sort((a,b)=>!a?1:!b?-1:a.localeCompare(b,'es')).map(k=>({k,ms:g[k].sort((a,b)=>ORD[a.r||'']-ORD[b.r||'']||a.n.localeCompare(b.n,'es'))}))}
function filt(list,q){q=norm(q.trim());if(!q)return list;
  const fams=new Set(list.filter(m=>m.f&&norm(m.n).includes(q)).map(m=>m.f));
  return list.filter(m=>norm(m.n).includes(q)||(m.f&&fams.has(m.f)))}
const tags=m=>`${m.r?`<span class="tag">${ROL[m.r]}</span>`:''}${m.t==='Visita'?'<span class="tag v">Visita</span>':''}${m.c?'<span class="tag">Coro</span>':''}`;
const pool=g=>g==='coro'?M.filter(m=>m.c):M;

/* ---------- Inicio ---------- */
function home(){
  const m=shell('Panel principal');
  m.innerHTML=`<div class="home">
  <button class="tile" data-go="l"><i>✔</i><b>Pasar lista</b><span>Registrar quién vino al culto o al coro.</span></button>
  <button class="tile" data-go="r"><i>▦</i><b>Revisar actividad</b><span>Tabla por familia, jueves y domingos.</span></button>
  <button class="tile" data-go="a"><i>＋</i><b>Dar de alta miembros</b><span>Agregar, editar y acomodar familias.</span></button></div>`;
  m.onclick=e=>{const t=e.target.closest('[data-go]');if(t)({l:vLista,r:vRev,a:vMiem})[t.dataset.go]()};
}

/* ---------- Pasar lista ---------- */
const L={d:iso(new Date()),g:'iglesia',q:''};
const key=()=>L.d+'|'+L.g, has=id=>(DRAFT[key()]||[]).includes(id);
function diffDraft(k=key()){
  const saved=new Set(ATT[k]||[]),draft=new Set(DRAFT[k]||[]);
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
  <div id="inf"></div><div id="ls"></div>`;
  $('#d').onchange=e=>{const v=e.target.value;if(!v||v===L.d)return;if(!confirmLeave()){e.target.value=L.d;return}L.d=v;ldraw(1)};
  $('#q').oninput=e=>{L.q=e.target.value;ldraw()};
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
  if(btn)btn.disabled=true;
  for(let i=0;i<add.length;i+=500){
    const {error}=await sb.from('asistencias').upsert(add.slice(i,i+500).map(id=>({miembro_id:id,fecha:L.d,grupo:L.g})),{onConflict:'miembro_id,fecha,grupo',ignoreDuplicates:true});
    if(fail(error,'registrando')){if(btn)btn.disabled=false;return}
  }
  for(let i=0;i<del.length;i+=100){
    const {error}=await sb.from('asistencias').delete().eq('fecha',L.d).eq('grupo',L.g).in('miembro_id',del.slice(i,i+100));
    if(fail(error,'actualizando')){if(btn)btn.disabled=false;return}
  }
  await loadAtt(L.d,L.d,L.g);
  DRAFT[k]=[...(ATT[k]||[])];
  if(btn)btn.disabled=false;
  ldraw();
  toast(`Asistencia registrada (${pool(L.g).filter(x=>has(x.id)).length} presentes).`,1);
}
async function ldraw(reload){
  if(reload){
    const tk=ldraw.t=(ldraw.t||0)+1,k=key();
    $('#ls').innerHTML='<div class="load">Cargando…</div>';
    const ok=await loadAtt(L.d,L.d,L.g);
    if(tk!==ldraw.t)return;
    if(ok)DRAFT[k]=[...(ATT[k]||[])];
  }
  document.querySelectorAll('#sg button').forEach(b=>b.classList.toggle('on',b.dataset.g===L.g));
  const dt=parse(L.d),dow=dt.getDay(),list=filt(pool(L.g),L.q),tot=pool(L.g).filter(x=>has(x.id)).length;
  const {add,del}=diffDraft(),pend=add.length+del.length;
  $('#inf').innerHTML=`<b>${cap(DIAS[dow])} ${dt.getDate()} de ${MESES[dt.getMonth()]}</b> · ${L.g==='coro'?'Coro':'Iglesia'}: ${tot} presentes`+(pend?` <span class="tag v">${pend} sin registrar</span>`:'')+((dow!==0&&dow!==4)?`<div class="note" style="margin-top:6px">Ojo: esa fecha no es jueves ni domingo.</div>`:'');
  const gs=groups(list);
  $('#ls').innerHTML=gs.length?gs.map(g=>{const ids=g.ms.map(x=>x.id),n=ids.filter(has).length;
    return `<section class="fam ${g.k?'':'gen'}"><header><h3>${esc(famName(g.k))}</h3><small>${n}/${ids.length}</small>
    <button class="mini" data-fam='${JSON.stringify(ids)}'>${n===ids.length?'Quitar todos':'Todos'}</button></header>
    ${g.ms.map(x=>`<div class="row ${has(x.id)?'on':''}"><label class="chk"><input type="checkbox" data-id="${x.id}" ${has(x.id)?'checked':''}><span class="nm">${esc(x.n)}</span></label>${tags(x)}</div>`).join('')}</section>`}).join(''):
    `<div class="empty">${L.g==='coro'&&!M.some(x=>x.c)?'Aún no hay integrantes del coro.':'Sin resultados.'}</div>`;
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
    c+=okDay(d)?`<button data-d="${k}" class="${k===iso(R.cur)?'sel':''} ${(ATT[k+'|'+R.g]||[]).length?'dot':''}">${i}</button>`:`<span>${i}</span>`}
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
  const ps=ds.map(d=>new Set(ATT[iso(d)+'|'+R.g]||[])),gs=groups(list);
  const head=ds.map(d=>`<th>${d.getDay()?'Jue':'Dom'} ${d.getDate()}<br><small>${MESES[d.getMonth()].slice(0,3)}</small></th>`).join('');
  const body=gs.map(g=>`<tr class="fh ${g.k?'':'g'}"><td colspan="${ds.length+2}">${esc(famName(g.k))}</td></tr>`+g.ms.map(x=>{
    const n=ps.filter(s=>s.has(x.id)).length;
    return `<tr><td>${esc(x.n)} ${tags(x)}</td>${ps.map(s=>s.has(x.id)?'<td class="y">✔</td>':'<td class="n">·</td>').join('')}<td><b>${n}</b>/${ds.length}</td></tr>`}).join('')).join('');
  $('#tb').innerHTML=`<div class="tw"><table><thead><tr><th>Nombre</th>${head}<th>Total</th></tr></thead><tbody>${body}</tbody>
  <tfoot><tr><td>Asistentes</td>${ps.map(s=>`<td>${list.filter(x=>s.has(x.id)).length}</td>`).join('')}<td></td></tr></tfoot></table></div>`;
}
function vRev(){
  const m=shell('Revisar actividad',1);
  const seg=(id,opts)=>`<div class="seg" id="${id}">${opts.map(o=>`<button data-v="${o[0]}">${o[1]}</button>`).join('')}</div>`;
  m.innerHTML=`<div class="rv"><div class="cal" id="cal"></div><div class="ctl">
  ${seg('sg1',[['iglesia','Iglesia'],['coro','Coro']])}${seg('sg2',[['both','Dom + Jue'],['0','Domingo'],['4','Jueves']])}${seg('sg3',[['mes','Mes'],['semana','Semana'],['dia','Fecha']])}
  <label class="f">Buscar<input type="text" id="rq" placeholder="Nombre o apellido" value="${esc(R.q)}"></label>
  <div id="rng" style="color:var(--mut)"></div></div></div><div id="tb"></div>`;
  [['sg1','g'],['sg2','dia'],['sg3','mode']].forEach(([id,k])=>$('#'+id).onclick=e=>{const b=e.target.closest('button');if(!b)return;R[k]=b.dataset.v;if(k==='dia'&&R.mode==='dia'&&!allowed(R.cur))syncCur();if(k==='mode'&&R.mode==='dia'&&!allowed(R.cur))syncCur();rdraw()});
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
  ${g.ms.map(x=>`<div class="row"><span class="nm">${esc(x.n)}</span>${tags(x)}<button class="mini" data-e="${x.id}">Editar</button></div>`).join('')}</section>`).join(''):'<div class="empty">Sin resultados.</div>';
}
function form(x){
  const fams=[...new Set(M.map(m=>m.f).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),e=x||{n:'',t:'Miembro',f:'',r:'',c:false};
  dlg.innerHTML=`<form id="mf"><h2>${x?'Editar':'Nuevo'} miembro</h2>
  <label class="f">Nombre completo<input type="text" id="n" value="${esc(e.n)}" required></label>
  <label class="f">Tipo<select id="t"><option ${e.t==='Miembro'?'selected':''}>Miembro</option><option ${e.t==='Visita'?'selected':''}>Visita</option></select></label>
  <label class="f">Familia<select id="f"><option value="">Iglesia en general</option>${fams.map(f=>`<option ${f===e.f?'selected':''} value="${esc(f)}">Familia ${esc(f)}</option>`).join('')}<option value="__new">＋ Nueva familia…</option></select></label>
  <label class="f" id="nfw" hidden>Apellido(s) de la nueva familia<input type="text" id="nf"></label>
  <label class="f">Rol en la familia<select id="r">${[['','—'],['papa','Papá'],['mama','Mamá'],['hijo','Hijo(a)']].map(([v,t])=>`<option value="${v}" ${v===e.r?'selected':''}>${t}</option>`).join('')}</select></label>
  <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="c" ${e.c?'checked':''} style="width:22px;height:22px"> Pertenece al coro</label>
  <div class="acts">${x?'<button type="button" class="btn red" id="del">Eliminar</button>':''}<button type="button" class="btn alt" id="cx">Cancelar</button><button class="btn" id="sv">Guardar</button></div></form>`;
  dlg.showModal();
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
    const row={nombre,tipo:$('#t').value,familia_id:fid,rol:fid&&$('#r').value||null,en_coro:$('#c').checked};
    const {error}=x?await sb.from('miembros').update(row).eq('id',x.id):await sb.from('miembros').insert(row);
    if(fail(error,'guardando')){$('#sv').disabled=false;return}
    dlg.close();await loadMembers();mdraw()};
}

sb.auth.getSession().then(({data})=>data.session?start():login());
})();
