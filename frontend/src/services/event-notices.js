// A notice belongs to a visible event with a server change newer than the account's last seen version.
export function noticeCount(plans) {
  return (plans || []).reduce((count, plan) => count + (hasEventNotice(plan) ? 1 : 0), 0);
}

export function hasEventNotice({ events, seen_change: seen }) {
  if (!events?.changed_at || !seen) return false;
  return Date.parse(events.changed_at) > Date.parse(seen);
}

export const EVENT_NOTICES_CHANGED = 'cuicoyan:event-notices-changed';
export const PLAN_NOTICES_ID = 'mis-planes';
export function noticesLabel(count) {
  return count > 0 ? `${count} aviso${count === 1 ? '' : 's'} sin leer` : '';
}
