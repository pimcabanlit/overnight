// The shop's products. Made up.

export const products = [
  { id: 'capiz-star', name: 'Capiz star lantern', priceCentavos: 189900, blurb: 'Shell windows that glow warm at night.' },
  { id: 'parol-kit', name: 'Bamboo parol kit', priceCentavos: 64900, blurb: 'Build a five-point star with the family.' },
  { id: 'pine-garland', name: 'Pine cone garland', priceCentavos: 89900, blurb: 'Two metres of cones and red ribbon.' },
  { id: 'ginger-tea', name: 'Ginger tea tin', priceCentavos: 34900, blurb: 'Salabat for cold December mornings.' },
  { id: 'gift-basket', name: 'Woven gift basket', priceCentavos: 129900, blurb: 'Hand-woven, ready to fill.' },
  { id: 'rice-cake-mold', name: 'Rice cake mold', priceCentavos: 49900, blurb: 'Clay mold for bibingka.' }
];

export function formatPrice(centavos) {
  return '₱' + (centavos / 100).toLocaleString('en-PH', { minimumFractionDigits: 2 });
}
