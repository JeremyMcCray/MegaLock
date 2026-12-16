// Headless checks for the 1v1 versus modes: who takes a round, the shared dice, the Horde War
// meter, the match codes, and two whole matches played between two stand-in games joined in
// memory. No page, no renderer, no network. Run with: npm test

import { Versus, MODES, WAR, ATTACKS, PROTO, decide, mixSeed, styleMul, chargeCost, killPoints, attackWave } from '../src/versus.js';
import { loopbackPair, LocalLink, RtcLink, Meet, makeCode, readCode, CODE_LENGTH } from '../src/net.js';
import { CHARACTER_BY_ID, baseStats, xpForLevel } from '../src/data.js';
import { makeWeapon, WEAPON_BY_ID } from '../src/weapons.js';
import { defaultMeta, buyUpgrade } from '../src/meta.js';
import { ACTIONS, defaultBinds } from '../src/input.js';
import { newCheats } from '../src/dev.js';
import { mulberry32 } from '../src/util.js';

let failed = 0;
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
}

// ---------------------------------------------------------------- who takes a round
{
  const claim = (t) => ({ kind: 'claim', time: t });
  const down = (t) => ({ kind: 'down', time: t });
  check('nothing happened: no winner yet', decide(null, null, true) === null);
  check('a boss kill takes the round', decide(claim(90), null, false) === 'me' && decide(null, claim(90), true) === 'them');
  check('a death gives it away', decide(down(40), null, true) === 'them' && decide(null, down(40), false) === 'me');
  check('a kill beats a death whenever each happened', decide(claim(200), down(10), false) === 'me' && decide(down(300), claim(20), true) === 'them');
  check('of two kills the earlier wins', decide(claim(88.2), claim(88.3), false) === 'me' && decide(claim(91), claim(90), true) === 'them');
  check('of two deaths the later wins', decide(down(120), down(100), false) === 'me' && decide(down(50), down(70), true) === 'them');
  check('a dead heat goes to the host', decide(claim(60), claim(60), true) === 'me' && decide(down(60), down(60), false) === 'them');
  // the two games hold the same two facts the other way round, and must not both claim the round
  let agree = true;
  const facts = [null, claim(10), claim(20), down(10), down(20)];
  for (const a of facts) {
    for (const b of facts) {
      const host = decide(a, b, true);
      const join = decide(b, a, false);
      if (!a && !b) continue;
      if (!((host === 'me' && join === 'them') || (host === 'them' && join === 'me'))) agree = false;
    }
  }
  check('both games always name the same winner', agree);
}

// ---------------------------------------------------------------- shared dice and maps
{
  const keys = ['level2:1', 'level2:2', 'level3:1', 'boon:1', 'prize:1', 'stage:0', 'stage:1'];
  const seen = new Set(keys.map((k) => mixSeed(1234, k)));
  check('every use of the match seed gets its own stream', seen.size === keys.length);
  check('another match seed gives other streams', mixSeed(1234, 'boon:1') !== mixSeed(1235, 'boon:1'));
  const a = new Versus({});
  const b = new Versus({});
  a.seed = b.seed = 777;
  const roll = (v, kind) => {
    const r = v.dice(kind);
    return [r(), r(), r.int(0, 99)].join();
  };
  check('both players roll the same dice for the same offer', roll(a, 'level2') === roll(b, 'level2') && roll(a, 'boon') === roll(b, 'boon'));
  const one = roll(a, 'level5');
  const two = roll(a, 'level5');
  const again = roll(b, 'level5');
  check('a reroll of the same level draws fresh dice', one !== two && again === one);
  a.mode = b.mode = 'race';
  const wa = a.world(0);
  const wb = b.world(0);
  const same = wa.seed === wb.seed && wa.sites.length === wb.sites.length && wa.sites.every((s, i) => s.type === wb.sites[i].type && s.x === wb.sites[i].x && s.z === wb.sites[i].z) && wa.heightAt(31, -47) === wb.heightAt(31, -47);
  check('both players get the same map', same, `${wa.sites.length} sites`);
  const w1 = a.world(1);
  check('each race round is a different stage', w1.seed !== wa.seed && w1.theme !== wa.theme && a.world(2).theme !== w1.theme);
  check('a race map has a boss gate', wa.sites.some((s) => s.type === 'gate'));
}

