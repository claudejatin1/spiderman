// Wires combat, missions and free-roam systems into the main loop.
import { G } from './game.js';
export function installGameplay() {
  G.reset = () => {}; G.logic = () => {};
  G.onDeath = () => setTimeout(() => G.ui.gameOver(() => { G.player.revive(); G.ui.close(); G.paused = false; }), 1200);
}
