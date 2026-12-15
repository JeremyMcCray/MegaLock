"""Visual QA: stage specific situations and screenshot them into <temp dir>/megalock_shots.
Usage: python3 tools/shots.py [name ...]   (no names = all)
Draws on the graphics card by default (see _gl.py). Frames are drawn with Game.draw(), which
runs the whole pipeline (scene, bloom, grade), so the shots match what a player sees."""
import sys, pathlib, tempfile
from playwright.sync_api import sync_playwright
from _gl import GL_ARGS
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(tempfile.gettempdir()) / 'megalock_shots'; out.mkdir(parents=True, exist_ok=True)

PRE = """
async (char) => { const g = window.MEGALOCK; g.frame = () => {}; await new Promise(r => setTimeout(r, 60)); g.startRun(char || 'rook');
  window.sim = (secs, fn) => { const dt = 1/60; for (let t = 0; t < secs; t += dt) { if (g.state === 'choice') { g.ui.pick(0); continue; } if (g.ui.tray) g.ui.trayPick(0); if (fn) fn(t); g.step(dt); } g.draw(); };
  window.give = (...ids) => { for (const id of ids) { const d = g.run.weapons.find(w => w.def.id === id); if (!d) { const mod = g.constructor; } } };
}
"""
SCENES = {
  # name: (character, js)
  'weapons_a': ('rook', "const g=MEGALOCK; const W=g.run.weapons; g.run.boons.maxHp=5000; g.applyStats(true); g.stageTime=200; sim(14, t => { g.input.keys.add('KeyW'); g.cam.yaw += 0.01; }); g.cam.pitch=-0.45;  sim(0.5);"),
  'levelup': ('volt', "const g=MEGALOCK; g.gainXp(40); g.step(1/60); g.draw();"),
  'pause': ('juno', "const g=MEGALOCK; sim(3, t => g.input.keys.add('KeyW')); g.noLock=false; g.pause(); g.draw();"),
  'boss': ('zip', "const g=MEGALOCK; g.run.boons.maxHp=9000; g.applyStats(true); const o=g.objects.gate; g.pc.teleport(o.x+3,o.y+0.2,o.z); g.objects.update(0.01); g.summonBoss(o); g.cam.yaw=Math.atan2(-(g.enemies.boss.x-g.pc.pos.x), -(g.enemies.boss.z-g.pc.pos.z)); sim(5.2, t => { const b=g.enemies.boss; if(b) g.cam.yaw=Math.atan2(-(b.x-g.pc.pos.x), -(b.z-g.pc.pos.z)); g.input.keys.add('KeyS'); });"),
  'slide': ('zip', "const g=MEGALOCK; g.run.boons.maxHp=9000; g.applyStats(true); g.input.edges.dash=true; sim(0.4, t=>g.input.keys.add('KeyW')); g.input.edges.jump=true; sim(0.5); g.input.keys.add('KeyC'); sim(0.9); "),
  'mantle': ('moss', "const g=MEGALOCK; const b=g.world.boxes.find(b=>b.type==='stone' && (b.maxY-g.world.heightAt(b.minX-1,(b.minZ+b.maxZ)/2))>1.6 && (b.maxY-g.world.heightAt(b.minX-1,(b.minZ+b.maxZ)/2))<2.3 && (b.maxX-b.minX)>3); const z=(b.minZ+b.maxZ)/2; g.pc.teleport(b.minX-2.5, g.world.heightAt(b.minX-2.5,z)+0.1, z); g.cam.yaw=-Math.PI/2; g.cam.pitch=-0.1; sim(0.25, t=>g.input.keys.add('KeyW')); g.input.edges.jump=true; let st=''; sim(0.45, t=>{ if(g.pc.mantle) st='MANTLE'; }); document.title='mantle:'+st+' '+g.pc.state;"),
  'final': ('rook', "const g=MEGALOCK; g.run.boons.maxHp=9000; g.run.boons.damage=3; g.applyStats(true); g.stageTime=598; sim(16, t => { g.input.keys.add('KeyW'); g.cam.yaw += 0.008; });"),
  'stage2': ('volt', "const g=MEGALOCK; g.loadStage(1); sim(4, t => { g.input.keys.add('KeyW'); });"),
  'stage3': ('volt', "const g=MEGALOCK; g.loadStage(2); sim(4, t => { g.input.keys.add('KeyW'); });"),
  'dead': ('rook', "const g=MEGALOCK; sim(2); g.hurtPlayer(9999); g.draw();"),
}
names = sys.argv[1:] or list(SCENES)
with sync_playwright() as p:
    b = p.chromium.launch(args=GL_ARGS)
    for n in names:
        ch, js = SCENES[n]
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
        pg.goto(root.as_uri() + "/index.html?nolock"); pg.wait_for_timeout(900)
        pg.evaluate(PRE, ch)
        try:
            pg.evaluate("() => {" + js + "}")
        except Exception as e:
            errs.append("EVAL " + str(e)[:500])
        pg.wait_for_timeout(150)
        pg.screenshot(path=str(out / f"{n}.png"))
        print(n, "title=", pg.title(), "errors:", errs[:4])
        pg.close()
    b.close()
