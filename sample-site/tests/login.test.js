import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validateLogin } from '../src/login/LoginForm.js';
import { serializeCookie } from '../src/auth/cookies.js';
import { SESSION_TIMEOUT_MINUTES } from '../src/auth/session.js';

describe('LoginForm', () => {
  test('accepts a valid email and a long enough password', () => {
    assert.deepEqual(validateLogin({ email: 'lena@example.com', password: 'snowfall-42' }), []);
  });

  test('shows an error for a malformed email', () => {
    const errors = validateLogin({ email: 'lena.example.com', password: 'snowfall-42' });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /email address/);
  });

  test('shows an error for a short password', () => {
    const errors = validateLogin({ email: 'lena@example.com', password: 'short' });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /8 characters/);
  });

  test('shows both errors at once', () => {
    assert.equal(validateLogin({ email: '', password: '' }).length, 2);
  });
});

describe('session', () => {
  test('a sign-in lasts 30 minutes', () => {
    assert.equal(SESSION_TIMEOUT_MINUTES, 30);
  });

  test('the cookie carries the timeout in seconds and is secure', () => {
    const text = serializeCookie('sid', 'demo-1', { maxAge: SESSION_TIMEOUT_MINUTES * 60, sameSite: 'Strict' });
    assert.match(text, /Max-Age=1800/);
    assert.match(text, /SameSite=Strict/);
    assert.match(text, /Secure/);
  });
});
