import { renderProductGrid, showCartCount } from '../products/ProductGrid.js';
import { mountSignup } from '../newsletter/signup.js';

const count = document.querySelector('[data-cart-count]');
renderProductGrid(document.querySelector('[data-products]'), { onAdd: () => showCartCount(count) });
showCartCount(count);
mountSignup(document.querySelector('[data-signup]'));