// ---------------------------------------------------------------- Horde War numbers
{
  check('standing kills fill the meter at the base rate', styleMul(7, false) === 1);
  check('fast kills fill it faster, and faster again', styleMul(WAR.FAST, false) === 1.5 && styleMul(WAR.BLAZE, false) === 2);
  check('kills in the air count for more', styleMul(7, true) === WAR.AIR && styleMul(WAR.BLAZE + 5, true) === 2 * WAR.AIR);
  check('a charge costs more as the match goes on', chargeCost(0) === WAR.COST && chargeCost(5) > chargeCost(1) && chargeCost(-3) === WAR.COST);
  check('one kill is never a whole charge', killPoints({ xp: 70 }) === WAR.KILL_CAP && WAR.KILL_CAP < WAR.COST && killPoints({ xp: 1 }) === 1 && killPoints({}) === 1);
  check('every number of charges buys a named attack', [1, 2, 3].every((n) => ATTACKS[n] && ATTACKS[n].name && ATTACKS[n].desc) && ATTACKS.length === WAR.CHARGES + 1);
  const l0 = attackWave(1, 0);
  const l9 = attackWave(1, 30);
  check('one charge is a pack of lancers that grows with the clock, up to a cap', l0.type === 'lancer' && !l0.opts.elite && l0.n >= 3 && l9.n > l0.n && l9.n <= 8);
  const w = attackWave(2, 0);
  check('two charges are a warded elite', w.opts.elite && w.opts.affix === 'warded' && w.n === 1);
  const v = attackWave(3, 2);
  check('three charges are a volatile pack', v.opts.elite && v.opts.affix === 'volatile' && v.n >= 4 && attackWave(3, 60).n <= 8);
  check('the send key has a default and is a game key', defaultBinds().send.includes('KeyG') && ACTIONS.find((a) => a.id === 'send').group === 'game');
}

// ---------------------------------------------------------------- match codes and the meeting point
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, ms = 3000) => {
  for (let t = 0; t < ms && !cond(); t += 10) await wait(10);
  return !!cond();
};

/**
 * Stand-in message brokers: the server half of the little MQTT that net.js speaks, in memory. Each
 * address is its own broker. Everything is delivered cut in two, because a real socket does not keep
 * packets whole. `down` holds addresses that refuse to answer; `wire` keeps what was published.
 */
function fakeBrokers() {
  const hub = { down: new Set(), wire: [], sockets: [] };
  const text = new TextDecoder();
  hub.Socket = class {
    constructor(url) {
      this.url = url;
      this.topic = null;
      this.shut = false;
      hub.sockets.push(this);
      setTimeout(() => {
        if (this.shut) return;
        if (hub.down.has(url)) this.onerror && this.onerror();
        else this.onopen && this.onopen();
      }, 1);
    }
    deliver(bytes) {
      const cut = Math.min(3, bytes.length - 1);
      for (const part of [bytes.slice(0, cut), bytes.slice(cut)]) setTimeout(() => !this.shut && this.onmessage && this.onmessage({ data: part.buffer }), 1);
    }
    send(bytes) {
      const b = new Uint8Array(bytes);
      const type = b[0] >> 4;
      let i = 1;
      while (b[i++] & 128);
      if (type === 1) this.deliver(Uint8Array.of(0x20, 2, 0, 0));
      else if (type === 8) {
        this.topic = text.decode(b.subarray(i + 4, i + 4 + ((b[i + 2] << 8) | b[i + 3])));
        this.deliver(Uint8Array.of(0x90, 3, b[i], b[i + 1], 0));
      } else if (type === 3) {
        const n = (b[i] << 8) | b[i + 1];
        const topic = text.decode(b.subarray(i + 2, i + 2 + n));
        hub.wire.push({ url: this.url, topic, body: text.decode(b.subarray(i + 2 + n)) });
        for (const s of hub.sockets) if (!s.shut && s.url === this.url && s.topic === topic) s.deliver(b.slice());
      } else if (type === 12) this.deliver(Uint8Array.of(0xd0, 0));
    }
    close() {
      this.shut = true;
    }
  };
  return hub;
}

