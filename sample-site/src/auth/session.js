import { cookies } from './cookies.js';

export const SESSION_TIMEOUT_MINUTES = 30;

export function startSession(user) {
  return cookies.set('sid', user.id, {
    maxAge: SESSION_TIMEOUT_MINUTES * 60,
    sameSite: 'Strict'
  });
}

export function currentSession() {
  const id = cookies.get('sid');
  return id ? { id } : null;
}

export function endSession() {
  return cookies.clear('sid');
}
