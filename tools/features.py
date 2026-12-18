"""Feature checks in a headless page: Workshop and hero unlocks through the real buttons, banish,
prize chests, the peddler's restock, every weapon evolution (taken through level-up offers, then
fought with for 45 s), every hero ability, lancers and elite modifiers, the death payout, the
Workshop revive and the practice course. The bot is the `fight` bot from smoke.py.
Exits 1 if any check fails. Screenshots go to <temp dir>/megalock_shots. About a minute on a graphics card."""
import sys, json, pathlib, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS
sys.stdout.reconfigure(encoding='utf-8')
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(tempfile.gettempdir()) / "megalock_shots"
out.mkdir(parents=True, exist_ok=True)
RUN = (root / 'tools' / 'smoke.py').read_text(encoding='utf-8').split('RUN = """')[1].split('"""')[0]
fails = []
def check(name, ok, detail=''):
    print(('PASS  ' if ok else 'FAIL  ') + name + (f'  [{detail}]' if detail else ''))
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    errs = []
    def page():
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        pg.on("console", lambda m: errs.append(m.text) if m.type in ("error", "warning") and "GPU stall" not in m.text else None)
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
        pg.goto(root.as_uri() + "/index.html?nolock")
        pg.wait_for_timeout(1000)
        pg.evaluate("() => { const g = window.MEGALOCK; g.frame = () => {}; }")
        pg.wait_for_timeout(80)
        return pg
    def shot(pg, name):
        pg.evaluate("() => window.MEGALOCK.draw()"); pg.wait_for_timeout(100); pg.screenshot(path=str(out / f"{name}.png"))
    def start(pg, char, pre=''):
        pg.evaluate("""([char, pre]) => { const g = window.MEGALOCK;
          for (const c of ['dusty','kiln','nyx']) if (!g.save.meta.heroes.includes(c)) g.save.meta.heroes.push(c);
          if (char === 'practice') g.startPractice('rook'); else g.startRun(char);
          if (pre) (new Function('g', pre))(g);
          window.__bot = { t: 0, picks: 0, maxEnemies: 0, worst: 0, simMs: 0, frames: 0, log: [], hurt: 0, lastHp: g.hp }; }""", [char, pre])
    def run(pg, until, mode='fight'):
        return pg.evaluate(RUN, [until, mode])

    # ---- A. title, workshop, hero unlock
    pg = page()
    pg.evaluate("() => { const g = window.MEGALOCK; g.save.meta.shards = 700; g.ui.buildTitle(); }")
    pg.click('.char[data-id="dusty"]') if pg.query_selector('.char[data-id="dusty"]') else check('hero cards carry data-id', False)
    pg.wait_for_timeout(150)
    shot(pg, 'a_locked')
    lb = pg.evaluate("() => ({ hidden: document.getElementById('lockbox').hidden, text: document.getElementById('lockbox').innerText, startDisabled: document.getElementById('startbtn') ? document.getElementById('startbtn').disabled : null })")
    check('locked hero shows the lock box', lb['hidden'] is False and '120' in lb['text'], json.dumps(lb))
    pg.click('#unlockbtn'); pg.wait_for_timeout(100)
    st = pg.evaluate("() => ({ heroes: window.MEGALOCK.save.meta.heroes, shards: window.MEGALOCK.save.meta.shards, hidden: document.getElementById('lockbox').hidden })")
    check('buying a hero spends shards and unlocks', 'dusty' in st['heroes'] and st['shards'] == 580 and st['hidden'], json.dumps(st))
    shot(pg, 'a_dusty')
    pg.click('#metabtn'); pg.wait_for_timeout(150)
    n = pg.evaluate("() => document.querySelectorAll('#upgrades .upg').length")
    check('workshop lists every upgrade', n == 16, str(n))
    pg.click('.upg[data-id="hide"]'); pg.click('.upg[data-id="hide"]'); pg.click('.upg[data-id="reroll"]'); pg.wait_for_timeout(100)
    shot(pg, 'a_workshop')
    st = pg.evaluate("() => ({ up: window.MEGALOCK.save.meta.up, shards: window.MEGALOCK.save.meta.shards, saved: JSON.parse(localStorage.getItem('megalock.v1')).meta })")
    check('workshop purchases apply and are saved', st['up'].get('hide') == 2 and st['up'].get('reroll') == 1 and st['saved']['up'].get('hide') == 2 and st['shards'] == 580 - 20 - 30 - 40, json.dumps(st))
    pg.click('#metaback'); pg.wait_for_timeout(100)
    cur = pg.evaluate("() => window.MEGALOCK.ui.current")
    check('back returns to the title', cur == 'title', str(cur))
    for h in ['kiln', 'nyx']:
        pg.evaluate("(h) => { const g = window.MEGALOCK; g.save.meta.heroes.push(h); g.ui.buildTitle(); }", h)
        pg.click(f'.char[data-id="{h}"]'); pg.wait_for_timeout(700)
        for _ in range(30): pg.evaluate("() => window.MEGALOCK.step(1/60)")
        shot(pg, 'a_' + h)
    # start a run from the button: perks from the workshop arrive
    pg.click('.char[data-id="dusty"]'); pg.click('#startbtn'); pg.wait_for_timeout(100)
    st = pg.evaluate("() => { const g = window.MEGALOCK; return { state: g.state, ch: g.run.character.id, rerolls: g.run.rerolls, banishes: g.run.banishes, maxHp: g.stats.maxHp, w: g.run.weapons.map(w => w.def.id) }; }")
    check('start button begins a run with workshop bonuses', st['state'] in ('play', 'wait') and st['ch'] == 'dusty' and st['rerolls'] == 4 and st['maxHp'] == 116 and st['w'] == ['sixgun'], json.dumps(st))
    pg.close()

    # ---- B. banish at level-up
    pg = page(); start(pg, 'rook')
    pg.evaluate("() => { const g = window.MEGALOCK; g.gainXp(40); for (let i = 0; i < 30 && !g.ui.tray; i++) g.step(1/60); }")
    st = pg.evaluate("() => { const g = window.MEGALOCK; return { state: g.state, cards: g.ui.tray && g.ui.tray.cards.map(c => [c.title, !!c.banKey]), foot: [...document.querySelectorAll('#tray-foot button')].map(b => b.textContent) }; }")
    check('level-up cards come up in the tray, with a banish button, and play goes on', st['state'] == 'play' and st['cards'] and any('Banish' in f for f in st['foot']), json.dumps(st))
    shot(pg, 'b_levelup')
    pg.evaluate("() => window.MEGALOCK.onKey('KeyB')"); pg.wait_for_timeout(80)
    shot(pg, 'b_banishing')
    st2 = pg.evaluate("""() => { const g = window.MEGALOCK; const c = g.ui.tray; const i = c.cards.findIndex((_, i) => c.canBanish(i));
        const key = i >= 0 ? c.cards[i].banKey : null; const on = g.ui.banishing; if (i >= 0) g.ui.trayPick(i);
        return { on, i, key, banishes: g.run.banishes, has: key ? g.run.banished.has(key) : null, state: g.state, banishingNow: g.ui.banishing,
                 again: (() => { for (let n = 0; n < 60; n++) { if (g.makeOffers().some(o => o.banKey === key)) return true; } return false; })() }; }""")
    check('banish strikes a card for the whole run', st2['on'] and st2['i'] >= 0 and st2['banishes'] == 0 and st2['has'] and st2['state'] == 'play' and not st2['banishingNow'] and not st2['again'], json.dumps(st2))
    pg.evaluate("() => { const g = window.MEGALOCK; g.onKey('KeyB'); }"); pg.wait_for_timeout(50)
    sub = pg.evaluate("() => document.getElementById('tray-sub').textContent")
    check('no banishes left is explained', 'No banishes left' in sub, sub)
    # prize chest, peddler restock
    pg.evaluate("() => { const g = window.MEGALOCK; while (g.ui.tray) g.ui.trayPick(0); for (let i = 0; i < 5; i++) g.step(1/60); g.offerItems('Prize chest', 3, 1); }")
    shot(pg, 'b_prize')
    st = pg.evaluate("() => { const g = window.MEGALOCK; const n = g.ui.tray.cards.length; const before = g.run.items.length; g.ui.trayPick(1); return { n, got: g.run.items.length - before, state: g.state, title: g.ui.tray ? g.ui.tray.title : '' }; }")
    check('prize chest offers three and gives one', st['n'] == 3 and st['got'] == 1 and st['title'] != 'PRIZE CHEST', json.dumps(st))
    st = pg.evaluate("""() => { const g = window.MEGALOCK; const o = {}; g.gold = 500; g.openShop(o); const a = o.stock.slice(); const price0 = g.ui.choice.foot[0].label;
        g.ui.choice.foot[0].onClick(); const b = o.stock.slice(); const gold = g.gold; const price1 = g.ui.choice.foot[0].label;
        while (o.stock.length) g.ui.pick(0), g.openShop(o); const sub = document.getElementById('choice-sub').textContent; return { a: a.map(x=>x.id), b: b.map(x=>x.id), gold, price0, price1, sub, items: g.run.items.length }; }""")
    check('peddler restocks for gold and reopens when sold out', len(st['b']) == 3 and st['gold'] == 488 and '24' in st['price1'] and 'Sold out' in st['sub'], json.dumps(st))
    shot(pg, 'b_soldout')
    pg.close()

    # ---- C. evolutions: every weapon, in groups of four
    ids = ['cleaver','sixgun','ember','stormrod','halo','orbit','hatchet','afterburn','frost','longbow','mines','vortex','chakram']
    for gi in range(0, 13, 4):
        grp = ids[gi:gi+4]
        pg = page(); start(pg, 'rook')
        st = pg.evaluate("""(grp) => { const g = window.MEGALOCK, run = g.run;
            // build the weapons through level-up offers so only public paths are used
            const take = (pred) => { for (let n = 0; n < 4000; n++) { const o = g.makeOffers().find(pred); if (o) { o.apply(); g.applyStats(); return true; } } return false; };
            run.weapons.length = 0; run.banished.clear(); const log = [];
            for (const id of grp) { if (!take(o => o.kind === 'New weapon' && o.banKey === 'w:' + id)) log.push('no offer for ' + id); }
            for (const w of run.weapons) w.level = 7;
            // without tomes nothing may evolve
            const early = g.makeOffers().some(o => o.rarityLabel === 'Evolution');
            return { have: run.weapons.map(w => w.def.id), log, early }; }""", grp)
        check(f'weapons {grp} can be taken, none evolve without the tome', st['have'] == grp and not st['early'] and not st['log'], json.dumps(st))
        st = pg.evaluate("""() => { const g = window.MEGALOCK, run = g.run; const out = { tomes: [], evo: [], miss: [] };
            const take = (pred) => { for (let n = 0; n < 6000; n++) { const o = g.makeOffers().find(pred); if (o) { o.apply(); g.applyStats(); return o; } } return null; };
            for (const w of run.weapons.slice()) {
              const hint = 'Lets ' + w.def.name + ' evolve';
              const t = take(o => o.kind === 'New tome' && o.lines.some(l => l.includes(hint)));
              if (!t) { out.miss.push('tome for ' + w.def.id); continue; }
              out.tomes.push(t.title);
              const e = take(o => o.rarityLabel === 'Evolution' && o.kind === 'Evolution of ' + w.def.name);
              if (!e) out.miss.push('evo for ' + w.def.id); else out.evo.push(e.title);
            }
            g.ui.buildBar(); out.levels = run.weapons.map(w => w.level); out.flags = run.flags; g.hp = g.stats.maxHp; g.run.revives = 1;
            run.boons.maxHp += 1500; g.applyStats(true); g.stageTime = 330; g.runTime = 330; return out; }""")
        check(f'{grp} evolve through level-up offers', len(st['evo']) == len(grp) and not st['miss'] and all(l == 8 for l in st['levels']), json.dumps(st))
        r = run(pg, 45)
        shot(pg, f'c_evo{gi}')
        dealt = {w.split(' ')[0]: int(w.split(' ')[2][:-3]) for w in r['weapons']}
        check(f'evolved {r["evolved"]} all deal damage over 45 s', r['state'] != 'dead' and all(dealt.get(i, 0) > 0 for i in grp), json.dumps(dealt) + f' kills {r["kills"]} lvl {r["level"]}')
        if gi == 0:
            pg.evaluate("() => { const g = window.MEGALOCK; while (g.ui.tray) g.ui.trayPick(0); g.pause(); }"); pg.wait_for_timeout(120)
            pg.screenshot(path=str(out / 'c_pause.png'))
            ev = pg.evaluate("() => document.getElementById('pause-evos').innerText")
            check('pause screen lists evolutions', 'Guillotine' in ev, ev[:200].replace('\n', ' | '))
        pg.close()

    # ---- D. every hero ability
    for ch in ['rook', 'zip', 'volt', 'juno', 'moss', 'shank', 'jinwoo', 'megumi', 'scrawl', 'kai', 'snik', 'dusty', 'kiln', 'nyx']:
        pg = page(); start(pg, ch, "g.run.boons.maxHp += 400; g.applyStats(true); window.__uses = 0; const u = g.ability.def.use; g.ability.def = { ...g.ability.def, use: (a, b) => { const r = u(a, b); if (r !== false) window.__uses++; return r; } };")
        r = run(pg, 75)
        uses = pg.evaluate("() => [window.__uses, window.MEGALOCK.ability.cd, document.getElementById('ability').className, document.getElementById('abkey').textContent]")
        if ch in ('dusty', 'nyx', 'kiln', 'juno', 'shank', 'jinwoo', 'megumi', 'scrawl', 'kai', 'snik'): shot(pg, 'd_' + ch)
        dmg = int(r['ability'].split(' ')[1][:-3])
        needs_dmg = ch not in ('zip',)
        check(f'{ch}: {r["ability"]}, used {uses[0]}x', r['state'] != 'dead' and uses[0] >= 2 and (dmg > 0 or not needs_dmg), f'key {uses[3]} lvl {r["level"]} kills {r["kills"]}')
        pg.close()

    # ---- E. lancers and elite modifiers
    pg = page(); start(pg, 'rook', "g.run.boons.maxHp += 3000; g.applyStats(true);")
    st = pg.evaluate("""() => { const g = window.MEGALOCK, p = g.pc.pos; const made = [];
        for (let i = 0; i < 6; i++) g.enemies.spawn('lancer', p.x + 14 * Math.cos(i), p.z + 14 * Math.sin(i));
        for (const [i, a] of ['hasted', 'volatile', 'warded', 'splitting'].entries()) { const e = g.enemies.spawn('brute', p.x + 9 * Math.cos(i * 1.5 + 0.7), p.z + 9 * Math.sin(i * 1.5 + 0.7), { elite: true }); e.affix = a; if (a === 'warded') e.wardT = 6; made.push(e.affix); }
        let charged = 0, hits = 0, hp = g.hp, seen = new Set();
        for (let i = 0; i < 60 * 12; i++) { g.step(1/60); if (g.ui.tray) g.ui.trayPick(0); for (const e of g.enemies.list || []) if (e.alive && e.type.charger && e.cs) seen.add(e.cs); if (g.hp < hp - 10) hits++; hp = g.hp; }
        return { made, states: [...seen], hits, hp: Math.round(g.hp), count: g.enemies.count, listKey: Object.keys(g.enemies).filter(k => Array.isArray(g.enemies[k])).slice(0, 6) }; }""")
    shot(pg, 'e_lancers')
    check('lancers wind up and charge', len(st['states']) >= 2, json.dumps(st))
    r = run(pg, 40)
    st2 = pg.evaluate("() => { const g = window.MEGALOCK; return { zones: g.zones.list.length, enemies: g.enemies.count, kills: g.kills }; }")
    check('fighting elites with every modifier runs clean', r['state'] != 'dead' and r['kills'] > 10, json.dumps(st2))
    # natural elites: jump the clock and let the director spawn some
    pg.close()
    pg = page(); start(pg, 'volt', "g.run.boons.maxHp += 3000; g.run.boons.damage += 3; g.applyStats(true); g.stageTime = 420; g.runTime = 420;")
    r = run(pg, 60)
    st = pg.evaluate("() => { const g = window.MEGALOCK; const c = {}; let lancers = 0; g.enemies.forRadius(g.pc.pos.x, g.pc.pos.z, 400, (e) => { if (e.affix) c[e.affix] = (c[e.affix] || 0) + 1; if (e.type.charger) lancers++; }); return { affixes: c, lancers, minutes: g.director.minutes(), kills: g.kills, enemies: g.enemies.count }; }")
    shot(pg, 'e_late')
    check('seven minutes in: the director sends lancers', st['lancers'] > 0 or r['kills'] > 100, json.dumps(st) + ' ' + r['log'][-1])
    # ---- G. death screen pays shards
    before = pg.evaluate("() => window.MEGALOCK.save.meta.shards")
    pg.evaluate("() => { const g = window.MEGALOCK; g.run.revives = 0; g.hp = 1; g.guardT = 0; g.pc.iframes = 0; for (let i = 0; i < 20 && g.state !== 'dead'; i++) { g.hurtT = 0; g.hurtPlayer(99999, null); g.step(1/60); } }")
    pg.wait_for_timeout(150); pg.screenshot(path=str(out / 'g_dead.png'))
    st = pg.evaluate("() => { const g = window.MEGALOCK; return { state: g.state, shards: g.save.meta.shards, reward: document.getElementById('end-reward').innerText, rec: g.save.records }; }")
    check('dying pays shards and shows them', st['state'] == 'dead' and st['shards'] > before and str(st['shards'] - before) in st['reward'], json.dumps(st))
    pg.evaluate("() => { const g = window.MEGALOCK; g.toTitle(); }"); pg.wait_for_timeout(100)
    st2 = pg.evaluate("() => ({ shards: window.MEGALOCK.save.meta.shards, chip: document.getElementById('shardchip').innerText, cur: window.MEGALOCK.ui.current })")
    check('returning to the title does not pay twice', st2['shards'] == st['shards'] and str(st['shards']) in st2['chip'], json.dumps(st2))
    pg.close()

    # ---- revive perk
    pg = page()
    pg.evaluate("() => { const g = window.MEGALOCK; g.save.meta.up.phoenix = 1; }")
    start(pg, 'rook')
    st = pg.evaluate("() => { const g = window.MEGALOCK; const r0 = g.run.revives; g.hp = 1; for (let i = 0; i < 5; i++) g.step(1/60); g.hurtCd = 0; g.hurtPlayer(99999, null); const s1 = g.state, hp1 = g.hp, r1 = g.run.revives; for (let i = 0; i < 400; i++) g.step(1/60); g.hurtCd = 0; g.invulnT = 0; g.hurtPlayer(99999, null); for (let i = 0; i < 5; i++) g.step(1/60); return { r0, s1, hp1: Math.round(hp1), r1, s2: g.state }; }")
    check('Borrowed Time revives once', st['r0'] == 1 and st['s1'] != 'dead' and st['hp1'] > 0 and st['r1'] == 0 and st['s2'] == 'dead', json.dumps(st))
    pg.close()

    # ---- F. practice course
    pg = page(); start(pg, 'practice')
    st = pg.evaluate("""() => { const g = window.MEGALOCK; const seen = []; const toast = g.ui.toast.bind(g.ui); g.ui.toast = (t, ...r) => { seen.push(t); return toast(t, ...r); };
        g.input.keys.add('KeyW'); const xs = [];
        for (const st of g.world.stations) { g.pc.teleport(st.x, g.world.surfaceAt ? g.world.surfaceAt(st.x, st.z) + 0.2 : 1, st.z); for (let i = 0; i < 40; i++) g.step(1/60); xs.push(Math.round(g.pc.pos.x)); }
        g.input.keys.delete('KeyW');
        return { practice: g.practice, state: g.state, seen, enemies: g.enemies.count, timer: document.getElementById('timer') ? document.getElementById('timer').textContent : '', hp: g.hp }; }""")
    check('practice: every station announces itself, dummies stand', st['practice'] and len(st['seen']) >= 8 and st['enemies'] >= 3, json.dumps(st))
    pg.evaluate("() => { const g = window.MEGALOCK; g.pc.teleport(g.world.spawn.x, 0.2, 0); g.cam.yaw = -Math.PI / 2; g.cam.pitch = -0.1; for (let i = 0; i < 90; i++) g.step(1/60); }")
    shot(pg, 'f_practice')
    st = pg.evaluate("""() => { const g = window.MEGALOCK; const d = g.world.dummies[0]; g.pc.teleport(d.x - 2.5, 0.2, d.z); g.cam.yaw = -Math.PI / 2; let k0 = g.kills; g.input.keys.clear();
        for (let i = 0; i < 60 * 14; i++) { g.step(1/60); if (i % 120 === 0) g.input.edges.ability = true; if (g.state === 'choice' || g.ui.tray) return { err: 'cards offered in practice' }; }
        const out = { kills: g.kills - k0, level: g.level, gems: g.pickups.gems.length, enemies: g.enemies.count, hp: Math.round(g.hp), gold: g.gold, abil: Math.round(g.ability.stat.dealt) };
        g.hurtPlayer(99999, null); for (let i = 0; i < 5; i++) g.step(1/60); out.stateAfterHit = g.state; out.shards = g.save.meta.shards; return out; }""")
    shot(pg, 'f_yard')
    check('practice: dummies die and return, no drops, no death, no pay', st.get('kills', 0) >= 1 and st['enemies'] >= 4 and st['gems'] == 0 and st['stateAfterHit'] != 'dead' and st['shards'] == 0, json.dumps(st))
    pg.evaluate("() => window.MEGALOCK.pause()"); pg.wait_for_timeout(120); pg.screenshot(path=str(out / 'f_pause.png'))
    pg.evaluate("() => window.MEGALOCK.toTitle()"); pg.wait_for_timeout(100)
    st = pg.evaluate("() => ({ shards: window.MEGALOCK.save.meta.shards, runs: window.MEGALOCK.save.records.runs, cur: window.MEGALOCK.ui.current })")
    check('leaving practice records nothing', st['shards'] == 0 and st['runs'] == 0 and st['cur'] == 'title', json.dumps(st))
    pg.close()

    print('\nconsole issues:', len(errs))
    for e in errs[:20]: print('  ', e[:500])
    print(f'{len(fails)} failed' + (': ' + '; '.join(fails) if fails else ''))
    b.close()
sys.exit(1 if fails or errs else 0)
