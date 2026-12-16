// The wire between two games in a versus match. Three kinds of link, all with the same face:
//
//   link.send(obj)       queue a small JSON message for the other side
//   link.close()
//   link.onOpen()        the other side is there
//   link.onMessage(obj)
//   link.onClose()       it is gone (called once, also when a link never opens)
//
// RtcLink    two browsers anywhere, talking directly (a WebRTC data channel). There is no server to
//            carry the first handshake, so the players carry it themselves: the host's game makes an
//            invite code, the joiner's game turns it into a reply code, and the host pastes that in.
// LocalLink  two windows of the same browser on one computer (a BroadcastChannel). For trying a
//            match out without a second machine.
// loopbackPair  two links joined in memory, for the tests.

/** Lets each browser learn its public address, so two players behind home routers can reach each other. */
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
const ICE_WAIT = 3000; // ms to wait for the browser to finish listing its addresses
const CODE = 'ML1.'; // compressed
const CODE_PLAIN = 'ML0.'; // for a browser without CompressionStream

// ---------------------------------------------------------------- codes

const toB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (text) => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
const squeeze = async (bytes, Stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer());

/** A session description ({ type, sdp }) as one line of text that survives a chat window. */
export async function encodeSignal(desc) {
  const bytes = new TextEncoder().encode(JSON.stringify({ t: desc.type, s: desc.sdp }));
  if (typeof CompressionStream === 'undefined') return CODE_PLAIN + toB64(bytes);
  return CODE + toB64(await squeeze(bytes, CompressionStream));
}

/** The reverse. Throws an Error with a message fit to show if the text is not one of our codes. */
export async function decodeSignal(text) {
  const code = String(text || '').replace(/\s+/g, '');
  const bad = new Error('That is not a MegaLock code. Copy the whole code and paste it again.');
  try {
    let bytes;
    if (code.startsWith(CODE)) bytes = await squeeze(fromB64(code.slice(CODE.length)), DecompressionStream);
    else if (code.startsWith(CODE_PLAIN)) bytes = fromB64(code.slice(CODE_PLAIN.length));
    else throw bad;
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if ((d.t !== 'offer' && d.t !== 'answer') || typeof d.s !== 'string') throw bad;
    return { type: d.t, sdp: d.s };
  } catch (e) {
    throw bad;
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

export const rtcSupported = () => typeof RTCPeerConnection !== 'undefined';

export class RtcLink extends Link {
  constructor() {
    super();
    this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.dc = null;
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed') this.ended();
    };
  }

  wire(dc) {
    this.dc = dc;
    dc.onopen = () => this.opened();
    dc.onmessage = (e) => this.got(e.data);
    dc.onclose = () => this.ended();
  }

  /** The browser's description of itself, once it has listed the addresses it can be reached at. */
  async described() {
    const pc = this.pc;
    if (pc.iceGatheringState !== 'complete') {
      await new Promise((done) => {
        const t = setTimeout(done, ICE_WAIT);
        pc.addEventListener('icegatheringstatechange', () => {
          if (pc.iceGatheringState !== 'complete') return;
          clearTimeout(t);
          done();
        });
      });
    }
    return encodeSignal(pc.localDescription);
  }

  /** Host, step 1: the invite code to give to the other player. */
  async invite() {
    this.wire(this.pc.createDataChannel('megalock', { ordered: true }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this.described();
  }

  /** Host, step 2: the reply code that came back. The link opens shortly after. */
  async accept(code) {
    const d = await decodeSignal(code);
    if (d.type !== 'answer') throw new Error('That is an invite code. Paste the reply code your rival sent back.');
    await this.pc.setRemoteDescription(d);
  }

  /** Joiner: take the host's invite and return the reply code to send back. */
  async reply(code) {
    const d = await decodeSignal(code);
    if (d.type !== 'offer') throw new Error('That is a reply code. Paste the invite code the host sent you.');
    this.pc.ondatachannel = (e) => this.wire(e.channel);
    await this.pc.setRemoteDescription(d);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    return this.described();
  }

  send(obj) {
    if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(obj));
  }

  shut() {
    try {
      if (this.dc) this.dc.close();
      this.pc.close();
    } catch (e) {
      /* already gone */
    }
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
