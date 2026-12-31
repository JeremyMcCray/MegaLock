"""Record a gameplay clip (src/clips) as a video with sound: the real game, played to a script.

    python tools/clip.py escalation                    writes shorts/escalation.mp4 (1080x1920, 60 fps)
    python tools/clip.py                               this page, and the clips there are
    python tools/clip.py escalation --stills 0,3.2,13  no video: those seconds of it as PNGs, in shorts/clips
                                                       (a few frames drawn, no encoder: the first thing to try)
    python tools/clip.py escalation --only 0-3         a video of those seconds only (shorts/escalation-part.mp4)

A clip is one small file, src/clips/<id>.js: the hero, the seed, the build, the horde, who plays, where
the camera is, the lettering and the cuts. src/clips/kit.js is the guide to writing one, and
escalation.js is one to copy. Rehearse it first, without a browser and in a few seconds:

    node tools/clip.mjs check <id>         what happens in it, cut by cut, and whether anything is wrong
    node tools/clip.mjs <id>               a sheet of diagrams of it

Options
    --size 1080x1920    the picture. Any size: --size 1080x960 is half a Short (see "Two heroes").
    --fps 60
    --hero <id>  --skin <id>  --loadout <id>  --seed <n>
                        instead of the clip's own. The horde a clip spawns depends on the seed and not on
                        the hero, so the same clip with another --hero is the same fight with someone else in it.
    --name <name>       what to call the video (default: the clip's id)        --out <folder> (default: shorts)
    --scale 2           each frame is drawn this many times the size and shrunk, which smooths the edges.
                        --scale 1 is a quarter of the work, for a test.
    --stills 0,1.5,7    PNGs of those seconds and no video. With --twice it is done twice over and the
                        two sets compared, which is how to find out that a clip really is the same every time.
    --only 2-5          a video of that stretch (the whole clip is still played, so it is the same footage)
    --hud               with the game's own HUD on it (or `hud: true` in the clip). The HUD is not on the
                        canvas, so each frame is a photograph of the page: several times slower.
                        --hud-zoom 2 is how big the HUD is drawn.

Two heroes, one above the other (a "versus" Short): record each half, then stack them.

    python tools/clip.py duel --hero kai --size 1080x960 --name duel-kai
    python tools/clip.py duel --hero zip --size 1080x960 --name duel-zip
    python tools/clip.py --stack shorts/duel-kai.mp4 shorts/duel-zip.mp4 --name duel      (--sound both | 1 | 2)

What it does: it builds the game with the clips in it (in a folder of its own: game.js is not
touched), opens it in a real browser on the graphics card, and plays the clip a frame at a time, as
slowly as it needs, so no frame is dropped and nothing depends on how fast the machine is. The game's
dice are seeded (kit.js), so the same clip is the same video every time. The sound is worked out apart
(nothing is played aloud) and joined on, as loud as YouTube plays things. When it has finished it says
whether the game went the way the node rehearsal said it would.

Needs ffmpeg, and Playwright as the other browser tools do. It uses the graphics card: about 20
seconds for a 13 second clip, about 10 for a handful of stills (twice that with --twice). Ask before
running it on a machine someone is playing on.
"""
import argparse, base64, functools, hashlib, http.server, json, pathlib, shutil, subprocess, sys, tempfile, threading, time

sys.path.insert(0, str(pathlib.Path(__file__).parent))

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLIPS = ROOT / "src" / "clips"
QUIET = ["-hide_banner", "-loglevel", "error", "-y"]

