// In-race HUD overlay: placement, time, progress, speed, pause button.
// DOM-based (crisp + cheap). Text updates are throttled.
export class HUD {
  constructor(uiRoot, onPause) {
    const el = document.createElement('div');
    el.id = 'hud';
    el.className = 'hidden';
    el.innerHTML = `
      <div class="hud-top">
        <div class="hud-chip hud-place"><span id="hud-place">--</span><small>/13</small></div>
        <div class="hud-chip" id="hud-time">0.00</div>
        <div class="hud-chip" id="hud-speed">0 km/h</div>
        <button class="hud-chip hud-pause" id="hud-pause" aria-label="Pause">II</button>
      </div>
      <div class="hud-progress"><div class="hud-progress-fill" id="hud-progress"></div></div>
      <div class="hud-banner hidden" id="hud-banner"></div>
    `;
    uiRoot.appendChild(el);
    this.el = el;
    this.place = el.querySelector('#hud-place');
    this.time = el.querySelector('#hud-time');
    this.speed = el.querySelector('#hud-speed');
    this.progress = el.querySelector('#hud-progress');
    this.banner = el.querySelector('#hud-banner');
    el.querySelector('#hud-pause').addEventListener('click', onPause);
    this._acc = 0;
    this._bannerT = 0;
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
  }

  flash(text, ms = 1200) {
    this.banner.textContent = text;
    this.banner.classList.remove('hidden');
    this._bannerT = ms / 1000;
  }

  update(dt, race) {
    this._acc += dt;
    if (this._bannerT > 0) {
      this._bannerT -= dt;
      if (this._bannerT <= 0) this.banner.classList.add('hidden');
    }
    if (this._acc < 0.1) return; // 10 Hz text updates
    this._acc = 0;
    const p = race.player;
    this.place.textContent = p.place;
    this.time.textContent = race.raceTime.toFixed(2);
    this.speed.textContent = `${Math.round(p.speed * 3.6)} km/h`;
    this.progress.style.width = `${(p.progress * 100).toFixed(1)}%`;
  }
}