{
  const codes = Array.from({ length: 300 }, makeCode);
  check('a match code is five letters, none of them I or O', CODE_LENGTH === 5 && codes.every((c) => /^[A-HJ-NP-Z]{5}$/.test(c)), codes[0]);
  check('codes do not repeat', new Set(codes).size > 295);
  check('a typed code reads whatever its case and spacing', readCode(' krt-mb\n') === 'KRTMB' && readCode('KRTMB') === 'KRTMB');
  const bad = (text) => {
    try {
      readCode(text);
      return false;
    } catch (e) {
      return /5 letters/.test(e.message);
    }
  };
  check('anything else is turned away with a plain message', bad('') && bad(null) && bad('KRTM') && bad('KRTMBX') && bad('12345'));

  const hub = fakeBrokers();
  const opts = { Socket: hub.Socket, brokers: ['one', 'two'] };
  const a = new Meet('KRTMB', opts);
  const b = new Meet('KRTMB', opts);
  const c = new Meet('KRTMC', opts);
  const got = { a: [], b: [], c: [] };
  a.onMessage = (m) => got.a.push(m);
  b.onMessage = (m) => got.b.push(m);
  c.onMessage = (m) => got.c.push(m);
  await Promise.all([a.up(), b.up(), c.up()]);
  await until(() => a.brokers.every((x) => x.ready) && b.brokers.every((x) => x.ready) && c.brokers.every((x) => x.ready));
  const long = 'candidate '.repeat(400);
  a.send({ v: 'the secret handshake', long });
  await until(() => got.b.length > 0);
  await wait(30);
  check('two players on one code hear each other, once, though every broker carries it', got.b.length === 1 && got.b[0].v === 'the secret handshake' && got.b[0].f === a.id, `${got.b.length} heard, ${hub.wire.length} carried`);
  check('a long message arrives whole', got.b[0] && got.b[0].long === long);
  check('a player does not hear their own message, and nor does another code', got.a.length === 0 && got.c.length === 0);
  check('the brokers see neither the code nor what was said', hub.wire.length === 2 && hub.wire.every((w) => !/KRTMB/i.test(w.topic) && !/secret|candidate|KRTMB/.test(w.body)) && hub.wire[0].topic !== undefined);
  b.send({ v: 'back' });
  await until(() => got.a.length > 0);
  check('and the other way', got.a.length === 1 && got.a[0].v === 'back');
  b.close();
  a.send({ v: 'anyone?' });
  await wait(60);
  check('nothing is heard after leaving', got.b.length === 1);
  a.close();
  c.close();

  hub.down.add('one');
  const d = new Meet('QQQQQ', opts);
  const e = new Meet('QQQQQ', opts);
  let heard = 0;
  e.onMessage = () => heard++;
  await Promise.all([d.up(), e.up()]);
  d.send({ v: 1 });
  check('one broker being down does not matter', await until(() => heard === 1));
  d.close();
  e.close();
  hub.down.add('two');
  const f = new Meet('QQQQQ', opts);
  let why = '';
  await f.up(120).catch((err) => (why = err.message));
  check('with every broker down the player is told so', /matchmaking service/.test(why), why);
  f.close();
}

// ---------------------------------------------------------------- the direct link, by match code
{
  // Stand-ins for the browser's connection: two of them connect when the caller has been given the
  // answerer's description, unless `reach` is off (a network that blocks direct connections).
  const net = { reach: true, pcs: new Map(), n: 0 };
  class FakeChannel {
    constructor() {
      this.readyState = 'connecting';
      this.other = null;
    }
    send(text) {
      const o = this.other;
      setTimeout(() => o.readyState === 'open' && o.onmessage && o.onmessage({ data: text }), 1);
    }
    close() {
      for (const ch of [this, this.other]) {
        if (!ch || ch.readyState === 'closed') continue;
        ch.readyState = 'closed';
        setTimeout(() => ch.onclose && ch.onclose(), 1);
      }
    }
  }
  class FakePeer {
    constructor() {
      this.id = 'pc' + ++net.n;
      net.pcs.set(this.id, this);
      this.iceGatheringState = 'complete';
      this.connectionState = 'new';
      this.localDescription = null;
      this.channel = null;
      this.gone = false;
    }
    addEventListener() {}
    createDataChannel() {
      return (this.channel = new FakeChannel());
    }
    async createOffer() {
      return { type: 'offer', sdp: this.id };
    }
    async createAnswer() {
      return { type: 'answer', sdp: this.id };
    }
    async setLocalDescription(d) {
      if (this.gone) throw new Error('closed');
      this.localDescription = d;
    }
    async setRemoteDescription(d) {
      if (this.gone) throw new Error('closed');
      const far = net.pcs.get(d.sdp);
      if (d.type !== 'answer' || !far || far.gone || !net.reach) return;
      const mine = this.channel;
      const theirs = new FakeChannel();
      mine.other = theirs;
      theirs.other = mine;
      setTimeout(() => {
        if (this.gone || far.gone) return;
        far.ondatachannel({ channel: theirs });
        mine.readyState = theirs.readyState = 'open';
        theirs.onopen();
        mine.onopen();
      }, 1);
    }
    close() {
      this.gone = true;
    }
  }
  const hub = fakeBrokers();
  const opts = { Socket: hub.Socket, brokers: ['one', 'two'], Peer: FakePeer, times: { call: 40, answer: 250, connect: 250 } };
  const watch = (link) => {
    const w = { link, opens: 0, closes: 0, got: [] };
    link.onOpen = () => w.opens++;
    link.onClose = () => w.closes++;
    link.onMessage = (m) => w.got.push(m);
    return w;
  };

  const host = watch(new RtcLink(opts));
  const code = await host.link.host();
  check('hosting gives a match code', /^[A-HJ-NP-Z]{5}$/.test(code) && host.link.code === code);
  const join = watch(new RtcLink(opts));
  await join.link.join(' ' + code.toLowerCase() + ' ');
  check('typing the code in links the two games', (await until(() => host.opens === 1 && join.opens === 1)) && host.link.open && join.link.open);
  check('the meeting point is left once they are linked', host.link.meet === null && join.link.meet === null && hub.sockets.every((s) => s.shut));
  host.link.send({ v: 'hi' });
  join.link.send({ v: 'yo' });
  await until(() => host.got.length && join.got.length);
  check('messages cross the direct link', host.got.length === 1 && host.got[0].v === 'yo' && join.got.length === 1 && join.got[0].v === 'hi');
  join.link.close();
  check('closing one end ends the other, once', (await until(() => host.closes === 1)) && host.link.closed && join.closes === 0);

  const lost = watch(new RtcLink(opts));
  await lost.link.join('ZZZZZ');
  check('a code nobody is hosting says so', (await until(() => lost.closes === 1)) && /No match found for ZZZZZ/.test(lost.link.why) && lost.opens === 0, lost.link.why);
  let typo = '';
  const bad = watch(new RtcLink(opts));
  await bad.link.join('abc').catch((e) => (typo = e.message));
  check('a code of the wrong length is refused before anything is sent', /5 letters/.test(typo) && bad.link.closed && bad.closes === 0);

  // a caller who cannot get through does not cost the host its code
  const h2 = watch(new RtcLink(opts));
  const code2 = await h2.link.host();
  net.reach = false;
  const blocked = watch(new RtcLink(opts));
  await blocked.link.join(code2);
  check('a blocked network is named as the reason', (await until(() => blocked.closes === 1)) && /blocking direct connections/.test(blocked.link.why), blocked.link.why);
  check('the host is still waiting on the same code', !h2.link.closed && h2.closes === 0 && h2.opens === 0);
  net.reach = true;
  const quitter = watch(new RtcLink(opts));
  await quitter.link.join(code2);
  await until(() => h2.link.peer !== null);
  quitter.link.close(); // changed their mind
  const j2 = watch(new RtcLink(opts));
  await j2.link.join(code2);
  check('and the next caller gets in', (await until(() => h2.opens === 1 && j2.opens === 1)) && quitter.opens === 0);
  h2.link.close();
  await until(() => j2.closes === 1);

  // nobody to reach the brokers with
  hub.down.add('one').add('two');
  let why = '';
  const dark = new RtcLink({ ...opts, brokers: ['one', 'two'] });
  const t0 = Date.now();
  const p = dark.host().catch((e) => (why = e.message));
  dark.meet.up(100).catch(() => {}); // the real wait is ten seconds
  dark.close();
  await Promise.race([p, wait(300)]);
  check('a link closed while it is still starting stays quiet', dark.closed && why === '' && Date.now() - t0 < 1000);
  for (const s of hub.sockets) s.shut = true;
}

