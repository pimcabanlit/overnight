import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addToCart, loadCart, cartCount, cartTotal, saveSoon } from '../src/cart/cart.js';
import { products } from '../src/products/products.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

describe('cart', () => {
  test('adds a product and counts it', () => {
    const s = memoryStorage();
    addToCart(s, 'parol-kit');
    addToCart(s, 'parol-kit', 2);
    assert.equal(cartCount(loadCart(s)), 3);
  });

  test('totals the cart in centavos', () => {
    const items = [{ id: 'ginger-tea', quantity: 2 }];
    assert.equal(cartTotal(items, products), 69800);
  });

  test('drops a broken saved cart', () => {
    const s = memoryStorage();
    s.setItem('pp-cart', '{not json');
    assert.deepEqual(loadCart(s), []);
  });

  test('keeps the cart after reload', async () => {
    const s = memoryStorage();
    const pending = saveSoon(s, [{ id: 'capiz-star', quantity: 1 }], 50);
    // Waits only a little longer than the save delay, so a slow machine can miss it.
    await new Promise(resolve => setTimeout(resolve, 55));
    assert.deepEqual(loadCart(s), [{ id: 'capiz-star', quantity: 1 }]);
    await pending;
  });
});
