"""Make a video of a tall film (src/cine/shorts), ready to put on YouTube Shorts.

    python tools/short.py kai                   writes shorts/kai.mp4
    python tools/short.py                       all of them, one after another
    python tools/short.py kai --out D:/films    somewhere else

Options: --fps 60, --skin <id> (the hero in another skin), --size 1080x1920.

It plays the film in a real browser on the graphics card, a frame at a time and as slowly as it needs,
so no frame is ever dropped. Each is drawn at twice the size and shrunk, which smooths the edges. The
music and the sounds are worked out apart (nothing is played aloud) and joined on, as loud as YouTube
plays things. Needs ffmpeg, and Playwright as the other browser tools do. About a minute a film.
"""
import argparse, base64, functools, http.server, json, pathlib, re, shutil, subprocess, sys, tempfile, threading, time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from _gl import GL_ARGS
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILMS = ROOT / "src" / "cine" / "shorts"
QUIET = ["-hide_banner", "-loglevel", "error", "-y"]

# The page's side of it: start the film with its sound going to an offline context, whose clock is the
# film's, then step it, draw it and post every frame.
FILM = """async ({ id, w, h, fps, skin }) => {
  const g = window.MEGALOCK;
  const R = 48000;
  const later = window.setTimeout;
  const real = g.audio;
  real.unlock();
  const secs = 40;
  const off = new OfflineAudioContext(2, R * secs, R);
  let clock = 0;
  const ctx = new Proxy(off, { get: (t, k) => { if (k === 'currentTime') return clock; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  const master = off.createGain();
  master.gain.value = 0.6;
  master.connect(off.destination);
  const noise = off.createBuffer(1, R / 2, R);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  g.audio = Object.assign(Object.create(Object.getPrototypeOf(real)), { ctx, master, noise, volume: 0.6, last: {}, xpPitch: 0, xpT: 0, unlock() {} });
  // a sound tidies itself away by the real clock, which is not the film's
  window.setTimeout = (f, ms) => (ms > 200 ? 0 : later(f, ms));

  g.settings.gfx = 3;
  g.settings.gfxAuto = false;
  g.applySettings();
  g.renderer.setPixelRatio(2);
  g.renderer.setSize(w, h, false);
  g.post.setSize(w * 2, h * 2);
  g.viewHeight = h * 2;
  g.overlay.width = w * 2;
  g.overlay.height = h * 2;
  window.FILMS[id] = window.SHORTS[id];
  if (skin) g.skinFor = () => skin;
  g.ui.selected = id;
  if (!g.playFilm(id)) throw new Error('the film does not start: see the messages above');
  while (g.film.warm > 0) { g.step(0); g.draw(); }

  const out = new OffscreenCanvas(w, h);
  const c = out.getContext('2d', { alpha: false });
  c.imageSmoothingQuality = 'high';
  const length = g.film.length;
  // a frame is sent while the next is drawn. (As a Blob: Chrome takes ten times as long over a bare array.)
  let sent = Promise.resolve();
  const send = async (px) => {
    const r = await fetch('/frame', { method: 'POST', body: new Blob([px]) });
    if (!r.ok) throw new Error('the encoder stopped');
  };
  const frames = Math.round(length * fps);
  for (let i = 0; i < frames; i++) {
    if (i) {
      clock = g.film.T;
      g.step(1 / fps);
    } else g.step(0);
    if (!g.film) throw new Error(`the film ended after ${i} frames of ${frames}`);
    g.draw();
    c.drawImage(g.renderer.domElement, 0, 0, w, h);
    c.drawImage(g.overlay, 0, 0, w, h);
    const px = c.getImageData(0, 0, w, h).data;
    await sent;
    sent = send(px);
  }
  await sent;
  while (g.film) { clock = g.film.T; g.step(1 / fps); }
  window.setTimeout = later;
  const buf = await off.startRendering();
  const n = Math.round((frames / fps) * R);
  const pcm = new Float32Array(n * 2);
  for (let k = 0; k < 2; k++) {
    const x = buf.getChannelData(k);
    for (let i = 0; i < n; i++) pcm[i * 2 + k] = x[i] * Math.min(1, (n - i) / (R * 0.02)); // no click where it goes round
  }
  await fetch('/sound', { method: 'POST', body: new Blob([pcm]) });
  g.audio = real;
  return { frames, length };
}"""


def ffmpeg(*args, **kw):
    return subprocess.run(["ffmpeg", *args], check=True, capture_output=True, text=True, **kw)


