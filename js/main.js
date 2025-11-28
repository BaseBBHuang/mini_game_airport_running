import { GameEngine } from './gameEngine';
import GameInfo from './runtime/gameinfo';

const ctx = canvas.getContext('2d');

const DEFAULT_THEME = {
  grassLight: "#bdc3c7",
  grassDark: "#a0aeb2",
  terminalFloorLight: "#ecf0f1",
  terminalFloorDark: "#bdc3c7",
  road: "#2c3e50",
  water: "#2d3436",
  laneMarker: "#f1c40f",
  car: "#f39c12",
  log: "#95a5a6",
  player: "#2c3e50",
  background: "#81ecec",
  name: "Airport Adventure"
};

/**
 * 游戏主函数
 */
export default class Main {
  constructor() {
    this.aniId = 0;
    this.gameEngine = new GameEngine(DEFAULT_THEME);
    this.gameInfo = new GameInfo();
    this.lastFrameTime = Date.now();

    this.touchHandler = this.touchHandler.bind(this);
    wx.onTouchStart(this.touchHandler);
    wx.onTouchEnd(this.touchEndHandler.bind(this));

    this.restart();
  }

  restart() {
    this.gameEngine.init();
    this.lastFrameTime = Date.now();

    if (this.aniId) cancelAnimationFrame(this.aniId);
    this.aniId = requestAnimationFrame(this.loop.bind(this));
  }

  touchHandler(e) {
    if (this.gameEngine.isGameOver) {
      if (this.gameInfo.checkRestartClick(e)) {
        this.restart();
      }
      return;
    }

    const { clientX, clientY } = e.touches[0];
    this.touchStartX = clientX;
    this.touchStartY = clientY;
  }

  touchEndHandler(e) {
    if (this.gameEngine.isGameOver) return;

    const { clientX, clientY } = e.changedTouches[0];
    const dx = clientX - this.touchStartX;
    const dy = clientY - this.touchStartY;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (Math.abs(dx) > 30) {
        this.gameEngine.handleInput(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
      }
    } else {
      if (Math.abs(dy) > 30) {
        this.gameEngine.handleInput(dy > 0 ? 'ArrowDown' : 'ArrowUp');
      }
    }
  }

  loop() {
    const now = Date.now();
    const deltaTime = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;

    this.update(deltaTime);
    this.render();

    this.aniId = requestAnimationFrame(this.loop.bind(this));
  }

  update(dt) {
    if (this.gameEngine.isGameOver) return;
    this.gameEngine.update(dt);
  }

  render() {
    this.gameEngine.draw(ctx);
    this.gameInfo.render(ctx, this.gameEngine.score, this.gameEngine.isGameOver);
  }
}
