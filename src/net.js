// The wire between two games in a versus match. Three kinds of link, all with the same face:
//
//   link.send(obj)       queue a small JSON message for the other side
//   link.close()
//   link.onOpen()        the other side is there
//   link.onMessage(obj)
//   link.onClose()       it is gone (called once, also when a link never opens; link.why says why)
//
// RtcLink    two browsers anywhere, talking directly (a WebRTC data channel). The host's game makes
//            up a five letter match code; the other player types it in. The two games find each
//            other through a meeting point (`Meet`, below) and talk directly from then on.
// LocalLink  two windows of the same browser on one computer (a BroadcastChannel). For trying a
//            match out without a second machine.
// loopbackPair  two links joined in memory, for the tests.
//
// None of this cares where the page was loaded from: a copy opened from disk (play.cmd) links up
// the same way as one served from a website.

/** Lets each browser learn its public address, so two players behind home routers can reach each other. */
const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const ICE_WAIT = 3000; // ms to wait, at most, for the browser to finish listing its addresses
const ICE_SETTLE = 500; // ms to keep listening once it has found its public address

/**
 * Public message brokers (MQTT over a WebSocket), free for anyone to use. A match only needs one
 * that both players can reach, so all of them are tried at once and every message goes to each.
 */
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const BROKER_WAIT = 10000; // ms for the first broker to answer before giving up
const BROKER_RETRY = 3000; // ms before calling a broker that dropped again
const KEEPALIVE = 30; // seconds a broker lets a quiet connection live; a ping goes out sooner

const OFFER_EVERY = 2000; // ms between a joiner's calls to the host
const OFFER_WAIT = 12000; // ms a joiner calls a code that nobody answers
const CONNECT_WAIT = 20000; // ms for the direct connection to open once the two have traded addresses

// ---------------------------------------------------------------- match codes

/** No I or O: read aloud or off a screen they are a 1 and a 0. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;

/** A fresh match code, like KRTMB. */
export function makeCode() {
  const n = new Uint32Array(CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(n);
  else for (let i = 0; i < n.length; i++) n[i] = Math.floor(Math.random() * 0x100000000);
  let s = '';
  for (let i = 0; i < n.length; i++) s += LETTERS[n[i] % LETTERS.length];
  return s;
}

/** What a player typed, as a code. Case, spaces and dashes do not matter. Throws an Error fit to show. */
export function readCode(text) {
  const code = String(text == null ? '' : text).toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== CODE_LENGTH) throw new Error(`A match code is ${CODE_LENGTH} letters, like KRTMB.`);
  return code;
}

// ---------------------------------------------------------------- the meeting point

const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
const fromB64 = (text) => {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
const randomId = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/**
 * Where on the brokers a code's players meet, and the key their messages are locked with. Both come
 * from the code by a slow hash, so somebody listening to a broker sees neither the code nor the
 * addresses the two games trade, and cannot cheaply try every code to find out.
 */
async function roomFor(code) {
  if (typeof crypto === 'undefined' || !crypto.subtle) throw new Error('This page cannot make a private connection. Open the game from disk (play.cmd) or over https.');
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('megalock/meet/1'), iterations: 150000 }, base, 384));
  let name = '';
  for (let i = 0; i < 16; i++) name += bits[i].toString(16).padStart(2, '0');
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic: 'megalock/' + name, key };
}

// Just enough MQTT 3.1.1 to join one topic and pass text through it.
const str = (s) => {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};
const packet = (head, body) => {
  const len = [];
  let n = body.length;
  do {
    const d = n % 128;
    n = (n - d) / 128;
    len.push(n ? d | 128 : d);
  } while (n);
  return Uint8Array.from([head, ...len, ...body]);
};

/** One broker, subscribed to one topic. Calls `onReady()`, `onText(text)` and, once, `onDead()`. */
class Broker {
  constructor(url, topic, Socket) {
    this.topic = topic;
    this.ready = false;
    this.dead = false;
    this.buf = new Uint8Array(0);
    this.ping = 0;
    this.onReady = this.onText = this.onDead = null;
    const ws = (this.ws = new Socket(url, 'mqtt'));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => this.put(packet(0x10, [...str('MQTT'), 4, 2, 0, KEEPALIVE, ...str('ml' + randomId())])); // connect, clean session
    ws.onmessage = (e) => {
      if (!this.dead && typeof e.data !== 'string') this.feed(new Uint8Array(e.data));
    };
    ws.onclose = ws.onerror = () => this.end();
  }

