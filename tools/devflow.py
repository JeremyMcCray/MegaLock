"""Dev toolkit checks on the real input path: real clicks and key events through the panel, the
hotkeys, pointer lock in and out, the cheats acting on a live run, time scale, noclip, the end
screen of a dev run, and what is remembered across a reload. Runs for about half a minute at Low
graphics (graphics card by default, see _gl.py), in a fresh browser profile, so no real save is
touched. Exits 1 if any check fails. Screenshots go to <temp dir>/megalock_shots."""
import pathlib, json, sys, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(tempfile.gettempdir()) / "megalock_shots"
out.mkdir(parents=True, exist_ok=True)
fails = []
def check(name, cond, extra=""):
    print(("PASS  " if cond else "FAIL  ") + name, extra)
    if not cond: fails.append(name)
G = """() => { const g = MEGALOCK, d = g.dev; return { state: g.state, locked: g.input.locked, on: d.on, open: d.open, msg: d.msg, ok: d.ok,
  shown: !!document.querySelector('#dev.on'), cheats: Object.keys(g.cheats).filter((k) => g.cheats[k]), speed: g.timeScale, t: +g.runTime.toFixed(3),
  alive: g.enemies.list.filter((e) => e.alive).length, kills: g.kills, hp: Math.round(g.hp), level: g.level, pending: g.pendingLevels, gold: Math.floor(g.gold),
  hero: g.run.character.id, stage: g.stage, dev: !!g.run.dev, x: +g.pc.pos.x.toFixed(2), y: +g.pc.pos.y.toFixed(2), z: +g.pc.pos.z.toFixed(2),
  weapons: g.run.weapons.map((w) => w.def.id + ':' + w.level + (w.evo ? '*' : '')), tomes: g.run.tomes.map((t) => t.def.id), screen: g.ui.current }; }"""
