"""Key binding checks on the real input path: real clicks, key events, mouse buttons, wheel and
pointer lock, through the Key bindings panel. Covers the defaults (Backspace jumps), add / replace /
remove, taking a key from another action, Esc cancel, saving, reload and reset.
Exits 1 if any check fails. Screenshots go to <temp dir>/megalock_shots."""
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
G = "() => { const g = MEGALOCK; return { state: g.state, locked: g.input.locked, ground: g.pc.onGround, y: +g.pc.pos.y.toFixed(2), vy: +g.pc.vel.y.toFixed(2), sp: +g.pc.hspeed.toFixed(1), dash: g.pc.dashT >= 0, st: +g.pc.stamina.toFixed(2) }; }"
B = "() => JSON.parse(JSON.stringify(MEGALOCK.input.binds))"
MSG = "() => document.querySelector('#pause .binds-box .note').textContent"
with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
    pg.goto(root.as_uri() + "/index.html"); pg.wait_for_timeout(1200)
    pg.evaluate("() => { MEGALOCK.settings.shadows = false; MEGALOCK.applySettings(); }")
    binds = pg.evaluate(B)
    check("default jump binds include Backspace", binds["jump"] == ["Space", "Backspace", "WheelUp", "WheelDown"], binds["jump"])
    pg.screenshot(path=str(out / "title.png"), full_page=False)
    pg.locator("#title .binds-box").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=str(out / "title_binds.png"))

    # --- play: Backspace jumps
    pg.evaluate("() => document.querySelector('#title').scrollTo(0, 0)")
    pg.click("#startbtn"); pg.wait_for_timeout(900)
    s = pg.evaluate(G); check("run started and pointer locked", s["state"] == "play" and s["locked"], json.dumps(s))
    pg.evaluate("() => { const g = MEGALOCK; g.run.boons.maxHp = 9000; g.applyStats(true); }")
    pg.wait_for_timeout(600)
    s0 = pg.evaluate(G)
    pg.keyboard.down("Backspace"); pg.wait_for_timeout(120); s1 = pg.evaluate(G); pg.keyboard.up("Backspace")
    check("Backspace jumps", s0["ground"] and not s1["ground"] and s1["vy"] > 0, json.dumps([s0, s1]))
    pg.wait_for_timeout(1300)
    s0 = pg.evaluate(G)
    pg.keyboard.down("Space"); pg.wait_for_timeout(120); s1 = pg.evaluate(G); pg.keyboard.up("Space")
    check("Space still jumps", s0["ground"] and not s1["ground"], json.dumps([s0, s1]))
    pg.wait_for_timeout(1300)
    s0 = pg.evaluate(G)
    pg.mouse.wheel(0, 100); pg.wait_for_timeout(120); s1 = pg.evaluate(G)
    check("wheel still jumps", s0["ground"] and not s1["ground"], json.dumps([s0, s1]))
    pg.wait_for_timeout(1300)
    prompt = pg.evaluate("() => { const g = MEGALOCK; const o = g.objects.list.find(o => o.type === 'chest'); g.pc.teleport(o.x + 1, o.y + 0.3, o.z); return 1; }")
    pg.wait_for_timeout(500)
    ptxt = pg.evaluate("() => document.getElementById('prompt').textContent")
    check("chest prompt names the interact key", ptxt.startswith("F  Open"), repr(ptxt))

    # --- pause, rebind through the panel
    pg.keyboard.press("KeyP"); pg.wait_for_timeout(500)
    check("P pauses", pg.evaluate(G)["state"] == "pause")
    def chip(action, i): return f"#pause .binds-box button[data-a='{action}'][data-i='{i}']"
    pg.click(chip("jump", -1)); pg.wait_for_timeout(100)
    check("listening message shown", "Press a key" in pg.evaluate(MSG), pg.evaluate(MSG))
    pg.screenshot(path=str(out / "pause_listening.png"))
    pg.keyboard.press("KeyJ"); pg.wait_for_timeout(100)
    check("added J to jump", pg.evaluate(B)["jump"][-1] == "KeyJ", pg.evaluate(B)["jump"])
    # Esc cancels and does not resume
    pg.click(chip("dash", 0)); pg.wait_for_timeout(450)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Esc cancels a capture without resuming", pg.evaluate(G)["state"] == "pause" and pg.evaluate(B)["dash"] == ["ShiftLeft", "ShiftRight"], pg.evaluate(B)["dash"])
    # replace a slot
    pg.click(chip("dash", 0)); pg.keyboard.press("KeyQ"); pg.wait_for_timeout(100)
    check("replaced Left Shift with Q on dash", pg.evaluate(B)["dash"] == ["KeyQ", "ShiftRight"], pg.evaluate(B)["dash"])
    # steal from another action: the pause key itself, pressed while capturing, must not resume
    pg.click(chip("interact", -1)); pg.keyboard.press("KeyP"); pg.wait_for_timeout(150)
    bb = pg.evaluate(B)
    check("P moved from pause to interact, game still paused", "KeyP" in bb["interact"] and "KeyP" not in bb["pause"] and pg.evaluate(G)["state"] == "pause", pg.evaluate(MSG))
    # mouse button
    pg.click(chip("dash", -1)); pg.wait_for_timeout(50)
    pg.mouse.move(640, 450); pg.mouse.down(button="right"); pg.mouse.up(button="right")
    # the very next click must land (only the click of the bound press itself is swallowed)
    pg.click(chip("crouch", -1)); pg.wait_for_timeout(50)
    check("right click bound to dash", pg.evaluate(B)["dash"][-1] == "Mouse2", pg.evaluate(B)["dash"])
    check("a click straight after binding a mouse button still works", "for Slide / crouch" in pg.evaluate(MSG), pg.evaluate(MSG))
    # left click while capturing binds, and does not also press the button under the pointer
    pg.click("#quitbtn"); pg.wait_for_timeout(200)
    check("left click bound to crouch and Quit not triggered", pg.evaluate(B)["crouch"][-1] == "Mouse0" and pg.evaluate(G)["state"] == "pause", pg.evaluate(B)["crouch"])
    # wheel refused on a hold action
    pg.click(chip("forward", -1)); pg.wait_for_timeout(50)
    pg.mouse.wheel(0, -100); pg.wait_for_timeout(150)
    check("wheel refused for movement", pg.evaluate(B)["forward"] == ["KeyW", "ArrowUp"] and "cannot be held" in pg.evaluate(MSG), pg.evaluate(MSG))
    # menu action: mouse is not captured, a click away cancels
    pg.click(chip("reroll", 0)); pg.keyboard.press("KeyT"); pg.wait_for_timeout(100)
    pg.click(chip("pick1", 0)); pg.keyboard.press("KeyZ"); pg.wait_for_timeout(100)
    check("menu keys rebound", pg.evaluate(B)["reroll"] == ["KeyT"] and pg.evaluate(B)["pick1"] == ["KeyZ"])
    pg.click(chip("skip", 0)); pg.wait_for_timeout(50)
    pg.click("#pause h2"); pg.wait_for_timeout(150)
    check("click away cancels a menu capture", pg.evaluate(B)["skip"] == ["KeyX"] and "Press a key" not in pg.evaluate(MSG), pg.evaluate(MSG))
    # remove
    pg.click("#pause .binds-box button[data-a='jump'][data-x='0']"); pg.wait_for_timeout(100)
    check("removed Space from jump", pg.evaluate(B)["jump"] == ["Backspace", "WheelUp", "WheelDown", "KeyJ"], pg.evaluate(B)["jump"])
    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('megalock.v1')).binds")
    check("bindings saved", saved["jump"] == ["Backspace", "WheelUp", "WheelDown", "KeyJ"] and saved["dash"][0] == "KeyQ", saved["jump"])
    ctl = pg.evaluate("() => document.querySelector('#pause .controls-box').textContent")
    check("controls sheet follows the bindings", "Backspace / Wheel up" in ctl and "Q / Right Shift" in ctl)
    pg.locator("#pause .binds-box").scroll_into_view_if_needed(); pg.wait_for_timeout(150)
    pg.screenshot(path=str(out / "pause_binds.png"))

    # --- back in play with the new keys
    pg.evaluate("() => document.querySelector('#pause').scrollTo(0, 0)")
    pg.click("#resumebtn"); pg.wait_for_timeout(1500)
    s = pg.evaluate(G); check("resumed", s["state"] == "play" and s["locked"], json.dumps(s))
    pg.evaluate("() => { const g = MEGALOCK; g.pc.teleport(g.pc.pos.x + 6, g.pc.pos.y + 0.3, g.pc.pos.z + 6); }"); pg.wait_for_timeout(900)
    s0 = pg.evaluate(G)
    pg.keyboard.down("Space"); pg.wait_for_timeout(120); s1 = pg.evaluate(G); pg.keyboard.up("Space")
    check("Space no longer jumps", s0["ground"] and s1["ground"], json.dumps([s0, s1]))
    pg.keyboard.down("KeyJ"); pg.wait_for_timeout(120); s1 = pg.evaluate(G); pg.keyboard.up("KeyJ")
    check("J jumps", not s1["ground"], json.dumps(s1))
    pg.wait_for_timeout(1400)
    pg.keyboard.press("ShiftLeft"); pg.wait_for_timeout(80)
    check("Left Shift no longer dashes", not pg.evaluate(G)["dash"])
    pg.mouse.down(button="right"); pg.wait_for_timeout(60); s1 = pg.evaluate(G); pg.mouse.up(button="right")
    check("right click dashes", s1["dash"], json.dumps(s1))
    pg.wait_for_timeout(900)
    pg.evaluate("() => MEGALOCK.gainXp(30)"); pg.wait_for_timeout(500)
    check("level-up cards are in the tray, play goes on", pg.evaluate(G)["state"] == "play" and pg.evaluate("() => !!MEGALOCK.ui.tray"))
    hot = pg.evaluate("() => [...document.querySelectorAll('#tray-cards kbd')].map(e => e.textContent)")
    foot = pg.evaluate("() => [...document.querySelectorAll('#tray-foot kbd')].map(e => e.textContent)")
    check("cards and footer show the bound keys", hot[:2] == ["Z", "2"] and foot[0] == "T", json.dumps([hot, foot]))
    pg.screenshot(path=str(out / "levelup.png"))
    n = pg.evaluate("() => MEGALOCK.pendingLevels")
    pg.keyboard.press("Digit1"); pg.wait_for_timeout(250)
    check("old key 1 no longer picks", pg.evaluate("() => MEGALOCK.pendingLevels") == n)
    pg.keyboard.press("KeyZ"); pg.wait_for_timeout(500)
    check("Z picks card 1", pg.evaluate("() => MEGALOCK.pendingLevels") == n - 1, f"{n} -> " + str(pg.evaluate("() => MEGALOCK.pendingLevels")))

    # --- persistence across a reload, then reset
    pg.evaluate("() => { window.onbeforeunload = null; MEGALOCK.state = 'title'; }")
    pg.reload(); pg.wait_for_timeout(1200)
    bb = pg.evaluate(B)
    check("bindings survive a reload", bb["jump"] == ["Backspace", "WheelUp", "WheelDown", "KeyJ"] and bb["pick1"] == ["KeyZ"] and bb["crouch"][-1] == "Mouse0", json.dumps(bb))
    pg.click("#title .binds-box button[data-reset]"); pg.wait_for_timeout(150)
    bb = pg.evaluate(B)
    check("reset restores defaults", bb["jump"] == ["Space", "Backspace", "WheelUp", "WheelDown"] and bb["dash"] == ["ShiftLeft", "ShiftRight"] and bb["pause"] == ["KeyP", "Tab"], json.dumps(bb))
    check("reset is saved", pg.evaluate("() => JSON.parse(localStorage.getItem('megalock.v1')).binds.jump[0]") == "Space")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(800)
    check("Enter starts a run", pg.evaluate(G)["state"] in ("play", "wait"), json.dumps(pg.evaluate(G)))
    print("console errors:", [e[:90].replace("\n", " ") for e in errs[:6]])
    b.close()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