  put(bytes) {
    try {
      this.ws.send(bytes);
    } catch (e) {
      this.end();
    }
  }

  /** Packets do not line up with the socket's frames: gather bytes and cut whole packets off the front. */
  feed(chunk) {
    let b = chunk;
    if (this.buf.length) {
      b = new Uint8Array(this.buf.length + chunk.length);
      b.set(this.buf);
      b.set(chunk, this.buf.length);
    }
    while (b.length >= 2 && !this.dead) {
      let len = 0;
      let mul = 1;
      let i = 1;
      let whole = false;
      while (i < b.length && i <= 4) {
        const d = b[i++];
        len += (d & 127) * mul;
        mul *= 128;
        if (!(d & 128)) {
          whole = true;
          break;
        }
      }
      if (!whole && i > 4) return this.end(); // not MQTT
      if (!whole || b.length < i + len) break;
      this.packet(b[0] >> 4, b.subarray(i, i + len));
      b = b.subarray(i + len);
    }
    this.buf = b.slice();
  }

  packet(type, body) {
    if (type === 2) {
      // connect acknowledged: ask for the topic
      if (body[1] !== 0) return this.end();
      this.put(packet(0x82, [0, 1, ...str(this.topic), 0]));
    } else if (type === 9) {
      // subscribed
      if (body[2] & 0x80) return this.end();
      this.ready = true;
      this.ping = setInterval(() => this.put(Uint8Array.of(0xc0, 0)), KEEPALIVE * 600);
      if (this.onReady) this.onReady();
    } else if (type === 3) {
      // a message
      const n = (body[0] << 8) | body[1];
      if (dec.decode(body.subarray(2, 2 + n)) === this.topic && this.onText) this.onText(dec.decode(body.subarray(2 + n)));
    }
  }

  publish(text) {
    if (this.ready) this.put(packet(0x30, [...str(this.topic), ...enc.encode(text)]));
  }

  end() {
    if (this.dead) return;
    this.close();
    if (this.onDead) this.onDead();
  }

  close() {
    const ws = this.ws;
    const was = this.ready;
    this.dead = true;
    this.ready = false;
    clearInterval(this.ping);
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try {
      if (was) ws.send(Uint8Array.of(0xe0, 0)); // goodbye
      ws.close();
    } catch (e) {
      /* already gone */
    }
  }
}

/**
 * The meeting point for one match code: everyone who opens the same code hears what the others
 * `send`, and nobody else can read it. Only the few messages that set the direct link up pass
 * through here; the match itself never does.
 *
 *   meet.onMessage(msg)   something another player sent; msg.f says who (their meet.id)
 *   await meet.up()       at least one broker is listening (throws an Error fit to show if none will)
 */
export class Meet {
  constructor(code, { Socket = typeof WebSocket === 'undefined' ? null : WebSocket, brokers = BROKERS } = {}) {
    this.id = randomId();
    this.code = code;
    this.Socket = Socket;
    this.urls = brokers;
    this.brokers = [];
    this.timers = new Set();
    this.room = null;
    this.closed = false;
    this.count = 0;
    this.seen = new Set();
    this.onMessage = null;
    this.waiting = [];
    this.started = this.start();
    this.work = this.started.catch(() => {}); // sends queue up behind this
  }

  async start() {
    if (!this.Socket) throw new Error('This browser cannot reach the matchmaking service.');
    this.room = await roomFor(this.code);
    if (!this.closed) this.urls.forEach((url) => this.call(url));
  }

  call(url) {
    let b;
    try {
      b = new Broker(url, this.room.topic, this.Socket);
    } catch (e) {
      return; // this browser will not open that address at all
    }
    this.brokers.push(b);
    b.onReady = () => {
      for (const w of this.waiting.splice(0)) w();
    };
    b.onText = (text) => this.heard(text);
    b.onDead = () => {
      this.brokers = this.brokers.filter((x) => x !== b);
      if (this.closed) return;
      const t = setTimeout(() => {
        this.timers.delete(t);
        if (!this.closed) this.call(url);
      }, BROKER_RETRY);
      this.timers.add(t);
    };
  }

