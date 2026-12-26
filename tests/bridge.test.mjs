import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { EVENTS } from '../src/core/events.js';
import { PlatformBridge } from '../src/services/PlatformBridge.js';
import { fakeWindow, fakeSdk } from './fakeWindow.mjs';

const SAVE_KEY = 'shadow-fold-paper-light-save-v1';
const AD_FLOW = new Set([EVENTS.AD_REQUESTED, EVENTS.AD_STARTED, EVENTS.AD_FINISHED, EVENTS.AD_FAILED, EVENTS.AD_REWARD_GRANTED]);

function watch(bus) {
  const log = [];
  const names = Object.values(EVENTS);
  for (const name of names) {
    bus.on(name, (payload) => log.push({ name, payload }));
  }
  return {
    log,
    names: () => log.map((e) => e.name),
    of: (name) => log.filter((e) => e.name === name),
    clear: () => { log.length = 0; },
  };
}

test('local fallback mode: no SDK script → localStorage saves, no gameplay calls, no crash', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const win = fakeWindow('', { storage: {} });
  const bridge = new PlatformBridge(bus, { windowRef: win });
  try {
    assert.equal(bridge.mode, 'local');
    assert.equal(bridge.adblockDetected, false);
    const mode = await bridge.init();
    assert.equal(mode, 'local');
    assert.equal(w.of(EVENTS.AD_AVAILABILITY_CHANGED).length, 1);
    assert.deepEqual(w.of(EVENTS.AD_AVAILABILITY_CHANGED)[0].payload, { adblock: false });

    // Saves are mirrored to localStorage synchronously.
    bus.emit(EVENTS.SAVE_REQUESTED, { sunDrops: 75, muted: true });
    assert.deepEqual(JSON.parse(win.localStorage.getItem(SAVE_KEY)), { sunDrops: 75, muted: true });
    assert.deepEqual(bridge.readLocalSync(), { sunDrops: 75, muted: true });
    await bridge.flushSave();

    // Gameplay telemetry is a harmless no-op without the SDK.
    bridge.trackGameplay(true);
    bridge.trackGameplay(false);
  } finally {
    bridge.dispose();
  }
});

test('readLocalSync tolerates corrupt JSON and storage exceptions', () => {
  const bus = new EventBus();
  const win = fakeWindow('', { storage: { [SAVE_KEY]: '{not json' } });
  const bridge = new PlatformBridge(bus, { windowRef: win });
  assert.equal(bridge.readLocalSync(), null);
  const hostile = fakeWindow();
  Object.defineProperty(hostile, 'localStorage', { get() { throw new Error('denied'); } });
  const bridge2 = new PlatformBridge(new EventBus(), { windowRef: hostile });
  assert.equal(bridge2.readLocalSync(), null);
  bridge.dispose();
  bridge2.dispose();
});

test('mock rewarded ad: AD_REQUESTED → AD_STARTED → AD_FINISHED → AD_REWARD_GRANTED', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow() });
  try {
    await bridge.init();
    const ok = await bridge.requestRewardedAd('doubleSunDrops');
    assert.equal(ok, true);
    const names = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(names, ['ad:requested', 'ad:started', 'ad:finished', 'ad:reward-granted']);
    assert.deepEqual(w.of(EVENTS.AD_REQUESTED)[0].payload, { type: 'rewarded', rewardType: 'doubleSunDrops', mode: 'local' });
    assert.deepEqual(w.of(EVENTS.AD_REWARD_GRANTED)[0].payload, { rewardType: 'doubleSunDrops' });
  } finally {
    bridge.dispose();
  }
});

test('mock midgame ad finishes without granting any reward', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow() });
  try {
    await bridge.init();
    const ok = await bridge.showMidgameAd();
    assert.equal(ok, true);
    const names = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(names, ['ad:requested', 'ad:started', 'ad:finished']);
    assert.equal(w.of(EVENTS.AD_REQUESTED)[0].payload.type, 'midgame');
    assert.equal(w.of(EVENTS.AD_REQUESTED)[0].payload.rewardType, null);
    assert.equal(w.of(EVENTS.AD_REWARD_GRANTED).length, 0);
  } finally {
    bridge.dispose();
  }
});

