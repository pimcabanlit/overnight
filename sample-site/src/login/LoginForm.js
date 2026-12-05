import { startSession } from '../auth/session.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns a list of problems, empty when the form can be sent.
export function validateLogin({ email = '', password = '' } = {}) {
  const errors = [];
  if (!EMAIL.test(email.trim())) errors.push('Enter an email address like name@example.com.');
  if (password.length < 8) errors.push('The password needs at least 8 characters.');
  return errors;
}

// The demo shop has no accounts: any valid email signs in, in this browser only.
export function signIn({ email }) {
  const id = 'demo-' + email.trim().toLowerCase().replace(/[^a-z0-9]/g, '-');
  startSession({ id });
  return { id };
}

export function mountLoginForm(form) {
  const errorBox = form.querySelector('[data-errors]');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = { email: form.email.value, password: form.password.value };
    const errors = validateLogin(data);
    errorBox.replaceChildren(...errors.map(text => Object.assign(document.createElement('li'), { textContent: text })));
    errorBox.hidden = errors.length === 0;
    if (errors.length) {
      form.email.focus();
      return;
    }
    signIn(data);
    form.replaceWith(Object.assign(document.createElement('p'), {
      className: 'notice',
      textContent: 'Signed in to the demo shop. Nothing was sent anywhere.'
    }));
  });
}