// ---------------------------------------------------------------- the links
{
  const [a, b] = loopbackPair();
  const got = { a: [], b: [] };
  let closed = 0;
  a.onMessage = (m) => got.a.push(m);
  b.onMessage = (m) => {
    got.b.push(m);
    if (m.n === 1) b.send({ re: 1 });
  };
  b.onClose = () => closed++;
  a.send({ n: 1 });
  check('nothing arrives before the pump', got.b.length === 0);
  a.pump();
  check('a message and its reply arrive on one pump', got.b.length === 1 && got.b[0].n === 1 && got.a.length === 1 && got.a[0].re === 1);
  a.delay(1);
  a.send({ n: 2 });
  a.pump();
  const late = got.b.length;
  a.pump();
  check('a delayed message arrives a pump later', late === 1 && got.b.length === 2);
  a.delay(0);
  a.close();
  a.pump();
  check('closing one end tells the other, once', closed === 1 && b.closed);
  b.send({ n: 3 });
  a.pump();
  check('nothing is sent on a closed link', got.a.length === 1);

  // two windows on one computer, here two links in one process
  const name = 'megalock-test-' + Date.now();
  const x = new LocalLink(name);
  const y = new LocalLink(name);
  const heard = [];
  let opens = 0;
  x.onOpen = y.onOpen = () => opens++;
  x.onMessage = (m) => heard.push('x:' + m.v);
  y.onMessage = (m) => heard.push('y:' + m.v);
  for (let i = 0; i < 40 && opens < 2; i++) await wait(50);
  check('two windows find each other', opens === 2 && x.peer === y.id && y.peer === x.id);
  check('exactly one of them is the host', x.host !== y.host);
  const z = new LocalLink(name); // a third window must not break in
  x.send({ v: 1 });
  y.send({ v: 2 });
  await wait(120);
  check('messages cross between the pair only', heard.sort().join() === 'x:2,y:1' && !z.open);
  let gone = false;
  y.onClose = () => (gone = true);
  x.close();
  await wait(120);
  check('closing a window ends the link for the other', gone && y.closed);
  y.close();
  z.close();
}

// ---------------------------------------------------------------- stand-in games for whole matches