  get ready() {
    return this.brokers.some((b) => b.ready);
  }

  async up(ms = BROKER_WAIT) {
    await this.started;
    if (this.ready || this.closed) return;
    await new Promise((done, fail) => {
      const t = setTimeout(() => {
        this.timers.delete(t);
        fail(new Error('Could not reach the matchmaking service. Check your internet connection and try again.'));
      }, ms);
      this.timers.add(t);
      this.waiting.push(() => {
        clearTimeout(t);
        this.timers.delete(t);
        done();
      });
    });
  }

  /** Send to everyone on this code. Goes out through every broker; the far side drops the repeats. */
  send(msg) {
    if (this.closed) return;
    const text = JSON.stringify({ ...msg, f: this.id, n: ++this.count });
    this.work = this.work
      .then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.room.key, enc.encode(text)));
        const out = new Uint8Array(12 + locked.length);
        out.set(iv);
        out.set(locked, 12);
        const line = toB64(out);
        for (const b of this.brokers) b.publish(line);
      })
      .catch(() => {});
  }

  async heard(text) {
    let m;
    try {
      const bytes = fromB64(text);
      m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, this.room.key, bytes.subarray(12))));
    } catch (e) {
      return; // not ours
    }
    if (this.closed || !m || typeof m.f !== 'string' || m.f === this.id) return;
    const stamp = m.f + ':' + m.n;
    if (this.seen.has(stamp)) return; // the same message by way of another broker
    this.seen.add(stamp);
    if (this.onMessage) this.onMessage(m);
  }

  /** Leave. Anything already handed to `send` still goes out first. */
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const w of this.waiting.splice(0)) w();
    this.work.then(() => {
      for (const b of this.brokers.splice(0)) b.close();
    });
  }
}

// ---------------------------------------------------------------- shared face

class Link {
  constructor() {
    this.open = false;
    this.closed = false;
    this.onOpen = null;
    this.onMessage = null;
    this.onClose = null;
  }

  opened() {
    if (this.open || this.closed) return;
    this.open = true;
    if (this.onOpen) this.onOpen();
  }

  got(text) {
    if (this.closed || !this.onMessage) return;
    let m;
    try {
      m = typeof text === 'string' ? JSON.parse(text) : text;
    } catch (e) {
      return; // not ours
    }
    this.onMessage(m);
  }

  /** The link is finished, from either end. */
  ended() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.shut();
    if (this.onClose) this.onClose();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.shut();
  }

  shut() {}
}

// ---------------------------------------------------------------- browser to browser

export const rtcSupported = () => typeof RTCPeerConnection !== 'undefined' && typeof WebSocket !== 'undefined';

const BLOCKED = 'Found the other player, but the two games could not reach each other. One of the two networks is blocking direct connections.';

/** A connection's description of itself, once it has listed the addresses it can be reached at. */
async function described(pc) {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise((done) => {
      let settle = 0;
      setTimeout(done, ICE_WAIT);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') done();
      });
      // The public address is the one that matters between two homes. Once it is known, the rest
      // of the list is not worth the wait: some machines take seconds to give up on a dead adapter.
      pc.addEventListener('icecandidate', (e) => {
        if (!settle && e.candidate && / typ srflx/.test(e.candidate.candidate)) settle = setTimeout(done, ICE_SETTLE);
      });
    });
  }
  return pc.localDescription ? pc.localDescription.sdp : '';
}

/**
 * Host:    code = await link.host()   then show the code and wait for onOpen
 * Joiner:  await link.join(code)      then wait for onOpen
 *
 * Both throw an Error fit to show if the link cannot even be started. A link that starts and then
 * fails calls onClose, with the reason in `link.why`. A host keeps its code open through callers
 * who do not get through, until one does or it is closed.
 */
