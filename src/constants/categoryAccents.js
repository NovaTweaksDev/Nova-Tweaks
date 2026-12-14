const CATEGORY_ACCENTS = {
  performance: '#69A7EA',
  system: '#F46F83',
  network: '#35CBE0',
  appearance: '#58BEA4',
  privacy: '#74BE72',
  security: '#74BE72',
  apps: '#70A9ED',
  backup: '#69A7EA',
  settings: '#69A7EA',
  debloat: '#F2B64D',
  boot: '#F79458',
  startup: '#F79458',
  advanced: '#B47CF5',
  latency: '#B47CF5',
  hardware: '#7598FF'
};

const CATEGORY_ALIASES = {
  all: 'performance',
  general: 'system',
  'quick picks': 'performance',
  recommended: 'performance',
  'debloat & privacy': 'privacy',
  'boot & kernel': 'boot',
  'advanced lab': 'advanced',
  'cpu & scheduler': 'hardware',
  'gpu & graphics': 'hardware',
  'power & thermals': 'hardware',
  'kernel / boot': 'boot',
  'ui / background': 'appearance'
};

export const FALLBACK_CATEGORY_ACCENT = '#69A7EA';

export function normalizeCategoryAccentKey(category) {
  return String(category || '')
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function getCategoryAccent(category, fallback = FALLBACK_CATEGORY_ACCENT) {
  const key = normalizeCategoryAccentKey(category);
  const mappedKey = CATEGORY_ALIASES[key] || key;
  return CATEGORY_ACCENTS[mappedKey] || fallback;
}

export function getCategoryAccentStyle(category, fallback = FALLBACK_CATEGORY_ACCENT) {
  return {
    '--category-accent': getCategoryAccent(category, fallback)
  };
}

export { CATEGORY_ACCENTS };
