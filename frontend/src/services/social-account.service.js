import { getClient, getSession } from './supabase.service.js';

const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export const socialUuid = (value, prefix = '') => {
  const raw = String(value || '');
  const id = prefix && raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
  return UUID.test(id) ? id.toLowerCase() : '';
};
export const followId = (value) => String(value || '').startsWith('sb-') ? socialUuid(value, 'sb-') : '';
const result = async (query) => {
  const { data, error } = await query;
  if (error) throw error;
  return data;
};
const client = async () => {
  const sb = await getClient();
  if (!sb) throw new Error('sin-servicio');
  return sb;
};
async function signed() {
  if (!(await getSession())?.user?.id) throw new Error('sin-sesion');
  return client();
}
export async function loadFollowedProfileIds() {
  if (!(await getSession())?.user?.id) return new Set();
  const sb = await client();
  const rows = await result(sb.from('social_follows').select('artist_id,venue_id').limit(500));
  return new Set((rows || []).map((row) => row.artist_id || row.venue_id));
}
export async function setFollow(kind, profile, active) {
  const field = { artist: 'artist_id', venue: 'venue_id' }[kind];
  const id = followId(profile);
  if (!field || !id) throw new Error('perfil-invalido');
  const sb = await signed();
  if (!active) return result(sb.from('social_follows').delete().eq(field, id));
  try { return await result(sb.from('social_follows').insert({ [field]: id })); }
  catch (error) { if (error.code !== '23505') throw error; }
}
export async function interactionState(postId) {
  const sb = await client();
  const rows = (await getSession())?.user?.id ? await result(sb.from('social_post_actions').select('kind').eq('post_id',postId)) : [];
  return new Set((rows || []).map((row) => row.kind));
}
export async function setPostAction(postId, kind, active) {
  const sb = await signed();
  if (!active) return result(sb.from('social_post_actions').delete().eq('post_id',postId).eq('kind',kind));
  try { return await result(sb.from('social_post_actions').insert({ post_id: postId, kind })); }
  catch (error) { if (error.code !== '23505') throw error; }
}
export async function listSavedPosts() {
  const sb = await signed();
  return (await result(sb.from('social_post_actions').select('post_id,social_posts!inner(body)').eq('kind','guardar').limit(200))) || [];
}
export async function listComments(postId) {
  const sb = await client();
  return (await result(sb.from('social_comments').select('id,alias,body,created_at').eq('post_id',postId).order('created_at',{ascending:false}).limit(50))) || [];
}
export async function addComment(postId, alias, body) {
  const sb = await signed();
  return result(sb.from('social_comments').insert({ post_id:postId, alias:alias.trim(), body:body.trim() }));
}
export async function deleteComment(id) {
  const sb = await signed();
  const rows = await result(sb.from('social_comments').delete().eq('id',id).select('id'));
  return !!rows?.length;
}
export async function countReactions(postId) {
  const sb = await client();
  return Number(await result(sb.rpc('social_reaction_count',{p_post:postId})));
}
export async function reportContent(id, reason, isComment = false) {
  const sb = await signed();
  return result(sb.from('social_reports').insert({ [isComment?'comment_id':'post_id']:id, reason }));
}
export async function blockAuthor(postId, commentId = null) {
  const sb = await signed();
  return result(sb.rpc('social_block_author',{p_post:postId,p_comment:commentId}));
}
export async function clearBlocks() {
  const sb = await signed();
  return result(sb.rpc('social_clear_blocks'));
}
export async function pendingReports() {
  const sb = await signed();
  return result(sb.from('social_reports').select('id,post_id,comment_id,reason,created_at').eq('state','pendiente').order('created_at').limit(100));
}
export async function resolveReport(id, remove) {
  const sb = await signed();
  return result(sb.rpc('social_resolve_report',{p_report:id,p_remove:remove}));
}

export async function myCommentIds(postId) {
  const sb = await signed();
  return new Set((await result(sb.rpc('social_my_comment_ids',{p_post:postId}))) || []);
}
export async function reportPreview(reportId) {
  const sb = await signed();
  return result(sb.rpc('social_report_preview',{p_report:reportId}));
}
