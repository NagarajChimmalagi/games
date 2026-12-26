import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';

test('on returns an unsubscribe that removes only that listener', () => {
  const bus = new EventBus();
  const seen = [];
  const offA = bus.on('ping', (p) => seen.push('a' + p));
  bus.on('ping', (p) => seen.push('b' + p));
  bus.emit('ping', 1);
  offA();
  offA(); // idempotent
  bus.emit('ping', 2);
  assert.deepEqual(seen, ['a1', 'b1', 'b2']);
});

test('a handler may unsubscribe itself during dispatch without skipping others', () => {
  const bus = new EventBus();
  let n = 0;
  const off = bus.on('tick', () => { n += 1; off(); });
  bus.on('tick', () => { n += 10; });
  bus.emit('tick');
  bus.emit('tick');
  assert.equal(n, 21);
  assert.equal(bus.listenerCount('tick'), 1);
  bus.clear();
  assert.equal(bus.listenerCount('tick'), 0);
});

test('listener errors do not stop other listeners', () => {
  const bus = new EventBus();
  const original = console.error;
  console.error = () => {};
  try {
    let reached = false;
    bus.on('boom', () => { throw new Error('listener blew up'); });
    bus.on('boom', () => { reached = true; });
    bus.emit('boom');
    assert.equal(reached, true);
  } finally {
    console.error = original;
  }
});
