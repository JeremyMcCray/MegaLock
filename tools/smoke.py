"""Headless smoke test: loads the bundled game, plays it with a simple bot, takes screenshots.

Usage: python3 tools/smoke.py [--secs 60] [--char rook|...|practice] [--bot hop|walk|stand] [--shots 30,60] [--eval "js"]
  --shots  game-times (seconds) at which to save <out>/t<sec>.png
  --out    where screenshots go (default: <temp dir>/megalock_shots)
  --eval   JS run once before the bot starts (window.MEGALOCK is `g`), e.g. to grant weapons
The rAF loop is stopped and frames are stepped by hand, so the run takes seconds. Draws on the graphics card by default (see _gl.py)."""
import sys, json, time, pathlib, argparse, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS

ap = argparse.ArgumentParser()
ap.add_argument('--secs', type=float, default=60)
ap.add_argument('--char', default='rook')
ap.add_argument('--bot', default='hop')
ap.add_argument('--shots', default='')
ap.add_argument('--eval', default='')
ap.add_argument('--out', default=str(pathlib.Path(tempfile.gettempdir()) / 'megalock_shots'))
a = ap.parse_args()
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)

SETUP = """
async ([char, pre]) => {
  const g = window.MEGALOCK;
  g.frame = () => {};
  await new Promise(r => setTimeout(r, 60));
  // the locked heroes are opened for this page only, so any of them can be tested
  for (const c of ['dusty', 'kiln', 'nyx']) if (!g.save.meta.heroes.includes(c)) g.save.meta.heroes.push(c);
  if (char === 'practice') g.startPractice('rook'); else g.startRun(char);
  if (pre) (new Function('g', pre))(g);
  window.__bot = { t: 0, picks: 0, maxEnemies: 0, worst: 0, simMs: 0, frames: 0, log: [], hurt: 0, lastHp: g.hp };
}
"""
RUN = """
([until, mode]) => {
  const g = window.MEGALOCK, B = window.__bot, keys = g.input.keys, dt = 1/60;
  while (B.t < until) {
    if (g.state === 'dead') {
      // the win screen also parks the game in 'dead'; press "Keep going" so soak runs reach the loop
      if (document.getElementById('end-title').textContent === 'RUN COMPLETE') { B.wins = (B.wins || 0) + 1; document.querySelector('#end-foot button').click(); continue; }
      break;
    }
    if (g.state === 'choice') {
      // the peddler: take the first card we can afford; if none, use the last footer button (Leave)
      const c = g.ui.choice, i = c.cards.findIndex(x => !x.disabled);
      if (i >= 0) g.ui.pick(i); else c.foot[c.foot.length - 1].onClick();
      if (++B.picks > 20000) break;
      continue;
    }
    // level-up, shrine and chest cards wait in the tray while play goes on: take the first, keep playing
    if (g.ui.tray) {
      const t = g.ui.tray;
      if (t.cards.length) g.ui.trayPick(0); else t.foot[t.foot.length - 1].onClick();
      if (++B.picks > 20000) break;
    }
    // optional scripted stage flow: summon the boss at __gateAt, take the portal 8 s after it dies,
    // repeat every __gateEvery seconds on the following stages
    { const gate = g.objects.gate, key = g.stage + g.loop * 10;
      if (B.stageKey !== key) { if (B.stageKey !== undefined) window.__gateAt = B.t + (window.__gateEvery || 1e9); B.stageKey = key; B.tp = false; B.portalAt = 0; }
      if (window.__gateAt && gate && B.t > window.__gateAt && !B.tp && !gate.portal && !g.enemies.boss) { g.pc.teleport(gate.x + 3, gate.y + 0.2, gate.z); B.tp = true; }
      if (gate && gate.portal) { if (!B.portalAt) B.portalAt = B.t; if (B.t > B.portalAt + 8) { g.pc.teleport(gate.x + 1, gate.y + 0.2, gate.z); g.objects.update(0.01); g.input.edges.interact = true; } } }
    if (mode === 'hop') {
      keys.add('KeyW'); keys.add('Space');
      g.cam.yaw += dt * 0.5;
      const ph = B.t % 6;
      if (ph > 2 && ph < 2.05) g.input.edges.dash = true;
      if (ph > 2.4 && ph < 2.45) g.input.edges.jump = true;
      if (ph > 4 && ph < 5) keys.add('KeyC'); else keys.delete('KeyC');
      if (ph > 3 && ph < 3.6) { keys.add('KeyD'); g.cam.yaw -= dt * 2.5; } else keys.delete('KeyD');
    } else if (mode === 'walk') {
      keys.add('KeyW'); g.cam.yaw += dt * 0.35;
    } else if (mode === 'fight') {
      // rough stand-in for a player: go for gems, lean away from anything close, circle, hop, dash out of trouble
      const p = g.pc.pos; let vx = 0, vz = 0, close = 0;
      let best = null, bd = 30 * 30;
      for (const gem of g.pickups.gems) { const d = (gem.x - p.x) ** 2 + (gem.z - p.z) ** 2; if (d < bd) { bd = d; best = gem; } }
      if (best) { const d = Math.sqrt(bd) || 1; vx += (best.x - p.x) / d; vz += (best.z - p.z) / d; }
      else { const e = g.enemies.nearest(p.x, p.z, 40); if (e) { const d = Math.hypot(e.x - p.x, e.z - p.z) || 1; if (d > 5) { vx += (e.x - p.x) / d; vz += (e.z - p.z) / d; } } }
      g.enemies.forRadius(p.x, p.z, 5.5, (e, d) => { const k = (5.5 - d) / 5.5 / (d || 1); vx -= (e.x - p.x) * k * 1.6; vz -= (e.z - p.z) * k * 1.6; vx += -(e.z - p.z) * k * 0.6; vz += (e.x - p.x) * k * 0.6; if (d < 2.2) close++; });
      if (g.enemies.boss) { const e = g.enemies.boss, d = Math.hypot(e.x - p.x, e.z - p.z) || 1; const want = 12; vx += (e.x - p.x) / d * (d - want) * 0.2 - (e.z - p.z) / d; vz += (e.z - p.z) / d * (d - want) * 0.2 + (e.x - p.x) / d; if (g.zones.list.some(z => z.type === 'shock' && Math.abs(Math.hypot(p.x - z.x, p.z - z.z) - z.r) < 5)) g.input.edges.jump = true; }
      if (vx || vz) { const want = Math.atan2(-vx, -vz); let d = want - g.cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); g.cam.yaw += d * 0.2; }
      keys.add('KeyW');
      if (close >= 2 && g.pc.stamina >= 1 && g.pc.dashT < 0) g.input.edges.dash = true;
      if ((B.t % 1.3) < 0.02) g.input.edges.jump = true;
      if (g.ability && g.ability.cd <= 0 && g.enemies.count > 3) g.input.edges.ability = true;
      const o = g.objects.focus; if (o && (o.type !== 'gate' || B.t > (window.__gateAt || 1e9))) g.input.edges.interact = true;
    } else if (mode === 'kite') {
      // run from the nearest enemy, dash when something is close
      const p = g.pc.pos, e = g.enemies.nearest(p.x, p.z, 14);
      keys.add('KeyW');
      if (e) { const away = Math.atan2(-(p.x - e.x), -(p.z - e.z)); let d = away - g.cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); g.cam.yaw += d * 0.08 + 0.01;
        if (Math.hypot(e.x - p.x, e.z - p.z) < 3 && g.pc.stamina >= 1) g.input.edges.dash = true; }
      else g.cam.yaw += dt * 0.3;
    }
    const a = performance.now();
    g.step(dt);
    const b = performance.now() - a;
    B.simMs += b; B.frames++; B.worst = Math.max(B.worst, b);
    B.maxEnemies = Math.max(B.maxEnemies, g.enemies.count);
    if (g.hp < B.lastHp - 0.5) B.hurt += B.lastHp - g.hp;
    B.lastHp = g.hp;
    B.t += dt;
    if (Math.floor(B.t) !== Math.floor(B.t - dt) && Math.floor(B.t) % (window.__logEvery || 30) === 0)
      B.log.push(`t=${Math.floor(B.t)} st=${g.stage} loop=${g.loop} wins=${B.wins || 0} boss=${g.enemies.boss ? Math.round(g.enemies.boss.hp) : '-'} lvl=${g.level} hp=${Math.round(g.hp)}/${Math.round(g.stats.maxHp)} kills=${g.kills} enemies=${g.enemies.count} gold=${Math.floor(g.gold)} gems=${g.pickups.gems.length} hurt=${Math.round(B.hurt)}`);
  }
  g.draw();
  return { state: g.state, t: +B.t.toFixed(1), level: g.level, kills: g.kills, hp: Math.round(g.hp), picks: B.picks, maxEnemies: B.maxEnemies,
           avgMs: +(B.simMs / Math.max(1, B.frames)).toFixed(3), worstMs: +B.worst.toFixed(1),
           weapons: g.run.weapons.map(w => `${w.def.id} L${w.level} ${Math.round(w.dealt)}dmg`), tomes: g.run.tomes.map(x => `${x.def.id} L${x.level}`),
           ability: `${g.ability.def.id} ${Math.round(g.ability.stat.dealt)}dmg ${g.ability.stat.kills}k`, evolved: g.run.weapons.filter(w => w.evo).map(w => w.evo.name),
           shards: g.save.meta.shards, items: g.run.items.map(i => i.def.id), top: +g.run.topSpeed.toFixed(1), log: B.log };
}
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    pg = b.new_page(viewport={"width": 1280, "height": 720})
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type in ("error", "warning") and "GPU stall" not in m.text else None)
    pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
    pg.goto(root.as_uri() + "/index.html?nolock")
    pg.wait_for_timeout(1200)
    pg.screenshot(path=str(out / "title.png"))
    pg.evaluate(SETUP, [a.char, a.eval])
    marks = sorted(float(x) for x in a.shots.split(',') if x) + [a.secs]
    t0 = time.time()
    res = None
    for m in marks:
        res = pg.evaluate(RUN, [min(m, a.secs), a.bot])
        pg.wait_for_timeout(120)
        pg.screenshot(path=str(out / f"t{int(m)}.png"))
        if res["state"] == "dead": break
    print(json.dumps(res, indent=1))
    print("wall seconds", round(time.time() - t0, 1), "| console issues:", len(errs))
    for e in errs[:15]: print("  ", e[:400])
    b.close()