LOW = "() => { const s = MEGALOCK.settings; s.gfx = 1; s.gfxAuto = false; s.shadows = false; MEGALOCK.applySettings(); }"
with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
    pg.on("dialog", lambda d: d.accept())
    st = lambda: pg.evaluate(G)
    def wait(ms): pg.wait_for_timeout(ms)

    # --- a player's page: no toolkit, and its key does nothing
    pg.goto(root.as_uri() + "/index.html"); wait(1000)
    pg.evaluate(LOW)
    pg.keyboard.press("Backquote"); pg.keyboard.press("F3"); wait(150)
    s = st()
    check("off without ?dev: no panel, no hotkeys", not s["on"] and not s["open"] and not s["cheats"] and pg.locator("#dev").count() == 0 and pg.locator("#dev-over").count() == 0, json.dumps(s))

    # --- ?dev on the title screen
    pg.goto(root.as_uri() + "/index.html?dev"); wait(1000)
    s = st()
    tag = pg.inner_text("#dev-over pre")
    check("on with ?dev: the tag shows, the panel is shut", s["on"] and not s["shown"] and tag.startswith("DEV") and "\n" not in tag, repr(tag))
    pg.keyboard.press("Backquote"); wait(200)
    s = st()
    check("` opens the panel over the title screen", s["shown"] and s["state"] == "title", json.dumps(s))
    pg.click("#dev button[data-do=heal]"); wait(100)
    s = st()
    check("run commands refuse on the title screen, and say so", not s["ok"] and "run" in pg.inner_text("#dv-msg").lower(), pg.inner_text("#dv-msg"))
    pg.screenshot(path=str(out / "dev_title.png"))
    pg.click("#dev summary:has-text('World')")
    pg.select_option("#dv-hero", "dusty"); pg.select_option("#dv-stage", "1")
    pg.click("#dev button[data-do=start]"); wait(900)
    s = st()
    saved = pg.evaluate("() => ({ live: MEGALOCK.save.meta.heroes, stored: JSON.parse(localStorage.getItem('megalock.v1')).meta.heroes })")
    check("New run starts a locked hero on a later stage", s["state"] == "play" and s["locked"] and s["hero"] == "dusty" and s["stage"] == 1 and not s["shown"], json.dumps(s))
    check("without unlocking the hero in the save", "dusty" not in saved["live"] and "dusty" not in saved["stored"], json.dumps(saved))
    check("and the run is marked as a dev run", s["dev"])

    # --- the panel stops the game and frees the mouse
    wait(400)
    pg.keyboard.press("Backquote"); wait(300)
    s0 = st(); wait(500); s1 = st()
    check("` in play: panel up, mouse free, game stopped", s0["shown"] and s0["state"] == "dev" and not s0["locked"] and s1["t"] == s0["t"], json.dumps(s0))
    check("no pause screen came up behind it", s0["screen"] is None)
    pg.click("#dev button[data-do=step]"); wait(100)
    s2 = st()
    check("Step a frame advances one sixtieth of a second", abs(s2["t"] - s1["t"] - 1 / 60) < 0.002 and s2["state"] == "dev", "%.4f" % (s2["t"] - s1["t"]))

    # --- cheats and commands through the real controls
    pg.click("#dev input[data-cheat=noSpawn]"); pg.click("#dev input[data-cheat=freeze]"); wait(100)
    check("cheat boxes set the cheats", st()["cheats"] == ["noSpawn", "freeze"], json.dumps(st()["cheats"]))
    pg.click("#dev button[data-do=clear]")
    pg.select_option("#dv-etype", "brute"); pg.select_option("#dv-ecount", "20")
    pg.click("#dev button[data-do=spawn]"); wait(100)
    s = st()
    check("Spawn puts 20 brutes on the field", s["alive"] == 20 and s["ok"], s["msg"])
    pg.select_option("#dv-weapon", "frost"); pg.click("#dev button[data-do=weapon]"); wait(100)
    pg.click("#dev button[data-do=ready][data-id=frost]"); wait(100)
    s = st()
    check("Add weapon and Ready: level 7 with its tome", "frost:7" in s["weapons"] and "linger" in s["tomes"], json.dumps(s["weapons"]) + json.dumps(s["tomes"]))
    held = pg.locator("#dv-weapons .dv-held").count()
    check("the panel lists the held weapons", held == len(s["weapons"]), "%d rows" % held)
    pg.click("#dev button[data-do=level][data-v='1']"); pg.click("#dev button[data-do=gold]"); wait(100)
    s = st()
    check("+1 level queues a level-up, +500 gold pays", s["pending"] == 1 and s["gold"] >= 500, json.dumps([s["pending"], s["gold"]]))
    pg.screenshot(path=str(out / "dev_panel.png"))

    # --- back into play: the queued level-up arrives and offers the evolution
    pg.keyboard.press("Backquote"); wait(700)
    s = st()
    cards = pg.locator("#tray-cards .tcard h3").all_inner_texts()
    for _ in range(3):  # an evolution that is ready is all but certain to be offered, not certain
        if "Absolute Zero" in cards: break
        pg.keyboard.press("KeyR"); wait(300)
        cards = pg.locator("#tray-cards .tcard h3").all_inner_texts()
    check("closing resumes, and the level-up cards are in the tray", not s["shown"] and s["state"] == "play" and len(cards) > 0, json.dumps(s["state"]))
    check("the readied weapon's evolution is on the table", "Absolute Zero" in cards, json.dumps(cards))
    if "Absolute Zero" in cards: pg.keyboard.press("Digit%d" % (cards.index("Absolute Zero") + 1))
    wait(700)
    s = st()
    check("taking it returns to play with the weapon evolved", s["state"] == "play" and s["locked"] and "frost:8*" in s["weapons"], json.dumps(s["weapons"]))

    # --- frozen enemies, one-hit kills, god mode
    a = pg.evaluate("() => MEGALOCK.enemies.list.filter((e) => e.alive).map((e) => [e.x, e.z])"); wait(600)
    c = pg.evaluate("() => MEGALOCK.enemies.list.filter((e) => e.alive).map((e) => [e.x, e.z])")
    check("frozen enemies do not move", len(c) > 0 and all(x in a for x in c), "%d then %d" % (len(a), len(c)))
    hp0 = st()["hp"]
    pg.keyboard.press("F3"); wait(100)
    pg.evaluate("() => { const g = MEGALOCK; g.hurtCd = 0; g.invulnT = 0; g.hurtPlayer(40, null); }")
    s = st()
    check("F3 turns god mode on, and nothing hurts", "god" in s["cheats"] and s["hp"] >= hp0, json.dumps([hp0, s["hp"]]))
    check("a hotkey in play answers with a toast", "Dev:" in pg.inner_text("#toasts"), pg.inner_text("#toasts")[-60:])
    pg.evaluate("() => MEGALOCK.dev.cheat('oneHit', true)")
    k0 = st()["kills"]
    pg.evaluate("() => { const g = MEGALOCK; const e = g.enemies.list.find((x) => x.alive); g.hitEnemy(e, 1, null, 0, 0, 0); }")
    check("one-hit kills: a 1 damage hit kills a brute", st()["kills"] == k0 + 1)
    pg.keyboard.press("F6"); wait(200)
    s = st()
    check("F6 kills everything left", s["alive"] == 0 and s["kills"] > k0 + 1, json.dumps([s["alive"], s["kills"]]))

    # --- time scale
    def rate(ms=1000):
        t0 = pg.evaluate("() => [MEGALOCK.runTime, performance.now()]"); wait(ms)
        t1 = pg.evaluate("() => [MEGALOCK.runTime, performance.now()]")
        return (t1[0] - t0[0]) / ((t1[1] - t0[1]) / 1000)
    r1 = rate(600)
    pg.keyboard.press("F8"); wait(100); r025 = rate()
    pg.keyboard.press("F9"); wait(100); r4 = rate()
    pg.keyboard.press("F9"); wait(100)
    check("normal speed runs at 1x", 0.9 < r1 < 1.1, "%.2f" % r1)
    check("F8 is quarter speed", 0.2 < r025 < 0.3, "%.2f" % r025)
    check("F9 is four times speed, and again is back to 1x", 3.5 < r4 < 4.4 and st()["speed"] == 1, "%.2f" % r4)

    # --- noclip
    s0 = st()
    pg.keyboard.press("F4"); wait(100)
    pg.keyboard.down("KeyW"); wait(500); s1 = st(); pg.keyboard.up("KeyW"); wait(300); s2 = st()
    moved = ((s1["x"] - s0["x"]) ** 2 + (s1["z"] - s0["z"]) ** 2) ** 0.5
    check("F4 noclip: flies forward at about 22 m/s", "noclip" in s1["cheats"] and 7 < moved < 14, "%.1f m in 0.5 s" % moved)
    check("and hangs in the air when let go", abs(s2["y"] - s1["y"]) < 0.01 and s2["x"] == pg.evaluate("() => +MEGALOCK.pc.pos.x.toFixed(2)"), json.dumps([s1["y"], s2["y"]]))
    pg.keyboard.down("Space"); wait(400); pg.keyboard.up("Space"); s3 = st()
    check("jump rises", s3["y"] > s2["y"] + 5, "%.1f m" % (s3["y"] - s2["y"]))
    pg.keyboard.press("F4"); wait(1500); s4 = st()
    ground = pg.evaluate("() => { const g = MEGALOCK; return g.world.surfaceAt(g.pc.pos.x, g.pc.pos.z); }")
    check("F4 again: falls back to the ground", "noclip" not in s4["cheats"] and abs(s4["y"] - ground) < 0.3, "%.2f above" % (s4["y"] - ground))

    # --- readout and view switches
    text = pg.inner_text("#dev-over pre")
    check("the readout shows frame, counts, seed and that this is a dev run", all(k in text for k in ("fps", "calls", "enemies", "seed", "difficulty", "(dev run)")), text.replace("\n", " | ")[:160])
    check("the tag lists what is on", all(k in text.split("\n")[0] for k in ("god mode", "one-hit kills", "no spawns")), text.split("\n")[0])
    pg.screenshot(path=str(out / "dev_play.png"))
    pg.keyboard.press("F2"); wait(350)
    check("F2 shrinks it to the tag", "\n" not in pg.inner_text("#dev-over pre").strip())
    pg.keyboard.press("F2")
    pg.evaluate("() => MEGALOCK.dev.pref('boxes', true)"); wait(400)
    boxes = pg.evaluate("() => { const m = MEGALOCK.dev.boxMesh; return m ? [m.geometry.attributes.position.count, m.parent === MEGALOCK.scene, MEGALOCK.world.boxes.length] : null; }")
    check("collision boxes are drawn", boxes and boxes[0] >= boxes[2] * 24 and boxes[1], json.dumps(boxes))
    pg.screenshot(path=str(out / "dev_boxes.png"))
    pg.evaluate("() => MEGALOCK.dev.stage(0)"); wait(400)
    check("and rebuilt for a new map", pg.evaluate("() => MEGALOCK.dev.boxWorld === MEGALOCK.world"))
    pg.evaluate("() => { MEGALOCK.dev.pref('boxes', false); MEGALOCK.dev.pref('nohud', true); }"); wait(200)
    check("Hide the HUD hides it; boxes off removes them", pg.evaluate("() => getComputedStyle(document.getElementById('hud')).visibility === 'hidden' && !MEGALOCK.dev.boxMesh"))
    pg.evaluate("() => MEGALOCK.dev.pref('nohud', false)")

    # --- seeds, teleport, bosses
    seed = pg.evaluate("() => { const d = MEGALOCK.dev; d.stage(2, 4242); const h = Array.from(MEGALOCK.world.heights.slice(0, 500)); d.stage(2, 4242); return [MEGALOCK.world.seed, MEGALOCK.stage, h.every((v, i) => v === MEGALOCK.world.heights[i])]; }")
    check("a seed loads the same map every time", seed == [4242, 2, True], json.dumps(seed))
    near = pg.evaluate("() => { const g = MEGALOCK; const ok = g.dev.tp('gate'); const o = g.objects.gate; return [ok, Math.hypot(g.pc.pos.x - o.x, g.pc.pos.z - o.z)]; }")
    check("teleport to the boss gate", near[0] and near[1] < 5, json.dumps(near))
    boss = pg.evaluate("() => { const g = MEGALOCK, d = g.dev; const a = d.summon(); const name = g.enemies.boss && g.enemies.boss.def.name; const again = d.boss(0); const k = d.killBoss(); return [a, name, again, k, !!g.objects.gate.portal, g.run.bosses]; }")
    check("summon at the gate, no second boss, kill it: the portal opens", boss == [True, "Cinder Regent", False, True, True, 1], json.dumps(boss))

    # --- a dev run ends without touching the save
    rec0 = pg.evaluate("() => JSON.stringify([MEGALOCK.save.records, MEGALOCK.save.meta.shards])")
    pg.evaluate("() => { MEGALOCK.endTimer = 0; }")
    pg.keyboard.press("Backquote"); wait(250)
    pg.click("#dev button[data-do=die]"); wait(300)
    s = st()
    note = pg.inner_text("#end-reward")
    rec1 = pg.evaluate("() => JSON.stringify([MEGALOCK.save.records, MEGALOCK.save.meta.shards])")
    check("Kill gets past god mode, ends the run and gets out of the way", s["state"] == "dead" and s["screen"] == "end" and "god" in s["cheats"] and not s["shown"], json.dumps([s["state"], s["screen"], s["shown"]]))
    check("the end screen says the run was not recorded", "not recorded" in note, note)
    check("and the save is as it was", rec0 == rec1, rec1)
    pg.screenshot(path=str(out / "dev_end.png"))

    # --- the save tools
    pg.keyboard.press("Backquote"); wait(150)
    pg.click("#dev summary:has-text('Save')")
    pg.click("#dev button[data-do=shards][data-v='100']"); wait(100)
    pg.click("#dev button[data-do=export]"); wait(100)
    box = json.loads(pg.input_value("#dv-save"))
    check("+100 shards is saved, and Export writes the save out", box["meta"]["shards"] == 100 and "binds" in box and "settings" in box, json.dumps(box["meta"]))
    box["meta"]["shards"] = 777
    pg.fill("#dv-save", json.dumps(box))
    pg.click("#dev button[data-do=import]"); wait(1200)
    s = st()
    check("Import replaces the save and reloads", pg.evaluate("() => MEGALOCK.save.meta.shards") == 777 and s["state"] == "title")
    check("the cheats that were on are on again after a reload", s["cheats"] == ["god", "oneHit", "noSpawn", "freeze"] and s["speed"] == 1, json.dumps(s["cheats"]))
    tag = pg.inner_text("#dev-over pre")
    check("and the tag on the title screen says so", "god mode" in tag and "\n" not in tag.strip(), tag)

    # --- keep, and switching off for good
    pg.evaluate("() => { const d = MEGALOCK.dev; for (const k in MEGALOCK.cheats) d.cheat(k, false); d.pref('keep', true); }")
    pg.goto(root.as_uri() + "/index.html"); wait(1000)
    s = st()
    check("'keep' loads the toolkit without ?dev, cheats off", s["on"] and not s["cheats"], json.dumps(s["cheats"]))
    pg.keyboard.press("Backquote"); wait(150)
    pg.click("#dev summary:has-text('Save')")
    pg.click("#dev button[data-do=wipe]"); wait(1200)
    check("Wipe save gives a first-time game", pg.evaluate("() => MEGALOCK.save.meta.shards === 0 && MEGALOCK.save.records.runs === 0 && MEGALOCK.state === 'title'"))
    pg.evaluate("() => MEGALOCK.dev.disable()")
    gone = pg.evaluate("() => [MEGALOCK.dev.on, !!document.getElementById('dev'), !!document.getElementById('dev-over'), MEGALOCK.renderer.info.autoReset]")
    check("disable() removes every trace", gone == [False, False, False, True], json.dumps(gone))
    pg.goto(root.as_uri() + "/index.html"); wait(900)
    check("and it stays off after a reload", not st()["on"])

    print("console errors:", [e[:120].replace("\n", " ") for e in errs[:6]])
    check("no console errors", not errs)
    b.close()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