export class RtcLink extends Link {
  /** `opts` is for the tests: stand-ins for the browser's parts (`Peer`, and Meet's `Socket` and `brokers`) and shorter `times`. */
  constructor(opts = {}) {
    super();
    this.opts = opts;
    this.times = { call: OFFER_EVERY, answer: OFFER_WAIT, connect: CONNECT_WAIT, ...opts.times };
    this.role = '';
    this.code = '';
    this.why = '';
    this.meet = null;
    this.pc = null;
    this.dc = null;
    this.peer = null; // the meeting point id of the player being linked to
    this.answer = null; // host: its reply to that player's call, kept to repeat
    this.timers = {};
  }

  after(name, ms, fn, again = false) {
    this.stop(name);
    this.timers[name] = { again, id: (again ? setInterval : setTimeout)(fn, ms) };
  }

  stop(name) {
    const t = this.timers[name];
    if (!t) return;
    (t.again ? clearInterval : clearTimeout)(t.id);
    delete this.timers[name];
  }

  fail(why) {
    if (this.closed) return;
    this.why = why;
    this.ended();
  }

  /** A new connection, in place of any earlier one. */
  fresh() {
    this.drop();
    const pc = (this.pc = new (this.opts.Peer || RTCPeerConnection)({ iceServers: ICE_SERVERS }));
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (this.pc !== pc || (s !== 'failed' && s !== 'closed')) return;
      if (this.open) this.ended();
      else if (this.role === 'host') this.forget(); // that caller did not get through: wait for the next
      else this.fail(BLOCKED);
    };
    return pc;
  }

  drop() {
    const { pc, dc } = this;
    this.pc = this.dc = null;
    try {
      if (dc) dc.close();
      if (pc) pc.close();
    } catch (e) {
      /* already gone */
    }
  }

  wire(dc) {
    this.dc = dc;
    dc.onopen = () => {
      if (this.dc === dc) this.linked();
    };
    dc.onmessage = (e) => {
      if (this.dc === dc) this.got(e.data);
    };
    dc.onclose = () => {
      if (this.dc === dc && this.open) this.ended();
    };
  }

  /** The two games are talking directly: the meeting point has done its job. */
  linked() {
    if (this.open || this.closed) return;
    for (const name of Object.keys(this.timers)) this.stop(name);
    if (this.meet) this.meet.close();
    this.meet = null;
    this.opened();
  }

  // ---- host

  /** Open a match and return its code. Resolves once the meeting point is listening for the joiner. */
  async host() {
    this.role = 'host';
    try {
      this.code = makeCode();
      const meet = (this.meet = new Meet(this.code, this.opts));
      meet.onMessage = (m) => this.called(m);
      await meet.up();
      return this.code;
    } catch (e) {
      this.close();
      throw e;
    }
  }

  called(m) {
    if (this.open || this.closed) return;
    if (m.k === 'bye') {
      if (m.f === this.peer) this.forget();
    } else if (m.k !== 'offer' || typeof m.sdp !== 'string') {
      return;
    } else if (m.f === this.peer) {
      if (this.answer) this.meet.send(this.answer); // they are still calling: the reply may have been lost
    } else if (!this.peer) {
      this.pickUp(m); // while one caller is being answered, others wait their turn
    }
  }

  async pickUp(m) {
    this.peer = m.f;
    const pc = this.fresh();
    pc.ondatachannel = (e) => {
      if (this.pc === pc) this.wire(e.channel);
    };
    this.after('wait', this.times.connect, () => this.forget());
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      const sdp = await described(pc);
      if (this.pc !== pc || this.closed) return;
      this.answer = { k: 'answer', to: m.f, sdp };
      this.meet.send(this.answer);
    } catch (e) {
      if (this.pc === pc) this.forget();
    }
  }

  /** Let go of a caller who never got through. The code stays open for the next one. */
  forget() {
    this.stop('wait');
    this.peer = this.answer = null;
    this.drop();
  }

  // ---- joiner

  /** Call the match with this code. Resolves once the call is out; onOpen follows if the host is there. */
  async join(text) {
    this.role = 'join';
    try {
      const code = (this.code = readCode(text));
      const meet = (this.meet = new Meet(code, this.opts));
      meet.onMessage = (m) => this.answered(m);
      const pc = this.fresh();
      this.wire(pc.createDataChannel('megalock', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      const [sdp] = await Promise.all([described(pc), meet.up()]);
      if (this.closed) return;
      const call = () => meet.send({ k: 'offer', sdp });
      call();
      this.after('call', this.times.call, call, true); // until answered: the host may not have been listening yet
      this.after('wait', this.times.answer, () => this.fail(`No match found for ${code}. Check the code, and that the host still has it on screen.`));
    } catch (e) {
      this.close();
      throw e;
    }
  }

  async answered(m) {
    if (this.open || this.closed || this.peer || m.k !== 'answer' || m.to !== this.meet.id || typeof m.sdp !== 'string') return;
    this.peer = m.f;
    this.stop('call');
    this.after('wait', this.times.connect, () => this.fail(BLOCKED));
    try {
      await this.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
    } catch (e) {
      this.fail(BLOCKED);
    }
  }

  // ---- both

  send(obj) {
    if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(obj));
  }

  shut() {
    for (const name of Object.keys(this.timers)) this.stop(name);
    if (this.meet) {
      if (this.role === 'join') this.meet.send({ k: 'bye' }); // so the host stops waiting for this caller
      this.meet.close();
      this.meet = null;
    }
    this.drop();
  }
}

