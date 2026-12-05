# Pinecone & Parol

A small, made-up holiday shop: lanterns, garlands and gift baskets. Everything here is fictional: the
shop, its products, its people and its copy. There are no real accounts, orders or payments; the login
and checkout are demos that keep everything in the browser.

## Run it

Open `index.html` through any static server (for example `npx serve .`). There is no build step.

## Test it

```
npm test
```

Node's built-in test runner; no dependencies.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `login.html`, `checkout.html`, `faq.html` | The pages |
| `styles/site.css` | The shop's look |
| `src/login/` | The login form |
| `src/auth/` | The session (how long a sign-in lasts) and its cookie |
| `src/cart/` | The cart, kept in the browser |
| `src/checkout/` | The order summary |
| `src/newsletter/` | The newsletter signup |
| `src/products/` | The product list and grid |
| `src/home/` | The home page's script |
| `tests/` | Tests for the login form and the cart |
| `db/migrations/` | The schema the shop's orders would use |
| `.github/workflows/ci.yml` | Runs the tests |
| `OVERNIGHT.md` | Review notes for this site |