function fakeGame() {
  const g = {
    save: { character: 'rook' },
    state: 'title',
    vsMode: null,
    level: 1,
    kills: 0,
    hp: 100,
    stats: { maxHp: 100 },
    stageTime: 0,
    pc: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, state: 'RUN', hspeed: 0, onGround: true },
    cam: { yaw: 0 },
    enemies: {
      boss: null,
      spawned: [],
      spawn(type, x, z, o) {
        this.spawned.push({ type, x, z, ...o });
        return {};
      },
    },
    objects: { gate: { x: 50, z: 0 } },
    director: { spawnPoint: () => ({ x: 12, z: -8 }) },
    world: null,
    fx: { burst() {} },
    audio: { play() {} },
    input: { label: (a) => a },
    ui: {
      banners: [],
      toasts: [],
      changes: 0,
      banner(t) {
        this.banners.push(t);
      },
      toast(t) {
        this.toasts.push(t);
      },
      vsChanged() {
        this.changes++;
      },
    },
    log: [],
    startVersus(hero, mode) {
      this.vsMode = mode;
      this.state = 'play';
      this.level = 1;
      this.kills = 0;
      this.log.push(`start:${hero}:${mode}`);
    },
    vsStage(round, world) {
      this.world = world;
      this.stageTime = 0;
      this.hp = this.stats.maxHp;
      this.log.push('stage:' + round);
    },
    vsRoundOver(loot) {
      this.log.push('swept:' + loot);
    },
    vsEnd(won, info) {
      this.state = 'dead';
      this.ended = { won, info };
    },
  };
  g.versus = new Versus(g);
  return g;
}

/** Two games, linked, with a clock that runs both and carries the messages between them. */
function table() {
  const A = fakeGame();
  const B = fakeGame();
  const [la, lb] = loopbackPair();
  A.versus.open(la, true);
  B.versus.open(lb, false);
  la.pump();
  const run = (seconds, dt = 0.1) => {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      for (const g of [A, B]) {
        g.versus.update(dt);
        if (g.versus.phase === 'play') g.stageTime += dt;
      }
      la.pump();
    }
  };
  const ready = (mode) => {
    if (mode) A.versus.setMode(mode);
    la.pump();
    B.versus.setReady(true);
    la.pump();
    A.versus.setReady(true);
    la.pump();
  };
  return { A, B, la, lb, run, ready };
}

// ---------------------------------------------------------------- lobby
{
  const { A, B, la } = table();
  const a = A.versus;
  const b = B.versus;
  check('both games see each other in the lobby', a.phase === 'lobby' && b.phase === 'lobby' && a.them.here && b.them.here && a.host && !b.host);
  b.setHero('zip');
  a.setHero('nyx'); // locked in the campaign, open here
  la.pump();
  check('each sees the hero the other picked, locked heroes included', a.them.hero === 'zip' && b.them.hero === 'nyx' && a.me.hero === 'nyx');
  a.setHero('nobody');
  check('an unknown hero is refused', a.me.hero === 'nyx');
  b.setMode('war');
  la.pump();
  check('only the host picks the mode', a.mode === 'race' && b.mode === 'race');
  b.setReady(true);
  la.pump();
  check('one player ready does not start the match', a.them.ready && a.phase === 'lobby' && b.phase === 'lobby');
  a.setMode('war');
  la.pump();
  check('a change of mode takes "ready" back', b.mode === 'war' && !b.me.ready && !a.them.ready);
  b.setReady(true);
  b.setHero('rook');
  check('a ready player cannot swap hero', b.me.hero === 'zip');
  la.pump();
  a.setReady(true);
  la.pump();
  check('both ready starts the same match on both sides', a.phase === 'count' && b.phase === 'count' && a.seed === b.seed && a.seed > 0 && a.mode === 'war' && b.mode === 'war' && A.log[0] === 'start:nyx:war' && B.log[0] === 'start:zip:war');
  check('the lobby screen was told about each change', A.ui.changes > 3 && B.ui.changes > 3);

  // two builds that do not speak the same messages must not start a match
  const C = fakeGame();
  const D = fakeGame();
  const [lc, ld] = loopbackPair();
  C.versus.open(lc, true);
  D.versus.open(ld, false);
  ld.send({ t: 'hello', v: PROTO + 1 });
  lc.pump();
  check('a different version is turned away with a reason', C.versus.phase === 'off' && /version/.test(C.versus.note));
}

