import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_CATALOG, CAMPAIGN_LEVEL_COUNT, validateLevel, validateCatalog, getCatalogLevel, cloneLevel,
} from '../src/data/LevelCatalog.js';
import { STORYBOOK_SCENES, STORYBOOK_ITEMS, STORYBOOK_BY_ID, findStorybookItem } from '../src/data/StorybookCatalog.js';

test('campaign has 20 valid, uniquely titled rooms', () => {
  assert.equal(CAMPAIGN_LEVEL_COUNT, 20);
  assert.equal(LEVEL_CATALOG.length, 20);
  const report = validateCatalog(LEVEL_CATALOG);
  assert.deepEqual(report.errors, []);
  assert.equal(report.valid, true);
  const titles = new Set(LEVEL_CATALOG.map((l) => l.title));
  assert.equal(titles.size, 20);
  for (const lv of LEVEL_CATALOG) {
    assert.ok(lv.gridSize[0] >= 5 && lv.gridSize[0] <= 8);
    assert.ok(lv.gridSize[1] >= 5 && lv.gridSize[1] <= 8);
    assert.equal(validateLevel(lv).valid, true);
    assert.ok(lv.parMoves >= 1 && lv.parMoves <= 8);
  }
});

test('difficulty curve: par and mechanics per act', () => {
  const byId = (id) => LEVEL_CATALOG[id - 1];
  assert.equal(byId(1).parMoves, 1);
  assert.equal(byId(2).parMoves, 2);
  for (let id = 3; id <= 11; id++) assert.equal(byId(id).parMoves, 3, `par of level ${id}`);
  assert.equal(byId(12).parMoves, 4);
  assert.equal(byId(13).parMoves, 4);
  assert.equal(byId(14).parMoves, 5);
  assert.equal(byId(15).parMoves, 6);

  // Levels 1–2: mirrors only (onboarding).
  for (let id = 1; id <= 2; id++) {
    assert.ok(byId(id).sheets.every((s) => s.type === 'mirror'), `level ${id} is onboarding mirrors`);
  }
  // Level 3 introduces the first tint glass; 4–6 introduce colour mixing and
  // multi-colour emitters (5 routes a white and a blue beam with mirrors only).
  for (const id of [3, 4, 6]) assert.ok(byId(id).sheets.some((s) => s.type === 'tint'), `level ${id} has tint`);
  assert.equal(byId(4).lanterns[0].requiredColor, 'orange');
  assert.equal(byId(6).lanterns[0].requiredColor, 'green');
  assert.ok(byId(5).emitters.some((e) => e.color === 'blue'));
  assert.ok(byId(5).lanterns.some((l) => l.requiredColor === 'blue'));
  // Levels 7–9: opaque paper and Moon Moth hazards.
  for (let id = 7; id <= 9; id++) {
    assert.ok(byId(id).sheets.some((s) => s.type === 'opaque'), `level ${id} has opaque`);
    assert.ok(byId(id).hazards.length >= 1, `level ${id} has a Moon Moth`);
  }
  // Levels 10–12: splitters.
  for (let id = 10; id <= 12; id++) assert.ok(byId(id).sheets.some((s) => s.type === 'splitter'));
  // Levels 13–15: overlap folds (a folded sheet's anchor sits in another footprint).
  for (let id = 13; id <= 15; id++) {
    const lv = byId(id);
    let overlaps = 0;
    lv.sheets.forEach((a, i) => {
      const cells = [`${a.anchor[0]},${a.anchor[1]}`, `${a.anchor[0] + a.flapOffset[0]},${a.anchor[1] + a.flapOffset[1]}`];
      lv.sheets.forEach((b, j) => {
        if (i !== j && cells.includes(`${b.anchor[0]},${b.anchor[1]}`)) overlaps++;
      });
    });
    assert.ok(overlaps >= 1, `level ${id} needs an overlapping fold`);
  }
});

test('catalog accessors return isolated copies', () => {
  const lv = getCatalogLevel(4);
  assert.equal(lv.id, 4);
  const copy = cloneLevel(lv);
  copy.sheets[0].anchor[0] = 99;
  assert.notEqual(lv.sheets[0].anchor[0], 99);
  assert.equal(getCatalogLevel(21), null);
  assert.equal(getCatalogLevel(0), null);
});

test('validator reports precise structural errors', () => {
  const good = cloneLevel(LEVEL_CATALOG[0]);
  assert.equal(validateLevel(good).valid, true);
  const bad = cloneLevel(good);
  bad.emitters[0].dir = 'Q';
  bad.sheets[0].foldAxis = 'H';
  bad.sheets[0].flapOffset = [1, 1];
  bad.lanterns[0].requiredColor = 'teal';
  const report = validateLevel(bad);
  assert.equal(report.valid, false);
  assert.ok(report.errors.some((e) => /invalid dir/.test(e)), 'emitter dir');
  assert.ok(report.errors.some((e) => /unit cardinal/.test(e)), 'flapOffset');
  assert.ok(report.errors.some((e) => /invalid requiredColor/.test(e)), 'lantern colour');

  const tiny = cloneLevel(good);
  tiny.gridSize = [4, 6];
  const tinyReport = validateLevel(tiny);
  assert.equal(tinyReport.valid, false);
  assert.ok(tinyReport.errors.some((e) => /gridSize/.test(e)));
  assert.equal(validateLevel(null).valid, false);
});

test('storybook: 2 scenes × 4 landmarks with the Sun Drop price ladder', () => {
  assert.equal(STORYBOOK_SCENES.length, 2);
  assert.deepEqual(STORYBOOK_SCENES.map((s) => s.id), ['forest', 'temple']);
  assert.equal(STORYBOOK_ITEMS.length, 8);
  const costs = STORYBOOK_ITEMS.map((i) => i.cost);
  assert.deepEqual(costs, [200, 300, 400, 550, 700, 900, 1100, 1400]);
  const ids = new Set(STORYBOOK_ITEMS.map((i) => i.id));
  assert.equal(ids.size, 8);
  for (const scene of STORYBOOK_SCENES) {
    assert.equal(scene.items.length, 4);
    assert.ok(scene.title && scene.subtitle);
    for (const item of scene.items) {
      assert.ok(item.name && item.blurb);
      assert.equal(item.palette.length, 3);
      assert.equal(findStorybookItem(item.id).scene, scene.id);
      assert.equal(STORYBOOK_BY_ID[item.id].cost, item.cost);
    }
  }
  assert.equal(findStorybookItem('nope'), null);
});
