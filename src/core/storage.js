// All persistence is local browser storage only (localStorage), namespaced
// so it never collides with other apps on the same origin.
const KEY = 'aqua-park-fable:v1';

export const IS_TOUCH =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);

const DEFAULTS = {
  settings: {
    quality: 'auto', // auto | low | medium | high
    shadows: !IS_TOUCH, // default off on mobile
    post: false, // postprocessing (bloom), default off
    trails: true,
    splashes: true,
    sensitivity: 1.0, // 0.5 .. 1.6
    leftHanded: false,
    sound: true,
    practiceDefault: false,
  },
  bestTime: null, // best Race-mode finish time (seconds)
  bestPlace: null,
  racesFinished: 0,
  palette: 0,
  accessory: 0,
  unlocks: [], // e.g. ['palette4','palette5','acc_cap','acc_ring']
};

function deepMerge(base, over) {
  const out = { ...base };
  for (const k of Object.keys(over || {})) {
    if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) && typeof over[k] === 'object') {
      out[k] = deepMerge(out[k], over[k]);
    } else {
      out[k] = over[k];
    }
  }
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return deepMerge(DEFAULTS, JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const store = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage may be unavailable (private mode); play session-only */
  }
}

export function unlock(id) {
  if (!store.unlocks.includes(id)) {
    store.unlocks.push(id);
    save();
    return true;
  }
  return false;
}

export function hasUnlock(id) {
  return store.unlocks.includes(id);
}
