import { extendSampleData } from './data.js';

const KEY = 'nelms-demo-v2';

export function loadState(demo) {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    if (value?.version === 2 && Array.isArray(value.shipments))
      return extendSampleData(value, demo);
  } catch {
    /* corrupt demo storage falls back to a fresh seed */
  }
  return structuredClone(demo);
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function resetState(demo) {
  localStorage.removeItem(KEY);
  return structuredClone(demo);
}
