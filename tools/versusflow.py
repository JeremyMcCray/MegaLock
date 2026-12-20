"""Versus check: two headless pages of one browser, linked the way two windows on one PC are
("Link windows"). Plays a Seed Race and then a Horde War through the real screens: the lobby, the
countdown, rounds won by a boss kill and lost by a death, the result screen, a rematch, the attack
meter, the send key and an attack arriving on the other page. The real frame loop runs in both.
Exits 1 if any check fails. Screenshots go to <temp dir>/megalock_shots. Under a minute on a
graphics card (see _gl.py). The direct browser-to-browser link (match codes) is not covered here:
it needs two machines, or at least two browsers, to mean anything."""
import sys, json, pathlib, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS
sys.stdout.reconfigure(encoding='utf-8')
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(tempfile.gettempdir()) / "megalock_shots"
out.mkdir(parents=True, exist_ok=True)
fails = []
def check(name, ok, detail=''):
    print(('PASS  ' if ok else 'FAIL  ') + name + (f'  [{detail}]' if detail else ''))
    if not ok: fails.append(name)

V = "() => { const g = MEGALOCK, v = g.versus; return { phase: v.phase, host: v.host, mode: v.mode, seed: v.seed, round: v.round, score: v.score, state: g.state, vs: g.vsMode, stage: g.stage, world: g.world.seed, theme: g.world.theme.name, ghost: v.ghost.show, them: v.them, charges: v.charges, sent: v.sent, taken: v.taken, gate: !!g.objects.gate, hp: g.hp, time: g.runTime, note: v.note }; }"
KILL_BOSS = "() => { const g = MEGALOCK; g.summonBoss(g.objects.gate); g.killEnemy(g.enemies.boss, null); }"

