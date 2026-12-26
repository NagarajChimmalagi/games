/**
 * Pop-Up Storybook diorama catalog.
 * Eight paper landmarks split across two scenes; each scene is a full 2.5D
 * pop-up spread rendered procedurally on Canvas 2D.
 */
export const STORYBOOK_SCENES = Object.freeze([
  Object.freeze({
    id: 'forest',
    title: 'Moonlight Forest',
    subtitle: 'A hush between the pines, where paper things wake under the moon.',
    items: Object.freeze([
      Object.freeze({
        id: 'forest-mushrooms', name: 'Glowing Mushrooms', cost: 200,
        blurb: 'Three spotted caps hum with firefly light.',
        palette: ['#ffd27a', '#e8664f', '#fff0c4'],
      }),
      Object.freeze({
        id: 'forest-fox', name: 'Paper Fox', cost: 300,
        blurb: 'A folded fox keeps watch with amber eyes.',
        palette: ['#e8783c', '#fff1d6', '#3a2b2a'],
      }),
      Object.freeze({
        id: 'forest-bridge', name: 'Origami Bridge', cost: 400,
        blurb: 'A pleated bridge arcs over the sleeping stream.',
        palette: ['#c9a26d', '#f3e3c3', '#6f8f7a'],
      }),
      Object.freeze({
        id: 'forest-pond', name: 'Moon Pond', cost: 550,
        blurb: 'Ripples fold the moon into silver lilies.',
        palette: ['#7fb4c9', '#fff5d9', '#43657a'],
      }),
    ]),
  }),
  Object.freeze({
    id: 'temple',
    title: 'Sky Lantern Temple',
    subtitle: 'A hillside shrine where wishes rise like lanterns.',
    items: Object.freeze([
      Object.freeze({
        id: 'temple-tree', name: 'Starry Tree', cost: 700,
        blurb: 'Each paper leaf holds a tiny constellation.',
        palette: ['#6f8a62', '#ffe38a', '#3f5444'],
      }),
      Object.freeze({
        id: 'temple-gate', name: 'Lantern Gate', cost: 900,
        blurb: 'A vermilion gate welcomes wandering lights.',
        palette: ['#d64f3c', '#26333f', '#ffd27a'],
      }),
      Object.freeze({
        id: 'temple-bell', name: 'Temple Bell', cost: 1100,
        blurb: 'One soft strike sends wishes to the stars.',
        palette: ['#c79a4b', '#41554d', '#fff0c4'],
      }),
      Object.freeze({
        id: 'temple-cranes', name: 'Wish Cranes', cost: 1400,
        blurb: 'A thousand folded cranes drift toward dawn.',
        palette: ['#f6ead6', '#d95845', '#f1bd5d'],
      }),
    ]),
  }),
]);

export const STORYBOOK_ITEMS = Object.freeze(STORYBOOK_SCENES.flatMap((scene) =>
  scene.items.map((item) => Object.freeze({ ...item, scene: scene.id, sceneTitle: scene.title }))));

export const STORYBOOK_BY_ID = Object.freeze(Object.fromEntries(
  STORYBOOK_ITEMS.map((item) => [item.id, item])));

export function findStorybookItem(id) {
  return STORYBOOK_BY_ID[id] ?? null;
}

export function sceneById(id) {
  return STORYBOOK_SCENES.find((scene) => scene.id === id) ?? STORYBOOK_SCENES[0];
}