// ---------------------------------------------------------------- a Seed Race, start to finish
{
  const { A, B, la, run, ready } = table();
  const a = A.versus;
  const b = B.versus;
  ready();
  check('a round starts frozen for both', a.frozen && b.frozen && a.running && a.safe && A.log.includes('stage:0'));
  run(1);
  check('still frozen a second in', a.phase === 'count' && A.stageTime === 0);
  run(2.2);
  check('then both are let go together', a.phase === 'play' && b.phase === 'play' && !a.safe && !a.frozen && A.ui.banners.includes('GO'));
  run(1);
  check('each game draws the other as a ghost', a.ghost.show && b.ghost.show && a.rival.seen && a.rival.gate === 50);
  B.pc.pos.x = 20;
  B.pc.vel.x = 8;
  B.level = 4;
  run(0.5);
  check('the ghost follows the rival', Math.abs(a.ghost.x - 20) < 4 && a.rival.lv === 4 && a.rival.gate === 30, `ghost at ${a.ghost.x.toFixed(1)}`);

  run(40);
  a.onBossDead();
  check('a boss kill ends the round at once for the killer', a.phase === 'inter' && a.safe && a.score.join() === '1,0');
  la.pump();
  check('and for the rival as soon as word arrives', b.phase === 'inter' && b.score.join() === '0,1' && B.ui.banners.includes('ROUND LOST') && A.ui.banners.includes('ROUND WON'));
  b.onBossDead();
  b.onDeath();
  la.pump();
  check('nothing done after that changes the round', a.score.join() === '1,0' && b.score.join() === '0,1');
  run(0.2);
  check('the field is swept at the top of the next frame; the killer keeps the loot', A.log.includes('swept:true') && B.log.includes('swept:false'));
  run(6);
  check('after the break both are in round two, frozen', a.round === 1 && b.round === 1 && a.frozen && b.frozen && A.log.includes('stage:1') && A.world.seed === B.world.seed);
  run(3.2);
  A.stageTime = 70;
  a.onDeath();
  la.pump();
  check('dying gives the round away', a.score.join() === '1,1' && b.score.join() === '1,1' && !a.decided);
  run(6.5);
  run(3.2);
  check('one round each: a third decides it', a.round === 2 && a.phase === 'play' && b.phase === 'play');
  b.onBossDead();
  la.pump();
  check('the match is decided at two rounds', a.decided && b.decided && b.score.join() === '2,1');
  run(3.5);
  check('both get a result, one each way', a.phase === 'over' && b.phase === 'over' && A.ended.won === false && B.ended.won === true && A.state === 'dead');
  check('the result says how it went', /2 to 1/.test(B.ended.info.sub) && B.ended.info.linked && B.ended.info.rows.some((r) => r[0] === 'Rounds' && r[1] === '2 : 1'));

  // and again on the same link
  check('one player back in the lobby waits for the other', b.again() && b.phase === 'lobby' && a.phase === 'over');
  b.setReady(true);
  la.pump();
  check('the one still on the result screen hears it', a.them.ready && a.phase === 'over');
  const oldSeed = a.seed;
  a.again();
  la.pump();
  check('back in the lobby both see the true state', a.phase === 'lobby' && a.them.ready && !b.them.ready && !a.me.ready);
  a.setReady(true);
  la.pump();
  check('a rematch starts on a fresh seed', a.phase === 'count' && b.phase === 'count' && a.seed === b.seed && a.seed !== oldSeed && a.score.join() === '0,0' && a.round === 0);
}

// ---------------------------------------------------------------- kills that cross on the wire
{
  const { A, B, la, run, ready } = table();
  const a = A.versus;
  const b = B.versus;
  ready();
  run(3.2);
  la.delay(1); // each kill is on its way while the other happens
  A.stageTime = 100.4;
  B.stageTime = 100.1;
  a.onBossDead();
  b.onBossDead();
  check('for a moment both believe they have it', a.score.join() === '1,0' && b.score.join() === '1,0');
  la.pump();
  la.pump();
  check('once both kills are known the earlier one stands, on both sides', a.score.join() === '0,1' && b.score.join() === '1,0' && a.results[0] === 'them' && b.results[0] === 'me');
  la.delay(0);
  run(6.2);
  check('and the match goes on from the same score', a.round === 1 && b.round === 1 && a.score.join() === '0,1');
}

