import './style.css';
import { Game } from './game/Game';

const root = document.querySelector('#app');
if (root instanceof HTMLElement) {
  const game = new Game(root);
  game.start();
}
