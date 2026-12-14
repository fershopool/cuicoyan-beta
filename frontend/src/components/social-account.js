import { agendaOnly } from '../config/edition.js';
import { socialAvailable } from '../services/social-readiness.service.js';
import { el, announce } from '../utils/dom.js';
import { routes } from '../config/routes.js';
import { getSession, signInWithGoogle } from '../services/supabase.service.js';
import { openDialog } from './stories.js';
import { followId, loadFollowedProfileIds, setFollow, interactionState, setPostAction, listSavedPosts, listComments, addComment, deleteComment, countReactions, reportContent, blockAuthor, clearBlocks, pendingReports, resolveReport, myCommentIds, reportPreview } from '../services/social-account.service.js';

const button = (text, action) => el('button',{className:'button secondary',type:'button',text,onclick:action});
const notice = () => el('p',{className:'muted',attrs:{role:'status'}});
const errorText = 'No se pudo completar la acción. Inténtalo de nuevo.';
const accountGate = async () => {
  if ((await getSession())?.user?.id) return true;
  const result = await signInWithGoogle(new URL(routes.cuenta,location.origin).href);
  if (result?.status !== 'redirigiendo') throw new Error('sin-servicio');
  return false;
};
let followPromise;
const follows = () => followPromise || (followPromise=loadFollowedProfileIds().catch((error) => { followPromise=null; throw error; }));
export function followButton(kind, profile) {
  if (agendaOnly) return null;
  const id = followId(profile.id);
  if (!id) return null;
  let active = false;
  let loaded = false;
  const paint = (value) => {
    active = value;
    control.textContent = active ? 'Siguiendo' : 'Seguir';
    control.setAttribute('aria-pressed',String(active));
    control.setAttribute('aria-label',`${active?'Dejar de seguir':'Seguir'} a ${profile.name}`);
  };
  const control = button('Seguir',async () => {
    control.disabled=true;
    try {
      if (!await accountGate()) return;
      if (!loaded) { active=(await follows()).has(id); loaded=true; }
      await setFollow(kind,profile.id,!active);
      paint(!active);
      followPromise=null;
      window.dispatchEvent(new CustomEvent('cuicoyan:follows-change'));
      announce(active ? `Ahora sigues a ${profile.name}` : `Dejaste de seguir a ${profile.name}`);
    } catch (e) { announce(e?.code==='23514' ? 'Ya sigues a 80 perfiles, el máximo durante la beta.' : errorText); }
    finally { control.disabled=false; }
  });
  paint(false);
  control.disabled=true;
  const refresh = async () => {
    try {
      if (!await socialAvailable()) { control.title='El seguimiento aún no está habilitado en esta beta.'; return; }
      const ids = await follows(); loaded=true; paint(ids.has(id)); control.disabled=false;
    } catch { loaded=false; control.title='No pudimos conectar con Comunidad.'; }
  };
  // Directories may have dozens of cards; share one initial lookup and mirror duplicate controls.
  if (typeof window !== 'undefined') {
    const update = () => {
      if (control.isConnected) refresh();
      else window.removeEventListener('cuicoyan:follows-change',update);
    };
    window.addEventListener('cuicoyan:follows-change',update);
  }
  refresh();
  return control;
}
function reportDialog(id,isComment) {
  const status=notice();
  const select=el('select',{},[['spam','Spam'],['acoso','Acoso'],['suplantacion','Suplantación'],['derechos','Derechos de autor'],['otro','Otro']].map(([value,text])=>el('option',{value,text})));
  const send=button('Enviar reporte',async () => {
    send.disabled=true;
    try {
      if (!await accountGate()) return;
      await reportContent(id,select.value,isComment);
      status.textContent='Reporte enviado a moderación.';
    } catch(e) {
      status.textContent=e.code==='23505'?'Ya reportaste este contenido.':errorText;
      send.disabled=e.code==='23505';
    }
  });
  return openDialog('social-post-dialog','Reportar contenido',[el('h2',{text:'Reportar contenido'}),el('label',{},['Motivo ',select]),status,send]);
}
function commentsDialog(postId,focusId) {
  const status=notice();
  const list=el('div',{className:'social-comments'});
  const alias=el('input',{name:'alias',required:true,minLength:2,maxLength:35,placeholder:'Nombre público'});
  const body=el('textarea',{name:'body',required:true,maxLength:500,placeholder:'Escribe un comentario'});
  const send=el('button',{type:'submit',className:'button',text:'Comentar'});
  const form=el('form',{className:'pe-form'},[el('label',{},['Alias público (no uses tu correo)',alias]),el('label',{},['Comentario',body]),send]);
  form.hidden=true;
  const signIn=button('Inicia sesión para comentar',()=>accountGate().catch(()=>{status.textContent=errorText;}));
  signIn.hidden=true;
  const dialog=openDialog('social-post-dialog','Comentarios',[el('h2',{text:'Comentarios'}),status,list,form,signIn]);
  let session;
  const load=async () => {
    try {
      const [rows,mine]=await Promise.all([listComments(postId),session?.user ? myCommentIds(postId) : new Set()]);
      const sorted=focusId ? [...rows].sort((a,b)=>Number(b.id===focusId)-Number(a.id===focusId)) : rows;
      list.replaceChildren(...(sorted.length ? sorted.map((row) => {
        const report=button('Reportar',()=>reportDialog(row.id,true));
        const block=button('Bloquear autor',async () => {
          if (!window.confirm('¿Ocultar contenido de esta cuenta y bloquearla?')) return;
          try { if (!await accountGate()) return; await blockAuthor(postId,row.id); await load(); } catch {status.textContent=errorText;}
        });
        const remove=button('Borrar mi comentario',async()=>{
          if (!window.confirm('¿Borrar este comentario?')) return;
          try { if (await deleteComment(row.id)) await load(); else status.textContent='Solo el autor puede borrarlo.'; } catch {status.textContent=errorText;}
        });
        return el('article',{},[el('strong',{text:row.alias}),el('p',{text:row.body}),session?.user ? el('div',{className:'social-controls'},mine.has(row.id) ? [remove] : [report,block]) : null]);
      }) : [el('p',{className:'muted',text:'Aún no hay comentarios.'})]));
    } catch { status.textContent='No se pudieron cargar los comentarios.'; }
  };
  getSession().then(async (value)=>{session=value;form.hidden=!session?.user;signIn.hidden=!!session?.user;await load();}).catch(()=>{status.textContent=errorText;});
  form.addEventListener('submit',async(e)=>{
    e.preventDefault();
    if(alias.value.trim().length<2 || alias.value.includes('@') || !body.value.trim()) {status.textContent='Escribe un alias público válido y un comentario.';return;}
    send.disabled=true;
    try { await addComment(postId,alias.value,body.value); body.value='';status.textContent='Comentario publicado.';await load(); }
    catch { status.textContent=errorText; }
    finally { send.disabled=false; }
  });
  return dialog;
}
export function postInteractions(postId) {
  const status=notice();
  const row=el('div',{className:'social-controls'});
  let state=new Set();
  let hydrated=false;
  const update=async()=>{state=await interactionState(postId);hydrated=true;controls.forEach(([kind,control])=>{control.setAttribute('aria-pressed',String(state.has(kind)));});};
  const controls=[['reaccion','Me gusta'],['guardar','Guardar']].map(([kind,label])=>{
    const control=button(label,async()=>{
      control.disabled=true;
      try {
        if (!await accountGate()) return;
        if(!hydrated) await update();
        await setPostAction(postId,kind,!state.has(kind));
        await update();
        status.textContent=state.has(kind) ? (kind==='guardar'?'Publicación guardada.':'Reacción agregada.') : (kind==='guardar'?'Publicación quitada de guardados.':'Reacción retirada.');
        if(kind==='reaccion') { const n=await countReactions(postId);control.textContent=`Me gusta (${n})`; }
      }catch{status.textContent=errorText;}
      finally{control.disabled=false;}
    });
    control.setAttribute('aria-pressed','false');
    return [kind,control];
  });
  update().catch(()=>{});
  const block=button('Bloquear autor',async()=>{
    if (!window.confirm('¿Ocultar contenido de esta cuenta y bloquearla?')) return;
    try { if (!await accountGate()) return; await blockAuthor(postId); row.closest('article')?.remove(); announce('Autor bloqueado. Puedes levantar tus bloqueos desde Cuenta.'); } catch {status.textContent=errorText;}
  });
  row.append(...controls.map(([,control])=>control),button('Comentarios',()=>commentsDialog(postId)),button('Reportar',()=>reportDialog(postId,false)),block);
  return el('div',{},[row,status]);
}
export function socialAccountPanel() {
  const status=notice();
  const list=el('div');
  const saved=button('Ver publicaciones guardadas',async()=>{
    try {
      const rows=await listSavedPosts();
      list.replaceChildren(...(rows.length ? [el('ul',{},rows.map(({post_id,social_posts},index)=>el('li',{},[el('a',{href:`${routes.publicacion(post_id)}`,text:social_posts?.body?.slice(0,100) || `Publicación guardada ${index+1}`})])))] : [el('p',{text:'Aún no tienes publicaciones guardadas.'})]));
    } catch {status.textContent=errorText;}
  });
  const reset=button('Levantar todos mis bloqueos',async()=>{
    if (!window.confirm('¿Volver a mostrar contenido de todas las cuentas que bloqueaste?')) return;
    try {await clearBlocks();status.textContent='Bloqueos desactivados.';} catch {status.textContent=errorText;}
  });
  const actions=el('div',{className:'social-controls'},[saved,reset]);
  const panel=el('section',{className:'profile-block'},[el('h2',{text:'Tu comunidad'}),status,list]);
  socialAvailable().then((yes)=>{if(yes) panel.insertBefore(actions,status); else status.textContent='Comunidad aún no está habilitada.';}).catch(()=>{status.textContent=errorText;});
  return panel;
}
export function moderationPanel() {
  const status=notice();
  const list=el('div');
  const fill=async()=>{
    try {
      const rows=await pendingReports();
      list.replaceChildren(...(rows?.length ? rows.map((r)=>{
        const action=(label,remove)=>button(label,async()=>{
          if (remove && !window.confirm('¿Retirar el contenido de la comunidad?')) return;
          try{await resolveReport(r.id,remove);await fill();}catch{status.textContent=errorText;}
        });
        const content=el('p',{className:'muted'});
        const preview=button('Leer contenido reportado',async()=>{
          try { content.textContent=await reportPreview(r.id) || 'El contenido ya no está disponible.'; }
          catch { content.textContent=errorText; }
        });
        return el('article',{className:'profile-block'},[
          el('strong',{text:`Motivo: ${r.reason}`}),
          r.post_id ? el('a',{href:`${routes.publicacion(r.post_id)}`,text:'Ver publicación'}) : null,
          preview,content,
          el('div',{className:'social-controls'},[action('Cerrar sin retirar',false),action('Retirar contenido',true)]),
        ]);
      }) : [el('p',{text:'No hay reportes pendientes.'})]));
    }catch{status.textContent='No fue posible cargar la cola de reportes.';}
  };
  return el('section',{className:'profile-block'},[el('h2',{text:'Reportes de la comunidad'}),button('Ver cola de reportes',fill),status,list]);
}
