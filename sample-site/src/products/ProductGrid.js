import { products, formatPrice } from './products.js';
import { addToCart, loadCart, cartCount } from '../cart/cart.js';

export function renderProductGrid(list, { onAdd } = {}) {
  list.replaceChildren(...products.map(p => {
    const item = document.createElement('li');
    item.className = 'product';
    const name = Object.assign(document.createElement('h3'), { textContent: p.name });
    const blurb = Object.assign(document.createElement('p'), { className: 'product-blurb', textContent: p.blurb });
    const price = Object.assign(document.createElement('p'), { className: 'product-price', textContent: formatPrice(p.priceCentavos) });
    const add = Object.assign(document.createElement('button'), { type: 'button', className: 'product-add', textContent: 'Add to cart' });
    add.addEventListener('click', () => {
      const items = addToCart(localStorage, p.id);
      if (onAdd) onAdd(items);
    });
    item.append(name, blurb, price, add);
    return item;
  }));
}

export function showCartCount(el) {
  el.textContent = String(cartCount(loadCart(localStorage)));
}