// ---------------------------------------------------------------- a Horde War
{
  const { A, B, la, run, ready } = table();
  const a = A.versus;
  const b = B.versus;
  ready('war');
  check('a war is one stage with no gate to race for', a.mode === 'war' && b.mode === 'war' && MODES.war.need === 1);
  a.onKill({ xp: 5 });
  check('kills before the start count for nothing', a.meter === 0);
  run(3.2);
  check('the map is the same for both', A.world.seed === B.world.seed && A.world.theme === B.world.theme);
  const cost = chargeCost(A.stageTime / 60);
  a.onKill({ xp: 4 });
  const slow = a.meter;
  A.pc.hspeed = 20;
  A.pc.onGround = false;
  a.onKill({ xp: 4 });
  check('a kill at speed in the air fills the meter three times as fast', slow === 4 && Math.abs(a.meter - slow - 12) < 1e-9);
  check('the meter reads as a fraction of the next charge', Math.abs(a.meterFrac() - 16 / cost) < 0.01);
  A.pc.hspeed = 0;
  A.pc.onGround = true;
  check('nothing banked, nothing to send', a.sendAttack() === false && a.sent === 0);
  while (a.charges < 2) a.onKill({ xp: 10 });
  check('a full meter becomes a charge', a.charges === 2 && a.meter < cost);
  run(0.2);
  check('the rival sees the charges coming', b.rival.charges === 2);
  check('sending spends them all on the matching attack', a.sendAttack() === true && a.charges === 0 && a.sent === 1 && A.ui.toasts.some((t) => t.includes(ATTACKS[2].name)));
  la.pump();
  check('the rival is warned first', b.incoming.length === 1 && b.taken === 1 && B.ui.banners.includes('INCOMING') && B.enemies.spawned.length === 0);
  run(WAR.WARN + 0.2);
  const wave = B.enemies.spawned;
  check('then it arrives: a warded elite, marked as sent', wave.length === 1 && wave[0].type === 'lancer' && wave[0].elite && wave[0].affix === 'warded' && wave[0].sent === true && b.incoming.length === 0);
  check('the sender gets none of it', A.enemies.spawned.length === 0);

  // a full bank spills over by itself
  for (let i = 0; i < 400 && a.sent < 2; i++) a.onKill({ xp: 25 });
  la.pump();
  check('a fourth charge sends the first three on their way', a.sent === 2 && a.charges === 1 && b.incoming.length === 1 && b.incoming[0].tier === 3);
  run(WAR.WARN + 0.2);
  const pack = B.enemies.spawned.slice(1);
  check('three charges arrive as a volatile pack around one point', pack.length >= 4 && pack.every((e) => e.type === 'skitter' && e.affix === 'volatile' && e.sent) && new Set(pack.map((e) => e.x.toFixed(2) + e.z.toFixed(2))).size === pack.length);
  la.send({ t: 'atk', tier: 99 });
  la.pump();
  check('a nonsense attack is read as the biggest real one', b.incoming.length === 1 && b.incoming[0].tier === WAR.CHARGES);

  B.stageTime = 200;
  b.onDeath();
  check('the first to fall loses', b.decided && b.score.join() === '0,1');
  la.pump();
  check('and the other is told', a.decided && a.score.join() === '1,0' && A.ui.banners.includes('RIVAL DOWN') && a.incoming.length === 0);
  a.onKill({ xp: 25 });
  check('no charging after the bell', a.sendAttack() === false);
  run(3.5);
  check('both get the result', A.ended.won === true && B.ended.won === false && A.ended.info.rows.some((r) => r[0] === 'Attacks sent' && r[1] === 2) && B.ended.info.rows.some((r) => r[0] === 'Attacks taken' && r[1] === 3));
}

// ---------------------------------------------------------------- a rival who goes away
{
  let t = table();
  t.ready();
  t.run(4);
  t.B.versus.leave();
  t.la.pump();
  check('leaving a match hands it to the other player', t.A.ended && t.A.ended.won === true && /left/.test(t.A.ended.info.sub) && !t.A.ended.info.linked && t.B.versus.phase === 'off');
  t.A.versus.update(1);
  check('a finished match with no link stays quiet', t.A.versus.phase === 'over' && t.A.versus.again() === false);

  t = table();
  t.ready();
  t.run(4);
  for (let i = 0; i < 140; i++) t.A.versus.update(0.1); // B's game has stopped answering
  check('silence for long enough counts as leaving', t.A.ended && t.A.ended.won === true && t.A.versus.link === null);

  t = table();
  t.lb.close();
  t.la.pump();
  check('a rival lost in the lobby closes it with a reason', t.A.versus.phase === 'off' && t.A.versus.note.length > 0 && !t.A.ended);
  t.A.versus.setReady(true);
  t.A.versus.update(1);
  check('a closed lobby does nothing', t.A.versus.phase === 'off' && !t.A.versus.me.ready);
}

