// Menu / settings / countdown / pause / results screens (DOM overlays).
import { store, save, hasUnlock } from '../core/storage.js';
import { PALETTES, ACCESSORIES } from '../game/trackdata.js';
import { sfx, resumeAudio } from '../core/audio.js';

function h(html) {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild;
}

export class Screens {
  constructor(uiRoot, actions) {
    this.actions = actions; // {startRace(practice), resume, quitToMenu, applySettings, cosmeticsChanged}
    this.root = uiRoot;
    this._buildMenu();
    this._buildSettings();
    this._buildCountdown();
    this._buildPause();
    this._buildResults();
  }

  _click(el, fn) {
    el.addEventListener('click', (e) => {
      resumeAudio();
      sfx.click();
      fn(e);
    });
  }

  showOnly(name) {
    for (const k of ['menu', 'settings', 'countdown', 'pause', 'results']) {
      this[k].classList.toggle('hidden', k !== name);
    }
  }

  hideAll() {
    this.showOnly('none');
  }

  // ---------- main menu ----------
  _buildMenu() {
    this.menu = h(`
      <div class="screen" id="menu">
        <div class="menu-top">
          <h1 class="title">Aqua Park<br/><em>Fable</em></h1>
          <div class="best" id="menu-best"></div>
        </div>
        <div class="menu-mid">
          <div class="cosmetic-row">
            <button class="arrow" id="pal-prev">&#9664;</button>
            <div class="cosmetic-label"><small>SUIT</small><span id="pal-name"></span></div>
            <button class="arrow" id="pal-next">&#9654;</button>
          </div>
          <div class="cosmetic-row">
            <button class="arrow" id="acc-prev">&#9664;</button>
            <div class="cosmetic-label"><small>GEAR</small><span id="acc-name"></span></div>
            <button class="arrow" id="acc-next">&#9654;</button>
          </div>
        </div>
        <div class="menu-bottom">
          <label class="practice-toggle"><input type="checkbox" id="menu-practice"/> Practice mode <small>(respawn on falls)</small></label>
          <button class="btn btn-primary" id="menu-play">PLAY RACE</button>
          <button class="btn" id="menu-settings">SETTINGS</button>
        </div>
      </div>
    `);
    this.root.appendChild(this.menu);
    this.menuPractice = this.menu.querySelector('#menu-practice');
    this.menuPractice.checked = store.settings.practiceDefault;

    this._click(this.menu.querySelector('#menu-play'), () => {
      this.actions.startRace(this.menuPractice.checked);
    });
    this._click(this.menu.querySelector('#menu-settings'), () => this.showOnly('settings'));
    this._click(this.menu.querySelector('#pal-prev'), () => this._cyclePalette(-1));
    this._click(this.menu.querySelector('#pal-next'), () => this._cyclePalette(1));
    this._click(this.menu.querySelector('#acc-prev'), () => this._cycleAccessory(-1));
    this._click(this.menu.querySelector('#acc-next'), () => this._cycleAccessory(1));
    this._refreshMenu();
  }