with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    ctx = b.new_context(viewport={"width": 1280, "height": 720})  # one context: the two pages share a BroadcastChannel
    errs = []
    def page(tag):
        pg = ctx.new_page()
        pg.on("console", lambda m: errs.append(f"{tag}: {m.text}") if m.type in ("error", "warning") and "GPU stall" not in m.text else None)
        pg.on("pageerror", lambda e: errs.append(f"{tag}: PAGEERROR {e}"))
        pg.goto(root.as_uri() + "/index.html?nolock")
        pg.wait_for_timeout(1000)
        pg.evaluate("() => { MEGALOCK.settings.gfx = 1; MEGALOCK.settings.gfxAuto = false; MEGALOCK.applySettings(); }")
        return pg
    def st(pg): return pg.evaluate(V)
    def until(pg, cond, ms=8000):
        try:
            pg.wait_for_function("() => { const g = MEGALOCK, v = g.versus; return " + cond + "; }", timeout=ms)
            return True
        except Exception:
            return False
    def both(cond, ms=8000): return until(P1, cond, ms) and until(P2, cond, ms)

    P1, P2 = page('one'), page('two')

    # ---- linking up and the lobby
    P1.click('#vsbtn'); P2.click('#vsbtn'); P1.wait_for_timeout(150)
    check('the versus screen opens from the title', P1.evaluate("() => MEGALOCK.ui.current") == 'versus' and P1.locator('#vs-local').count() == 1)
    P1.screenshot(path=str(out / 'v_connect.png'))
    P1.click('#vs-local'); P1.wait_for_timeout(200)
    check('one window alone waits for the other', 'Looking for the other window' in P1.inner_text('#vs-body'))
    P2.click('#vs-local')
    check('two windows link into a lobby', both("v.phase === 'lobby' && v.them.here"), json.dumps([st(P1)['phase'], st(P2)['phase']]))
    H, J = (P1, P2) if st(P1)['host'] else (P2, P1)
    check('one page is the host and the other is not', st(H)['host'] and not st(J)['host'])
    J.click('#vs-body [data-hero="dusty"]')
    check('the host sees the hero the joiner picked, a locked one included', until(H, "v.them.hero === 'dusty'") and 'Dusty' in H.inner_text('#vs-body'))
    check('the joiner cannot pick the mode', J.locator('#vs-body [data-mode="war"]').is_disabled())
    # a lobby opens on co-op: the host picks the race, and the joiner's lobby follows
    H.click('#vs-body [data-mode="race"]')
    check('the host picks a Seed Race and the joiner sees it', until(J, "v.mode === 'race'"))
    H.screenshot(path=str(out / 'v_lobby.png'))
    J.click('#vs-ready')
    check('the host is told the joiner is ready', until(H, "v.them.ready") and 'Your rival is ready' in H.inner_text('#vs-body'))
    H.click('#vs-ready')

    # ---- a Seed Race
    check('both readied: the match starts frozen on both pages', both("v.phase === 'count' && g.state === 'play'"))
    a, c = st(H), st(J)
    check('same mode, same seed, same map', a['mode'] == 'race' and a['seed'] == c['seed'] and a['world'] == c['world'] and a['gate'], json.dumps([a['world'], c['world']]))
    check('the countdown is on screen', H.inner_text('#vs-count').strip() in ('1', '2', '3') and H.evaluate("() => document.getElementById('vs').classList.contains('on')"))
    check('then the round is on', both("v.phase === 'play'", 6000))
    H.wait_for_timeout(700)
    check('each page draws the other player as a ghost', st(H)['ghost'] and st(J)['ghost'] and H.evaluate("() => !!MEGALOCK.ghostModel && MEGALOCK.ghostModel.group.visible"))
    H.screenshot(path=str(out / 'v_race.png'))
    H.evaluate(KILL_BOSS)
    check('a boss kill takes the round on both pages', both("v.phase === 'inter'") and st(H)['score'] == [1, 0] and st(J)['score'] == [0, 1], json.dumps([st(H)['score'], st(J)['score']]))
    check('after the break both are in round two on the next stage', both("v.phase === 'play' && v.round === 1", 14000) and st(H)['stage'] == 1 and st(H)['world'] == st(J)['world'] and st(H)['theme'] == st(J)['theme'])
    check('health is back for the new round', st(J)['hp'] > 50)
    J.evaluate(KILL_BOSS)
    check('one round each', both("v.phase === 'inter'") and st(H)['score'] == [1, 1])
    check('round three', both("v.phase === 'play' && v.round === 2", 14000))
    H.evaluate("() => MEGALOCK.die()")
    check('a death gives the last round away and the match ends', both("v.phase === 'over' && g.state === 'dead'", 9000))
    check('one page says defeat and the other victory', H.inner_text('#end-title') == 'DEFEAT' and J.inner_text('#end-title') == 'VICTORY', json.dumps([H.inner_text('#end-title'), J.inner_text('#end-title')]))
    check('nothing was recorded or paid', H.evaluate("() => MEGALOCK.save.records.runs + MEGALOCK.save.meta.shards") == 0 and J.evaluate("() => MEGALOCK.save.records.runs + MEGALOCK.save.meta.shards") == 0 and 'not recorded' in H.inner_text('#end-reward'))
    J.screenshot(path=str(out / 'v_result.png'))

    # ---- a rematch as a Horde War
    J.click('#end-foot button:has-text("Back to lobby")'); H.click('#end-foot button:has-text("Back to lobby")')
    check('both are back in the lobby on the same link', both("v.phase === 'lobby' && v.them.here"))
    H.click('#vs-body [data-mode="war"]')
    check('the joiner follows the host to the new mode', until(J, "v.mode === 'war'"))
    J.click('#vs-ready'); H.click('#vs-ready')
    check('the war starts', both("v.phase === 'play' && g.vsMode === 'war'", 9000))
    a, c = st(H), st(J)
    check('one map for both and no boss gate on it', a['world'] == c['world'] and not a['gate'] and not c['gate'])
    H.evaluate("() => { const g = MEGALOCK, p = g.pc.pos; for (let i = 0; i < 400 && g.versus.charges < 1; i++) g.killEnemy(g.enemies.spawn('grub', p.x + 6, p.z), null); }")
    check('kills bank a charge', st(H)['charges'] == 1)
    H.wait_for_timeout(250)
    check('the meter and the send key are on screen', 'Lancer pack' in H.inner_text('#vs-next'), H.inner_text('#vs-next'))
    H.keyboard.press('KeyG'); H.wait_for_timeout(300)
    check('the send key spends it', st(H)['sent'] == 1 and st(H)['charges'] == 0)
    check('the rival is warned', until(J, "v.taken === 1"))
    check('and then the lancers arrive, marked as sent', until(J, "g.enemies.list.filter((e) => e.alive && e.sent && e.type.id === 'lancer').length >= 3", 6000))
    J.screenshot(path=str(out / 'v_war.png'))
    H.evaluate("() => MEGALOCK.pause()"); t0 = st(H)['time']; H.wait_for_timeout(600); s = st(H)
    check('the menu does not stop a match', s['state'] == 'pause' and s['time'] > t0 + 0.3 and H.inner_text('#pause-title') == 'MATCH MENU', f"{t0:.2f} -> {s['time']:.2f}")
    H.evaluate("() => MEGALOCK.resume()"); H.wait_for_timeout(200)
    J.evaluate("() => MEGALOCK.die()")
    check('the first to fall loses the war', both("v.phase === 'over'", 9000) and H.inner_text('#end-title') == 'VICTORY' and J.inner_text('#end-title') == 'DEFEAT')
    H.click('#end-foot button:has-text("Title")')
    check('leaving closes the link for the other player', until(J, "v.phase === 'off'") and st(H)['phase'] == 'off' and H.evaluate("() => MEGALOCK.ui.current") == 'title')

    check('no console errors on either page', not errs, ' | '.join(errs[:4]))
    b.close()

print(f"\n{'ALL PASS' if not fails else str(len(fails)) + ' FAILED: ' + ', '.join(fails)}")
sys.exit(1 if fails else 0)