// ---------------------------------------------------------------- the real game's side of it
{
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const stand = (hero, seed) => {
    const g = Object.create(Game.prototype);
    const ch = CHARACTER_BY_ID[hero];
    const meta = defaultMeta();
    meta.shards = 5000;
    while (buyUpgrade(meta, 'hide'));
    buyUpgrade(meta, 'reroll');
    Object.assign(g, {
      state: 'play',
      save: { meta, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 } },
      rnd: mulberry32(seed),
      cheats: newCheats(),
      stats: baseStats(),
      pc: { mods: {}, pos: { x: 0, y: 0, z: 0 }, hurtT: 0 },
      audio: { play() {}, xp() {} },
      input: { label: (a) => a },
      fx: { number() {}, burst() {} },
      cam: { shake: 0 },
      dev: { voids: () => false },
      persist() {},
      ui: { tray: null, openTray(cfg) { this.tray = cfg; }, closeTray() { this.tray = null; }, buildBar() {}, toast() {}, banner() {} },
      drops: { xp: 0, gold: 0, power: 0 },
      director: { minutes: () => 3 },
      objects: { taggedKill() {} },
      stage: 0,
      kills: 0,
    });
    g.enemies = { died() {} };
    g.pickups = { dropXp: () => g.drops.xp++, dropGold: () => g.drops.gold++, dropPower: () => g.drops.power++ };
    g.versus = new Versus(g);
    g.resetRun(ch, true);
    g.vsMode = 'race';
    g.versus.seed = 4242;
    g.versus.phase = 'play';
    g.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    g.applyStats(true);
    return g;
  };
  const a = stand('rook', 1);
  const b = stand('rook', 999); // a different private seed: only the match seed may matter
  check('a match leaves the Workshop out', a.stats.maxHp === 125 && a.run.rerolls === 3 && a.run.revives === 0 && a.gold === 0, `${a.stats.maxHp} HP, ${a.run.rerolls} rerolls`);

  const cards = (g) => {
    g.level++;
    g.pendingLevels++;
    return g.levelUpCards();
  };
  const text = (set) => set.cards.map((c) => `${c.title}|${c.kind}|${c.rarity.id}|${c.lines.join(';')}`).join('\n');
  const ca = cards(a);
  const cb = cards(b);
  check('both players are offered the same level-up cards', text(ca) === text(cb) && ca.cards.length === 3, ca.cards.map((c) => c.title).join(', '));
  ca.onPick(0);
  cb.onPick(0);
  const ca2 = a.ui.tray || cards(a);
  const cb2 = b.ui.tray || cards(b);
  check('and the same again after the same pick', text(ca2) === text(cb2));
  ca2.foot.find((f) => f.action === 'reroll').onClick();
  cb2.foot.find((f) => f.action === 'reroll').onClick();
  check('a reroll gives both the same fresh set', text(a.ui.tray) === text(b.ui.tray) && text(a.ui.tray) !== text(ca2));
  a.ui.tray.onPick(1);
  b.ui.tray.onPick(2);
  a.offers.length = b.offers.length = 0;
  a.ui.tray = b.ui.tray = null;
  a.offerBoons();
  b.offerBoons();
  check('shrines offer both the same boons', text(a.ui.tray) === text(b.ui.tray) && a.ui.tray.title === 'SHRINE CHARGED');
  a.ui.tray = b.ui.tray = null;
  a.offers.length = b.offers.length = 0;
  a.offerItems('Prize chest', 3, 1);
  b.offerItems('Prize chest', 3, 1);
  check('and prize chests the same items', text(a.ui.tray) === text(b.ui.tray));
  const solo = stand('rook', 1);
  solo.vsMode = null;
  check('outside a match the dice are the run’s own', solo.dice('level2') === solo.rnd && a.dice('level2') !== a.rnd);

  // a death belongs to the match
  a.hp = 50;
  a.versus.outcome = (kind) => (a.vsOut = kind);
  a.die();
  check('dying in a match goes to the match, not to the death screen', a.vsOut === 'down' && a.state === 'play' && a.hp === 0);
  a.hp = 50;
  a.versus.phase = 'inter';
  a.hurtPlayer(30, null);
  check('nothing hurts between rounds', a.hp === 50);
  a.versus.phase = 'play';
  a.hurtPlayer(30, null);
  check('and it does again once the round is on', a.hp < 50);
  a.state = 'pause';
  a.hurtCd = 0;
  const before = a.hp;
  a.hurtPlayer(10, null);
  check('the menu is no shelter in a match', a.simLive() && a.hp < before);
  solo.state = 'pause';
  check('outside a match the menu still stops the game', !solo.simLive() && (solo.state = 'play') && solo.simLive());
  a.state = 'play';

  // what a rival sends pays XP and nothing else
  const foe = (o) => ({ alive: true, x: 0, y: 0, z: 0, h: 1, xp: 10, elite: true, boss: false, ...o });
  for (let i = 0; i < 30; i++) a.killEnemy(foe({ sent: true }), null);
  check('an elite a rival sent drops XP but no gold or power-ups', a.drops.xp === 30 && a.drops.gold === 0 && a.drops.power === 0 && a.kills === 30);
  a.killEnemy(foe({}), null);
  check('an elite of your own horde still pays out', a.drops.gold === 8);
  a.vsMode = 'war';
  a.versus.mode = 'war';
  a.stageTime = 0;
  a.pc.hspeed = 0;
  a.pc.onGround = true;
  a.killEnemy(foe({ xp: 3, elite: false }), null);
  check('in a war every kill feeds the meter', a.versus.meter === 3);

  const shards = a.save.meta.shards;
  a.runTime = 600;
  a.level = 30;
  const paid = a.finishRecords(true);
  check('a match is not recorded and pays nothing', paid.gain === 0 && paid.total === 0 && a.save.records.runs === 0 && a.save.records.bestKills === 0 && a.save.meta.shards === shards);
  solo.runTime = 600;
  solo.level = 30;
  solo.kills = 500;
  solo.loop = 0;
  check('the same run outside a match does pay', solo.finishRecords(false).gain > 0 && solo.save.records.runs === 1);
  check('xp still levels the hero in a match', (a.gainXp(xpForLevel(a.level) * 3), a.pendingLevels > 0));
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