test('?simulateAdError=1 mimics an unfilled requestAd: AD_FAILED, no reward, no AD_STARTED', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?simulateAdError=1') });
  try {
    await bridge.init();
    const first = bridge.requestRewardedAd('fireflyHint');
    // A second request while one is in flight is refused without side effects.
    const second = await bridge.requestRewardedAd('fireflyHint');
    assert.equal(second, false);
    const third = await bridge.showMidgameAd();
    assert.equal(third, false);
    assert.equal(await first, false);

    const adNames = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(adNames, ['ad:requested', 'ad:failed']);
    const failed = w.of(EVENTS.AD_FAILED)[0].payload;
    assert.equal(failed.code, 'unfilled');
    assert.equal(failed.type, 'rewarded');
    assert.equal(failed.simulated, true);
    assert.equal(w.of(EVENTS.AD_STARTED).length, 0);
    assert.equal(w.of(EVENTS.AD_FINISHED).length, 0);
    assert.equal(w.of(EVENTS.AD_REWARD_GRANTED).length, 0);

    // The bridge is usable again after a failure.
    w.clear();
    assert.equal(await bridge.requestRewardedAd('fireflyHint'), false);
    assert.equal(w.of(EVENTS.AD_FAILED).length, 1);
  } finally {
    bridge.dispose();
  }
});

test('?adblock=1: ads fail fast with code adblock and never emit AD_STARTED', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?adblock=1') });
  try {
    assert.equal(bridge.adblockDetected, true);
    await bridge.init();
    assert.deepEqual(w.of(EVENTS.AD_AVAILABILITY_CHANGED)[0].payload, { adblock: true });
    assert.equal(await bridge.requestRewardedAd('doubleSunDrops'), false);
    assert.equal(await bridge.showMidgameAd(), false);
    const adNames = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(adNames, ['ad:requested', 'ad:failed', 'ad:requested', 'ad:failed']);
    assert.equal(w.of(EVENTS.AD_FAILED)[0].payload.code, 'adblock');
    assert.equal(w.of(EVENTS.AD_REWARD_GRANTED).length, 0);
  } finally {
    bridge.dispose();
  }
});

test('?muteAudio=true mirrors the portal-forced mute and locks the toggle', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?muteAudio=true') });
  try {
    assert.equal(bridge.portalMuted, true);
    assert.equal(bridge.portalMuteLocked, true);
    await Promise.resolve(); // constructor microtask
    assert.equal(w.of(EVENTS.PORTAL_SETTINGS_CHANGED).length, 1);
    assert.deepEqual(w.of(EVENTS.PORTAL_SETTINGS_CHANGED)[0].payload, { muted: true, locked: true });
    await bridge.init();
    const last = w.of(EVENTS.PORTAL_SETTINGS_CHANGED).at(-1).payload;
    assert.deepEqual(last, { muted: true, locked: true });
  } finally {
    bridge.dispose();
  }
});

test('default: portal mute starts off and unlocked', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow() });
  try {
    assert.equal(bridge.portalMuted, false);
    assert.equal(bridge.portalMuteLocked, false);
    await bridge.init();
    const last = w.of(EVENTS.PORTAL_SETTINGS_CHANGED).at(-1).payload;
    assert.deepEqual(last, { muted: false, locked: false });
  } finally {
    bridge.dispose();
  }
});

test('SDK mode: init, cloud load/save, rewarded ad callbacks, gameplay lifecycle', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const cloud = { [SAVE_KEY]: JSON.stringify({ sunDrops: 300, highestUnlocked: 6, levels: {}, storybook: [], muted: false }) };
  const sdk = fakeSdk({ environment: 'local', cloud });
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?cgSdk=1', { sdk }) });
  try {
    assert.equal(await bridge.init(), 'sdk');
    assert.equal(bridge.mode, 'sdk');
    assert.equal(bridge.sdkEnvironment, 'local');
    assert.deepEqual(sdk.calls[0], ['init']);
    const remote = await bridge.loadRemoteProgress();
    assert.equal(remote.sunDrops, 300);
    assert.ok(sdk.calls.some(([name]) => name === 'data.getItem'));

    // Gameplay telemetry: start on demand, stop while a modal is open, resume on close.
    bridge.trackGameplay(true);
    assert.equal(sdk.calls.filter(([n]) => n === 'gameplayStart').length, 1);
    bus.emit(EVENTS.UI_MODAL_CHANGED, { open: true, modal: 'storybook' });
    assert.equal(sdk.calls.filter(([n]) => n === 'gameplayStop').length, 1);
    bus.emit(EVENTS.UI_MODAL_CHANGED, { open: false, modal: null });
    assert.equal(sdk.calls.filter(([n]) => n === 'gameplayStart').length, 2);
    // Duplicate intents don't spam the SDK.
    bridge.trackGameplay(true);
    assert.equal(sdk.calls.filter(([n]) => n === 'gameplayStart').length, 2);
    bridge.trackGameplay(false);
    assert.equal(sdk.calls.filter(([n]) => n === 'gameplayStop').length, 2);

    // Saving goes to the cloud and the local mirror.
    bus.emit(EVENTS.SAVE_REQUESTED, { sunDrops: 375, highestUnlocked: 7, levels: {}, storybook: [], muted: false });
    await bridge.flushSave();
    assert.ok(sdk.calls.some(([name]) => name === 'data.setItem'));
    assert.equal(JSON.parse(sdk.cloudStore.get(SAVE_KEY)).sunDrops, 375);

    // Rewarded ad: only the clean adFinished callback grants the reward.
    w.clear();
    const ok = await bridge.requestRewardedAd('doubleSunDrops');
    assert.equal(ok, true);
    assert.ok(sdk.calls.some(([n, type]) => n === 'requestAd' && type === 'rewarded'));
    const adNames = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(adNames, ['ad:requested', 'ad:started', 'ad:finished', 'ad:reward-granted']);
    assert.equal(w.of(EVENTS.AD_REQUESTED)[0].payload.mode, 'sdk');
    assert.equal(w.of(EVENTS.AD_STARTED)[0].payload.simulated, false);
    assert.deepEqual(w.of(EVENTS.AD_REWARD_GRANTED)[0].payload, { rewardType: 'doubleSunDrops' });
  } finally {
    bridge.dispose();
  }
});

