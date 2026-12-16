// DOM user interface: HUD, minimap, card tray, title screen, shop cards, pause and end screens.
// The stylesheet lives in index.html; icons come from icons.js.

import { CHARACTERS, RARITIES, TOME_BY_ID } from './data.js';
import { WEAPON_BY_ID, EVOLUTIONS, EVO_LEVEL, weaponName } from './weapons.js';
import { ABILITIES } from './abilities.js';
import { META_UPGRADES, metaCost, metaSpent, heroUnlocked } from './meta.js';
import { GAME, THREAT, threatIndex, threatOf, threatText } from './config.js';
import { fmtTime, clamp, TAU } from './util.js';
import { ACTIONS, ACTION_BY_ID, keyName } from './input.js';
import { icon } from './icons.js';
import { MODES, ATTACKS, WAR, styleMul } from './versus.js';
import { RtcLink, LocalLink, rtcSupported, localSupported, readCode, CODE_LENGTH } from './net.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const BIND_HELP = 'Click a key to change it, + to add another, × to remove it. Esc always pauses and cannot be changed.';
const MAP_SIZE = 184; // CSS pixels; the canvas itself is drawn at device resolution
const MAP_RANGE = 95; // metres from the centre of the minimap to its rim
const TRAY_GUARD = 250; // ms a new set of tray cards ignores the pick keys, so a second tap meant for the last set takes nothing
const MARKERS = { chest: '#ffc83a', charge: '#6ee7ff', magnet: '#4fb0ff', greed: '#ffe27a', challenge: '#ff5a5a', idol: '#63d86b', peddler: '#ffffff', gate: '#c77dff' };

/**
 * The threat picker: one button per level, and under them what the chosen one changes. `attr` is
 * the data attribute the buttons carry the level in; `off` shows it without letting it be changed.
 */
function threatHtml(sel, off, attr, extra = '') {
  return (
    '<div class="threat"><div class="tlv">' +
    THREAT.map((t, i) => `<button class="tbtn${i === sel ? ' sel' : ''}" ${attr}="${i}" style="--tc:${t.color}"${off ? ' disabled' : ''}>${esc(t.name)}</button>`).join('') +
    `</div><div class="note">${esc(threatText(sel))}${extra ? ' ' + esc(extra) : ''}</div></div>`
  );
}

/** The controls cheat sheet, written with whatever keys are bound right now. */
function controlsHtml(inp) {
  const k = (a) => esc(inp.label(a));
  const kk = (a) => esc(inp.labels(a));
  const ctrl = ACTIONS.some((a) => a.group === 'game' && inp.binds[a.id].some((c) => c.startsWith('Control')));
  return `
  <div class="keys">
    <kbd>${k('forward')} ${k('left')} ${k('back')} ${k('right')}</kbd><span>Move. In the air, hold ${k('left')} or ${k('right')} and turn the camera the same way to air strafe.</span>
    <kbd>Mouse</kbd><span>Look</span>
    <kbd>${kk('jump')}</kbd><span>Jump. Hold to bunny hop. Near a wall in the air: wall jump. Otherwise: air jump (1 stamina).</span>
    <kbd>${kk('dash')}</kbd><span>Dash 10 m (1 stamina). In the air: air dash. Jump while the stamina bars glow blue: dash jump.</span>
    <kbd>${kk('crouch')}</kbd><span>Slide when fast or on a slope. Hold it through a landing or the end of a dash to keep the speed.</span>
    <kbd>${k('crouch')} ${k('crouch')}</kbd><span>Double tap in the air: down dash.</span>
    <kbd>${k('forward')} + ledge</kbd><span>Push into a ledge while airborne to mantle. Hold ${k('crouch')} to glide off the top; tap ${k('jump')} at the top to superglide.</span>
    <kbd>${kk('ability')}</kbd><span>Hero ability (each hero has one; it recharges on its own)</span>
    <kbd>${kk('interact')}</kbd><span>Interact: chests, shrines, the boss gate</span>
    <kbd>${kk('send')}</kbd><span>In a versus Horde War: send the attack you have banked to your rival</span>
    <kbd>${esc(['Esc', ...inp.binds.pause.slice(0, 1).map(keyName)].join(' / '))}</kbd><span>Pause</span>
  </div>
  <div class="note">${ctrl ? 'Ctrl is bound, and in a browser tab Ctrl+W closes the tab. Use another key with W, or go fullscreen first (Fullscreen button) where Ctrl is safe. ' : ''}Every key can be changed under Key bindings.</div>`;
}

