"""Real input path check: no ?nolock, real clicks, real key events, pointer lock, pause/resume.
Runs the actual rAF loop for a few seconds (graphics card by default, see _gl.py). The pause screenshot goes to
<temp dir>/megalock_shots."""
import pathlib, json, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(tempfile.gettempdir()) / "megalock_shots"
out.mkdir(parents=True, exist_ok=True)
S = "() => { const g = MEGALOCK; return { state: g.state, locked: g.input.locked, ple: !!document.pointerLockElement, x: +g.pc.pos.x.toFixed(2), z: +g.pc.pos.z.toFixed(2), y: +g.pc.pos.y.toFixed(2), yaw: +g.cam.yaw.toFixed(3), sp: +g.pc.hspeed.toFixed(1), st: +g.pc.stamina.toFixed(2), mv: g.pc.state, fps: g.fps, hint: document.getElementById('clickresume').classList.contains('on') }; }"
with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    pg = b.new_page(viewport={"width": 960, "height": 540})
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
    pg.goto(root.as_uri() + "/index.html"); pg.wait_for_timeout(1000)
    pg.evaluate("() => { MEGALOCK.settings.shadows = false; MEGALOCK.applySettings(); }")
    pg.click("#startbtn"); pg.wait_for_timeout(700)
    print("after start   ", json.dumps(pg.evaluate(S)))
    pg.keyboard.down("KeyW"); pg.wait_for_timeout(1500)
    print("W held 1.5s   ", json.dumps(pg.evaluate(S)))
    pg.evaluate("() => { for (let i = 0; i < 10; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: 20, movementY: -4 })); }"); pg.wait_for_timeout(300)
    print("mouse moved   ", json.dumps(pg.evaluate(S)))
    pg.keyboard.press("ShiftLeft"); pg.wait_for_timeout(400)
    print("dash          ", json.dumps(pg.evaluate(S)))
    pg.keyboard.press("Space"); pg.wait_for_timeout(250)
    print("jump in window", json.dumps(pg.evaluate(S)))
    pg.keyboard.up("KeyW"); pg.wait_for_timeout(1200)
    pg.keyboard.press("KeyP"); pg.wait_for_timeout(400)
    print("P pressed     ", json.dumps(pg.evaluate(S)))
    pg.screenshot(path=str(out / "real_pause.png"))
    pg.click("#resumebtn"); pg.wait_for_timeout(600)
    print("resume click  ", json.dumps(pg.evaluate(S)))
    pg.evaluate("() => MEGALOCK.gainXp(30)"); pg.wait_for_timeout(500)
    print("cards in tray ", pg.evaluate("() => !!MEGALOCK.ui.tray"), json.dumps(pg.evaluate(S)))
    n = pg.evaluate("() => MEGALOCK.pendingLevels")
    pg.keyboard.press("Digit1"); pg.wait_for_timeout(400)
    print("picked w/ key 1", n, "->", pg.evaluate("() => MEGALOCK.pendingLevels"), json.dumps(pg.evaluate(S)))
    # the mouse is locked to the view during play, so the tray is worked with keys only
    pg.keyboard.press("Digit2"); pg.wait_for_timeout(400)
    print("picked w/ key 2", pg.evaluate("() => MEGALOCK.pendingLevels"), json.dumps(pg.evaluate(S)))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    print("Escape         ", json.dumps(pg.evaluate(S)))
    print("errors:", errs[:6])
    b.close()
