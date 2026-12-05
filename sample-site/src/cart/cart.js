// The cart lives in localStorage (or any object with getItem and setItem, for tests).

const KEY = 'pp-cart';

export function loadCart(storage) {
  try {
    const items = JSON.parse(storage.getItem(KEY) || '[]');
    return Array.isArray(items) ? items : [];
  } catch {
    // A broken saved cart is dropped rather than breaking the page.
    return [];
  }
}

export function saveCart(storage, items) {
  storage.setItem(KEY, JSON.stringify(items));
  return items;
}

export function addToCart(storage, productId, quantity = 1) {
  const items = loadCart(storage);
  const hit = items.find(i => i.id === productId);
  if (hit) hit.quantity += quantity;
  else items.push({ id: productId, quantity });
  return saveCart(storage, items);
}

export function cartCount(items) {
  return items.reduce((n, i) => n + i.quantity, 0);
}

export function cartTotal(items, products) {
  return items.reduce((sum, i) => {
    const p = products.find(x => x.id === i.id);
    return p ? sum + p.priceCentavos * i.quantity : sum;
  }, 0);
}

// Saves after a short pause, so typing in a quantity box doesn't write on every key.
export function saveSoon(storage, items, delayMs = 50) {
  return new Promise(resolve => setTimeout(() => resolve(saveCart(storage, items)), delayMs));
}
