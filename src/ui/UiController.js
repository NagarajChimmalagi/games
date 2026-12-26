import { EVENTS } from '../core/events.js';
import { COLOR_PALETTE } from '../engine/ColorMix.js';
import { STORYBOOK_SCENES, findStorybookItem } from '../data/StorybookCatalog.js';
import { CAMPAIGN_LEVEL_COUNT, CAMPAIGN_CORE_COUNT, getCatalogLevel } from '../data/LevelCatalog.js';

const LANTERN_PALETTE_INDEX = Object.freeze({
  white: 0, red: 1, yellow:2, orange: 3, blue: 4, purple: 5, green: 6,
});
const WIN_TITLES = Object.freeze(['Lights On!', 'Warm Glow!', 'Warm Glow!', 'Lanterns Aglow!']);
const MODAL_OVERLAY = Object.freeze({
  win: 'overlay-win',
  levels: 'overlay-levels',
  storybook: 'overlay-storybook',
  help: 'overlay-help',
});
const ENDLESS_LIST_CAP = 24;

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

/**
 * DOM HUD, modals and toasts. A pure event-driven view:
 *   in  → STATE_UPDATED, LEVEL_LOADED, RAYCAST_UPDATED, LEVEL_COMPLETED, REWARD_DOUBLED,
 *         HINT_CHANGED, PORTAL_SETTINGS_CHANGED, AD_AVAILABILITY_CHANGED, AD_*,
 *         TOAST, STORYBOOK_UNLOCKED
 *   out → UI_CLICK, HINT_REQUESTED, REWARD_REQUESTED, NEXT_LEVEL_REQUESTED,
 *         REPLAY_REQUESTED, LEVEL_RESTART_REQUESTED, LEVEL_REQUESTED,
 *         AUDIO_MUTE_TOGGLED, STORYBOOK_UNLOCK_REQUESTED, STORYBOOK_SCENE_SHOWN/_HIDDEN,
 *         UI_MODAL_CHANGED, SAFE_AREA_CHANGED
 * It never imports the store, bridge, renderer or engine.
 */
export class UiController {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {{documentRef?: Document, windowRef?: Window}} [options]
   */
  constructor(bus, options = {}) {
    this._bus = bus;
    this._doc = options.documentRef || document;
    this._win = options.windowRef || window;

    const byId = (id) => this._doc.getElementById(id);
    this._els = {
      hud: byId('hud'),
      stage: byId('stage'),
      levelNum: byId('level-num'),
      levelTitle: byId('level-title'),
      dropsValue: byId('drops-value'),
      btnLevels: byId('btn-levels'),
      btnMute: byId('btn-mute'),
      muteTxt: byId('mute-txt'),
      btnHint: byId('btn-hint'),
      hintLabel: byId('hint-label'),
      btnRestart: byId('btn-restart'),
      btnStorybook: byId('btn-storybook'),
      btnHelp: byId('btn-help'),
      statusBar: byId('status-bar'),
      chipLanterns: byId('chip-lanterns'),
      lanternText: byId('lantern-text'),
      lanternDots: byId('lantern-dots'),
      chipMoths: byId('chip-moths'),
      mothText: byId('moth-text'),
      chipMoves: byId('chip-moves'),
      movesText: byId('moves-text'),
      toast: byId('toast-region'),

      // Victory
      winStars: byId('win-stars'),
      winEyebrow: byId('win-eyebrow'),
      winTitle: byId('win-title'),
      winSub: byId('win-sub'),
      winBase: byId('win-base'),
      winBonusRow: byId('win-bonus-row'),
      winBonus: byId('win-bonus'),
      winTotal: byId('win-total'),
      btnDouble: byId('btn-double'),
      btnDoubleLabel: byId('btn-double-label'),
      winDoubledNote: byId('win-doubled-note'),
      winAdblockNote: byId('win-adblock-note'),
      btnNext: byId('btn-next'),
      btnReplay: byId('btn-replay'),
      btnWinLevels: byId('btn-win-levels'),

      // Level select
      levelsDrops: byId('levels-drops'),
      campaignMeta: byId('campaign-meta'),
      levelsGrid: byId('levels-grid'),
      endlessMeta: byId('endless-meta'),
      endlessNote: byId('endless-note'),
      endlessGrid: byId('endless-grid'),
      btnLevelsHelp: byId('btn-levels-help'),

      // Storybook
      storyDrops: byId('story-drops'),
      storyCaption: byId('story-caption'),
      storyProgress: byId('story-progress'),
      storyCards: byId('story-cards'),
      sceneTabs: Array.from(this._doc.querySelectorAll('.scene-tab')),

      // Help
      btnHelpClose: byId('btn-help-close'),

      // Ad curtain
      adCurtain: byId('ad-curtain'),
      adEyebrow: byId('ad-eyebrow'),
      adTitle: byId('ad-title'),
      adSub: byId('ad-sub'),
    };

    // ── View state ───────────────────────────────────────────────────────
    this._snapshot = null;
    this._lastLit = [];
    this._lastHazards = [];
    this._modal = null;
    this._sceneId = STORYBOOK_SCENES[0].id;
    this._adBusy = false;
    this._adInfo = null;
    this._adblock = false;
    this._portalMuted = false;
    this._portalLocked = false;
    this._pendingNext = false;
    this._winTimer = 0;
    this._toastTimer = 0;
    this._insetsRaf = 0;
    this._lastInsets = '';
    this._starEls = Array.from(this._els.winStars?.querySelectorAll('.star') ?? []);

    this._bindDom();
    this._bindBus();

    // Initial paint from whatever the store already holds, then measure the HUD.
    this._renderAll();
    this._scheduleInsets();
  }

