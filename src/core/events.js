/**
 * Domain event names shared by every module.
 * Modules never import each other's implementation - only this vocabulary.
 *
 * Flow at a glance
 *   InputController ──SHEET_FOLD_REQUESTED──▶ main (rule check)
 *   main ── GameStateStore.foldSheet ──▶ SHEET_FOLDED / SHEET_UNFOLDED ──▶ Audio + Renderer
 *   main ── RaycasterEngine ──▶ RAYCAST_UPDATED (board update) ──▶ Renderer + UI
 *   GameStateStore ──▶ LEVEL_COMPLETED ──▶ Renderer (confetti) + UI (victory)
 *   UI ── HINT_REQUESTED / REWARD_REQUESTED ──▶ main ──▶ PlatformBridge ──▶ AD_* ──▶ AD_REWARD_GRANTED
 */
export const EVENTS = Object.freeze({
  // State
  STATE_UPDATED: 'state:updated',
  THEME_CHANGED: 'theme:changed',
  LEVEL_REQUESTED: 'level:requested',
  LEVEL_LOADED: 'level:loaded',
  LEVEL_RESTART_REQUESTED: 'level:restart-requested',
  PROGRESS_REJECTED: 'progress:rejected',

  // Input → engine intent
  SHEET_FOLD_REQUESTED: 'sheet:fold-requested',
  SHEET_FOLD_REJECTED: 'sheet:fold-rejected',
  SHEET_FOLDED: 'sheet:folded',
  SHEET_UNFOLDED: 'sheet:unfolded',

  // Pure engine → world (RAYCAST_UPDATED is the board-update broadcast)
  RAYCAST_UPDATED: 'raycast:updated',
  LANTERN_IGNITED: 'lantern:ignited',
  HAZARD_TOUCHED: 'hazard:touched',
  LEVEL_COMPLETED: 'level:completed',

  // Hints & rewards
  HINT_REQUESTED: 'hint:requested',
  HINT_CHANGED: 'hint:changed',
  REWARD_REQUESTED: 'reward:requested',
  AD_REWARD_GRANTED: 'ad:reward-granted',
  REWARD_DOUBLED: 'reward:doubled',

  // Platform / ads
  AD_REQUESTED: 'ad:requested',
  AD_STARTED: 'ad:started',
  AD_FINISHED: 'ad:finished',
  AD_FAILED: 'ad:failed',
  AD_AVAILABILITY_CHANGED: 'ad:availability-changed',
  NEXT_LEVEL_REQUESTED: 'next-level:requested',
  REPLAY_REQUESTED: 'replay:requested',

  // UI
  UI_CLICK: 'ui:click',
  UI_MODAL_CHANGED: 'ui:modal-changed',
  SAFE_AREA_CHANGED: 'ui:safe-area-changed',
  STORYBOOK_UNLOCK_REQUESTED: 'storybook:unlock-requested',
  STORYBOOK_UNLOCKED: 'storybook:unlocked',
  STORYBOOK_SCENE_SHOWN: 'storybook:scene-shown',
  STORYBOOK_SCENE_HIDDEN: 'storybook:scene-hidden',
  THEME_SELECTED: 'theme:selected',
  TOAST: 'ui:toast',

  // Audio
  AUDIO_MUTE_TOGGLED: 'audio:mute-toggled',
  AUDIO_MUTE_CHANGED: 'audio:mute-changed',
  PORTAL_SETTINGS_CHANGED: 'portal:settings-changed',

  // Persistence
  SAVE_REQUESTED: 'save:requested',

  // Viewport
  LAYOUT_CHANGED: 'layout:changed',
});