  _cyclePalette(dir) {
    const n = PALETTES.length;
    let i = store.palette;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (!PALETTES[i].unlock || hasUnlock(PALETTES[i].unlock)) break;
    }
    store.palette = i;
    save();
    this._refreshMenu();
    this.actions.cosmeticsChanged();
  }

  _cycleAccessory(dir) {
    const n = ACCESSORIES.length;
    let i = store.accessory;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (!ACCESSORIES[i].unlock || hasUnlock(ACCESSORIES[i].unlock)) break;
    }
    store.accessory = i;
    save();
    this._refreshMenu();
    this.actions.cosmeticsChanged();
  }

  _refreshMenu() {
    const pal = PALETTES[store.palette];
    const acc = ACCESSORIES[store.accessory];
    this.menu.querySelector('#pal-name').textContent = pal.name;
    this.menu.querySelector('#acc-name').textContent = acc.name;
    const lockedPal = PALETTES.filter((p) => p.unlock && !hasUnlock(p.unlock));
    const lockedAcc = ACCESSORIES.filter((a) => a.unlock && !hasUnlock(a.unlock));
    const hints = [...lockedPal, ...lockedAcc].map((x) => `${x.name}: ${x.hint}`);
    const best = store.bestTime;
    this.menu.querySelector('#menu-best').innerHTML =
      (best ? `<div>Best race: <b>${best.toFixed(2)}s</b>${store.bestPlace ? ` &middot; P${store.bestPlace}` : ''}</div>` : '<div>No best time yet — dive in!</div>') +
      (hints.length ? `<div class="lock-hints">Locked: ${hints.join(' &middot; ')}</div>` : '');
  }

  // ---------- settings ----------
  _buildSettings() {
    this.settings = h(`
      <div class="screen modal hidden" id="settings">
        <div class="panel">
          <h2>Settings</h2>
          <label class="row">Graphics
            <select id="set-quality">
              <option value="auto">Auto</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label class="row">Steering sensitivity <input type="range" id="set-sens" min="0.5" max="1.6" step="0.05"/></label>
          <label class="row"><span>Left-handed controls</span><input type="checkbox" id="set-left"/></label>
          <label class="row"><span>Shadows</span><input type="checkbox" id="set-shadows"/></label>
          <label class="row"><span>Glow (post-processing)</span><input type="checkbox" id="set-post"/></label>
          <label class="row"><span>Speed trail</span><input type="checkbox" id="set-trails"/></label>
          <label class="row"><span>Splash effects</span><input type="checkbox" id="set-splash"/></label>
          <label class="row"><span>Sound</span><input type="checkbox" id="set-sound"/></label>
          <label class="row"><span>Practice by default</span><input type="checkbox" id="set-practice"/></label>
          <button class="btn btn-primary" id="set-done">DONE</button>
        </div>
      </div>
    `);
    this.root.appendChild(this.settings);
    const s = store.settings;
    const q = (id) => this.settings.querySelector(id);
    q('#set-quality').value = s.quality;
    q('#set-sens').value = s.sensitivity;
    q('#set-left').checked = s.leftHanded;
    q('#set-shadows').checked = s.shadows;
    q('#set-post').checked = s.post;
    q('#set-trails').checked = s.trails;
    q('#set-splash').checked = s.splashes;
    q('#set-sound').checked = s.sound;
    q('#set-practice').checked = s.practiceDefault;

    const apply = () => {
      s.quality = q('#set-quality').value;
      s.sensitivity = parseFloat(q('#set-sens').value);
      s.leftHanded = q('#set-left').checked;
      s.shadows = q('#set-shadows').checked;
      s.post = q('#set-post').checked;
      s.trails = q('#set-trails').checked;
      s.splashes = q('#set-splash').checked;
      s.sound = q('#set-sound').checked;
      s.practiceDefault = q('#set-practice').checked;
      save();
      this.menuPractice.checked = s.practiceDefault;
      this.actions.applySettings();
    };
    this.settings.addEventListener('change', apply);
    this._click(q('#set-done'), () => {
      apply();
      this.showOnly(this._settingsReturn || 'menu');
    });
  }

  openSettings(returnTo) {
    this._settingsReturn = returnTo;
    this.showOnly('settings');
  }

  // ---------- countdown ----------
  _buildCountdown() {
    this.countdown = h(`<div class="screen passthrough hidden" id="countdown"><div class="count" id="count-num">3</div></div>`);
    this.root.appendChild(this.countdown);
  }

  setCount(n) {
    const el = this.countdown.querySelector('#count-num');
    el.textContent = n > 0 ? n : 'GO!';
    el.classList.remove('pop');
    void el.offsetWidth; // restart animation
    el.classList.add('pop');
    if (n > 0) sfx.count();
    else sfx.go();
  }

  // ---------- pause ----------
  _buildPause() {
    this.pause = h(`
      <div class="screen modal hidden" id="pause">
        <div class="panel">
          <h2>Paused</h2>
          <button class="btn btn-primary" id="pause-resume">RESUME</button>
          <button class="btn" id="pause-restart">RESTART</button>
          <button class="btn" id="pause-settings">SETTINGS</button>
          <button class="btn" id="pause-quit">QUIT TO MENU</button>
        </div>
      </div>
    `);
    this.root.appendChild(this.pause);
    this._click(this.pause.querySelector('#pause-resume'), () => this.actions.resume());
    this._click(this.pause.querySelector('#pause-restart'), () => this.actions.restart());
    this._click(this.pause.querySelector('#pause-settings'), () => this.openSettings('pause'));
    this._click(this.pause.querySelector('#pause-quit'), () => this.actions.quitToMenu());
  }

  // ---------- results ----------
  _buildResults() {
    this.results = h(`
      <div class="screen modal hidden" id="results">
        <div class="panel">
          <h2 id="res-title">Finish!</h2>
          <div id="res-sub" class="res-sub"></div>
          <ol id="res-list" class="res-list"></ol>
          <button class="btn btn-primary" id="res-again">RACE AGAIN</button>
          <button class="btn" id="res-menu">MENU</button>
        </div>
      </div>
    `);
    this.root.appendChild(this.results);
    this._click(this.results.querySelector('#res-again'), () => this.actions.restart());
    this._click(this.results.querySelector('#res-menu'), () => this.actions.quitToMenu());
  }

  showResults(race, { practice, newBest, unlocked }) {
    const p = race.player;
    const fell = p.finishTime === null;
    const title = fell
      ? 'Wiped out!'
      : p.place === 1
        ? '🏆 You win!'
        : `${ordinal(p.place)} place`;
    this.results.querySelector('#res-title').textContent = title;
    const subs = [];
    if (!fell) subs.push(`Time: <b>${p.finishTime.toFixed(2)}s</b>${p.usedShortcut ? ' &middot; shortcut!' : ''}`);
    if (newBest) subs.push('<b class="best-tag">NEW BEST!</b>');
    if (practice) subs.push('Practice run — times not saved');
    if (unlocked?.length) subs.push(`Unlocked: <b>${unlocked.join(', ')}</b>`);
    this.results.querySelector('#res-sub').innerHTML = subs.join('<br/>');
    this.updateResultsList(race);
    this.showOnly('results');
  }

  updateResultsList(race) {
    const list = this.results.querySelector('#res-list');
    const order = race.standings();
    list.innerHTML = order
      .map((r) => {
        const cls = r.isPlayer ? 'me' : '';
        const t =
          r.finishTime !== null
            ? `${r.finishTime.toFixed(2)}s`
            : r.state === 'out'
              ? 'fell'
              : '...';
        return `<li class="${cls}"><span>${r.name}${r.usedShortcut ? ' ⚡' : ''}</span><span>${t}</span></li>`;
      })
      .join('');
  }
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
