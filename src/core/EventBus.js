/**
 * Tiny synchronous publish/subscribe mediator.
 * Handlers are copied before dispatch so subscribing/unsubscribing inside a
 * handler can never corrupt the current dispatch.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  /**
   * @param {string} event
   * @param {Function} handler
   * @returns {() => void} unsubscribe function
   */
  on(event, handler) {
    if (typeof event !== 'string' || typeof handler !== 'function') {
      throw new TypeError('EventBus.on(event, handler) requires a string and a function');
    }
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  /**
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) {
      set.delete(handler);
      if (set.size === 0) this._listeners.delete(event);
    }
  }

  /**
   * @param {string} event
   * @param {*} [payload]
   */
  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (let i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i](payload);
      } catch (error) {
        // One faulty subscriber must never take down the game loop.
        console.error(`[EventBus] handler for "${event}" failed`, error);
      }
    }
  }

  /**
   * @param {string} event
   */
  listenerCount(event) {
    return this._listeners.get(event)?.size ?? 0;
  }

  clear() {
    this._listeners.clear();
  }
}