# The page's side of it. The sound goes to an offline context whose clock is the clip's; the kit
# (src/clips/kit.js) starts the run and steps it; this draws each frame and hands it over.
# It leaves window.CLIP behind: next() steps a frame, film() plays and posts a stretch, png() is the
# frame as a PNG, sound() posts the sound, end() gives the game back and returns what happened.
PAGE = """async ({ id, w, h, ss, fps, hero, skin, loadout, seed, hud }) => {
  const g = window.MEGALOCK;
  const clip = window.CLIPS[id];
  const R = 48000;
  const later = window.setTimeout;
  const real = g.audio;
  real.unlock();
  let clock = 0;
  const due = []; // what the page asked to have done later, by the clip's clock (a toast going away)
  const take = new window.CLIPKIT.Take(g, clip, {
    page: true, w, h, fps, hero, skin, loadout, seed,
    tick(T) {
      clock = T;
      for (let i = due.length - 1; i >= 0; i--) if (due[i].at <= T) due.splice(i, 1)[0].f();
    },
    paint: (L) => window.CLIPKIT.paint(g.fx.ctx, L, g.overlay.width, g.overlay.height),
  });

  const off = new OfflineAudioContext(2, Math.ceil(R * (take.length + 2)), R);
  const ctx = new Proxy(off, { get: (t, k) => { if (k === 'currentTime') return clock; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  const master = off.createGain();
  master.gain.value = 0.6;
  master.connect(off.destination);
  // the hiss the sounds are cut from: the same hiss every time
  const noise = off.createBuffer(1, R / 2, R);
  const d = noise.getChannelData(0);
  let s = 20240607;
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s / 2147483648 - 1;
  }
  const proto = Object.getPrototypeOf(real);
  const audio = Object.assign(Object.create(proto), { ctx, master, noise, volume: 0.6, last: {}, xpPitch: 0, xpT: 0 });
  // a sound tidies itself away by the real clock, which is not the clip's: those are dropped
  let sounding = 0;
  for (const k of Object.getOwnPropertyNames(proto)) {
    const fn = Object.getOwnPropertyDescriptor(proto, k).value;
    if (k === 'constructor' || typeof fn !== 'function') continue;
    audio[k] = function (...a) {
      sounding++;
      try {
        return fn.apply(this, a);
      } finally {
        sounding--;
      }
    };
  }
  audio.unlock = () => {};
  g.audio = audio;
  window.setTimeout = (f, ms, ...a) => {
    if (!(ms > 200)) return later(f, ms, ...a);
    if (hud && !sounding) due.push({ at: clock + ms / 1000, f });
    return 0;
  };

  g.settings.gfx = 3;
  g.settings.gfxAuto = false;
  g.applySettings();
  g.renderer.setPixelRatio(ss);
  g.renderer.setSize(w, h, false);
  g.post.setSize(w * ss, h * ss);
  g.viewHeight = h * ss;
  g.camera.aspect = w / h;
  g.camera.updateProjectionMatrix();
  g.overlay.width = w * ss;
  g.overlay.height = h * ss;

  const out = new OffscreenCanvas(w, h);
  const c = out.getContext('2d', { alpha: false });
  c.imageSmoothingQuality = 'high';
  const grab = () => {
    g.draw();
    c.drawImage(g.renderer.domElement, 0, 0, w, h);
    c.drawImage(g.overlay, 0, 0, w, h);
  };
  take.begin();

  window.CLIP = {
    /** On by a frame. False when the clip is over. */
    next: () => take.step(),
    /** Step until `n` frames have been played. */
    to(n) {
      while (take.i < n && take.step());
      return take.i;
    },
    /** Play the rest, posting frames `from` to `to` as they are drawn. (As a Blob: Chrome takes ten times as long over a bare array.) */
    async film(from, to) {
      let sent = Promise.resolve();
      const send = async (px) => {
        const r = await fetch('/frame', { method: 'POST', body: new Blob([px]) });
        if (!r.ok) throw new Error('the encoder stopped');
      };
      while (take.step()) {
        const i = take.i - 1;
        if (i < from || i >= to) continue;
        grab();
        const px = c.getImageData(0, 0, w, h).data;
        await sent; // a frame is sent while the next is drawn
        sent = send(px);
      }
      await sent;
      return take.i;
    },
    /** The frame as it stands, as a PNG in base64. */
    async png() {
      grab();
      const u = new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let str = '';
      for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      return btoa(str);
    },
    /** Draw the frame and wait until the page has shown it, for a photograph of the page (the HUD). */
    async show() {
      g.draw();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
    /** Work the sound out and post frames `from` to `to` of it. */
    async sound(from, to) {
      const buf = await off.startRendering();
      const a = Math.round((from / fps) * R);
      const n = Math.round((to / fps) * R) - a;
      const pcm = new Float32Array(n * 2);
      for (let k = 0; k < 2; k++) {
        const x = buf.getChannelData(k);
        for (let i = 0; i < n; i++) pcm[i * 2 + k] = x[a + i] * Math.min(1, (n - i) / (R * 0.02)); // no click where it goes round
      }
      await fetch('/sound', { method: 'POST', body: new Blob([pcm]) });
    },
    end() {
      take.end();
      window.setTimeout = later;
      g.audio = real;
      return take.report();
    },
  };
  return { frames: take.frames, length: take.length, hud: !!clip.hud };
}"""


