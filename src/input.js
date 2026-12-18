// Keyboard + mouse. Movement keys are sampled every physics tick; presses that must not be
// missed (jump, dash, crouch) are latched as edges and consumed by the first tick that reads them.
//
// Every binding can be changed in the menus. A binding is a KeyboardEvent.code or one of the
// pseudo codes Mouse0..Mouse4, WheelUp, WheelDown. The live table is `Input.binds`,
// { action: [codes] }, which is the same object the save file stores. Esc is the one fixed key:
// the browser releases the mouse on it whatever the page says, so it always pauses.

/**
 * `keys` are the defaults. Within a group a code drives one action. Menu actions marked `live` also
 * work during play, on the card tray, so a code is never shared between one of those and a game action.
 */
export const ACTIONS = [
  { id: 'forward', label: 'Move forward', group: 'game', hold: true, keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Move back', group: 'game', hold: true, keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Move left', group: 'game', hold: true, keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Move right', group: 'game', hold: true, keys: ['KeyD', 'ArrowRight'] },
  // classic Source habit: scroll wheel jumps, which makes bunny hop timing easy
  { id: 'jump', label: 'Jump', group: 'game', keys: ['Space', 'Backspace', 'WheelUp', 'WheelDown'] },
  { id: 'crouch', label: 'Slide / crouch', group: 'game', keys: ['KeyC', 'ControlLeft'] },
  { id: 'dash', label: 'Dash', group: 'game', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'interact', label: 'Interact', group: 'game', keys: ['KeyF', 'KeyE'] },
  { id: 'ability', label: 'Hero ability', group: 'game', keys: ['KeyQ', 'Mouse2'] },
  { id: 'pause', label: 'Pause', group: 'game', keys: ['KeyP', 'Tab'] },
  // versus, Horde War: spend the banked charges on an attack
  { id: 'send', label: 'Send attack (versus)', group: 'game', keys: ['KeyG'] },
  { id: 'pick1', label: 'Pick card 1', group: 'menu', live: true, keys: ['Digit1'] },
  { id: 'pick2', label: 'Pick card 2', group: 'menu', live: true, keys: ['Digit2'] },
  { id: 'pick3', label: 'Pick card 3', group: 'menu', live: true, keys: ['Digit3'] },
  { id: 'reroll', label: 'Reroll', group: 'menu', live: true, keys: ['KeyR'] },
  { id: 'skip', label: 'Skip / leave', group: 'menu', live: true, keys: ['KeyX'] },
  { id: 'banish', label: 'Banish', group: 'menu', live: true, keys: ['KeyB'] },
  { id: 'start', label: 'Start run', group: 'menu', keys: ['Enter'] },
];
export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

/** Whether two actions can be wanted at the same moment, and so cannot share a key. */
const clash = (a, b) => a.group === b.group || (a.live && b.group === 'game') || (b.live && a.group === 'game');

export function defaultBinds() {
  const b = {};
  for (const a of ACTIONS) b[a.id] = a.keys.slice();
  return b;
}

/** Saved bindings made safe to use: unknown actions dropped, missing ones defaulted, duplicates removed. */
export function normalizeBinds(saved) {
  const out = defaultBinds();
  if (saved && typeof saved === 'object') {
    for (const a of ACTIONS) {
      // an action added after the save was written keeps its defaults; an emptied one stays empty
      if (Array.isArray(saved[a.id])) out[a.id] = saved[a.id].filter((c) => typeof c === 'string' && c && c !== 'Escape');
    }
  }
  // game actions come first in ACTIONS, so a key shared with a card-tray action stays with the game
  const seen = { game: new Set(), menu: new Set() };
  const lost = [];
  for (const a of ACTIONS) {
    const had = out[a.id].length;
    out[a.id] = out[a.id].filter((c) => {
      if (seen[a.group].has(c) || (a.live && seen.game.has(c))) return false;
      seen[a.group].add(c);
      return true;
    });
    if (a.live && had && !out[a.id].length) lost.push(a);
  }
  // a tray action that lost its only key that way gets its default back, if nothing else holds it
  for (const a of lost) {
    out[a.id] = a.keys.filter((c) => !seen.game.has(c) && !seen.menu.has(c));
    for (const c of out[a.id]) seen.menu.add(c);
  }
  return out;
}

const NAMES = {
  Space: 'Space',
  Backspace: 'Backspace',
  Enter: 'Enter',
  Tab: 'Tab',
  Escape: 'Esc',
  CapsLock: 'Caps Lock',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  MetaLeft: 'Left Meta',
  MetaRight: 'Right Meta',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadEnter: 'Num Enter',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  Mouse0: 'Left click',
  Mouse1: 'Middle click',
  Mouse2: 'Right click',
  Mouse3: 'Mouse 4',
  Mouse4: 'Mouse 5',
  WheelUp: 'Wheel up',
  WheelDown: 'Wheel down',
};
const SIDELESS = { Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt', Meta: 'Meta' };

/** Display name of a code. Names follow the US layout position of the key, as the codes do. */
export function keyName(code) {
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

const isPointer = (code) => code.startsWith('Mouse') || code.startsWith('Wheel');

/** True for the key chords a browser closes the tab or window on: Ctrl+W, Ctrl+Shift+W, Ctrl+F4. */
export const isCloseChord = (e) => (e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyW' || e.code === 'F4');

export class Input {
  constructor(canvas, binds) {
    this.canvas = canvas;
    this.binds = binds || defaultBinds();
    this.keys = new Set();
    this.edges = { jump: false, crouch: false, dash: false, interact: false, ability: false, pause: false, send: false };
    this.mdx = 0;
    this.mdy = 0;
    this.locked = false;
    this.raw = true; // ask for raw mouse input until the browser says it has none (see lock)
    this.onKey = null; // (code) => void, for menus
    this.onLockChange = null;
    this.listener = null; // { cb, pointer } while a menu waits for the key to bind
    this.eatClick = false; // the click belonging to a mouse button that was just bound is still to come
    this.boundAt = -1e9;
    this.reindex();

    // capture phase, so a key press meant for a binding never reaches a focused slider or button
    window.addEventListener(
      'keydown',
      (e) => {
        // Ctrl+W and Ctrl+F4 close the tab or window. Ctrl slides and W runs, so the chord is never
        // a request to quit, in play or in a menu. A normal tab keeps these keys to itself and
        // closes anyway; an app window (play.cmd) and fullscreen offer them to the page first.
        if (isCloseChord(e)) e.preventDefault();
        if (this.listener) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat && e.code) this.finishCapture(e.code === 'Escape' ? null : e.code);
          return;
        }
        if (this.byCode.game[e.code] || this.byCode.menu[e.code]) {
          // stop the page scrolling on Space / arrows and Tab moving focus
          if (this.locked || e.code === 'Tab' || e.code === 'Space') e.preventDefault();
        }
        if (e.repeat) {
          // a repeat is proof the key is down: restores a hold that a focus change dropped
          if (this.byCode.game[e.code]) this.keys.add(e.code);
          return;
        }
        this.press(e.code, true);
        if (this.onKey) this.onKey(e.code);
      },
      true,
    );
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.cancelCapture();
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mdx += e.movementX || 0;
      this.mdy += e.movementY || 0;
    });
    document.addEventListener(
      'mousedown',
      (e) => {
        const code = 'Mouse' + e.button;
        if (this.listener) {
          if (!this.listener.pointer) return; // the click handler below cancels the capture
          e.preventDefault();
          e.stopPropagation();
          this.eatClick = true;
          this.boundAt = performance.now();
          this.finishCapture(code);
          return;
        }
        if (!this.locked) return;
        if (this.byCode.game[code]) e.preventDefault(); // side buttons would navigate back / forward
        this.press(code, true);
      },
      true,
    );
    document.addEventListener('mouseup', (e) => {
      const code = 'Mouse' + e.button;
      if (this.locked && this.byCode.game[code]) e.preventDefault();
      this.keys.delete(code);
      // the click event, if there is one, is dispatched straight after this, before any timer
      if (this.eatClick) setTimeout(() => (this.eatClick = false), 0);
    });
    for (const type of ['click', 'auxclick', 'dblclick']) {
      window.addEventListener(
        type,
        (e) => {
          // The press that was just bound must not also work whatever menu button is under the
          // pointer. Only that one click is swallowed, so the next one lands however soon it comes.
          if (type === 'dblclick' ? performance.now() - this.boundAt < 600 : this.eatClick) {
            this.eatClick = false;
            e.preventDefault();
            e.stopPropagation();
          } else if (this.listener && !this.listener.pointer) {
            this.cancelCapture(); // clicked away while a menu key was being chosen
          }
        },
        true,
      );
    }
    window.addEventListener(
      'wheel',
      (e) => {
        const code = e.deltaY < 0 ? 'WheelUp' : e.deltaY > 0 ? 'WheelDown' : '';
        if (this.listener) {
          if (this.listener.pointer && code) {
            e.preventDefault();
            this.finishCapture(code);
          }
          return;
        }
        if (this.locked) {
          if (code) this.press(code, false); // a wheel notch is a press with no hold
          e.preventDefault();
        }
      },
      { passive: false },
    );
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      // Held keys are kept when the mouse is released: the shop's card screen can open mid-hop,
      // and jump or a strafe key held through it must still count as held on the way back, since
      // the browser sends no new keydown for it. Releases are still seen in a menu (keyup and
      // mouseup above), and leaving the window clears everything (blur).
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- state

  press(code, held) {
    if (held) this.keys.add(code);
    const action = this.actionFor(code, 'game');
    if (action && action in this.edges) this.edges[action] = true;
  }

  down(action) {
    const codes = this.binds[action];
    for (let i = 0; i < codes.length; i++) if (this.keys.has(codes[i])) return true;
    return false;
  }

  take(edge) {
    const v = this.edges[edge];
    this.edges[edge] = false;
    return v;
  }

  /**
   * Lock the mouse to the canvas, with raw input where the browser has it. Without raw input,
   * Chrome on Windows keeps the hidden cursor in the window by jumping it back to the middle, and
   * now and then measures a move from the wrong side of that jump: one event a third of the window
   * long, and the view snaps round. Raw input reads the mouse itself, so there is no jump to
   * measure across. It also skips Windows' pointer speed and acceleration, as shooters do.
   */
  lock() {
    if (this.locked) return;
    if (!this.raw) {
      this.askLock(false).catch(() => {});
      return;
    }
    this.askLock(true).catch(() =>
      // Refused. Most likely this system has no raw input (Chrome on Linux, for one), so ask again
      // without it, and lock that way from then on if it works. Just after Esc both are refused
      // (the UI shows "click to resume") and raw input stays.
      this.askLock(false).then(
        () => (this.raw = false),
        () => {},
      ),
    );
  }

  /** requestPointerLock as a promise, whatever the browser does. */
  askLock(raw) {
    try {
      const p = raw ? this.canvas.requestPointerLock({ unadjustedMovement: true }) : this.canvas.requestPointerLock();
      // an older browser answers with an event instead, and ignores the option
      return p && p.then ? p : Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  clearEdges() {
    for (const k in this.edges) this.edges[k] = false;
    this.mdx = this.mdy = 0;
  }

  // ---------------------------------------------------------------- bindings

  reindex() {
    this.byCode = { game: {}, menu: {} };
    for (const a of ACTIONS) for (const code of this.binds[a.id]) this.byCode[a.group][code] = a.id;
    this.keys.clear();
  }

  /** The action a code drives in a group ('game' or 'menu'), or null. */
  actionFor(code, group) {
    if (group === 'game' && code === 'Escape') return 'pause';
    return this.byCode[group][code] || null;
  }

  /** Why `code` cannot be bound to `action`, or null if it can. */
  bindError(action, code) {
    const def = ACTION_BY_ID[action];
    if (def.hold && code.startsWith('Wheel')) return `The wheel cannot be held down, so it cannot be used for ${def.label}.`;
    if (def.group === 'menu' && isPointer(code)) return 'Cards and menus take keyboard keys only.';
    return null;
  }

  /**
   * Put `code` in slot `i` of an action (any `i` outside the list adds a slot). The code is removed
   * from every other action it would clash with: those of the same group, and across the two groups
   * where one side is a card-tray action. Returns the id of the action it was taken from, if any.
   */
  bind(action, i, code) {
    const def = ACTION_BY_ID[action];
    const list = this.binds[action];
    let from = null;
    for (const a of ACTIONS) {
      if (!clash(a, def)) continue;
      const other = this.binds[a.id];
      const j = other.indexOf(code);
      if (j < 0) continue;
      if (a.id === action) {
        if (j === i) return null; // same key pressed again
        other.splice(j, 1);
        if (j < i) i--;
      } else {
        other.splice(j, 1);
        from = a.id;
      }
    }
    if (i >= 0 && i < list.length) list[i] = code;
    else list.push(code);
    this.reindex();
    return from;
  }

  unbind(action, i) {
    this.binds[action].splice(i, 1);
    this.reindex();
  }

  resetBinds() {
    const d = defaultBinds();
    for (const id in d) this.binds[id] = d[id];
    this.reindex();
  }

  /** Names of the first `max` keys of an action, for on-screen text. Left + right of a modifier read as one. */
  labels(action, max = 2) {
    const codes = this.binds[action];
    const out = [];
    for (const c of codes) {
      const m = /^(Shift|Control|Alt|Meta)(Left|Right)$/.exec(c);
      const name = m && codes.includes(m[1] + (m[2] === 'Left' ? 'Right' : 'Left')) ? SIDELESS[m[1]] : keyName(c);
      if (!out.includes(name)) out.push(name);
    }
    return out.length ? out.slice(0, max).join(' / ') : '(unbound)';
  }

  label(action) {
    return this.labels(action, 1);
  }

  /** Every bound keyboard code plus Esc: what fullscreen keyboard lock should hold. */
  keyboardCodes() {
    const set = new Set(['Escape']);
    for (const a of ACTIONS) for (const c of this.binds[a.id]) if (!isPointer(c)) set.add(c);
    return [...set];
  }

  /**
   * Hand the next key to `cb(code)` instead of the game. With `pointer`, a mouse button or wheel
   * notch counts too. `cb(null)` means cancelled (Esc, focus lost, or a click when `pointer` is off).
   */
  capture(cb, pointer) {
    this.cancelCapture();
    this.listener = { cb, pointer: !!pointer };
  }

  cancelCapture() {
    if (this.listener) this.finishCapture(null);
  }

  finishCapture(code) {
    const l = this.listener;
    this.listener = null;
    this.keys.clear();
    l.cb(code);
  }
}
