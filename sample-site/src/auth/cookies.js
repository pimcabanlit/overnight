// A tiny cookie helper. The demo shop has no server, so the cookie only lives in this browser.

export function serializeCookie(name, value, { maxAge, path = '/', sameSite = 'Lax', secure = true } = {}) {
  const parts = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === 'number') parts.push(`Max-Age=${Math.floor(maxAge)}`);
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export const cookies = {
  set(name, value, options) {
    const text = serializeCookie(name, value, options);
    if (typeof document !== 'undefined') document.cookie = text;
    return text;
  },
  get(name) {
    if (typeof document === 'undefined') return null;
    const hit = document.cookie.split('; ').find(c => c.startsWith(encodeURIComponent(name) + '='));
    return hit ? decodeURIComponent(hit.split('=')[1]) : null;
  },
  clear(name) {
    return this.set(name, '', { maxAge: 0 });
  }
};
