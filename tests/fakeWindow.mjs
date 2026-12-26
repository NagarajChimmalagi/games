/**
 * Minimal browser doubles for exercising PlatformBridge under Node.
 * No jsdom, no third-party dependencies: only the handful of properties the
 * bridge touches are provided.
 */

export function fakeWindow(search = '', { sdk = null, storage = {} } = {}) {
  const listeners = new Map();
  const store = new Map(Object.entries(storage));
  const win = {
    location: { search },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      _raw: store,
    },
    document: {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
    dispatch(type) {
      for (const fn of listeners.get(type) ?? []) fn({ type });
    },
  };
  if (sdk) win.CrazyGames = { SDK: sdk };
  return win;
}

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Resolve once `predicate()` is true, or reject after `timeout` ms. */
export function waitFor(predicate, timeout = 3000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - started > timeout) return reject(new Error('waitFor timed out'));
      setTimeout(tick, 10);
    };
    tick();
  });
}

/** A programmable SDK v3 double. */
export function fakeSdk({
  environment = 'local',
  muteAudio = false,
  adblock = false,
  cloud = null,
  adBehavior = 'finish', // 'finish' | 'error' | 'silent'
} = {}) {
  const calls = [];
  const settingsListeners = new Set();
  const cloudStore = new Map(cloud ? Object.entries(cloud) : []);
  const sdk = {
    environment,
    calls,
    cloudStore,
    init: async () => { calls.push(['init']); },
    game: {
      settings: { muteAudio },
      gameplayStart: () => calls.push(['gameplayStart']),
      gameplayStop: () => calls.push(['gameplayStop']),
      addSettingsChangeListener(fn) { settingsListeners.add(fn); },
      removeSettingsChangeListener(fn) { settingsListeners.delete(fn); },
      _emitSettings(next) {
        sdk.game.settings = next;
        for (const fn of settingsListeners) fn(next);
      },
    },
    ad: {
      hasAdblock: async () => adblock,
      requestAd: (type, callbacks) => {
        calls.push(['requestAd', type]);
        if (adBehavior === 'silent') return; // never calls back (timeout path)
        setTimeout(() => {
          calls.push(['adStarted', type]);
          callbacks.adStarted?.();
        }, 10);
        setTimeout(() => {
          if (adBehavior === 'error') callbacks.adError?.({ code: 'unfilled', message: 'No ad' });
          else callbacks.adFinished?.();
        }, 30);
      },
    },
    data: {
      getItem: (key) => {
        calls.push(['data.getItem', key]);
        return cloudStore.has(key) ? cloudStore.get(key) : null;
      },
      setItem: (key, value) => {
        calls.push(['data.setItem', key]);
        cloudStore.set(key, value);
      },
    },
  };
  return sdk;
}
