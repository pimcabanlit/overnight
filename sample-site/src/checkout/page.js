import { mountCheckout } from './checkout.js';

mountCheckout(document.querySelector('[data-checkout]'), document.querySelector('[data-summary]'));
import { showCartCount } from '../products/ProductGrid.js';

showCartCount(document.querySelector('[data-cart-count]'));