def encoder():
    """The graphics card's encoder if it has one: it leaves the processor alone. Otherwise a few cores and no more."""
    try:
        ffmpeg(*QUIET, "-f", "lavfi", "-i", "color=s=256x256:d=0.1", "-c:v", "h264_nvenc", "-f", "null", "-")
        return ["-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0", "-maxrate", "60M", "-bufsize", "120M"]
    except subprocess.CalledProcessError:
        return ["-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "4"]


def bundle(to, ids):
    """The game with these tall films in it, in a folder of its own: game.js does not have them."""
    at = lambda p: json.dumps((ROOT / "src" / p).as_posix())
    entry = to / "entry.js"
    entry.write_text(
        f"import {at('main.js')};\nimport {{ FILMS }} from {at('cine/films/index.js')};\n"
        + "".join(f"import film{i} from {at(f'cine/shorts/{f}.js')};\n" for i, f in enumerate(ids))
        + "window.FILMS = FILMS;\nwindow.SHORTS = { " + ", ".join(f"{f}: film{i}" for i, f in enumerate(ids)) + " };\n",
        encoding="utf-8",
    )
    made = subprocess.run(
        ["node", str(ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"), str(entry), "--bundle", "--format=iife", "--target=es2022", f"--outfile={to / 'game.js'}", "--log-level=error"],
        cwd=ROOT, capture_output=True, text=True,
    )
    if made.returncode:
        sys.exit(made.stderr)
    shutil.copy(ROOT / "index.html", to / "index.html")


class Desk(http.server.SimpleHTTPRequestHandler):
    """Serves the page, and takes its frames and its sound."""
    protocol_version = "HTTP/1.1"  # one connection for all the frames: a new one for each, and sooner or later one is refused
    video = None
    sound = None

    def do_POST(self):
        left = int(self.headers["Content-Length"])
        ok = True
        if self.path == "/frame":
            while left > 0:
                part = self.rfile.read(min(left, 1 << 20))
                left -= len(part)
                try:
                    Desk.video.write(part)
                except OSError:
                    ok = False
        else:
            Desk.sound.write_bytes(self.rfile.read(left))
        self.send_response(200 if ok else 500)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *_):
        pass


def loudness(pcm):
    """What to do to the sound so that it is as loud as YouTube plays things (-14 LUFS), measured first and then set."""
    target = "I=-14:TP=-1.5:LRA=11"
    said = ffmpeg("-hide_banner", "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", str(pcm), "-af", f"loudnorm={target}:print_format=json", "-f", "null", "-").stderr
    m = json.loads(re.findall(r"\{[^{}]*input_i[^{}]*\}", said)[-1])
    print(f"  sound: {m['input_i']} LUFS, peak {m['input_tp']} dB, before it is brought to -14")
    return f"loudnorm={target}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("films", nargs="*")
    ap.add_argument("--out", default=str(ROOT / "shorts"))
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--skin", default="")
    ap.add_argument("--size", default="1080x1920")
    o = ap.parse_args()
    if not shutil.which("ffmpeg"):
        sys.exit("This needs ffmpeg: https://ffmpeg.org (or: winget install Gyan.FFmpeg)")
    there = [f.stem for f in sorted(FILMS.glob("*.js"))]
    for f in o.films:
        if f not in there:
            sys.exit(f'No tall film "{f}". There are: {" ".join(there)}')
    ids = o.films or there
    w, h = map(int, o.size.split("x"))
    out = pathlib.Path(o.out)
    out.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="megalock-short-") as tmp:
        tmp = pathlib.Path(tmp)
        bundle(tmp, ids)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Desk, directory=str(tmp)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        codec = encoder()
        Desk.sound = tmp / "sound.f32"
        bad = 0
        with sync_playwright() as p:
            browser = p.chromium.launch(args=GL_ARGS + ["--mute-audio", "--autoplay-policy=no-user-gesture-required"])
            for film in ids:
                t0 = time.time()
                print(film, flush=True)
                page = browser.new_page(viewport={"width": w, "height": h})
                page.on("console", lambda m: print("  ", m.text[:400]) if m.type == "error" else None)
                page.on("pageerror", lambda e: print("  ", str(e)[:400]))
                page.goto(f"http://127.0.0.1:{server.server_port}/index.html?nolock")
                page.wait_for_function("() => window.MEGALOCK && window.SHORTS")
                page.evaluate("() => { window.MEGALOCK.frame = () => {}; }")  # from here on it goes a step at a time
                page.wait_for_timeout(100)
                silent = tmp / f"{film}.mp4"
                enc = subprocess.Popen(
                    ["ffmpeg", *QUIET, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", str(o.fps), "-i", "-",
                     "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", *codec, "-profile:v", "high", "-g", str(o.fps // 2),
                     "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", str(silent)],
                    stdin=subprocess.PIPE,
                )
                Desk.video = enc.stdin
                try:
                    r = page.evaluate(FILM, {"id": film, "w": w, "h": h, "fps": o.fps, "skin": o.skin})
                except Exception as e:
                    print("  failed:", str(e)[:600])
                    bad += 1
                    enc.kill()
                    enc.wait()
                    page.close()
                    continue
                enc.stdin.close()
                enc.wait()
                page.close()
                to = out / f"{film}.mp4"
                ffmpeg(*QUIET, "-i", str(silent), "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", str(Desk.sound), "-map", "0:v", "-map", "1:a",
                       "-c:v", "copy", "-af", loudness(Desk.sound), "-ar", "48000", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", str(to))
                print(f"  {to}  {r['length']:.1f} s, {r['frames']} frames, {to.stat().st_size / 1e6:.0f} MB, made in {time.time() - t0:.0f} s", flush=True)
            browser.close()
        server.shutdown()
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
