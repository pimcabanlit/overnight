import { products, formatPrice } from '../products/products.js';
import { loadCart, cartTotal, saveCart } from '../cart/cart.js';

// A demo checkout: it shows the order and records nothing. There is no payment step.
export function renderSummary(container) {
  const items = loadCart(localStorage);
  if (items.length === 0) {
    container.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Your cart is empty.' }));
    return;
  }
  const list = document.createElement('ul');
  list.className = 'summary';
  for (const i of items) {
    const p = products.find(x => x.id === i.id);
    if (!p) continue;
    list.append(Object.assign(document.createElement('li'), {
      textContent: `${i.quantity} × ${p.name}: ${formatPrice(p.priceCentavos * i.quantity)}`
    }));
  }
  const total = Object.assign(document.createElement('p'), {
    className: 'total',
    textContent: 'Total: ' + formatPrice(cartTotal(items, products))
  });
  container.replaceChildren(list, total);
}

export function mountCheckout(form, container) {
  renderSummary(container);
  form.addEventListener('submit', event => {
    event.preventDefault();
    saveCart(localStorage, []);
    form.replaceWith(Object.assign(document.createElement('p'), {
      className: 'notice',
      textContent: 'Thank you! This is a demo shop, so no order was placed and nothing was charged.'
    }));
    renderSummary(container);
  });
}