def ffmpeg(*args, **kw):
    return subprocess.run(["ffmpeg", *args], check=True, capture_output=True, text=True, **kw)


def clip_ids():
    return [f.stem for f in sorted(CLIPS.glob("*.js")) if f.stem != "kit"]


def bundle(to, ids):
    """The game with the clips and their kit in it, in a folder of its own: game.js does not have them."""
    at = lambda p: json.dumps((ROOT / "src" / p).as_posix())
    entry = to / "entry.js"
    entry.write_text(
        f"import {at('main.js')};\nimport {{ Take }} from {at('clips/kit.js')};\nimport {{ paint }} from {at('cine/type.js')};\n"
        + "".join(f"import clip{i} from {at(f'clips/{f}.js')};\n" for i, f in enumerate(ids))
        + "window.CLIPKIT = { Take, paint };\nwindow.CLIPS = { " + ", ".join(f"{json.dumps(f)}: clip{i}" for i, f in enumerate(ids)) + " };\n",
        encoding="utf-8",
    )
    made = subprocess.run(
        ["node", str(ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"), str(entry), "--bundle", "--format=iife", "--target=es2022", f"--outfile={to / 'game.js'}", "--log-level=error"],
        cwd=ROOT, capture_output=True, text=True,
    )
    if made.returncode:
        sys.exit(made.stderr)
    shutil.copy(ROOT / "index.html", to / "index.html")


def rehearsal(clip, o):
    """What the node rehearsal (tools/clip.mjs) says happens in the clip, or None if it cannot say."""
    cmd = ["node", str(ROOT / "tools" / "clip.mjs"), "check", clip, "--json", "--size", o.size, "--fps", str(o.fps)]
    for k in ("hero", "skin", "loadout", "seed"):
        if getattr(o, k) not in (None, ""):
            cmd += [f"--{k}", str(getattr(o, k))]
    try:
        return json.loads(subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=120).stdout)
    except Exception:
        return None


def tell(r, node):
    """Say what happened in the browser, cut by cut, beside what the rehearsal said. Returns how many things were wrong."""
    cuts = node["cuts"] if node else []
    for c in r["cuts"]:
        n = next((x for x in cuts if x["cut"] == c["cut"]), None)
        same = "" if not n else "  as rehearsed" if n["end"] == c["end"] else f"  NOT as rehearsed (node: {n['kills']} kills, {n['to']['seen']} left in the picture)"
        print(f"  {c['cut']} {c['name']:<16} level {c['level']:<3} {c['kills']:>4} kills  {c['hits']:>2} blows  hp {c['lowest']}/{c['maxHp']} at worst  in the picture {c['from']['seen']} > {c['to']['seen']}{same}")
    bad = 0
    for e in r["errors"]:
        print(f"  ERROR in cut {e['cut']} at {e['t']} s: {e['message']}")
        bad += 1
    if r["died"]:
        print(f"  THE HERO DIED in cut {r['died']['cut']} at {r['died']['t']} s")
        bad += 1
    for n in r["notes"]:
        print(f"  note: {n}")
    return bad


def stack(o):
    """Two videos, one above the other, as one."""
    from short import encoder
    a, b = (pathlib.Path(p) for p in o.stack)
    for p in (a, b):
        if not p.exists():
            sys.exit(f"No such video: {p}")
    to = pathlib.Path(o.out) / f"{o.name or a.stem + '+' + b.stem}.mp4"
    to.parent.mkdir(parents=True, exist_ok=True)
    sound = {"1": ["-map", "0:a"], "2": ["-map", "1:a"]}.get(o.sound)
    graph = "[0:v][1:v]vstack=inputs=2[v]" + ("" if sound else ";[0:a][1:a]amix=inputs=2:normalize=0,alimiter=limit=0.89[a]")
    ffmpeg(*QUIET, "-i", str(a), "-i", str(b), "-filter_complex", graph, "-map", "[v]", *(sound or ["-map", "[a]"]), *encoder(), "-profile:v", "high",
           "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
           "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", str(to))
    print(to)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clips", nargs="*")
    ap.add_argument("--out", default=str(ROOT / "shorts"))
    ap.add_argument("--name", default="")
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--size", default="1080x1920")
    ap.add_argument("--scale", type=int, default=2, choices=[1, 2, 3])
    ap.add_argument("--hero", default="")
    ap.add_argument("--skin", default=None)
    ap.add_argument("--loadout", default=None)
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--stills", default="")
    ap.add_argument("--twice", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--hud", action="store_true")
    ap.add_argument("--hud-zoom", type=int, default=2)
    ap.add_argument("--stack", nargs=2, metavar="VIDEO")
    ap.add_argument("--sound", default="both", choices=["both", "1", "2"])
    o = ap.parse_args()
    there = clip_ids()
    if not shutil.which("ffmpeg") and not o.stills:
        sys.exit("This needs ffmpeg: https://ffmpeg.org (or: winget install Gyan.FFmpeg)")
    if o.stack:
        return stack(o)
    if not o.clips:
        print(__doc__)
        print("Clips (src/clips):", " ".join(there) or "none yet")
        return
    for f in o.clips:
        if f not in there:
            sys.exit(f'No clip "{f}" in src/clips. There are: {" ".join(there)}')
    if o.name and len(o.clips) > 1:
        sys.exit("--name is for one clip at a time")
    if o.twice and not o.stills:
        sys.exit("--twice goes with --stills: it compares the pictures of two runs")
    w, h = map(int, o.size.split("x"))
    if w % 2 or h % 2:
        sys.exit("--size: both numbers must be even (the video format wants it)")
    stills = [float(t) for t in o.stills.split(",")] if o.stills else []
    only = [float(t) for t in o.only.split("-")] if o.only else None
    out = pathlib.Path(o.out)
    out.mkdir(parents=True, exist_ok=True)

    # the browser and the encoder's pieces come from the tools that already drive them
    from _gl import GL_ARGS
    from playwright.sync_api import sync_playwright
    from short import Desk, encoder, loudness

    with tempfile.TemporaryDirectory(prefix="megalock-clip-") as tmp:
        tmp = pathlib.Path(tmp)
        bundle(tmp, o.clips)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Desk, directory=str(tmp)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        codec = None if stills else encoder()
        Desk.sound = tmp / "sound.f32"
        bad = 0
        with sync_playwright() as p:
            browser = p.chromium.launch(args=GL_ARGS + ["--mute-audio", "--autoplay-policy=no-user-gesture-required"])

            def open_page(clip, hud):
                """The game, stopped, with the clip begun: (page, { frames, length, hud })."""
                z = o.hud_zoom if hud else 1
                page = browser.new_page(viewport={"width": w // z, "height": h // z}, device_scale_factor=z)
                page.on("console", lambda m: print("  ", m.text[:400]) if m.type == "error" else None)
                page.on("pageerror", lambda e: print("  ", str(e)[:400]))
                page.goto(f"http://127.0.0.1:{server.server_port}/index.html?nolock")
                page.wait_for_function("() => window.MEGALOCK && window.CLIPS")
                page.evaluate("() => { window.MEGALOCK.frame = () => {}; }")  # from here on it goes a step at a time
                page.wait_for_timeout(100)
                info = page.evaluate(PAGE, {"id": clip, "w": w, "h": h, "ss": o.scale, "fps": o.fps, "hero": o.hero or None, "skin": o.skin, "loadout": o.loadout, "seed": o.seed, "hud": hud})
                if info["hud"] and not hud:
                    page.close()  # the clip asks for the HUD, which wants a page laid out for it
                    return open_page(clip, True)
                return page, info

            for clip in o.clips:
                t0 = time.time()
                name = o.name or clip
                print(clip, flush=True)
                try:
                    if stills:
                        # ---- pictures only
                        sets = []
                        for run in range(2 if o.twice else 1):
                            page, info = open_page(clip, o.hud)
                            made = []
                            for t in sorted(stills):
                                n = max(0, min(info["frames"] - 1, round(t * o.fps)))
                                page.evaluate("n => window.CLIP.to(n + 1)", n)
                                if o.hud or info["hud"]:
                                    page.evaluate("() => window.CLIP.show()")
                                    png = page.screenshot(type="png")
                                else:
                                    png = base64.b64decode(page.evaluate("() => window.CLIP.png()"))
                                to = out / "clips" / f"{name}-{t:05.2f}s{'-again' if run else ''}.png"
                                to.parent.mkdir(parents=True, exist_ok=True)
                                to.write_bytes(png)
                                made.append((to, hashlib.sha1(png).hexdigest()))
                                print(f"  {to}", flush=True)
                            page.evaluate("() => window.CLIP.to(1e9)")  # the rest of it, undrawn, so that all of it can be compared with the rehearsal
                            r = page.evaluate("() => window.CLIP.end()")
                            page.close()
                            sets.append(made)
                        bad += tell(r, rehearsal(clip, o))
                        if o.twice:
                            differ = [a[0].name for a, b in zip(*sets) if a[1] != b[1]]
                            print("  played twice: " + ("the same pictures both times" if not differ else "NOT the same: " + ", ".join(differ)))
                            bad += len(differ)
                        print(f"  made in {time.time() - t0:.0f} s", flush=True)
                        continue

                    # ---- a video
                    page, info = open_page(clip, o.hud)
                    hud = o.hud or info["hud"]
                    lo, hi = 0, info["frames"]
                    if only:
                        lo, hi = max(0, round(only[0] * o.fps)), min(hi, round(only[1] * o.fps))
                        name += "-part"
                    silent = tmp / f"{name}.mp4"
                    source = ["-f", "image2pipe", "-c:v", "png", "-r", str(o.fps), "-i", "-"] if hud else ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", str(o.fps), "-i", "-"]
                    enc = subprocess.Popen(
                        ["ffmpeg", *QUIET, *source,
                         "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", *codec, "-profile:v", "high", "-g", str(o.fps // 2),
                         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", str(silent)],
                        stdin=subprocess.PIPE,
                    )
                    Desk.video = enc.stdin
                    try:
                        if hud:
                            for i in range(info["frames"]):
                                if not page.evaluate("() => window.CLIP.next()"):
                                    break
                                if lo <= i < hi:
                                    page.evaluate("() => window.CLIP.show()")
                                    enc.stdin.write(page.screenshot(type="png"))
                        else:
                            page.evaluate("([a, b]) => window.CLIP.film(a, b)", [lo, hi])
                        page.evaluate("([a, b]) => window.CLIP.sound(a, b)", [lo, hi])
                        r = page.evaluate("() => window.CLIP.end()")
                    except Exception:
                        enc.kill()
                        enc.wait()
                        page.close()
                        raise
                    enc.stdin.close()
                    enc.wait()
                    page.close()
                    to = out / f"{name}.mp4"
                    try:
                        level = ["-af", loudness(Desk.sound)]
                    except Exception:
                        print("  sound: none to speak of, left as it is")
                        level = []
                    ffmpeg(*QUIET, "-i", str(silent), "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", str(Desk.sound), "-map", "0:v", "-map", "1:a",
                           "-c:v", "copy", *level, "-ar", "48000", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", str(to))
                    bad += tell(r, rehearsal(clip, o))
                    print(f"  {to}  {(hi - lo) / o.fps:.1f} s, {hi - lo} frames, {to.stat().st_size / 1e6:.0f} MB, made in {time.time() - t0:.0f} s", flush=True)
                except Exception as e:
                    print("  failed:", str(e)[:800])
                    bad += 1
            browser.close()
        server.shutdown()
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