export class UI {
  constructor(game) {
    this.g = game;
    this.selected = game.save.character || 'rook';
    this.root = $('ui');
    this.root.innerHTML = `
      <div id="hud">
        <div id="xpbar"><div id="xpfill"></div></div>
        <div id="level">LV 1</div>
        <div id="topcenter"><div id="timer">10:00</div><div id="stagename"></div></div>
        <div id="fps"></div>
        <canvas id="minimap" width="${MAP_SIZE}" height="${MAP_SIZE}"></canvas>
        <div id="bossbar"><div id="bossname"></div><div class="bar"><div id="bossghost"></div><div id="bossfill"></div></div></div>
        <div id="cross"></div>
        <div id="stamina"></div>
        <div id="prompt"></div>
        <div id="vitals">
          <div id="regen"></div>
          <div id="hpbar"><div id="hptrack"><div id="hpghost"></div><div id="hpfill"></div><div id="hpticks"></div><div id="shieldtrack"><div id="shieldfill"></div></div></div></div>
          <div id="hptext"><b id="hpnum"></b><small id="hpmax"></small><em id="hpshield"></em></div>
        </div>
        <div id="core">
          <div id="speed"><div id="speednum">0<small>M/S</small></div></div>
          <div id="readout"><span class="ct g" title="Gold">${icon('gold')}<span id="gold">0</span></span><div id="movestate"></div><span class="ct k" title="Kills">${icon('kills')}<span id="kills">0</span></span></div>
          <div id="speedbar"><div id="speedfill"></div></div>
          <div id="portrait"></div>
          <div id="ability"><div id="abicon"></div><div id="abcd"></div><span id="abtime"></span><kbd id="abkey"></kbd></div>
        </div>
        <div id="build"><div class="slots" id="tomes"></div><div class="slots" id="weapons"></div></div>
        <div id="items"></div>
        <div id="banner"><h2></h2><p></p></div>
        <div id="toasts"></div>
        <div id="tray">
          <div class="tray-head"><b id="tray-title"></b><span id="tray-more"></span></div>
          <div id="tray-sub"></div>
          <div id="tray-cards"></div>
          <div id="tray-foot"></div>
        </div>
        <div id="vs">
          <div id="vs-head"></div>
          <div class="vrow"><b>YOU</b><span class="vpips" id="vs-mypips"></span><div class="vbar"><div id="vs-mybar"></div></div><small id="vs-mytxt"></small></div>
          <div class="vrow foe"><b id="vs-foename">RIVAL</b><span class="vpips" id="vs-foepips"></span><div class="vbar"><div id="vs-foebar"></div></div><small id="vs-foetxt"></small></div>
          <div id="vs-war"><div class="vcharges"><i><b id="vs-c0"></b></i><i><b id="vs-c1"></b></i><i><b id="vs-c2"></b></i></div><em id="vs-mul"></em><div id="vs-next"></div></div>
          <div id="vs-note"></div>
        </div>
        <div id="vs-count"></div>
        <div id="clickresume">CLICK TO RESUME</div>
      </div>
      <div class="screen" id="title">
        <div class="hero">
          <div class="hero-left">
            <h1 class="logo">MEGA<span>LOCK</span></h1>
            <p class="tag">A horde-survival roguelike you play at speed. Weapons fire on their own. Your job is movement: dash, slide, wall jump, mantle and air strafe through the swarm, find the gate, kill the boss before the clock runs out.</p>
            <div class="chars" id="chars"></div>
            <div class="lockbox" id="lockbox" hidden></div>
            <div class="threatbox"><h4>Threat</h4><div id="threat-title"></div></div>
            <div class="row">
              <button class="btn big" id="startbtn">${icon('play')}Start run</button>
              <button class="btn ghost" id="practicebtn" title="A movement course with no timer and no horde">${icon('target')}Practice</button>
            </div>
            <div class="row" style="margin-top:10px">
              <button class="btn ghost" id="vsbtn" title="Play with another player on a second computer: co-op in one stage, or 1v1 in a stage each">${icon('kills')}Multiplayer</button>
              <button class="btn ghost" id="metabtn" title="Spend shards on permanent upgrades">${icon('gear')}Workshop<span class="chip" id="shardchip"></span></button>
              <button class="btn ghost" id="fsbtn">${icon('expand')}Fullscreen</button>
            </div>
            <div class="records" id="records"></div>
          </div>
          <div class="nameplate" id="nameplate"></div>
          <button class="more-hint" id="morebtn">Controls, settings and key bindings${icon('down')}</button>
        </div>
        <div class="more" id="more">
          <div class="cols">
            <div class="panel"><h4>Controls</h4><div class="controls-box"></div></div>
            <div>
              <div class="panel"><h4>Settings</h4><div id="settings-title"></div></div>
              <div class="panel" style="margin-top:16px"><h4>Key bindings</h4><div class="binds-box"></div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="screen" id="meta"><div class="wrap">
        <h2 class="bigtitle">WORKSHOP</h2>
        <p class="tag" style="max-width:none;margin-top:0">Every run pays out shards for kills, levels, bosses and time survived, win or lose. What you buy here is permanent and works for every hero.</p>
        <div class="row" style="margin-top:0">
          <div class="shardbig" id="meta-shards"></div>
          <button class="btn" id="metaback">Back</button>
          <button class="btn ghost small" id="metarefund" title="Sell every upgrade back for what you paid">Refund all</button>
        </div>
        <div class="upgrades" id="upgrades"></div>
      </div></div>
      <div class="screen" id="versus"><div class="wrap" style="max-width:1040px">
        <h2 class="bigtitle">MULTIPLAYER</h2>
        <div id="vs-body"></div>
      </div></div>
      <div class="screen" id="choice"><div class="wrap">
        <h2 id="choice-title"></h2><div class="sub" id="choice-sub"></div>
        <div class="cards" id="cards"></div>
        <div class="row" style="justify-content:center" id="choice-foot"></div>
      </div></div>
      <div class="screen" id="pause"><div class="wrap">
        <h2 class="bigtitle" id="pause-title">PAUSED</h2>
        <div class="note" id="pause-note" hidden>The match is still running behind this menu. Your hero stands still until you go back.</div>
        <div class="row" style="margin-top:0">
          <button class="btn" id="resumebtn">${icon('play')}Resume</button>
          <button class="btn ghost" id="restartbtn">Restart run</button>
          <button class="btn ghost" id="quitbtn">Quit to title</button>
          <button class="btn ghost" id="fsbtn2">${icon('expand')}Fullscreen</button>
        </div>
        <div class="cols">
          <div>
            <div class="panel"><h4>Your build</h4><div class="stats" id="pause-stats"></div><table class="dmg" id="pause-dmg"></table></div>
            <div class="panel" style="margin-top:16px"><h4>Evolutions</h4><div class="evos" id="pause-evos"></div></div>
            <div class="panel" style="margin-top:16px"><h4>Key bindings</h4><div class="binds-box"></div></div>
          </div>
          <div>
            <div class="panel"><h4>Threat</h4><div id="threat-pause"></div></div>
            <div class="panel" style="margin-top:16px"><h4>Settings</h4><div id="settings-pause"></div></div>
            <div class="panel" style="margin-top:16px"><h4>Controls</h4><div class="controls-box"></div></div>
          </div>
        </div>
      </div></div>
      <div class="screen" id="end"><div class="wrap" style="max-width:720px">
        <h2 id="end-title"></h2><p class="tag" id="end-sub"></p>
        <div class="reward" id="end-reward"></div>
        <div class="panel"><h4>Run</h4><div class="stats" id="end-stats"></div><table class="dmg" id="end-dmg"></table></div>
        <div class="row" id="end-foot"></div>
      </div></div>`;

    this.mapCanvas = $('minimap');
    this.mm = this.mapCanvas.getContext('2d');
    this.mapImg = null;
    this.toastBox = $('toasts');
    this.bannerT = 0;
    this.cache = {};
    this.ghosts = {};
    this.choice = null; // the card screen that is up (the peddler's shop)
    this.tray = null; // the set of cards on show in the tray during play
    this.trayAt = 0;
    this.listen = null; // { action, i } while a binding waits for its key
    this.bindMsg = '';
    this.current = null; // id of the screen that is up, or null in play
    this.banishing = false; // the level-up cards in the tray are being picked to banish, not to take
    this.vsConn = null; // a versus link that is still being made: { role, link, code, busy, error }
    this.vsCode = ''; // what has been typed into the join box
    this.buildTitle();
    this.buildSettings('settings-title');
    this.buildSettings('settings-pause');
    for (const box of document.querySelectorAll('.binds-box')) box.addEventListener('click', (e) => this.bindClick(e));
    this.refreshKeys();
    for (const id of ['threat-title', 'threat-pause']) {
      $(id).addEventListener('click', (e) => {
        const b = e.target.closest('button[data-threat]');
        if (!b || b.disabled) return;
        game.audio.unlock();
        game.audio.play(game.setThreat(+b.dataset.threat) ? 'ui' : 'denied', 0.5);
      });
    }
    this.syncThreat();

    $('startbtn').onclick = () => game.startRun(this.selected);
    $('practicebtn').onclick = () => game.startPractice(this.selected);
    $('vsbtn').onclick = () => this.openVersus();
    $('metabtn').onclick = () => {
      this.buildMeta();
      this.show('meta');
    };
    $('metaback').onclick = () => {
      this.buildTitle();
      this.show('title');
    };
    $('metarefund').onclick = () => {
      game.refundUpgrades();
      this.buildMeta();
    };
    $('upgrades').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      game.buyUpgrade(b.dataset.id);
      this.buildMeta();
    });
    $('resumebtn').onclick = () => game.resume();
    $('restartbtn').onclick = () => {
      if (game.vsMode) return; // a match cannot be started over by one player
      if (game.practice) game.startPractice(game.run.character.id);
      else game.startRun(game.run.character.id);
    };
    $('quitbtn').onclick = () => (game.coop ? game.coopQuit() : game.toTitle());
    $('morebtn').onclick = () => $('more').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const fs = () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    };
    $('fsbtn').onclick = fs;
    $('fsbtn2').onclick = fs;
    $('clickresume').onclick = () => game.resume();
  }

  // ---------------------------------------------------------------- title

  buildTitle() {
    const g = this.g;
    const meta = g.save.meta;
    const box = $('chars');
    box.innerHTML = '';
    for (const ch of CHARACTERS) {
      const open = heroUnlocked(meta, ch);
      const b = document.createElement('button');
      b.className = 'char' + (ch.id === this.selected ? ' sel' : '') + (open ? '' : ' locked');
      b.dataset.id = ch.id;
      b.style.setProperty('--cc', hex(ch.look.body));
      const w = WEAPON_BY_ID[ch.weapon];
      b.title = open ? `${ch.name}: ${w.name}` : `${ch.name} is locked`;
      b.innerHTML = `<div class="badge">${open ? icon(w.id, w.icon) : icon('lock')}</div><div><div class="role">${esc(ch.title)}</div><h3>${esc(ch.name)}</h3></div>`;
      b.onclick = () => {
        if (this.selected === ch.id) return;
        this.selected = ch.id;
        if (open) {
          g.save.character = ch.id;
          g.persist();
        }
        this.buildTitle();
        g.previewCharacter(ch.id);
      };
      if (open) b.ondblclick = () => g.startRun(ch.id);
      box.appendChild(b);
    }
    const ch = CHARACTERS.find((c) => c.id === this.selected) || CHARACTERS[0];
    const open = heroUnlocked(meta, ch);
    const w = WEAPON_BY_ID[ch.weapon];
    const ab = ABILITIES[ch.ability];
    $('nameplate').innerHTML =
      `<div class="role">${esc(ch.title)}</div><h2>${esc(ch.name.toUpperCase())}</h2><span class="wp">${icon(w.id, w.icon)}${esc(w.name)}</span><p>${esc(ch.blurb)}</p>` +
      (ab ? `<p class="abil">${icon(ab.id)}<span><b>${esc(ab.name)}</b> · ${esc(g.input.label('ability'))} · ${ab.cd} s<br>${esc(ab.desc)}</span></p>` : '');
    // a locked hero can be looked at, and opened here by deed or by shards
    const lock = $('lockbox');
    lock.hidden = open;
    if (!open) {
      const can = meta.shards >= ch.unlock.cost;
      lock.innerHTML = `${icon('lock')}<div><b>${esc(ch.name)} is locked.</b> ${esc(ch.unlock.feat)}, or pay shards.</div><button class="btn small${can ? '' : ' ghost'}" id="unlockbtn"${can ? '' : ' disabled'}>${icon('shard')}${ch.unlock.cost}</button>`;
      $('unlockbtn').onclick = () => {
        if (!g.buyHero(ch.id)) return;
        g.save.character = ch.id;
        g.persist();
        this.buildTitle();
      };
    }
    $('startbtn').disabled = !open;
    $('practicebtn').disabled = !open;
    $('shardchip').innerHTML = `${icon('shard')}${meta.shards}`;
    const r = g.save.records;
    $('records').textContent = r.runs ? `Runs ${r.runs}  ·  Best level ${r.bestLevel}  ·  Most kills ${r.bestKills}  ·  Bosses beaten ${r.bosses}${r.wins ? `  ·  Wins ${r.wins}` : ''}` : '';
  }

  // ---------------------------------------------------------------- workshop

  buildMeta() {
    const meta = this.g.save.meta;
    $('meta-shards').innerHTML = `${icon('shard')}<b>${meta.shards}</b> shards`;
    let spent = 0;
    let h = '';
    for (const u of META_UPGRADES) {
      const lv = meta.up[u.id] || 0;
      spent += metaSpent(u, lv);
      const full = lv >= u.max;
      const cost = full ? 0 : metaCost(u, lv);
      const can = !full && meta.shards >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i${i < lv ? ' class="on"' : ''}></i>`).join('');
      h +=
        `<button class="upg${full ? ' full' : can ? '' : ' cant'}" data-id="${u.id}"${full || !can ? ' disabled' : ''}>` +
        `<div class="ic">${icon(u.icon)}</div>` +
        `<div class="body"><h3>${esc(u.name)}</h3><div class="eff"><b>${esc(u.fmt(u.per))}</b> ${esc(u.label)} per level${lv ? ` · now ${esc(u.fmt(u.per * lv))}` : ''}</div><div class="pips">${pips}</div></div>` +
        `<div class="cost">${full ? 'MAX' : icon('shard') + cost}</div></button>`;
    }
    $('upgrades').innerHTML = h;
    $('metarefund').disabled = !spent;
  }

  buildSettings(id) {
    const s = this.g.settings;
    const box = $(id);
    const rows = [
      ['sens', 'Mouse sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2)],
      ['fov', 'Field of view', 60, 110, 1, (v) => v + '°'],
      ['volume', 'Volume', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'],
      ['gfx', 'Graphics', 0, this.g.gfxNames.length - 1, 1, (v) => this.g.gfxNames[v] || ''],
    ];
    box.innerHTML =
      '<div class="set">' +
      rows.map(([k, label, min, max, step]) => `<label>${label}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><output data-o="${k}"></output>`).join('') +
      `<label class="chk"><input type="checkbox" data-c="autoHop" ${s.autoHop ? 'checked' : ''}> Hold jump to bunny hop (auto-hop)</label>
       <label class="chk"><input type="checkbox" data-c="numbers" ${s.numbers ? 'checked' : ''}> Damage numbers</label>
       <label class="chk"><input type="checkbox" data-c="shadows" ${s.shadows ? 'checked' : ''}> Shadows</label>
       <label class="chk"><input type="checkbox" data-c="invertY" ${s.invertY ? 'checked' : ''}> Invert mouse Y</label>
       <label class="chk"><input type="checkbox" data-c="showFps" ${s.showFps ? 'checked' : ''}> Show FPS</label>` +
      '</div><div class="note" data-gfxnote hidden></div>';
    const fmt = Object.fromEntries(rows.map((r) => [r[0], r[5]]));
    const sync = () => {
      box.querySelectorAll('input[type=range]').forEach((el) => {
        el.value = s[el.dataset.k];
        box.querySelector(`[data-o="${el.dataset.k}"]`).textContent = fmt[el.dataset.k](+el.value);
      });
      box.querySelectorAll('input[type=checkbox]').forEach((el) => (el.checked = !!s[el.dataset.c]));
      // the lowest level has no shadows to switch
      const level = this.g.gfxLevel;
      const sh = box.querySelector('[data-c="shadows"]');
      sh.disabled = !level.shadows;
      sh.parentElement.classList.toggle('off', !level.shadows);
      // say so when the game, not the player, chose a low level
      const note = box.querySelector('[data-gfxnote]');
      const why = !s.gfxAuto
        ? ''
        : this.g.softGL
          ? 'This browser is drawing without graphics acceleration, so Graphics starts on Minimal. Turn on hardware acceleration in the browser settings for the full look.'
          : this.g.gfxLowered
            ? `Graphics was lowered to ${level.name} because the game was running slowly. Move the slider to choose for yourself.`
            : '';
      note.textContent = why;
      note.hidden = !why;
    };
    box.querySelectorAll('input[type=range]').forEach((el) => {
      el.oninput = () => {
        s[el.dataset.k] = +el.value;
        if (el.dataset.k === 'gfx') s.gfxAuto = false; // from here on it is the player's choice
        this.g.applySettings();
        this.syncSettings();
      };
    });
    box.querySelectorAll('input[type=checkbox]').forEach((el) => {
      el.onchange = () => {
        s[el.dataset.c] = el.checked;
        this.g.applySettings();
        this.syncSettings();
      };
    });
    (this.syncers || (this.syncers = [])).push(sync);
    sync();
  }

  syncSettings() {
    for (const f of this.syncers) f();
  }

  /** Redraw the threat pickers (title screen and pause menu) and the pause menu's numbers that follow the level. */
  syncThreat() {
    const g = this.g;
    const sel = threatIndex(g.threat);
    const lock = g.threatLock();
    $('threat-title').innerHTML = threatHtml(sel, false, 'data-threat', 'It can be changed during a run, from the pause menu.');
    $('threat-pause').innerHTML = threatHtml(sel, !!lock, 'data-threat', lock || 'What is already on the field stays as it is; everything that arrives from now on follows the level you pick. Shards are paid for the time spent at each level.');
    if (this.current === 'pause') $('pause-stats').innerHTML = this.statRows();
  }

  // ---------------------------------------------------------------- key bindings

  /** Redraw everything that names a key: both bindings panels and both controls sheets. */
  refreshKeys() {
    const inp = this.g.input;
    const L = this.listen;
    let h = '<div class="binds">';
    let group = '';
    for (const a of ACTIONS) {
      if (a.group !== group) {
        group = a.group;
        h += `<div class="grp">${group === 'game' ? 'In play' : 'Cards and menus'}</div>`;
      }
      h += `<label>${esc(a.label)}</label><div class="bkeys">`;
      inp.binds[a.id].forEach((code, i) => {
        const on = L && L.action === a.id && L.i === i;
        h += `<span class="bkey${on ? ' listen' : ''}"><button data-a="${a.id}" data-i="${i}" title="Change this key">${on ? 'Press a key…' : esc(keyName(code))}</button><button data-a="${a.id}" data-x="${i}" title="Remove this key" aria-label="Remove ${esc(keyName(code))} from ${esc(a.label)}">×</button></span>`;
      });
      const on = L && L.action === a.id && L.i < 0;
      h += `<span class="bkey add${on ? ' listen' : ''}"><button data-a="${a.id}" data-i="-1" title="Add a key" aria-label="Add a key to ${esc(a.label)}">${on ? 'Press a key…' : '+'}</button></span></div>`;
    }
    h += `</div><div class="note">${esc(this.bindMsg || BIND_HELP)}</div><div class="row" style="margin-top:10px"><button class="btn ghost small" data-reset>Reset to defaults</button></div>`;
    for (const box of document.querySelectorAll('.binds-box')) box.innerHTML = h;
    const c = controlsHtml(inp);
    for (const box of document.querySelectorAll('.controls-box')) box.innerHTML = c;
    this.cache.prompt = undefined; // the interact prompt names a key too
    if (this.tray) this.openTray(this.tray); // and so do the cards in the tray
    if (this.g.ui) this.buildTitle(); // the nameplate names the ability key
  }

  bindClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const inp = this.g.input;
    inp.cancelCapture();
    const d = b.dataset;
    if (d.reset !== undefined) {
      inp.resetBinds();
      this.bindMsg = 'All keys are back to their defaults.';
    } else if (d.x !== undefined) {
      inp.unbind(d.a, +d.x);
      this.bindMsg = '';
    } else {
      this.listenFor(d.a, +d.i);
      return;
    }
    this.g.bindsChanged();
    this.refreshKeys();
  }

  listenFor(action, i) {
    const inp = this.g.input;
    const def = ACTION_BY_ID[action];
    const pointer = def.group === 'game';
    this.listen = { action, i };
    this.bindMsg = `Press a key${pointer ? ', mouse button or wheel direction' : ''} for ${def.label}. Esc cancels.`;
    this.refreshKeys();
    inp.capture((code) => {
      this.listen = null;
      this.bindMsg = '';
      if (code) {
        const err = inp.bindError(action, code);
        if (err) this.bindMsg = err;
        else {
          const from = inp.bind(action, i, code);
          if (from) this.bindMsg = `${keyName(code)} was on ${ACTION_BY_ID[from].label}. It is now on ${def.label}.`;
          this.g.bindsChanged();
        }
      }
      this.refreshKeys();
    }, pointer);
  }

  show(id) {
    this.g.input.cancelCapture(); // a half-made binding does not survive a screen change
    this.current = id;
    for (const s of ['title', 'meta', 'versus', 'choice', 'pause', 'end']) $(s).classList.toggle('on', s === id);
    $('hud').classList.toggle('on', id !== 'title' && id !== 'meta' && id !== 'versus');
    $('hud').classList.toggle('dim', !!id); // a menu is open: hide the banner, toasts and card tray behind it
  }

  // ---------------------------------------------------------------- HUD

  set(id, text) {
    if (this.cache[id] === text) return;
    this.cache[id] = text;
    $(id).textContent = text;
  }

  /** Set a bar's width from a 0..1 fraction, touching the DOM only when it changes. */
  width(id, frac) {
    const v = (clamp(frac, 0, 1) * 100).toFixed(1);
    const k = 'w:' + id;
    if (this.cache[k] === v) return;
    this.cache[k] = v;
    $(id).style.width = v + '%';
  }

  /** The same for a bar that fills upward. */
  height(id, frac) {
    const v = (clamp(frac, 0, 1) * 100).toFixed(1);
    const k = 'h:' + id;
    if (this.cache[k] === v) return;
    this.cache[k] = v;
    $(id).style.height = v + '%';
  }

  flag(id, cls, on) {
    const k = 'c:' + id + ':' + cls;
    if (this.cache[k] === on) return;
    this.cache[k] = on;
    $(id).classList.toggle(cls, on);
  }

  /** The pale bar that lingers where the health was, then drains down to meet it. */
  ghost(key, frac, dt) {
    const s = this.ghosts[key] || (this.ghosts[key] = { v: frac, last: frac, hold: 0 });
    if (frac < s.last - 1e-4) s.hold = 0.4;
    s.last = frac;
    if (frac >= s.v) s.v = frac;
    else {
      s.hold -= dt;
      if (s.hold <= 0) s.v = Math.max(frac, s.v - dt * 0.6);
    }
    return s.v;
  }

  hud(dt) {
    const g = this.g;
    const pc = g.pc;
    const st = g.stats;
    this.width('xpfill', g.xp / g.xpNeed);
    if (this.cache.lv !== g.level) {
      const el = $('level');
      el.textContent = 'LV ' + g.level;
      if (this.cache.lv !== undefined && g.level > this.cache.lv) {
        el.classList.remove('up');
        void el.offsetWidth; // restart the pop
        el.classList.add('up');
      }
      this.cache.lv = g.level;
    }
    const left = GAME.STAGE_TIME - g.stageTime;
    this.set('timer', g.practice ? fmtTime(g.runTime) : left >= 0 ? fmtTime(left) : '+' + fmtTime(-left));
    this.flag('timer', 'final', left < 0);
    // a co-op run names its stage like any run: the panel underneath says it is co-op
    const vsName = g.vsMode === 'race' ? `Round ${g.versus.round + 1} · ${g.world.theme.name}` : g.vsMode === 'war' ? `${MODES[g.vsMode].name} · ${g.world.theme.name}` : '';
    const th = threatOf(g);
    const thName = th.id !== 'standard' ? ' · ' + th.name : '';
    this.set('stagename', vsName || (g.practice ? 'Practice course' : `Stage ${g.stage + 1}${g.loop ? ' · Loop ' + (g.loop + 1) : ''} · ${g.world.theme.name}${thName}`));
    this.vsHud();

    // hero ability: the slot fills from the bottom as it recharges
    const ab = g.ability;
    if (ab.def) {
      const total = ab.def.cd * st.abilityCd;
      const cd = Math.max(0, ab.cd);
      const f = (clamp(cd / total, 0, 1) * 100).toFixed(0);
      if (this.cache.abf !== f) {
        this.cache.abf = f;
        $('abcd').style.height = f + '%';
      }
      this.set('abtime', cd > 0 ? (cd < 9.5 ? cd.toFixed(1) : String(Math.round(cd))) : '');
      this.flag('ability', 'ready', cd <= 0);
      this.flag('ability', 'live', ab.t > 0 || g.guardT > 0 || g.overdriveT > 0);
      this.set('abkey', g.input.label('ability'));
    }
    const hp = clamp(g.hp / st.maxHp, 0, 1);
    // the health blade stands left of the hero and fills upward
    this.height('hpfill', hp);
    this.height('hpghost', this.ghost('hp', hp, dt));
    this.height('shieldfill', st.shield > 0 ? g.shield / st.shield : 0);
    this.set('hpnum', String(Math.ceil(g.hp)));
    this.set('hpmax', '/ ' + Math.round(st.maxHp));
    this.set('hpshield', g.shield > 0.5 ? '+' + Math.round(g.shield) : '');
    this.set('regen', st.regen > 0.04 ? '+' + st.regen.toFixed(1) + '/s' : '');
    this.flag('hud', 'low', g.hp > 0 && hp < 0.25);
    this.set('gold', String(Math.floor(g.gold)));
    this.set('kills', String(g.kills));

    // stamina segments under the crosshair; they glow blue while the dash-jump window is open
    const sm = Math.round(pc.mods.staminaMax);
    const box = $('stamina');
    if (box.children.length !== sm) {
      box.innerHTML = '<i><b></b></i>'.repeat(sm);
      for (let i = 0; i < sm; i++) this.cache['st' + i] = -1;
    }
    for (let i = 0; i < sm; i++) {
      const v = Math.round(clamp(pc.stamina - i, 0, 1) * 100);
      if (this.cache['st' + i] === v) continue;
      this.cache['st' + i] = v;
      box.children[i].firstChild.style.width = v + '%';
    }
    this.flag('stamina', 'window', !!pc.dashJumpWindow);
    this.flag('stamina', 'low', pc.stamina < 1);

    const hs = pc.hspeed;
    const sp = hs.toFixed(1);
    if (this.cache.sp !== sp) {
      this.cache.sp = sp;
      $('speednum').firstChild.nodeValue = sp;
    }
    this.width('speedfill', hs / 32);
    this.flag('speed', 'fast', hs >= 14 && hs < 22);
    this.flag('speed', 'blaze', hs >= 22);
    const hop = pc.hops > 1 ? `  <b>HOP x${pc.hops}</b>` : '';
    const ms = pc.state + hop;
    if (this.cache.ms !== ms) {
      this.cache.ms = ms;
      $('movestate').innerHTML = ms;
    }

    const f = g.objects.focus;
    const text = f ? g.objects.promptFor(f) : null;
    if (this.cache.prompt !== text) {
      this.cache.prompt = text;
      const el = $('prompt');
      el.classList.toggle('on', !!text);
      // "F  Open chest": the key gets a keycap. The text content stays exactly what promptFor wrote.
      const key = g.input.label('interact');
      if (text && text.startsWith(key + '  ')) el.innerHTML = `<kbd>${esc(key)}</kbd>${esc(text.slice(key.length))}`;
      else el.textContent = text || '';
    }

    const boss = g.enemies.boss;
    const bossOn = !!boss && boss.alive;
    this.flag('bossbar', 'on', bossOn);
    this.flag('hud', 'boss', bossOn);
    if (bossOn) {
      const bf = clamp(boss.hp / boss.maxHp, 0, 1);
      this.set('bossname', boss.def.name);
      this.width('bossfill', bf);
      this.width('bossghost', this.ghost('boss', bf, dt));
    } else this.ghosts.boss = null;

    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) $('banner').classList.remove('on');
    }
    if (this.tray) {
      const n = g.offersWaiting();
      this.set('tray-more', n > 0 ? `+${n} more` : '');
    }
    if (g.settings.showFps) this.set('fps', `${g.fps} fps · ${g.enemies.count} enemies`);
    else this.set('fps', '');
    this.minimap();
  }

  buildBar() {
    const g = this.g;
    const run = g.run;
    const slot = (cls, ico, lvl, title, style) => `<div class="slot ${cls}"${title ? ` title="${esc(title)}"` : ''}${style ? ` style="${style}"` : ''}>${ico || ''}${lvl ? `<em>${lvl}</em>` : ''}</div>`;
    let w = '';
    for (let i = 0; i < GAME.WEAPON_SLOTS; i++) {
      const x = run.weapons[i];
      w += x ? slot(x.evo ? 'evo' : '', icon(x.def.id, x.def.icon), x.level, x.evo ? `${x.evo.name}: ${x.evo.desc}` : `${x.def.name}. Evolves at level ${EVO_LEVEL} with the ${TOME_BY_ID[EVOLUTIONS[x.def.id].tome].name}.`) : slot('empty', '', 0);
    }
    let t = '';
    for (let i = 0; i < GAME.TOME_SLOTS; i++) {
      const x = run.tomes[i];
      t += x ? slot('tome', icon(x.def.id, x.def.icon), x.level, x.def.name) : slot('empty tome', '', 0);
    }
    $('weapons').innerHTML = w;
    $('tomes').innerHTML = t;
    $('items').innerHTML = run.items.map((it) => slot('item', icon(it.def.id, it.def.icon), it.count > 1 ? 'x' + it.count : '', `${it.def.name}: ${it.def.desc}`, `--rc:${RARITIES[it.def.rarity].color}`)).join('');
    // the portrait: the character's colours and their starting weapon
    const ch = run.character;
    const sw = WEAPON_BY_ID[ch.weapon];
    const p = $('portrait');
    p.style.setProperty('--pc', hex(ch.look.body));
    p.innerHTML = icon(sw.id, sw.icon);
    p.title = `${ch.name}, ${ch.title}`;
    const ab = g.ability.def;
    $('ability').style.display = ab ? '' : 'none';
    if (ab) {
      $('abicon').innerHTML = icon(ab.id);
      $('ability').title = `${ab.name}: ${ab.desc}`;
      $('ability').style.setProperty('--pc', hex(ch.look.accent || ch.look.trim));
    }
  }

  /** The stage picture the minimap draws under its markers (a canvas from SceneBuilder.minimapImage). */
  setMap(img) {
    this.mapImg = img;
  }

  minimap() {
    const g = this.g;
    const c = this.mm;
    const S = MAP_SIZE;
    const R = S / 2;
    const k = R / MAP_RANGE;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(S * dpr);
    if (this.mapCanvas.width !== px) this.mapCanvas.width = this.mapCanvas.height = px;
    const pl = g.pc.pos;
    const yaw = g.cam.yaw;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(R, R, R, 0, TAU);
    c.clip();

    // the ground, turned so the camera's heading points up
    if (this.mapImg) {
      const half = g.world.half;
      c.save();
      c.transform(cs * k, sn * k, -sn * k, cs * k, R, R);
      c.translate(-pl.x, -pl.z);
      c.drawImage(this.mapImg, -half, -half, half * 2, half * 2);
      c.restore();
    }
    const shade = this.mapShade || (this.mapShade = this.mapGradients(c, R));
    c.fillStyle = shade.cone;
    c.beginPath();
    c.moveTo(R, R);
    c.arc(R, R, 64, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
    c.fill();

    // world -> map
    const tx = (x, z) => {
      const dx = x - pl.x;
      const dz = z - pl.z;
      return [R + (dx * cs - dz * sn) * k, R + (dx * sn + dz * cs) * k];
    };
    // enemies: one path for the horde, then elites, then the boss
    const list = g.enemies.list;
    const step = list.length > 220 ? 2 : 1;
    let boss = null;
    c.beginPath();
    for (let i = 0; i < list.length; i += step) {
      const e = list[i];
      if (!e.alive || e.elite || e.boss) continue;
      const [x, y] = tx(e.x, e.z);
      if (x < 0 || y < 0 || x > S || y > S) continue;
      c.rect(x - 1.2, y - 1.2, 2.4, 2.4);
    }
    c.fillStyle = '#ff5a4c';
    c.fill();
    c.beginPath();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      if (e.boss) boss = e;
      else if (e.elite) {
        const [x, y] = tx(e.x, e.z);
        c.moveTo(x + 3, y);
        c.arc(x, y, 3, 0, TAU);
      }
    }
    c.fillStyle = '#ffb13a';
    c.strokeStyle = 'rgba(0,0,0,.6)';
    c.lineWidth = 1.2;
    c.stroke();
    c.fill();

    // chests, shrines and the gate
    c.lineJoin = 'round';
    for (const o of g.objects.list) {
      if (o.used && o.type !== 'gate') continue;
      let [x, y] = tx(o.x, o.z);
      const dx = x - R;
      const dy = y - R;
      const d = Math.hypot(dx, dy);
      const isGate = o.type === 'gate';
      if (d > R - 9) {
        if (!isGate) continue; // the gate is always pinned to the rim so it can be found
        x = R + (dx / d) * (R - 11);
        y = R + (dy / d) * (R - 11);
      }
      c.beginPath();
      if (isGate) {
        c.moveTo(x, y - 7.5);
        c.lineTo(x + 6.5, y + 5);
        c.lineTo(x - 6.5, y + 5);
        c.closePath();
      } else if (o.type === 'chest') c.rect(x - 3.2, y - 3.2, 6.4, 6.4);
      else if (o.type === 'pot') continue;
      else c.arc(x, y, 3.6, 0, TAU);
      c.strokeStyle = 'rgba(0,0,0,.7)';
      c.lineWidth = 2.4;
      c.stroke();
      c.fillStyle = (isGate && o.portal ? '#f0c8ff' : MARKERS[o.type]) || '#fff';
      c.fill();
    }
    // the other player: a rival on their own copy of this map, or a co-op partner on this one (red while down)
    const gh = g.versus.ghost;
    if (g.vsMode && gh.show) {
      let [x, y] = tx(gh.x, gh.z);
      const dx = x - R;
      const dy = y - R;
      const d = Math.hypot(dx, dy);
      if (d > R - 9) {
        x = R + (dx / d) * (R - 11);
        y = R + (dy / d) * (R - 11);
      }
      c.beginPath();
      c.moveTo(x, y - 6);
      c.lineTo(x + 5, y);
      c.lineTo(x, y + 6);
      c.lineTo(x - 5, y);
      c.closePath();
      c.strokeStyle = 'rgba(0,0,0,.7)';
      c.lineWidth = 2.4;
      c.stroke();
      c.fillStyle = g.coop && g.versus.rival.down ? '#ff5a5a' : '#35e0c8';
      c.fill();
    }
    if (boss) {
      let [x, y] = tx(boss.x, boss.z);
      const dx = x - R;
      const dy = y - R;
      const d = Math.hypot(dx, dy);
      if (d > R - 10) {
        x = R + (dx / d) * (R - 12);
        y = R + (dy / d) * (R - 12);
      }
      c.beginPath();
      c.arc(x, y, 6, 0, TAU);
      c.fillStyle = '#ff3d4a';
      c.strokeStyle = '#fff';
      c.lineWidth = 1.8;
      c.fill();
      c.stroke();
    }

    c.fillStyle = shade.rim;
    c.fillRect(0, 0, S, S);
    // north
    c.font = '700 10px Bahnschrift, "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,255,255,.9)';
    c.fillText('N', R + sn * (R - 10), R - cs * (R - 10) + 0.5);
    c.restore();

    // the player
    c.beginPath();
    c.moveTo(R, R - 8.5);
    c.lineTo(R + 5.6, R + 6);
    c.lineTo(R, R + 2.8);
    c.lineTo(R - 5.6, R + 6);
    c.closePath();
    c.strokeStyle = 'rgba(0,0,0,.75)';
    c.lineWidth = 2.4;
    c.lineJoin = 'round';
    c.stroke();
    c.fillStyle = '#c8ff3e';
    c.fill();
  }

  mapGradients(c, R) {
    const cone = c.createRadialGradient(R, R, 3, R, R, 64);
    cone.addColorStop(0, 'rgba(255,255,255,.26)');
    cone.addColorStop(1, 'rgba(255,255,255,0)');
    const rim = c.createRadialGradient(R, R, R * 0.62, R, R, R);
    rim.addColorStop(0, 'rgba(6,9,14,0)');
    rim.addColorStop(1, 'rgba(6,9,14,.62)');
    return { cone, rim };
  }

  banner(title, sub, color = '#fff') {
    const b = $('banner');
    b.firstElementChild.textContent = title;
    b.firstElementChild.style.color = color;
    b.lastElementChild.textContent = sub || '';
    b.classList.add('on');
    this.bannerT = 3.2;
  }

  /** `ico` is markup from icon(); everything else is treated as plain text. */
  toast(text, color = '#c8ff3e', sub = '', ico = '') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--tc', color);
    el.innerHTML = `${ico}<div>${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    this.toastBox.appendChild(el);
    while (this.toastBox.children.length > 5) this.toastBox.firstChild.remove();
    setTimeout(() => el.remove(), 4200);
  }

  setResumeHint(on) {
    $('clickresume').classList.toggle('on', on);
  }

  // ---------------------------------------------------------------- card tray

  /**
   * Show a set of cards in the tray at the left of the HUD. Play goes on: the pick keys take a
   * card whenever the player gets to it, and a click works too where the mouse is free.
   * cfg: { title, sub, cards: [{icon, title, kind, rarity, rarityLabel, lines[]}], onPick(i),
   *        foot: [{label, action, onClick}] } and, for level-ups, level: true, canBanish(i), onBanish(i).
   * At most three cards (the pick1..pick3 actions); foot `action` is one of the live menu actions
   * of input.js. The queue behind the set on show is the game's (Game.offer).
   */
  openTray(cfg) {
    const inp = this.g.input;
    this.tray = cfg;
    this.trayAt = performance.now();
    this.banishing = false;
    const el = $('tray');
    el.classList.remove('banishing');
    $('tray-title').textContent = cfg.title;
    $('tray-sub').textContent = cfg.sub || '';
    const box = $('tray-cards');
    box.innerHTML = '';
    cfg.cards.forEach((cd, i) => {
      const b = document.createElement('button');
      b.className = 'tcard';
      const r = cd.rarity || RARITIES[0];
      b.style.setProperty('--rc', r.color);
      b.innerHTML = `<kbd>${esc(inp.label('pick' + (i + 1)))}</kbd><div class="ic">${cd.icon || ''}</div><div class="tx"><div class="rar">${esc(cd.rarityLabel || r.name)}${cd.kind ? `<span> · ${esc(cd.kind)}</span>` : ''}</div><h3>${esc(cd.title)}</h3><ul>${cd.lines.map((l) => `<li>${l}</li>`).join('')}</ul></div>`;
      b.onclick = () => this.trayPick(i);
      box.appendChild(b);
    });
    const foot = $('tray-foot');
    foot.innerHTML = '';
    for (const f of cfg.foot || []) {
      const b = document.createElement('button');
      b.innerHTML = `<kbd>${esc(inp.label(f.action))}</kbd>${esc(f.label)}`;
      b.onclick = f.onClick;
      foot.appendChild(b);
    }
    this.cache['tray-more'] = undefined;
    $('tray-more').textContent = '';
    el.classList.add('on');
  }

  closeTray() {
    this.tray = null;
    this.banishing = false;
    $('tray').classList.remove('on', 'banishing');
  }

  trayPick(i) {
    const cfg = this.tray;
    if (!cfg || !cfg.cards[i]) return;
    if (this.banishing) {
      if (!cfg.canBanish(i)) {
        this.g.audio.play('denied', 0.5);
        return;
      }
      this.g.audio.play('ui', 0.8, 0.7);
      cfg.onBanish(i);
      return;
    }
    this.g.audio.play('ui', 0.8);
    cfg.onPick(i);
  }

  /**
   * Switch the level-up cards between "take one" and "banish one". Only cards the set says can
   * be banished (new weapons and tomes) stay lit.
   */
  toggleBanish() {
    const cfg = this.tray;
    if (!cfg || !cfg.onBanish) return;
    const on = !this.banishing;
    if (on && !cfg.cards.some((_, i) => cfg.canBanish(i))) {
      this.g.audio.play('denied', 0.5);
      $('tray-sub').textContent = this.g.run.banishes > 0 ? 'Only new weapons and new tomes can be banished.' : 'No banishes left this run.';
      return;
    }
    this.banishing = on;
    $('tray').classList.toggle('banishing', on);
    $('tray-sub').textContent = on ? `Banish which? ${this.g.input.label('banish')} again cancels.` : cfg.sub || '';
    [...$('tray-cards').children].forEach((el, i) => el.classList.toggle('cant', on && !cfg.canBanish(i)));
  }

  /** A menu action (see ACTIONS in input.js) was pressed during play: the live ones work the tray. */
  trayKey(action) {
    const cfg = this.tray;
    if (!action || !cfg) return;
    if (action.startsWith('pick')) {
      if (performance.now() - this.trayAt >= TRAY_GUARD) this.trayPick(+action.slice(4) - 1);
      return;
    }
    for (const f of cfg.foot || []) {
      if (f.action === action) {
        f.onClick();
        return;
      }
    }
  }

  // ---------------------------------------------------------------- card screen

  /**
   * A set of cards on a screen of its own, with play stopped: the peddler's shop.
   * cfg: { title, sub, cards: [{icon, title, kind, rarity, lines[], disabled}], onPick(i), foot: [{label, onClick, action}] }
   * At most three cards (the pick1..pick3 actions); foot `action` is a menu action id from input.js.
   * A card's `icon` is markup from icon().
   */
  openChoice(cfg) {
    const inp = this.g.input;
    this.choice = cfg;
    $('choice-title').textContent = cfg.title;
    $('choice-sub').textContent = cfg.sub || '';
    const box = $('cards');
    box.innerHTML = '';
    cfg.cards.forEach((cd, i) => {
      const b = document.createElement('button');
      b.className = 'card' + (cd.disabled ? ' cant' : '');
      const r = cd.rarity || RARITIES[0];
      b.style.setProperty('--rc', r.color);
      b.innerHTML = `<div class="ic">${cd.icon || ''}</div><div class="rar">${esc(cd.rarityLabel || r.name)}</div><h3>${esc(cd.title)}</h3><div class="kind">${esc(cd.kind || '')}</div><ul>${cd.lines.map((l) => `<li>${l}</li>`).join('')}</ul><span class="hot">${esc(inp.label('pick' + (i + 1)))}</span>`;
      b.onclick = () => this.pick(i);
      box.appendChild(b);
    });
    const foot = $('choice-foot');
    foot.innerHTML = '';
    for (const f of cfg.foot || []) {
      const b = document.createElement('button');
      b.className = 'btn ghost small';
      b.textContent = `${f.label}  [${inp.label(f.action)}]`;
      b.onclick = f.onClick;
      foot.appendChild(b);
    }
    this.show('choice');
  }

  pick(i) {
    const cfg = this.choice;
    if (!cfg || !cfg.cards[i] || cfg.cards[i].disabled) return;
    this.g.audio.play('ui', 0.8);
    cfg.onPick(i);
  }

  /** A menu action (see ACTIONS in input.js) was pressed while the card screen is up. */
  key(action) {
    if (!action || !this.choice || !$('choice').classList.contains('on')) return;
    if (action.startsWith('pick')) {
      this.pick(+action.slice(4) - 1);
      return;
    }
    for (const f of this.choice.foot || []) {
      if (f.action === action) {
        f.onClick();
        return;
      }
    }
  }

  // ---------------------------------------------------------------- pause / end

  statRows() {
    const g = this.g;
    const s = g.stats;
    const p = (v) => Math.round(v * 100) + '%';
    const rows = [
      ['Max HP', Math.round(s.maxHp)],
      ['HP regen', s.regen.toFixed(1) + '/s'],
      ['Shield', Math.round(s.shield)],
      ['Armour', p(s.armor / (0.75 + s.armor))],
      ['Evasion', p(s.evasion / (1 + s.evasion))],
      ['Thorns', Math.round(s.thorns * (1 + g.level * 0.08))],
      ['Damage', p(s.damage)],
      ['Attack speed', p(s.attackSpeed)],
      ['Crit chance', p(s.crit)],
      ['Crit damage', p(s.critDmg)],
      ['+Projectiles', s.count],
      ['Size', p(s.size)],
      ['Move speed', p(s.moveSpeed)],
      ['Stamina bars', Math.round(s.staminaMax)],
      ['Stamina regen', p(s.staminaRegen)],
      ['Air jumps', s.airJumps],
      ['Air dashes', s.airDashes],
      ['Luck', p(s.luck)],
      ['XP gain', p(s.xp)],
      ['Pickup range', p(s.pickup)],
      ['Ability recharge', p(1 / s.abilityCd)],
      ['Rerolls / banishes', `${g.run.rerolls} / ${g.run.banishes}`],
    ];
    if (!g.practice) {
      // what the horde is multiplied by right now: the stage clock, the threat level, curses and idols together
      const sc = g.director.scale();
      rows.push(['Threat', threatOf(g).name], ['Enemy health', '×' + sc.hp.toFixed(2)], ['Enemy damage', '×' + sc.dmg.toFixed(2)]);
    }
    return rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  }

  dmgRows() {
    const g = this.g;
    const ws = g.run.weapons.slice();
    if (g.ability.def && g.ability.stat.dealt > 0) ws.push(g.ability.stat); // the hero ability counts as a damage source
    ws.sort((a, b) => b.dealt - a.dealt);
    const total = ws.reduce((n, w) => n + w.dealt, 0) || 1;
    return ws
      .map((w) => `<tr><td>${icon(w.def.id, w.def.icon)}${esc(w.ability ? w.def.name : weaponName(w))} <span style="color:var(--dim)">${w.ability ? 'ability' : 'lv ' + w.level}</span></td><td>${Math.round(w.dealt).toLocaleString()} dmg · ${Math.round((w.dealt / total) * 100)}%</td></tr>`)
      .join('');
  }

  /** Where each weapon stands on the way to its evolved form. */
  evoRows() {
    const run = this.g.run;
    const have = new Set(run.tomes.map((t) => t.def.id));
    if (!run.weapons.length) return '';
    return run.weapons
      .map((w) => {
        const evo = EVOLUTIONS[w.def.id];
        const tome = TOME_BY_ID[evo.tome];
        const head = `<div class="evo${w.evo ? ' done' : ''}">${icon(w.def.id, w.def.icon)}<div><b>${esc(w.def.name)} → ${esc(evo.name)}</b>`;
        if (w.evo) return `${head}<small>Evolved. ${esc(evo.desc)}</small></div></div>`;
        const lv = w.level >= EVO_LEVEL;
        const tm = have.has(evo.tome);
        return `${head}<small><span class="${lv ? 'ok' : ''}">Level ${Math.min(w.level, EVO_LEVEL)} / ${EVO_LEVEL}</span> · <span class="${tm ? 'ok' : ''}">${esc(tome.name)}${tm ? ' held' : ' needed'}</span><br>${esc(evo.desc)}</small></div></div>`;
      })
      .join('');
  }

  openPause() {
    $('pause-stats').innerHTML = this.statRows();
    $('pause-dmg').innerHTML = this.dmgRows();
    $('pause-evos').innerHTML = this.evoRows();
    $('restartbtn').textContent = this.g.practice ? 'Restart course' : 'Restart run';
    const vs = !!this.g.vsMode;
    const coop = this.g.coop;
    $('pause-title').textContent = coop ? 'RUN MENU' : vs ? 'MATCH MENU' : 'PAUSED';
    $('pause-note').hidden = !vs;
    $('pause-note').textContent = `The ${coop ? 'run is still going' : 'match is still running'} behind this menu. Your hero stands still until you go back.`;
    $('restartbtn').style.display = vs ? 'none' : '';
    $('quitbtn').textContent = coop ? 'Leave to lobby' : vs ? 'Forfeit match' : 'Quit to title';
    this.syncThreat();
    this.show('pause');
  }

  /** `reward` is what finishRecords returned: { gain, total, unlocked: [heroes] }. `opts`: { title, rows: more [label, value] pairs }. */
  openEnd(win, sub, foot, reward = null, opts = {}) {
    const g = this.g;
    const rw = $('end-reward');
    rw.innerHTML = '';
    if (reward && reward.dev) {
      rw.innerHTML = '<div class="note" style="margin:0">Dev tools were used in this run, so it is not recorded and pays no shards.</div>';
    } else if (reward) {
      rw.innerHTML =
        `<div class="shardbig">${icon('shard')}<b>+${reward.gain}</b> shards${reward.total > reward.gain ? ` <small>(${reward.total} this run)</small>` : ''} <small>· ${g.save.meta.shards} to spend in the Workshop</small></div>` +
        reward.unlocked.map((ch) => `<div class="unlock">${icon('play')}<b>${esc(ch.name)}, ${esc(ch.title)}</b> unlocked: ${esc(ch.unlock.feat.toLowerCase())}.</div>`).join('');
    }
    const t = $('end-title');
    t.textContent = opts.title || (win ? 'RUN COMPLETE' : 'YOU DIED');
    t.className = win ? 'win' : 'lose';
    $('end-sub').textContent = sub;
    const rows = [
      ['Character', g.run.character.name],
      ['Stage reached', g.stage + 1 + (g.loop ? ` (loop ${g.loop + 1})` : '')],
      ['Threat', `${threatOf(g).name} · shards ×${Math.round(g.threatPay() * 100) / 100}`],
      ['Time', fmtTime(g.runTime)],
      ['Level', g.level],
      ['Kills', g.kills],
      ['Bosses', g.run.bosses],
      ['Top speed', g.run.topSpeed.toFixed(1) + ' m/s'],
      ['Longest hop chain', g.run.bestHops],
      ...(opts.rows || []),
    ];
    $('end-stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('');
    $('end-dmg').innerHTML = this.dmgRows();
    const box = $('end-foot');
    box.innerHTML = '';
    for (const f of foot) {
      const b = document.createElement('button');
      b.className = 'btn' + (f.ghost ? ' ghost' : '');
      b.textContent = f.label;
      b.onclick = f.onClick;
      box.appendChild(b);
    }
    this.show('end');
  }

  // ---------------------------------------------------------------- versus: in the match

  /** The two-player panel at the top left: both players' progress, in a Horde War the attack meter, in co-op the partner. */
  vsHud() {
    const g = this.g;
    const vs = g.versus;
    const mode = g.vsMode;
    this.flag('vs', 'on', !!mode);
    this.flag('vs', 'war', mode === 'war');
    this.flag('vs', 'coop', mode === 'coop');
    this.set('vs-count', mode && vs.frozen ? String(Math.max(1, Math.ceil(vs.t))) : '');
    if (!mode) return;
    const r = vs.rival;
    this.set('vs-foename', mode === 'coop' ? 'ALLY' : 'RIVAL');
    this.flag('vs-mybar', 'down', g.downed);
    this.flag('vs-foebar', 'down', mode === 'coop' && r.down);
    this.set('vs-note', mode === 'coop' ? vs.coop.note() : '');
    const [a, b] = vs.score;
    this.set('vs-head', MODES[mode].name.toUpperCase() + (mode === 'race' ? ` · FIRST TO ${MODES.race.need}` : ''));
    if (mode === 'race') {
      // the bar is the boss's health: full until it is summoned, empty when the round is won
      const boss = g.enemies.boss;
      const mine = boss && boss.alive ? boss.hp / boss.maxHp : -1;
      const gate = g.objects.gate;
      const dist = gate ? Math.round(Math.hypot(gate.x - g.pc.pos.x, gate.z - g.pc.pos.z)) : -1;
      const line = (lv, frac, d) => `LV ${lv} · ` + (frac >= 0 ? `boss ${Math.round(frac * 100)}%` : d >= 0 ? `gate ${d} m` : 'no gate');
      this.set('vs-mypips', '●'.repeat(a) + '○'.repeat(Math.max(0, MODES.race.need - a)));
      this.set('vs-foepips', '●'.repeat(b) + '○'.repeat(Math.max(0, MODES.race.need - b)));
      this.width('vs-mybar', mine >= 0 ? mine : 1);
      this.width('vs-foebar', r.boss >= 0 ? r.boss : 1);
      this.flag('vs-mybar', 'idle', mine < 0);
      this.flag('vs-foebar', 'idle', r.boss < 0);
      this.set('vs-mytxt', line(g.level, mine, dist));
      this.set('vs-foetxt', r.seen ? line(r.lv, r.boss, r.gate) : 'waiting…');
    } else if (mode === 'coop') {
      // the bars are each hero's health; a downed partner's bar is the revive filling up
      const far = Math.round(Math.hypot(vs.ghost.x - g.pc.pos.x, vs.ghost.z - g.pc.pos.z));
      this.set('vs-mypips', '');
      this.set('vs-foepips', '');
      this.width('vs-mybar', g.downed ? vs.coop.revive : clamp(g.hp / g.stats.maxHp, 0, 1));
      this.width('vs-foebar', r.down ? r.rev : r.hp);
      this.flag('vs-mybar', 'idle', false);
      this.flag('vs-foebar', 'idle', false);
      this.set('vs-mytxt', g.downed ? 'DOWN' : `LV ${g.level} · ${g.kills} kills`);
      this.set('vs-foetxt', !r.seen ? 'waiting…' : r.down ? `DOWN · ${far} m away` : `LV ${r.lv} · ${r.kills} kills · ${far} m`);
    } else {
      // the bar is health, the pips are banked charges
      this.set('vs-mypips', '');
      this.set('vs-foepips', '◆'.repeat(r.charges) + '◇'.repeat(WAR.CHARGES - r.charges));
      this.width('vs-mybar', g.hp / g.stats.maxHp);
      this.width('vs-foebar', r.hp);
      this.flag('vs-mybar', 'idle', false);
      this.flag('vs-foebar', 'idle', false);
      this.set('vs-mytxt', `LV ${g.level} · ${g.kills} kills`);
      this.set('vs-foetxt', r.seen ? `LV ${r.lv} · ${r.kills} kills` : 'waiting…');
      const part = vs.meterFrac();
      for (let i = 0; i < WAR.CHARGES; i++) this.width('vs-c' + i, i < vs.charges ? 1 : i === vs.charges ? part : 0);
      const mul = styleMul(g.pc.hspeed, !g.pc.onGround);
      this.set('vs-mul', '×' + (mul % 1 ? mul.toFixed(mul * 10 % 1 ? 2 : 1) : mul));
      this.flag('vs-mul', 'hot', mul > 1);
      this.flag('vs-war', 'ready', vs.charges > 0);
      const key = g.input.label('send');
      this.set('vs-next', vs.charges > 0 ? `${key}  send ${ATTACKS[vs.charges].name}` : `Kill to charge. ${ATTACKS[1].name} at 1, ${ATTACKS[2].name} at 2, ${ATTACKS[3].name} at 3.`);
    }
  }

  /** The result of a match, on the end screen. `info` is Versus.summary(): { sub, rows, linked }. */
  openVsEnd(won, info) {
    const g = this.g;
    $('end-reward').innerHTML = '<div class="note" style="margin:0">Versus matches are not recorded and pay no shards.</div>';
    const t = $('end-title');
    t.textContent = won ? 'VICTORY' : 'DEFEAT';
    t.className = won ? 'win' : 'lose';
    $('end-sub').textContent = info.sub;
    $('end-stats').innerHTML = info.rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    $('end-dmg').innerHTML = this.dmgRows();
    const box = $('end-foot');
    box.innerHTML = '';
    const foot = [{ label: 'Title', ghost: info.linked, onClick: () => g.toTitle() }];
    if (info.linked) foot.unshift({ label: 'Back to lobby', onClick: () => g.vsLobby() });
    for (const f of foot) {
      const b = document.createElement('button');
      b.className = 'btn' + (f.ghost ? ' ghost' : '');
      b.textContent = f.label;
      b.onclick = f.onClick;
      box.appendChild(b);
    }
    this.show('end');
  }

  // ---------------------------------------------------------------- versus: linking up and the lobby

  /** The multiplayer screen: the lobby if another player is linked, the ways to link up otherwise. */
  openVersus() {
    this.renderVersus();
    this.show('versus');
  }

  /** Something in the lobby changed (versus.js calls this). */
  vsChanged() {
    if (this.current === 'versus') this.renderVersus();
  }

  renderVersus() {
    const box = $('vs-body');
    if (this.g.versus.phase === 'lobby') this.renderLobby(box);
    else this.renderConnect(box);
  }

  /** Drop a link that was still being made. */
  vsCancel() {
    const c = this.vsConn;
    this.vsConn = null;
    if (c && c.link) {
      c.link.onOpen = c.link.onClose = null;
      c.link.close();
    }
  }

  /** Start making a link. `make` returns it; when it opens it goes to the match. */
  vsConnect(role, make) {
    this.vsCancel();
    const g = this.g;
    const c = (this.vsConn = { role, link: null, code: '', busy: false, error: '' });
    try {
      c.link = make();
    } catch (e) {
      c.error = 'This browser cannot make that kind of link.';
      return c;
    }
    c.link.onOpen = () => {
      if (this.vsConn !== c) return;
      this.vsConn = null;
      this.vsCode = '';
      g.versus.open(c.link, role === 'local' ? c.link.host : role === 'host');
      g.audio.play('shrine', 0.6);
    };
    c.link.onClose = () => {
      if (this.vsConn !== c) return;
      c.error = c.link.why || 'The link could not be made. Try again.';
      c.link = null;
      c.busy = false;
      this.vsChanged();
    };
    return c;
  }

  renderConnect(box) {
    const g = this.g;
    const vs = g.versus;
    const c = this.vsConn || { role: '' };
    const err = (role) => (c.role === role && c.error ? `<div class="note bad">${esc(c.error)}</div>` : '');
    const typing = document.activeElement && document.activeElement.id === 'vs-code';

    let host;
    if (!rtcSupported()) host = '<div class="note">This browser cannot make direct connections.</div>';
    else if (c.role !== 'host' || !c.link) host = `<p>Open a match and get a ${CODE_LENGTH} letter code to give to the other player.</p><div class="row"><button class="btn small" id="vs-host">Host a match</button></div>${err('host')}`;
    else if (c.busy) host = '<p>Opening a match…</p><div class="row"><button class="btn ghost small" data-cancel>Cancel</button></div>';
    else
      host =
        `<p>Give this code to the other player. The lobby opens when they join.</p><div class="vcode" id="vs-mycode">${esc(c.code)}</div>` +
        `<div class="row"><button class="btn small" id="vs-copy">Copy code</button><button class="btn ghost small" data-cancel>Cancel</button></div>`;

    let join;
    if (!rtcSupported()) join = '<div class="note">This browser cannot make direct connections.</div>';
    else if (c.role === 'join' && c.link)
      join = `<p>Looking for match <b>${esc(c.code)}</b>…</p><div class="row"><button class="btn ghost small" data-cancel>Cancel</button></div>`;
    else
      join =
        `<p>Type the code the host gave you.</p><input class="vcode" id="vs-code" type="text" maxlength="${CODE_LENGTH}" spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="${'·'.repeat(CODE_LENGTH)}" value="${esc(this.vsCode)}">` +
        `<div class="row"><button class="btn small" id="vs-join">Join</button></div>${err('join')}`;

    let local;
    if (!localSupported()) local = '<div class="note">This browser cannot link two windows.</div>';
    else if (c.role === 'local' && c.link) local = '<p>Looking for the other window… press <b>Link windows</b> there too.</p><div class="row"><button class="btn ghost small" data-cancel>Stop</button></div>';
    else local = `<p>To try a match without a second computer: open MegaLock in a second window, come to this screen in both, and press the button in both.</p><div class="row"><button class="btn small" id="vs-local">Link windows</button></div>${err('local')}`;

    box.innerHTML =
      `<p class="tag" style="max-width:none;margin-top:0">Two players on two computers: side by side in one stage in Co-op, or each in their own copy of it in the two 1v1 modes. One player hosts and gets a ${CODE_LENGTH} letter code; the other types it in. It works the same whether the game was opened from a folder on each computer or from a website. The host picks the mode in the lobby.</p>` +
      (vs.note ? `<div class="note bad" style="margin:0 0 12px">${esc(vs.note)}</div>` : '') +
      `<div class="vmodes">${Object.values(MODES).map((m) => `<div class="vmode"><h3>${esc(m.name)}</h3><p>${esc(m.desc)}</p></div>`).join('')}</div>` +
      `<div class="vlinks"><div class="panel"><h4>Host a match</h4>${host}</div><div class="panel"><h4>Join a match</h4>${join}</div><div class="panel"><h4>Two windows on this PC</h4>${local}</div></div>` +
      `<div class="row"><button class="btn ghost" id="vs-back">Back</button></div>`;

    const on = (id, fn) => {
      const el = $(id);
      if (el) el.onclick = fn;
    };
    const fail = (conn, e) => {
      if (this.vsConn !== conn) return;
      conn.error = (e && e.message) || 'That did not work.';
      conn.busy = false;
      conn.link = null;
      this.vsChanged();
    };
    on('vs-host', () => {
      const conn = this.vsConnect('host', () => new RtcLink());
      if (conn.link) {
        conn.busy = true;
        conn.link.host().then((code) => {
          if (this.vsConn !== conn) return;
          conn.code = code;
          conn.busy = false;
          this.vsChanged();
        }, (e) => fail(conn, e));
      }
      this.vsChanged();
    });
    const join_ = () => {
      let code;
      try {
        code = readCode(this.vsCode);
      } catch (e) {
        this.vsCancel();
        this.vsConn = { role: 'join', link: null, code: '', busy: false, error: e.message };
        this.vsChanged();
        return;
      }
      const conn = this.vsConnect('join', () => new RtcLink());
      if (conn.link) {
        conn.code = code;
        conn.link.join(code).catch((e) => fail(conn, e));
      }
      this.vsChanged();
    };
    on('vs-join', join_);
    const field = $('vs-code');
    if (field) {
      field.oninput = () => {
        const at = field.selectionStart;
        field.value = this.vsCode = field.value.toUpperCase().replace(/[^A-Z]/g, '');
        field.setSelectionRange(at, at);
      };
      field.onkeydown = (e) => {
        if (e.key === 'Enter') join_();
      };
      if (typing) field.focus(); // the screen was redrawn under the player's hands
    }
    on('vs-local', () => {
      this.vsConnect('local', () => new LocalLink());
      this.vsChanged();
    });
    on('vs-back', () => {
      this.vsCancel();
      g.versus.leave();
      g.versus.note = '';
      this.buildTitle();
      this.show('title');
    });
    for (const b of box.querySelectorAll('[data-cancel]')) {
      b.onclick = () => {
        this.vsCancel();
        this.vsChanged();
      };
    }
    on('vs-copy', () => {
      const b = $('vs-copy');
      const done = () => {
        b.textContent = 'Copied';
        setTimeout(() => (b.textContent = 'Copy code'), 1500);
      };
      const select = () => {
        // no clipboard here: leave the code selected, so Ctrl+C takes it
        const r = document.createRange();
        r.selectNodeContents($('vs-mycode'));
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        try {
          if (document.execCommand('copy')) done();
        } catch (e) {
          /* still selected */
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c.code).then(done, select);
      else select();
    });
  }

  renderLobby(box) {
    const g = this.g;
    const vs = g.versus;
    const me = CHARACTERS.find((c) => c.id === vs.me.hero) || CHARACTERS[0];
    const foe = CHARACTERS.find((c) => c.id === vs.them.hero) || CHARACTERS[0];
    const about = (ch) => {
      const w = WEAPON_BY_ID[ch.weapon];
      const ab = ABILITIES[ch.ability];
      return `<div class="vhero" style="--cc:${hex(ch.look.body)}"><div class="badge">${icon(w.id, w.icon)}</div><div><div class="role">${esc(ch.title)}</div><h3>${esc(ch.name)}</h3><p>${esc(w.name)}${ab ? ' · ' + esc(ab.name) : ''}</p></div></div><div class="note">${esc(ch.blurb)}${ab ? ' ' + esc(ab.name) + ': ' + esc(ab.desc) : ''}</div>`;
    };
    const who = vs.other; // 'rival', or 'partner' in co-op
    const status = !vs.them.here ? `Waiting for your ${who}’s game…` : vs.me.ready && vs.them.ready ? 'Starting…' : vs.me.ready ? `Waiting for your ${who} to ready up.` : vs.them.ready ? `Your ${who} is ready.` : 'Pick a hero, then ready up.';
    const rules = vs.mode === 'coop' ? 'Every hero is open. Your Workshop upgrades count, and the run is recorded and pays shards like a run of your own.' : 'Every hero is open in a match, Workshop upgrades are off for both players, and a match is not recorded and pays no shards.';
    box.innerHTML =
      `<div class="vmodes">${Object.values(MODES).map((m) => `<button class="vmode${vs.mode === m.id ? ' sel' : ''}" data-mode="${m.id}"${vs.host ? '' : ' disabled'}><h3>${esc(m.name)}</h3><p>${esc(m.desc)}</p></button>`).join('')}</div>` +
      `<div class="note" style="margin-top:6px">${vs.host ? 'You are the host: you pick the mode.' : 'The host picks the mode.'} ${rules}</div>` +
      (vs.mode === 'coop' ? `<div class="panel" style="margin-top:14px"><h4>Threat</h4>${threatHtml(threatIndex(vs.threat), !vs.host, 'data-vthreat', vs.host ? 'You pick it, and can change it during the run from the run menu.' : 'The host picks it, and can change it during the run.')}</div>` : '') +
      `<div class="cols"><div class="panel"><h4>Your hero</h4><div class="chars">` +
      CHARACTERS.map((ch) => {
        const w = WEAPON_BY_ID[ch.weapon];
        return `<button class="char${ch.id === me.id ? ' sel' : ''}" data-hero="${ch.id}" style="--cc:${hex(ch.look.body)}"${vs.me.ready ? ' disabled' : ''}><div class="badge">${icon(w.id, w.icon)}</div><div><div class="role">${esc(ch.title)}</div><h3>${esc(ch.name)}</h3></div></button>`;
      }).join('') +
      `</div><div class="note">${esc(me.blurb)}</div></div>` +
      `<div class="panel"><h4>Your ${who} <span class="vchip${vs.them.ready ? ' ok' : ''}">${vs.them.ready ? 'Ready' : vs.them.here ? 'Choosing' : 'Linking'}</span></h4>${about(foe)}</div></div>` +
      `<div class="row"><button class="btn big${vs.me.ready ? ' ghost' : ''}" id="vs-ready">${vs.me.ready ? 'Not ready' : 'Ready'}</button><button class="btn ghost" id="vs-leave">Leave</button><span class="vstatus">${esc(status)}</span></div>`;
    for (const b of box.querySelectorAll('[data-mode]')) b.onclick = () => vs.setMode(b.dataset.mode);
    for (const b of box.querySelectorAll('[data-vthreat]')) b.onclick = () => vs.setThreat(+b.dataset.vthreat);
    for (const b of box.querySelectorAll('[data-hero]')) {
      b.onclick = () => {
        vs.setHero(b.dataset.hero);
        g.previewCharacter(vs.me.hero);
      };
    }
    $('vs-ready').onclick = () => {
      g.audio.unlock();
      vs.setReady(!vs.me.ready);
    };
    $('vs-leave').onclick = () => {
      vs.leave();
      vs.note = '';
    };
  }
}
