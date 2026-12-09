/**
 * plans.js — Planes y cupos de FitCheck
 * ======================================
 * Fuente única de verdad para límites, precios y packs.
 * 1 crédito IA = 1 prenda procesada.
 */

export const PLAN_ORDER = ['free', 'plus', 'pro', 'b2b'];

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceLabel: 'USD 0/mes',
    priceUsd: 0,
    garmentsLimit: 25,
    bgRemovals: 15,
    outfitsLimit: 10,
    aiCredits: 3,
    watermark: 'always',
    tagline: 'Para empezar a ordenar tu guardarropas.',
    includes: [
      'Hasta 25 prendas',
      '15 recortes de fondo iniciales',
      'Hasta 10 outfits guardados',
      '3 créditos IA por mes',
      'Marca de agua fija en looks IA',
    ],
    excludes: [
      'Sin créditos extra incluidos',
      'Sin marca de agua opcional',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    priceLabel: 'USD 6/mes',
    priceUsd: 6,
    garmentsLimit: 150,
    bgRemovals: 40,
    outfitsLimit: Infinity,
    aiCredits: 40,
    watermark: 'optional',
    tagline: 'Para usar FitCheck todas las semanas.',
    includes: [
      'Hasta 150 prendas',
      '40 recortes de fondo por mes',
      'Outfits ilimitados',
      '40 créditos IA por mes',
      'Marca de agua opcional',
    ],
    excludes: [
      'Sin cola prioritaria',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: 'USD 12/mes',
    priceUsd: 12,
    garmentsLimit: Infinity,
    bgRemovals: 120,
    outfitsLimit: Infinity,
    aiCredits: 100,
    watermark: 'off',
    tagline: 'Para power users y creadores.',
    includes: [
      'Prendas ilimitadas',
      '120 recortes de fondo por mes',
      'Outfits ilimitados',
      '100 créditos IA por mes',
      'Sin marca de agua',
      'Cola prioritaria',
    ],
    excludes: [],
  },
  b2b: {
    id: 'b2b',
    name: 'Tiendas B2B',
    priceLabel: 'USD 90/mes',
    priceUsd: 90,
    garmentsLimit: 200,
    bgRemovals: 100,
    outfitsLimit: Infinity,
    aiCredits: 500,
    watermark: 'optional',
    tagline: 'Para locales y marcas que venden con looks.',
    includes: [
      'Hasta 200 prendas',
      '100 recortes de fondo por mes',
      'Outfits ilimitados',
      '500 créditos IA por mes',
      'Gestión comercial (demo académica)',
    ],
    excludes: [],
  },
};

export const CREDIT_PACKS = [
  {
    id: 'mini',
    name: 'Pack Mini',
    credits: 20,
    priceLabel: 'USD 3',
    priceUsd: 3,
    description: '20 créditos IA extra (compra única).',
  },
  {
    id: 'full',
    name: 'Pack Full',
    credits: 60,
    priceLabel: 'USD 7',
    priceUsd: 7,
    description: '60 créditos IA extra (compra única).',
  },
];

export const PLAN_LIMITS = Object.fromEntries(
  Object.entries(PLANS).map(([id, p]) => [id, {
    garmentsLimit: p.garmentsLimit,
    bgRemovals: p.bgRemovals,
    outfitsLimit: p.outfitsLimit,
    aiCredits: p.aiCredits,
  }])
);

export function getPlan(planId) {
  return PLANS[planId] || PLANS.free;
}

export function formatLimit(value) {
  return value === Infinity ? 'Ilimitado' : String(value);
}

export function canUseWatermarkToggle(planId) {
  return getPlan(planId).watermark === 'optional';
}

export function defaultWatermarkForPlan(planId) {
  const mode = getPlan(planId).watermark;
  if (mode === 'off') return false;
  return true; // free: always, plus/b2b: default on
}

export function isWatermarkForcedOff(planId) {
  return getPlan(planId).watermark === 'off';
}

export function isWatermarkForcedOn(planId) {
  return getPlan(planId).watermark === 'always';
}