// ---------------------------------------------------------------- two windows, one computer

export const localSupported = () => typeof BroadcastChannel !== 'undefined';

/**
 * Both windows press the same button. Each calls out until it hears the other, then the two pair up
 * and ignore anyone else. `host` is settled by comparing ids, so both windows agree on it.
 */
export class LocalLink extends Link {
  constructor(name = 'megalock-versus') {
    super();
    this.id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.peer = null;
    this.host = false;
    this.ch = new BroadcastChannel(name);
    this.ch.onmessage = (e) => this.heard(e.data);
    this.seek = setInterval(() => this.call(), 700);
    this.call();
    this.bye = () => this.close();
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', this.bye);
  }

  call() {
    if (!this.peer && !this.closed) this.ch.postMessage({ k: 'seek', id: this.id });
  }

  pair(id) {
    this.peer = id;
    this.host = this.id < id;
    clearInterval(this.seek);
    this.opened();
  }

  heard(d) {
    if (!d || this.closed || d.id === this.id) return;
    if (d.k === 'seek') {
      if (this.peer) return;
      this.ch.postMessage({ k: 'pair', id: this.id, to: d.id });
      this.pair(d.id);
    } else if (d.to !== this.id) {
      return;
    } else if (d.k === 'pair') {
      if (!this.peer) this.pair(d.id);
    } else if (d.id !== this.peer) {
      return;
    } else if (d.k === 'msg') {
      this.got(d.m);
    } else if (d.k === 'end') {
      this.ended();
    }
  }

  send(obj) {
    if (this.open) this.ch.postMessage({ k: 'msg', id: this.id, to: this.peer, m: obj });
  }

  shut() {
    clearInterval(this.seek);
    try {
      if (this.peer) this.ch.postMessage({ k: 'end', id: this.id, to: this.peer });
      this.ch.close();
    } catch (e) {
      /* already gone */
    }
    if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('pagehide', this.bye);
  }
}

// ---------------------------------------------------------------- in memory

/**
 * Two links joined to each other. Nothing is delivered until `pump()` is called (on either link),
 * which hands over everything queued, including what the handlers send in reply. `delay(n)` holds
 * each message back for n pumps, to play out messages that cross on the wire.
 */
export function loopbackPair() {
  const queue = [];
  let lag = 0;
  const make = () => {
    const l = new Link();
    l.send = (obj) => {
      if (l.open && l.other.open) queue.push({ to: l.other, m: JSON.stringify(obj), wait: lag });
    };
    l.shut = () => {
      const o = l.other;
      if (o && !o.closed) queue.push({ to: o, end: true, wait: lag });
    };
    l.pump = pump;
    l.delay = (n) => (lag = n);
    return l;
  };
  function pump() {
    let guard = 1000;
    const held = [];
    while (queue.length && guard-- > 0) {
      const q = queue.shift();
      if (q.wait > 0) {
        q.wait--;
        held.push(q);
      } else if (q.end) q.to.ended();
      else q.to.got(q.m);
    }
    queue.push(...held);
  }
  const a = make();
  const b = make();
  a.other = b;
  b.other = a;
  a.opened();
  b.opened();
  return [a, b];
}
