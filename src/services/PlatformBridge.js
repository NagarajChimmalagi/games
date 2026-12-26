import { EVENTS } from '../core/events.js';

const SDK_KEY = 'shadow-fold-paper-light-save-v1';
const SDK_WAIT_MS = 1300;
const SDK_AD_TIMEOUT_MS = 180000;

function safeParse(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Adapter around CrazyGames SDK v3.
 *
 * Everything external is isolated here:
 *  - cloud data (with a localStorage mirror and fallback),
 *  - gameplayStart / gameplayStop,
 *  - rewarded & midgame ads,
 *  - the SDK's global mute setting.
 *
 * On localhost, plain file://, other hosts or when the SDK script is blocked,
 * the bridge automatically runs in local mode: progress is saved to
 * localStorage and ads become short, non-deceptive in-game mock breaks that
 * grant exactly the same rewards.
 */
export class PlatformBridge {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {{storageKey?: string, waitMs?: number, windowRef?: Window}} [options]
   */
  constructor(bus, options = {}) {
    this._bus = bus;
    this._storageKey = options.storageKey || SDK_KEY;
    this._waitMs = options.waitMs ?? SDK_WAIT_MS;
    this._win = options.windowRef || (typeof window !== 'undefined' ? window : null);

    this._sdk = null;
    this._mode = 'local'; // 'local' | 'sdk'
    this._initialized = false;
    this._sdkEnvironment = 'unavailable';

    // Portal / QA overrides. `?muteAudio=true` mirrors CrazyGames' forced
    // mute setting locally and locks the in-game unmute control.
    const query = new URLSearchParams(this._win?.location?.search || '');
    this._query = query;
    this._portalMuted = query.get('muteAudio') === 'true';
    this._portalMuteLocked = this._portalMuted;
    this._urlForcedMute = this._portalMuted;
    // `?simulateAdError=1` forces a requestAd-style error (no ad starts, no reward).
    // `?adblock=1` simulates SDK.ad.hasAdblock() === true (ads shown as unavailable).
    this._simulateAdError = query.get('simulateAdError') === '1';
    this._adblockDetected = query.get('adblock') === '1';
    this._adblockSource = query.get('adblock') === '1' ? 'query' : 'none';

    this._desiredModalOpen = false;
    this._wantedGameplayActive = false;
    this._gameplayCallActive = false;

    this._adInProgress = false;
    this._mockAdTimers = [];
    this._pendingSave = null;
    this._lastSavedJson = '';
    this._saveTimer = 0;
    this._disposed = false;

    // `?muteAudio=true` must take effect before the (possibly slow) SDK handshake.
    // The microtask lets Audio/UI finish subscribing to the bus first.
    if (this._portalMuted) {
      queueMicrotask(() => {
        if (!this._disposed) this._emitPortalSettings();
      });
    }

    bus.on(EVENTS.SAVE_REQUESTED, (persistent) => this._queueSave(persistent));
    bus.on(EVENTS.UI_MODAL_CHANGED, ({ open }) => {
      // Menus and storybook pages are non-gameplay time.
      if (open) this._desiredModalOpen = true;
      else this._desiredModalOpen = false;
      this._applyGameplayFromIntent();
    });

    this._onPageHide = () => { void this.flushSave(); };
    this._onVisibility = () => {
      if (this._win?.document?.visibilityState === 'hidden') void this.flushSave();
    };
    if (this._win?.addEventListener) {
      this._win.addEventListener('pagehide', this._onPageHide);
      this._win.addEventListener('beforeunload', this._onPageHide);
      this._win.document?.addEventListener('visibilitychange', this._onVisibility);
    }
  }

  get mode() {
    return this._mode;
  }

  get sdkEnvironment() {
    return this._sdkEnvironment;
  }

  /** True when ads are known to be blocked/unavailable (SDK detection or ?adblock=1). */
  get adblockDetected() {
    return this._adblockDetected;
  }

  /** True while a portal/URL forced mute is active. */
  get portalMuted() {
    return this._portalMuted;
  }

  get portalMuteLocked() {
    return this._portalMuteLocked;
  }

  // ── Local (instant) persistence ─────────────────────────────────────────

  /** Synchronous local mirror read used for instant first paint. */
  readLocalSync() {
    try {
      return safeParse(this._win?.localStorage?.getItem(this._storageKey));
    } catch {
      return null;
    }
  }

  _writeLocal(persistent) {
    try {
      this._win?.localStorage?.setItem(this._storageKey, JSON.stringify(persistent));
      return true;
    } catch {
      return false;
    }
  }

  // ── Init & cloud ────────────────────────────────────────────────────────

  async init() {
    if (this._initialized) return this._mode;
    const win = this._win;
    if (!win) {
      this._initialized = true;
      return this._mode;
    }

    // The CrazyGames script tags are deferred; wait briefly for them without
    // blocking first paint (the game is already playable behind this).
    const started = Date.now();
    while (!win.CrazyGames?.SDK && Date.now() - started < this._waitMs) {
      await delay(40);
    }

    const sdk = win.CrazyGames?.SDK;
    if (sdk) {
      this._sdk = sdk;
      try {
        this._sdkEnvironment = sdk.environment || 'unknown';
      } catch {
        this._sdkEnvironment = 'unknown';
      }

      // SDK v3 requires init(); it must resolve before any other SDK call.
      try {
        await Promise.resolve(sdk.init());
      } catch (error) {
        console.warn('[PlatformBridge] SDK.init() failed; using local fallback.', error);
        this._sdk = null;
      }

      // Only take the real-SDK path on CrazyGames itself. On localhost, local
      // mode keeps automated QA deterministic; append ?cgSdk=1 to exercise the
      // SDK's local test ads/data manually.
      const query = new URLSearchParams(win.location?.search || '');
      const forceLocalSdk = query.get('cgSdk') === '1';
      const canUseSdk = this._sdk && (this._sdkEnvironment === 'crazygames' || (this._sdkEnvironment === 'local' && forceLocalSdk));
      if (canUseSdk) {
        this._mode = 'sdk';
      } else {
        this._mode = 'local';
      }
    }

    this._initialized = true;

    if (this._mode === 'sdk') {
      this._installSdkSettingsListener();
      await this._checkAdblock();
    } else {
      // Local simulation of a portal-forced mute (?muteAudio=true).
      this._emitPortalSettings();
    }
    this._bus.emit(EVENTS.AD_AVAILABILITY_CHANGED, { adblock: this._adblockDetected });

    // If gameplay was already running before init finished, start telemetry.
    this._applyGameplayFromIntent();
    return this._mode;
  }

  /**
   * Read the cloud save. Returns null in local mode, when missing, or when the
   * SDK call fails for any reason (ad blockers, offline, data module disabled).
   */
  async loadRemoteProgress() {
    if (this._mode !== 'sdk' || !this._sdk?.data) return null;
    try {
      const raw = await Promise.resolve(this._sdk.data.getItem(this._storageKey));
      return safeParse(raw);
    } catch (error) {
      console.warn('[PlatformBridge] Cloud load failed; local save stays active.', error);
      return null;
    }
  }

  // ── Saving ──────────────────────────────────────────────────────────────

  _queueSave(persistent) {
    this._pendingSave = persistent;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    // Immediate local mirror: survives refresh even if the tab dies mid-debounce.
    this._lastSavedJson = JSON.stringify(persistent);
    this._writeLocal(persistent);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = 0;
      void this.flushSave();
    }, 260);
  }

  /** Push the latest known save to localStorage + CrazyGames cloud. */
  async flushSave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = 0;
    }
    const pending = this._pendingSave;
    this._pendingSave = null;
    if (!pending) return;
    const json = JSON.stringify(pending);
    this._lastSavedJson = json;
    this._writeLocal(pending);

    if (this._mode === 'sdk' && this._sdk?.data) {
      try {
        await Promise.resolve(this._sdk.data.setItem(this._storageKey, json));
      } catch (error) {
        console.warn('[PlatformBridge] Cloud save failed; local mirror kept.', error);
      }
    }
  }

  // ── Gameplay telemetry ──────────────────────────────────────────────────

  /**
   * Main calls this when play starts (level loaded / modal closed) or stops
   * (victory, menus, storybook, ads). Internally we respect modal/ad states.
   * @param {boolean} active
   */
  trackGameplay(active) {
    this._wantedGameplayActive = !!active;
    this._applyGameplayFromIntent();
  }

  _applyGameplayFromIntent() {
    if (!this._initialized) return;
    const shouldBeActive = !!this._wantedGameplayActive && !this._desiredModalOpen && !this._adInProgress;
    if (shouldBeActive === this._gameplayCallActive) return;
    this._gameplayCallActive = shouldBeActive;
    if (this._mode !== 'sdk' || !this._sdk?.game) return;
    try {
      if (shouldBeActive) this._sdk.game.gameplayStart();
      else this._sdk.game.gameplayStop();
    } catch (error) {
      console.warn('[PlatformBridge] gameplay lifecycle call failed.', error);
    }
  }

  _emitPortalSettings() {
    this._bus.emit(EVENTS.PORTAL_SETTINGS_CHANGED, {
      muted: this._portalMuted,
      locked: this._portalMuteLocked,
    });
  }

  _applyPortalSetting(muted) {
    // A URL-forced mute (`?muteAudio=true`) is permanent for the session;
    // otherwise the portal setting is mirrored live and locks the toggle
    // while it is on, exactly like the CrazyGames site does.
    this._portalMuted = this._urlForcedMute || muted === true;
    this._portalMuteLocked = this._portalMuted;
    this._emitPortalSettings();
  }

  _installSdkSettingsListener() {
    try {
      const game = this._sdk?.game;
      if (game?.settings && typeof game.settings.muteAudio === 'boolean') {
        this._applyPortalSetting(game.settings.muteAudio);
      }
      if (game?.addSettingsChangeListener) {
        this._settingsListener = (settings) => {
          this._applyPortalSetting(settings?.muteAudio === true);
        };
        game.addSettingsChangeListener(this._settingsListener);
      }
    } catch (error) {
      console.warn('[PlatformBridge] Could not subscribe to SDK settings.', error);
    }
  }

  async _checkAdblock() {
    try {
      if (this._sdk?.ad?.hasAdblock) {
        const blocked = await Promise.resolve(this._sdk.ad.hasAdblock());
        if (blocked === true && !this._adblockDetected) {
          this._adblockDetected = true;
          this._adblockSource = 'sdk';
        }
      }
    } catch {
      // Adblock detection is best-effort only.
    }
  }

  // ── Ads ─────────────────────────────────────────────────────────────────

  /**
   * Rewarded ad. Only a clean `adFinished` grants the reward; every error path
   * (adblock, unfilled, cooldown, disabled, timeout) resolves false.
   * @param {'fireflyHint'|'doubleSunDrops'} rewardType
   * @returns {Promise<boolean>}
   */
  async requestRewardedAd(rewardType) {
    if (this._adInProgress) return false;
    const ok = await this._runAd('rewarded', rewardType);
    if (ok) {
      this._bus.emit(EVENTS.AD_REWARD_GRANTED, { rewardType });
      return true;
    }
    return false;
  }

  /**
   * Interstitial-style midgame ad. Resolves true when finished, false on any
   * error. The caller should advance to the next level in either case.
   * @returns {Promise<boolean>}
   */
  async showMidgameAd() {
    if (this._adInProgress) return false;
    return this._runAd('midgame', null);
  }

  async _runAd(type, rewardType) {
    if (this._adInProgress) return false;
    this._adInProgress = true;
    this._applyGameplayFromIntent();
    this._bus.emit(EVENTS.AD_REQUESTED, { type, rewardType, mode: this._mode });
    if (this._onAdStateChanged) this._onAdStateChanged(true);

    let ok = false;
    if (this._adblockDetected) {
      // Known ad-blocker: fail politely without ever starting an ad.
      await delay(220);
      this._bus.emit(EVENTS.AD_FAILED, {
        type,
        simulated: true,
        code: 'adblock',
        message: 'Ad unavailable',
      });
      ok = false;
    } else if (this._simulateAdError) {
      // QA hook: behaves like an unfilled requestAd auction (no adStarted).
      await delay(380);
      this._bus.emit(EVENTS.AD_FAILED, {
        type,
        simulated: true,
        code: 'unfilled',
        message: 'Ad unavailable',
      });
      ok = false;
    } else if (this._mode === 'sdk' && this._sdk?.ad?.requestAd) {
      ok = await this._runSdkAd(type);
    } else {
      ok = await this._runMockAd(type);
    }

    this._adInProgress = false;
    if (this._onAdStateChanged) this._onAdStateChanged(false);
    this._applyGameplayFromIntent();
    return ok;
  }

  _runMockAd(type) {
    // A visible, honest local break used off-portal and in automated previews.
    // It mirrors the real callback order: request → adStarted → adFinished.
    return new Promise((resolve) => {
      const isRewarded = type === 'rewarded';
      const startAt = 140;
      const endAt = isRewarded ? 980 : 840;
      this._mockAdTimers.push(setTimeout(() => {
        this._bus.emit(EVENTS.AD_STARTED, { type, simulated: true });
      }, startAt));
      this._mockAdTimers.push(setTimeout(() => {
        this._bus.emit(EVENTS.AD_FINISHED, { type, simulated: true });
        resolve(true);
      }, endAt));
    });
  }

  _runSdkAd(type) {
    return new Promise((resolve) => {
      let settled = false;
      let started = false;
      const timeout = setTimeout(() => {
        finish(false, { code: 'timeout', message: 'Ad request timed out' });
      }, SDK_AD_TIMEOUT_MS);

      const finish = (success, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (success) {
          this._bus.emit(EVENTS.AD_FINISHED, { type, simulated: false });
        } else {
          this._bus.emit(EVENTS.AD_FAILED, {
            type,
            simulated: false,
            code: error?.code || 'other',
            message: error?.message || 'Ad unavailable',
          });
        }
        resolve(success);
      };

      const callbacks = {
        adStarted: () => {
          if (settled || started) return;
          started = true;
          this._bus.emit(EVENTS.AD_STARTED, { type, simulated: false });
        },
        adFinished: () => finish(true, null),
        adError: (error) => finish(false, error),
      };

      try {
        // The real SDK uses these callbacks; a Promise is also tolerated for
        // wrappers/test doubles that resolve when the ad has completed.
        const maybePromise = this._sdk.ad.requestAd(type, callbacks);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(
            () => finish(true, null),
            (error) => finish(false, error),
          );
        }
      } catch (error) {
        finish(false, error);
      }
    });
  }

  /** Optional observer used by composition root to mirror ad state. */
  setAdStateListener(listener) {
    this._onAdStateChanged = typeof listener === 'function' ? listener : null;
  }

  dispose() {
    this._disposed = true;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    for (const timer of this._mockAdTimers) clearTimeout(timer);
    this._mockAdTimers.length = 0;
    this._win?.removeEventListener?.('pagehide', this._onPageHide);
    this._win?.removeEventListener?.('beforeunload', this._onPageHide);
    this._win?.document?.removeEventListener?.('visibilitychange', this._onVisibility);
    if (this._mode === 'sdk' && this._settingsListener) {
      try {
        this._sdk?.game?.removeSettingsChangeListener?.(this._settingsListener);
      } catch {
        // ignore teardown failures
      }
    }
  }
}