test('SDK ad error: adError → AD_FAILED with SDK error, no reward, lock released', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const sdk = fakeSdk({ environment: 'local', adBehavior: 'error' });
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?cgSdk=1', { sdk }) });
  try {
    await bridge.init();
    assert.equal(await bridge.requestRewardedAd('fireflyHint'), false);
    const adNames = w.names().filter((n) => AD_FLOW.has(n));
    assert.deepEqual(adNames, ['ad:requested', 'ad:started', 'ad:failed']);
    const failed = w.of(EVENTS.AD_FAILED)[0].payload;
    assert.equal(failed.code, 'unfilled');
    assert.equal(failed.simulated, false);
    assert.equal(w.of(EVENTS.AD_REWARD_GRANTED).length, 0);
    // Not stuck: a later ad can still run.
    w.clear();
    assert.equal(await bridge.showMidgameAd(), false);
    assert.equal(w.of(EVENTS.AD_REQUESTED).length, 1, 'a new request is accepted after failure');
  } finally {
    bridge.dispose();
  }
});

test('SDK settings: portal mute changes are mirrored live and lock the toggle', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const sdk = fakeSdk({ environment: 'local', muteAudio: false });
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?cgSdk=1', { sdk }) });
  try {
    await bridge.init();
    w.clear();
    sdk.game._emitSettings({ muteAudio: true });
    assert.deepEqual(w.of(EVENTS.PORTAL_SETTINGS_CHANGED).at(-1).payload, { muted: true, locked: true });
    assert.equal(bridge.portalMuted, true);
    assert.equal(bridge.portalMuteLocked, true);

    sdk.game._emitSettings({ muteAudio: false });
    assert.deepEqual(w.of(EVENTS.PORTAL_SETTINGS_CHANGED).at(-1).payload, { muted: false, locked: false });
    assert.equal(bridge.portalMuted, false);
    assert.equal(bridge.portalMuteLocked, false);
    assert.equal(sdk.game.settings.muteAudio, false);
  } finally {
    bridge.dispose();
  }
});

test('URL-forced mute stays locked even if the SDK later reports muteAudio=false', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const sdk = fakeSdk({ environment: 'local', muteAudio: false });
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?cgSdk=1&muteAudio=true', { sdk }) });
  try {
    await bridge.init();
    assert.equal(bridge.portalMuted, true);
    assert.equal(bridge.portalMuteLocked, true);
    w.clear();
    sdk.game._emitSettings({ muteAudio: false });
    const last = w.of(EVENTS.PORTAL_SETTINGS_CHANGED).at(-1).payload;
    assert.deepEqual(last, { muted: true, locked: true });
  } finally {
    bridge.dispose();
  }
});

test('SDK adblock detection flows into AD_AVAILABILITY_CHANGED', async () => {
  const bus = new EventBus();
  const w = watch(bus);
  const sdk = fakeSdk({ environment: 'local', adblock: true });
  const bridge = new PlatformBridge(bus, { windowRef: fakeWindow('?cgSdk=1', { sdk }) });
  try {
    await bridge.init();
    assert.equal(bridge.adblockDetected, true);
    assert.deepEqual(w.of(EVENTS.AD_AVAILABILITY_CHANGED).at(-1).payload, { adblock: true });
    const started = Date.now();
    assert.equal(await bridge.requestRewardedAd('doubleSunDrops'), false);
    assert.ok(Date.now() - started < 1000, 'adblocked requests fail quickly');
    assert.equal(w.of(EVENTS.AD_FAILED).at(-1).payload.code, 'adblock');
    assert.equal(w.of(EVENTS.AD_REWARD_GRANTED).length, 0);
    // SDK ad.requestAd must never be called while adblocked.
    assert.equal(sdk.calls.filter(([n]) => n === 'requestAd').length, 0);
  } finally {
    bridge.dispose();
  }
});
