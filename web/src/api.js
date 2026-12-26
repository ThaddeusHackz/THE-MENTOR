export const API = import.meta.env.VITE_API_URL || 'https://xmbkmdqaczlxkdarayyy.supabase.co/functions/v1/mentor-api';
export const session = {
  get: () => { try { return sessionStorage.getItem('mentor') || ''; } catch { return ''; } },
  set: (t) => { try { t ? sessionStorage.setItem('mentor', t) : sessionStorage.removeItem('mentor'); } catch { /* private mode */ } },
};
export async function api(action, body = {}) {
  const t = session.get();
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', ...(t && { authorization: `Bearer ${t}` }) }, body: JSON.stringify({ action, ...body }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: r.status });
  return data;
}
export async function put(url, file, type) {
  const r = await fetch(url, { method: 'PUT', headers: { 'content-type': type }, body: file });
  if (!r.ok) throw new Error(r.status === 413 ? 'File is too large' : 'Upload failed');
}
export const money = (c, cur) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(c / 100);
