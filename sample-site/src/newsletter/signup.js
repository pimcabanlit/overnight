// The newsletter signup. For now it keeps the address in this browser only.
// The mailing service will be connected later.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function subscribe(email, storage = localStorage) {
  const clean = email.trim().toLowerCase();
  if (!EMAIL.test(clean)) return { ok: false, message: 'Enter an email address like name@example.com.' };
  storage.setItem('pp-newsletter', clean);
  return { ok: true, message: 'Thanks! You are on the list (in this demo, only in your browser).' };
}

export function mountSignup(form) {
  const out = form.querySelector('[data-result]');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const result = subscribe(form.email.value);
    out.textContent = result.message;
  });
}