  // ══════════════════════════════════════════════════════════ Wiring ══

  _on(target, type, handler) {
    if (!target) return;
    target.addEventListener(type, handler);
  }

  _bindDom() {
    const e = this._els;
    this._clickBus = () => this._bus.emit(EVENTS.UI_CLICK);

    this._on(e.btnLevels, 'click', () => {
      this._clickBus();
      if (this._adBusy) return;
      this._openModal('levels');
    });
    this._on(e.btnStorybook, 'click', () => {
      this._clickBus();
      if (this._adBusy) return;
      this._openModal('storybook');
    });
    this._on(e.btnHelp, 'click', () => {
      this._clickBus();
      if (this._adBusy) return;
      this._openModal('help');
    });
    this._on(e.btnHint, 'click', () => {
      if (this._adBusy) return;
      this._clickBus();
      this._bus.emit(EVENTS.HINT_REQUESTED);
    });
    this._on(e.btnRestart, 'click', () => {
      if (this._adBusy || this._pendingNext) return;
      this._clickBus();
      this._bus.emit(EVENTS.LEVEL_RESTART_REQUESTED);
    });
    this._on(e.btnMute, 'click', () => {
      if (this._portalLocked) {
        this._showToast('Sound is being controlled by CrazyGames right now.', 'info');
        return;
      }
      this._clickBus();
      this._bus.emit(EVENTS.AUDIO_MUTE_TOGGLED);
    });

    // ── Victory modal ────────────────────────────────────────────────────
    this._on(e.btnDouble, 'click', () => {
      if (this._adBusy || this._pendingNext) return;
      this._clickBus();
      this._bus.emit(EVENTS.REWARD_REQUESTED);
    });
    this._on(e.btnNext, 'click', () => {
      if (this._adBusy || this._pendingNext) return;
      this._clickBus();
      this._pendingNext = true;
      this._renderWin();
      this._bus.emit(EVENTS.NEXT_LEVEL_REQUESTED);
    });
    this._on(e.btnReplay, 'click', () => {
      if (this._adBusy || this._pendingNext) return;
      this._clickBus();
      this._bus.emit(EVENTS.REPLAY_REQUESTED);
    });
    this._on(e.btnWinLevels, 'click', () => {
      if (this._adBusy || this._pendingNext) return;
      this._clickBus();
      this._leaveWinForLevels();
    });

    // ── Generic modal chrome ─────────────────────────────────────────────
    for (const btn of this._doc.querySelectorAll('[data-close]')) {
      this._on(btn, 'click', () => {
        if (this._adBusy) return;
        this._clickBus();
        if (this._modal && this._modal !== 'win') this._hideCurrentModal();
      });
    }
    for (const name of ['levels', 'storybook', 'help']) {
      const overlay = this._overlay(name);
      this._on(overlay, 'pointerdown', (event) => {
        if (event.target !== overlay) return;
        if (this._adBusy) return;
        this._clickBus();
        if (this._modal === name) this._hideCurrentModal();
      });
    }
    this._on(this._doc.querySelector('#overlay-levels .modal'), 'pointerdown', (event) => event.stopPropagation());

    // ── Level select ─────────────────────────────────────────────────────
    const onLevelClick = (event) => {
      const daily = event.target.closest?.('[data-daily]');
      if (daily && !daily.disabled) {
        this._clickBus();
        this._bus.emit(EVENTS.LEVEL_REQUESTED, { daily: true });
        return;
      }
      const tile = event.target.closest?.('[data-level]');
      if (!tile || tile.disabled) return;
      const levelNumber = Number(tile.dataset.level);
      if (!Number.isInteger(levelNumber) || levelNumber < 1) return;
      this._clickBus();
      this._bus.emit(EVENTS.LEVEL_REQUESTED, { levelNumber });
    };
    this._on(e.levelsGrid, 'click', onLevelClick);
    this._on(e.endlessGrid, 'click', onLevelClick);
    this._on(e.btnLevelsHelp, 'click', () => {
      this._clickBus();
      this._openModal('help');
    });

    // ── Storybook ────────────────────────────────────────────────────────
    for (const tab of e.sceneTabs) {
      this._on(tab, 'click', () => {
        const sceneId = tab.dataset.scene;
        if (!sceneId || sceneId === this._sceneId) return;
        this._clickBus();
        this._sceneId = sceneId;
        this._renderStory();
        this._bus.emit(EVENTS.STORYBOOK_SCENE_SHOWN, { sceneId });
      });
    }
    this._on(e.storyCards, 'click', (event) => {
      const themeBtn = event.target.closest?.('[data-theme]');
      if (themeBtn) {
        const id = themeBtn.dataset.theme;
        if (!id) return;
        this._clickBus();
        this._bus.emit(EVENTS.THEME_SELECTED, { id });
        return;
      }
      const btn = event.target.closest?.('[data-unlock]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.unlock;
      if (!id) return;
      this._clickBus();
      this._bus.emit(EVENTS.STORYBOOK_UNLOCK_REQUESTED, { id });
    });
    this._on(e.btnHelpClose, 'click', () => {
      this._clickBus();
      if (this._modal === 'help') this._hideCurrentModal();
    });

    // ── Keyboard / viewport ──────────────────────────────────────────────
    this._onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      if (this._adBusy) return;
      if (this._modal && this._modal !== 'win') {
        this._clickBus();
        this._hideCurrentModal();
      }
    };
    this._on(this._doc, 'keydown', this._onKeyDown);
    this._onResize = () => this._scheduleInsets();
    this._on(this._win, 'resize', this._onResize);
    this._on(this._win, 'orientationchange', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._scheduleInsets());
      if (e.hud) this._ro.observe(e.hud);
      if (e.statusBar) this._ro.observe(e.statusBar);
    }
  }

  _bindBus() {
    const bus = this._bus;
    this._unsubscribers = [
      bus.on(EVENTS.STATE_UPDATED, (snapshot) => this._onState(snapshot)),
      bus.on(EVENTS.LEVEL_LOADED, (snapshot) => this._onLevelLoaded(snapshot)),
      bus.on(EVENTS.RAYCAST_UPDATED, (payload) => this._onRaycast(payload)),
      bus.on(EVENTS.LEVEL_COMPLETED, (payload) => this._onCompleted(payload)),
      bus.on(EVENTS.REWARD_DOUBLED, (payload) => this._onRewardDoubled(payload)),
      bus.on(EVENTS.HINT_CHANGED, () => this._renderHint()),
      bus.on(EVENTS.PORTAL_SETTINGS_CHANGED, (payload) => this._onPortalSettings(payload)),
      bus.on(EVENTS.AD_AVAILABILITY_CHANGED, (payload) => this._onAdAvailability(payload)),
      bus.on(EVENTS.AD_REQUESTED, (payload) => this._onAdRequested(payload)),
      bus.on(EVENTS.AD_STARTED, (payload) => this._onAdStarted(payload)),
      bus.on(EVENTS.AD_FINISHED, () => this._onAdEnded()),
      bus.on(EVENTS.AD_FAILED, (payload) => this._onAdFailed(payload)),
      bus.on(EVENTS.TOAST, (payload) => this._showToast(payload?.message, payload?.tone)),
    ];
  }

  // ═════════════════════════════════════════════════════════ Bus handlers ══

  _onState(snapshot) {
    if (!snapshot) return;
    this._snapshot = snapshot;
    this._renderHud();
    this._renderChips();
    this._renderHint();
    if (this._modal === 'win') this._renderWin();
    else if (this._modal === 'levels') this._renderLevels();
    else if (this._modal === 'storybook') this._renderStory();
  }

  _onLevelLoaded(snapshot) {
    this._snapshot = snapshot;
    this._lastLit = [];
    this._lastHazards = [];
    this._pendingNext = false;
    this._adBusy = false;
    if (this._winTimer) {
      clearTimeout(this._winTimer);
      this._winTimer = 0;
    }
    this._hideAdCurtain();

    // Any open modal belongs to the previous room; close it quietly.
    if (this._modal) {
      const name = this._modal;
      const overlay = this._overlay(name);
      if (overlay) overlay.hidden = true;
      delete this._doc.body.dataset.modal;
      if (name === 'storybook') {
        this._bus.emit(EVENTS.STORYBOOK_SCENE_HIDDEN, { sceneId: this._sceneId });
      }
      this._modal = null;
      this._bus.emit(EVENTS.UI_MODAL_CHANGED, { open: false, modal: null });
    }
    this._renderAll();
    this._scheduleInsets();
  }

  _onRaycast(payload) {
    if (payload?.snapshot) this._snapshot = payload.snapshot;
    const rc = payload?.raycast;
    if (rc) {
      this._lastLit = Array.isArray(rc.lanternsLit) ? rc.lanternsLit.slice() : [];
      this._lastHazards = Array.isArray(rc.hazardsHit) ? rc.hazardsHit.slice() : [];
    }
    this._renderChips();
  }

  _onCompleted(payload) {
    if (payload?.snapshot) {
      this._snapshot = payload.snapshot;
      this._lastLit = this._lastLit.slice();
    }
    this._renderHud();
    this._renderChips();
    if (this._winTimer) clearTimeout(this._winTimer);
    const completedLevel = payload?.snapshot?.levelNumber;
    // Let the lanterns, confetti and chimes breathe before the card floats in.
    this._winTimer = setTimeout(() => {
      this._winTimer = 0;
      if (this._adBusy) {
        // An ad is on screen; show the card once it closes.
        this._winTimer = setTimeout(() => {
          this._winTimer = 0;
          this._maybeOpenWin(completedLevel);
        }, 260);
        return;
      }
      this._maybeOpenWin(completedLevel);
    }, 620);
  }

  _maybeOpenWin(completedLevel) {
    const snap = this._snapshot;
    if (!snap || snap.status !== 'won' || snap.levelNumber !== completedLevel) return;
    if (this._modal) return;
    this._openModal('win');
  }

  _onRewardDoubled(payload) {
    if (payload?.snapshot) this._snapshot = payload.snapshot;
    this._renderHud();
    if (this._modal === 'win') this._renderWin();
    const total = payload?.reward?.total ?? 0;
    this._showToast('Bonus doubled! You now have ' + total + ' Sun Drops from this room.', 'reward');
  }

  _onPortalSettings(payload) {
    this._portalMuted = payload?.muted === true;
    this._portalLocked = payload?.locked === true;
    this._renderMute();
  }

  _onAdAvailability(payload) {
    this._adblock = payload?.adblock === true;
    this._renderHint();
    if (this._modal === 'win') this._renderWin();
  }

  _onAdRequested(payload) {
    this._adBusy = true;
    this._adInfo = payload || null;
    const type = payload?.type;
    const rewardType = payload?.rewardType;
    const e = this._els;
    if (!e.adCurtain) return;
    if (rewardType === 'fireflyHint') {
      e.adEyebrow.textContent = 'Firefly Hint';
      e.adTitle.textContent = 'Fetching a short ad…';
      e.adSub.textContent = 'Watch the break to wake a firefly that points to your next fold.';
    } else if (rewardType === 'doubleSunDrops') {
      e.adEyebrow.textContent = 'Double Sun Drops';
      e.adTitle.textContent = 'Fetching a short ad…';
      e.adSub.textContent = 'Watch the break to double this room’s Sun Drops.';
    } else {
      e.adEyebrow.textContent = 'Paper break';
      e.adTitle.textContent = 'Fetching a short ad…';
      e.adSub.textContent = type === 'midgame'
        ? 'Your folding is paused. The next room opens right after.'
        : 'Your folding is paused. The game returns right after.';
    }
    e.adCurtain.hidden = false;
    this._renderHint();
    this._renderWin();
  }

  _onAdStarted() {
    const e = this._els;
    if (!e.adCurtain || e.adCurtain.hidden) return;
    e.adTitle.textContent = 'Your ad is playing…';
    e.adSub.textContent = 'Thanks for supporting Shadow Fold - the game resumes the moment it ends.';
  }

  _onAdEnded() {
    this._adBusy = false;
    this._adInfo = null;
    this._hideAdCurtain();
    this._renderHint();
    this._renderWin();
  }

  _onAdFailed(payload) {
    const wasBusy = this._adBusy;
    this._adBusy = false;
    this._adInfo = null;
    this._hideAdCurtain();
    this._renderHint();
    this._renderWin();
    if (wasBusy || payload) {
      this._showToast('Ad unavailable right now - no interruption, keep folding.', 'error');
    }
    // If the victory card was waiting for the ad that just failed, surface it.
    if (!this._modal && this._snapshot?.status === 'won' && !this._winTimer) {
      const done = this._snapshot.levelNumber;
      this._winTimer = setTimeout(() => {
        this._winTimer = 0;
        this._maybeOpenWin(done);
      }, 240);
    }
  }

  _hideAdCurtain() {
    if (this._els.adCurtain) this._els.adCurtain.hidden = true;
  }

  // ═════════════════════════════════════════════════════════════ Modals ══

  _overlay(name) {
    const id = MODAL_OVERLAY[name];
    return id ? this._doc.getElementById(id) : null;
  }

  _openModal(name, { silent = false } = {}) {
    if (this._modal === name) return;
    if (this._modal === 'win') return; // victory card only leaves through its buttons
    if (this._modal) this._hideCurrentModal();
    this._modal = name;
    const overlay = this._overlay(name);
    if (!overlay) return;
    overlay.hidden = false;
    // Re-trigger the pop-in animation every time the card appears.
    const card = overlay.querySelector('.modal');
    if (card) {
      card.classList.remove('is-entering');
      void card.offsetWidth;
      card.classList.add('is-entering');
    }
    this._doc.body.dataset.modal = name;

    if (name === 'win') this._renderWin();
    else if (name === 'levels') this._renderLevels();
    else if (name === 'storybook') this._renderStory();
    else if (name === 'help') { /* static content */ }

    if (!silent) this._bus.emit(EVENTS.UI_MODAL_CHANGED, { open: true, modal: name });
    if (name === 'storybook') {
      this._bus.emit(EVENTS.STORYBOOK_SCENE_SHOWN, { sceneId: this._sceneId });
    }
    this._scheduleInsets();
  }

  _hideCurrentModal() {
    const name = this._modal;
    if (!name || name === 'win') return;
    const overlay = this._overlay(name);
    if (overlay) overlay.hidden = true;
    delete this._doc.body.dataset.modal;
    this._modal = null;
    if (name === 'storybook') {
      this._bus.emit(EVENTS.STORYBOOK_SCENE_HIDDEN, { sceneId: this._sceneId });
    }
    this._bus.emit(EVENTS.UI_MODAL_CHANGED, { open: false, modal: null });
    this._scheduleInsets();
  }

  _leaveWinForLevels() {
    // Win cards do not close on backdrop/Escape, but "Levels" jumps straight
    // to the room picker.
    const overlay = this._overlay('win');
    if (overlay) overlay.hidden = true;
    delete this._doc.body.dataset.modal;
    this._modal = null;
    this._bus.emit(EVENTS.UI_MODAL_CHANGED, { open: false, modal: null });
    this._openModal('levels');
  }

  // ═══════════════════════════════════════════════════════════════ Render ══

  _renderAll() {
    this._renderHud();
    this._renderChips();
    this._renderHint();
    this._renderWin();
    this._renderMute();
  }

  _renderHud() {
    const snap = this._snapshot;
    const e = this._els;
    if (!snap) return;
    const level = snap.level;
    if (level) {
      if (level.id === 9000) {
        e.levelNum.textContent = 'Daily';
      } else if (level.id > 20) {
        e.levelNum.textContent = 'Endless ' + level.id;
      } else if (level.id > 15) {
        e.levelNum.textContent = 'Master ' + level.id;
      } else {
        e.levelNum.textContent = 'Level ' + level.id;
      }
      e.levelTitle.textContent = level.title || '';
    }
    e.btnLevels.setAttribute('aria-label', 'Level ' + (level?.id ?? 1) + (level?.title ? ', ' + level.title : '') + '. Choose a room.');
    e.dropsValue.textContent = String(snap.sunDrops ?? 0);
    this._renderMute();
  }

  _renderMute() {
    const e = this._els;
    const snap = this._snapshot;
    const userMuted = snap?.muted === true;
    const muted = this._portalLocked || this._portalMuted || userMuted;
    if (!e.btnMute) return;
    e.btnMute.classList.toggle('is-muted', muted);
    e.btnMute.classList.toggle('is-locked', this._portalLocked);
    e.btnMute.disabled = this._portalLocked;
    e.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    const label = this._portalLocked
      ? 'Sound is muted by CrazyGames'
      : (muted ? 'Unmute sound' : 'Mute sound');
    e.btnMute.setAttribute('aria-label', label);
    e.btnMute.title = this._portalLocked
      ? 'Sound is muted by CrazyGames'
      : (muted ? 'Sound is off - click to unmute' : 'Sound is on - click to mute');
    if (e.muteTxt) e.muteTxt.textContent = muted ? 'Muted' : 'Sound';
  }

  _renderChips() {
    const snap = this._snapshot;
    const e = this._els;
    if (!snap || !snap.level) return;
    const level = snap.level;

    // Lanterns
    const lit = this._lastLit;
    let litCount = 0;
    const dots = [];
    for (let i = 0; i < level.lanterns.length; i++) {
      const isLit = lit[i] === true;
      if (isLit) litCount += 1;
      const pal = COLOR_PALETTE[LANTERN_PALETTE_INDEX[level.lanterns[i].requiredColor] ?? 0];
      dots.push(
        '<span class="lantern-dot' + (isLit ? ' is-lit' : '') + '" style="--dot:' + pal.css + ';--dot-glow:' + pal.glow + '"></span>',
      );
    }
    e.lanternText.textContent = 'Lanterns ' + litCount + '/' + level.lanterns.length;
    e.lanternDots.innerHTML = dots.join('');
    e.chipLanterns.classList.toggle('is-complete', litCount === level.lanterns.length);

    // Moon Moths
    const hazards = level.hazards || [];
    if (hazards.length === 0) {
      e.chipMoths.hidden = true;
    } else {
      e.chipMoths.hidden = false;
      const hitCount = (this._lastHazards || []).reduce((n, h) => n + (h ? 1 : 0), 0);
      e.chipMoths.classList.toggle('is-danger', hitCount > 0);
      const noun = hazards.length > 1 ? 'Moon Moths' : 'Moon Moth';
      e.mothText.textContent = hitCount > 0
        ? noun + ' startled - steer the light away!'
        : noun + ' sleeping' + (hazards.length > 1 ? ' (' + hazards.length + ')' : '');
    }

    // Moves vs par
    e.movesText.textContent = 'Moves ' + snap.moves + ' · Par ' + level.parMoves;
    e.chipMoves.classList.toggle('is-par', snap.moves <= level.parMoves && snap.status === 'playing');
    e.chipMoves.classList.toggle('is-over', snap.moves > level.parMoves);
  }

  _renderHint() {
    const e = this._els;
    if (!e.btnHint) return;
    const snap = this._snapshot;
    const level = snap?.level;
    const hint = snap?.hint;
    const isLevelOne = level?.id === 1;
    const rewardedBlocked = this._adblock && !isLevelOne;
    e.btnHint.disabled = this._adBusy;
    e.btnHint.classList.toggle('is-active', !!hint);
    e.btnHint.classList.toggle('is-unavailable', rewardedBlocked && !hint);
    let label = 'Hint';
    if (hint?.kind === 'hand') label = 'Hint · on';
    else if (hint?.kind === 'firefly') label = 'Hint ✦';
    else if (rewardedBlocked) label = 'Hint';
    e.hintLabel.textContent = label;
    e.btnHint.title = hint
      ? (hint.kind === 'hand' ? 'Tap the pulsing paper sheet' : 'A firefly is pointing at the next fold')
      : (isLevelOne
        ? 'Free hint: watch the pulsing hand'
        : (rewardedBlocked
          ? 'Hints need ads, which are blocked here - every room is solvable without them'
          : 'Firefly Hint - watch a short ad to reveal the next fold'));
    e.btnHint.setAttribute('aria-label', hint ? 'Hint active' : 'Firefly Hint');
  }

  _renderWin() {
    const snap = this._snapshot;
    const r = snap?.reward;
    const e = this._els;
    if (!r || !e.winTitle) return;

    const levelNumber = r.levelNumber;
    e.winEyebrow.textContent = levelNumber > 15
      ? 'Endless Room ' + levelNumber + ' complete'
      : 'Level ' + levelNumber + ' complete';
    e.winTitle.textContent = WIN_TITLES[Math.max(0, Math.min(3, r.stars))] || WIN_TITLES[3];
    for (let i = 0; i < this._starEls.length; i++) {
      this._starEls[i].classList.toggle('is-on', i < r.stars);
      this._starEls[i].style.animationDelay = (i * 0.13) + 's';
    }
    e.winStars.setAttribute('aria-label', r.stars + ' out of 3 stars');
    e.winSub.textContent = 'Folded in ' + r.moves + (r.moves === 1 ? ' move' : ' moves') + ' · par ' + r.parMoves;

    e.winBase.textContent = '+' + r.base;
    e.winBonusRow.hidden = !(r.starBonus > 0);
    e.winBonus.textContent = '+' + r.starBonus;
    e.winTotal.textContent = '+' + r.total;

    const doubled = r.doubled === true;
    const working = this._adBusy || this._pendingNext;
    const noReward = (r.earned || 0) <= 0;

    e.btnDouble.hidden = doubled || this._adblock || noReward;
    e.btnDouble.disabled = working;
    e.btnDoubleLabel.textContent = (this._adBusy || this._adInfo?.rewardType === 'doubleSunDrops')
      ? 'Opening your bonus…'
      : 'Double it - watch a short ad';
    e.winDoubledNote.hidden = !doubled;
    e.winDoubledNote.textContent = doubled ? 'Bonus doubled - the extra Sun Drops are already in your pouch.' : 'Bonus doubled - the extra Sun Drops are already in your pouch.';
    e.winAdblockNote.hidden = !(this._adblock && !doubled && !noReward);
    if (noReward && !doubled) {
      e.winSub.textContent = 'Folded in ' + r.moves + (r.moves === 1 ? ' move' : ' moves') + ' · par ' + r.parMoves + ' · replay (no Sun Drops)';
    }

    e.btnNext.disabled = working;
    e.btnReplay.disabled = working;
    e.btnWinLevels.disabled = working;
    if (this._pendingNext) {
      e.btnNext.textContent = 'Unfolding next room…';
    } else if (levelNumber === CAMPAIGN_LEVEL_COUNT) {
      e.btnNext.textContent = 'Enter Endless →';
    } else if (levelNumber > CAMPAIGN_CORE_COUNT) {
      e.btnNext.textContent = 'Next Room →';
    } else {
      e.btnNext.textContent = 'Next Level →';
    }
  }

  _renderLevels() {
    const snap = this._snapshot;
    const e = this._els;
    if (!snap || !e.levelsGrid) return;
    const highest = snap.highestUnlocked ?? 1;
    const current = snap.levelNumber ?? 1;
    const levels = snap.levels || {};
    const totalStars = this._countStars(levels);
    e.levelsDrops.textContent = String(snap.sunDrops ?? 0);

    let completedCount = 0;
    const coreTiles = [];
    const masterTiles = [];
    for (let n = 1; n <= CAMPAIGN_LEVEL_COUNT; n++) {
      const rec = levels[String(n)];
      const done = rec?.completed === true;
      if (done) completedCount += 1;
      const gate = n <= CAMPAIGN_CORE_COUNT ? 0 : (30 + (n - 16) * 3);
      const locked = n > highest || totalStars < gate;
      const stars = done ? Math.max(1, rec.stars ?? 0) : 0;
      const title = getCatalogLevel(n)?.title ?? 'Room ' + n;
      const tile = this._levelTile(n, title, locked, stars, done, n === current, n > CAMPAIGN_CORE_COUNT, gate, totalStars);
      if (n <= CAMPAIGN_CORE_COUNT) coreTiles.push(tile); else masterTiles.push(tile);
    }
    e.levelsGrid.innerHTML = coreTiles.join('') + '<div class="levels-subhead"><span class="levels-subhead-title">Master Rooms</span><span class="levels-subhead-meta">hard puzzles · earn stars to unlock</span></div>' + masterTiles.join('');
    e.campaignMeta.textContent = completedCount + ' / ' + CAMPAIGN_LEVEL_COUNT + ' rooms · ' + totalStars + '★';

    const daily = this._dailyTile(snap);
    if (highest <= CAMPAIGN_LEVEL_COUNT) {
      const need = Math.max(0, 45 - totalStars);
      e.endlessMeta.textContent = need > 0 ? (totalStars + '/45★ to unlock') : 'Locked';
      e.endlessNote.textContent = need > 0
        ? 'Earn ' + need + ' more stars (' + totalStars + '/45) and clear Master Rooms to enter Endless. Daily Challenge is ready now.'
        : 'Clear Master Rooms to enter Endless. Daily Challenge is ready now.';
      e.endlessGrid.innerHTML = daily + [
        '<div class="level-tile is-locked is-wide" aria-disabled="true">',
        '<span class="tile-num">21+</span>',
        '<span class="tile-title">' + (need > 0 ? 'Need ' + need + ' more stars' : 'Clear Master Rooms to enter') + '</span>',
        '</div>',
      ].join('');
    } else {
      const from = Math.max(CAMPAIGN_LEVEL_COUNT + 1, highest - ENDLESS_LIST_CAP + 1);
      e.endlessMeta.textContent = 'Rooms ' + from + '-' + highest + ' unlocked · ' + totalStars + '★';
      e.endlessNote.textContent = 'A new Daily Challenge every day. Endless rooms are generated and solver-verified.';
      const blocks = [daily];
      for (let n = from; n <= highest; n++) {
        const rec = levels[String(n)];
        const done = rec?.completed === true;
        const stars = done ? Math.max(1, rec.stars ?? 0) : 0;
        blocks.push(this._levelTile(n, 'Endless Room', false, stars, done, n === current, true, 0, totalStars));
      }
      e.endlessGrid.innerHTML = blocks.join('');
    }
    this._scheduleInsets();
  }

  _countStars(levels) {
    let total = 0;
    for (const k of Object.keys(levels || {})) {
      const r = levels[k];
      if (r && r.completed) total += Math.max(1, Math.min(3, Number(r.stars) || 1));
    }
    return total;
  }

  _dailyDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  _dailyTile(snap) {
    const daily = snap.daily || {};
    const today = this._dailyDateKey();
    const done = daily.date === today && daily.completed === true;
    const stars = done ? Math.max(1, daily.stars || 0) : 0;
    const starHtml = [0, 1, 2].map((i) => '<i class="' + (i < stars ? 'on' : '') + '">★</i>').join('');
    const cls = ['level-tile', 'is-daily'];
    if (done) cls.push('is-done');
    if (snap.levelNumber === -1) cls.push('is-current');
    const label = done ? 'Done for today' : 'New puzzle today';
    return [
      '<button class="' + cls.join(' ') + '" type="button" data-daily="1" title="Daily Challenge: a new puzzle every day">',
      '<span class="tile-num">☀</span>',
      '<span class="tile-stars" aria-label="' + (stars ? stars + ' of 3 stars' : 'Not yet won') + '">' + starHtml + '</span>',
      '<span class="tile-title">' + label + '</span>',
      '</button>',
    ].join('');
  }

  _levelTile(n, title, locked, stars, done, isCurrent, endless = false, gate = 0, totalStars = 0) {
    const cls = ['level-tile'];
    if (locked) cls.push('is-locked');
    if (done) cls.push('is-done');
    if (isCurrent) cls.push('is-current');
    if (endless) cls.push('is-endless');
    const starHtml = [0, 1, 2].map((i) => '<i class="' + (i < stars ? 'on' : '') + '">★</i>').join('');
    const needsStars = gate > 0 && totalStars < gate;
    const label = locked ? (needsStars ? ('Need ' + gate + '★') : 'Locked') : title;
    const titleAttr = locked
      ? (needsStars ? 'Need ' + gate + ' stars (you have ' + totalStars + ')' : 'Win earlier rooms to unlock')
      : 'Room ' + n + ': ' + title;
    return [
      '<button class="' + cls.join(' ') + '" type="button" data-level="' + n + '"' + (locked ? ' disabled' : '') + ' title="' + titleAttr + '">',
      '<span class="tile-num">' + n + '</span>',
      '<span class="tile-stars" aria-label="' + (stars ? stars + ' of 3 stars' : 'Not yet won') + '">' + starHtml + '</span>',
      '<span class="tile-title">' + (locked ? label : (endless ? 'Endless Room' : label)) + '</span>',
      '</button>',
    ].join('');
  }

  _renderStory() {
    const snap = this._snapshot;
    const e = this._els;
    if (!snap || !e.storyCards) return;
    const scene = STORYBOOK_SCENES.find((s) => s.id === this._sceneId) ?? STORYBOOK_SCENES[0];
    const owned = snap.storybook || [];
    const drops = snap.sunDrops ?? 0;

    e.storyDrops.textContent = String(drops);
    e.storyCaption.textContent = scene.subtitle;
    let ownedCount = 0;
    for (const tab of e.sceneTabs) {
      const active = tab.dataset.scene === scene.id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    const cards = [];
    for (const item of scene.items) {
      const has = owned.includes(item.id);
      if (has) ownedCount += 1;
      const short = !has && drops < item.cost;
      const swatches = item.palette.map((c) => '<span style="background:' + c + '"></span>').join('');
      const activeTheme = snap.theme === item.id;
      cards.push([
        '<article class="story-card' + (has ? ' is-owned' : '') + (short ? ' is-short' : '') + (activeTheme ? ' is-themed' : '') + '">',
        '<div class="story-card-top">',
        '<span class="story-swatches" aria-hidden="true">' + swatches + '</span>',
        '<span class="story-state">' + (has ? (activeTheme ? 'Theme on' : 'Unfolded ✓') : '<b>' + item.cost + '</b> Sun Drops') + '</span>',
        '</div>',
        '<h3 class="story-name">' + item.name + '</h3>',
        '<p class="story-blurb">' + item.blurb + '</p>',
        has
          ? '<div class="story-owned-row"><span class="story-owned-tag">✓ In scene</span><button class="btn story-theme-btn' + (activeTheme ? ' is-active' : '') + '" type="button" data-theme="' + item.id + '">' + (activeTheme ? 'Theme selected' : 'Use theme') + '</button></div>'
          : '<button class="btn story-unlock' + (short ? ' is-short' : '') + '" type="button" data-unlock="' + item.id + '">' + (short ? 'Unfold · need ' + (item.cost - drops) + ' more' : 'Unfold · ' + item.cost + ' Sun Drops') + '</button>',
        '</article>',
      ].join(''));
    }
    e.storyCards.innerHTML = cards.join('');
    e.storyProgress.textContent = ownedCount + ' / ' + scene.items.length + ' unfolded';
    this._scheduleInsets();
  }

  // ══════════════════════════════════════════════════════════════ Toasts ══

  _showToast(message, tone = 'info') {
    const el = this._els.toast;
    if (!el || !message) return;
    const text = String(message);
    el.textContent = text;
    el.dataset.tone = tone || 'info';
    el.classList.remove('is-visible');
    // Restart the slide-in even if a toast is already on screen.
    void el.offsetWidth;
    el.classList.add('is-visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toastTimer = 0;
      el.classList.remove('is-visible');
    }, Math.min(5200, 2600 + text.length * 28));
  }

  // ══════════════════════════════════════════════════════════ Safe area ══

  _scheduleInsets() {
    if (this._insetsRaf) return;
    this._insetsRaf = requestAnimationFrame(() => {
      this._insetsRaf = 0;
      this._emitInsets();
    });
  }

  _emitInsets() {
    const e = this._els;
    const W = Math.max(1, this._win.innerWidth || 1);
    const H = Math.max(1, this._win.innerHeight || 1);
    let top = 96;
    let bottom = 84;
    if (e.hud) top = Math.ceil(e.hud.getBoundingClientRect().bottom + 6);
    if (e.statusBar) bottom = Math.ceil(H - e.statusBar.getBoundingClientRect().top + 6);
    const insets = {
      top: Math.max(0, Math.min(top, H * 0.5)),
      right: 8,
      bottom: Math.max(0, Math.min(bottom, H * 0.5)),
      left: 8,
      width: W,
      height: H,
    };
    const key = insets.top + ',' + insets.bottom + ',' + W + ',' + H;
    if (key === this._lastInsets) return;
    this._lastInsets = key;
    this._bus.emit(EVENTS.SAFE_AREA_CHANGED, insets);
  }

  // ════════════════════════════════════════════════════════════ Teardown ══

  dispose() {
    for (const off of this._unsubscribers) off();
    if (this._winTimer) clearTimeout(this._winTimer);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    if (this._insetsRaf) cancelAnimationFrame(this._insetsRaf);
    this._ro?.disconnect();
    this._win?.removeEventListener?.('resize', this._onResize);
    this._win?.removeEventListener?.('orientationchange', this._onResize);
  }
}
