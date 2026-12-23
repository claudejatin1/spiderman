// Shared registry. Systems attach themselves here in main.js, which keeps modules free of circular imports.
export const G = {
  time: 0, dt: 0, slowmo: 1, slowT: 0, mode: 'menu', // menu | story | free
  paused: false, cutscene: false, entities: [],
};
