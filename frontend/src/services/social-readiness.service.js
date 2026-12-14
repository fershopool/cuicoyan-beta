import { getClient } from './supabase.service.js';

export const isMissingSocialSchema = (error) => ['42P01','42703','PGRST200','PGRST204','PGRST205'].includes(error?.code);
let availability;
export async function socialAvailable() {
  if (!availability) {
    availability = (async () => {
      const sb = await getClient();
      if (!sb) return false;
      const {error} = await sb.from('social_posts').select('id').limit(1);
      if (!error) return true;
      if (isMissingSocialSchema(error)) return false;
      throw error;
    })().catch(error => { availability = null; throw error; });
  }
  return availability;
}
