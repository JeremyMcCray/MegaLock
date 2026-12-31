"""Put a voice, some footage and big captions together into a YouTube Short.

    python tools/voiceover.py ring              reads shorts/voiceover/ring.txt, writes shorts/voiceover/ring.mp4
    python tools/voiceover.py ring --draft      a small, quick one, to see how it goes. Needs no voice yet, and
                                                shows a grey card for footage that is not there yet
    python tools/voiceover.py ring --plan       makes nothing: says what goes where, and what is missing

Options: --out <file.mp4>, --size 1080x1920, --fps 60.

No browser: only ffmpeg. The full video is encoded on the graphics card, as tools/short.py does.

THE SCRIPT FILE is plain text, one a video. Change a word or a time in it and run the tool again.

    voice: voice/ring                           settings first, `name: value`
    captions: low

    0.0   That's not the sky.                   a line you say, after the second you expect to start it
          footage/ring-sky from 2               under it, set in: what is on screen while you say it
    1.5   That's more *ground*.                 words in *stars* are gold
          footage/ring-sky on
    3.0   (pause)                               a line in brackets is not said: only the picture, for that long
          pictures/ring from 0 to 1.6
    4.0   end

A line that starts with # is a note, and is skipped.

The captions are the words you say, a few at a time. Put a / between two words to break a caption there.

THE TIMES in front of the lines are only a plan. Once there is a voice the tool finds each line in it, by the
pauses, closes the pauses up, and moves the pictures and the captions to where the words really are. So record
with a full second of silence between lines, and only short stops inside one (a long one is shortened to 0.3 s).
For a silence on purpose, use a line in brackets. (`times: written` turns all that off: the voice is used as it
is, and the times are the ones you wrote.)

WHAT IS ON SCREEN, one a row: a file, and then any of these words.

    from 2.5     start this far into the clip (s). Without it: from the beginning
    to 4.0       and never show it past here. If your line lasts longer the clip runs slower (half speed at
                 most, and then it stands still). Without it: as much of the clip as the line needs
    on           carry on from where this same clip stopped the last time
    for 0.4      be on screen for this long (s). Pictures without it share out the rest of the line
    zoom 1.4     come closer                    at 50 100   and look here: % across, % down (50 50 is the middle)
    mute         without its sound              loop        round and round
    push         creep slowly closer (for a still picture)

If a line has as many pictures as captions, each picture comes with its caption.

A file is a video of any shape (a wide one is cut to the tall middle of it), a picture, or a folder of numbered
pictures (30 a second). Names start from the script's folder, and need no ending: `footage/ring-sky` finds
ring-sky.mkv, or .mp4, or .mov.

SETTINGS, all optional but the first:

    voice: voice/ring         the recording, from a phone or anything else
    skip: 3, 5                pieces of the recording to leave out (the tool numbers them). For a line said twice
    captions: low             high, middle, low or off. All of them keep clear of YouTube's own title and buttons
    game sound: normal        quiet, normal, loud or off: how loud the footage is. It ducks under the voice anyway
    music: ../new/coil        the sound of this file under all of it, softly, round and round
    gap: 0.15                 the breath left between two lines (s)
    tail: 0.5                 how long the last picture stays after the last word (s)
    times: voice              or `written`, see above
"""
import argparse, array, json, math, pathlib, re, shutil, subprocess, sys, tempfile, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOME = ROOT / "shorts" / "voiceover"
QUIET = ["-hide_banner", "-loglevel", "error", "-y"]
VIDEO = [".mp4", ".mkv", ".mov", ".webm", ".avi", ".m4v"]
STILL = [".png", ".jpg", ".jpeg", ".webp"]
SOUND = [".m4a", ".mp3", ".wav", ".aac", ".ogg", ".opus", ".flac", ".amr", ".3gp"]
R = 48000  # samples a second
FRAMES = 30  # pictures a second in a folder of them
PACE = 2.5  # words a second, for a line with no voice and nothing after it
BREATH = 0.3  # the longest pause left inside a line (s)

# Where captions stand, on a picture 1080 by 1920. YouTube puts icons over the top 8%, the title over the lowest
# 20%, and buttons down the right from x = 943 (src/cine/README.md, "Keep clear"): so nothing past 137 to 943.
PLACE = {"high": (8, 150), "middle": (5, 900), "low": (5, 1330)}  # where it is held (8: by its top, 5: by its middle), and how far down
SIDE = 137
FONT, LETTERS = "Segoe UI Black", 140
GOLD = "&H3AC8FF&"  # blue, green, red: that is how these files have it
GAME = {"quiet": -28, "normal": -22, "loud": -17, "off": None}  # LUFS, before it ducks. The voice is at -16
MUSIC = -25  # LUFS, before it ducks
NAMES = ["voice", "skip", "captions", "game sound", "music", "gap", "tail", "times"]


class Trouble(Exception):
    """Something the person can put right: said in one line, with no traceback."""


def ffmpeg(*args, **kw):
    p = subprocess.run(["ffmpeg", *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)
    if p.returncode:
        raise Trouble("ffmpeg stopped:\n" + "\n".join(p.stderr.strip().splitlines()[-6:]))
    return p.stderr


# ------------------------------------------------------------------ the script file


class Line:
    def __init__(self, at, text):
        self.at, self.text, self.pics = at, text, []
        self.said = not re.fullmatch(r"\(.*\)", text)
        self.start = self.long = 0.0  # where it ends up in the video (s)
        self.voiced = None  # the moments something is heard, from its start (s)


class Pic:
    def __init__(self, name):
        self.name, self.file, self.kind = name, None, None  # kind: video, still, frames, or None: not there
        self.a, self.b, self.hold, self.zoom, self.look = 0.0, None, None, 1.0, (50.0, 50.0)
        self.on = self.mute = self.loop = self.push = False


def number(s, what):
    try:
        return float(s)
    except (TypeError, ValueError):
        raise Trouble(f"{what}: a number should be here, not \"{s}\"")


def pic_of(row, where):
    words = row.split()
    p, i = Pic(words[0]), 1

    def nxt():
        nonlocal i
        i += 1
        return number(words[i] if i < len(words) else None, where)

    while i < len(words):
        w = words[i].lower()
        if w == "from": p.a = nxt()
        elif w == "to": p.b = nxt()
        elif w == "for": p.hold = nxt()
        elif w == "zoom": p.zoom = max(1.0, nxt())
        elif w == "at": p.look = (nxt(), nxt())
        elif w in ("on", "mute", "loop", "push"): setattr(p, w, True)
        else: raise Trouble(f'{where}: "{words[i]}" is not one of the words a picture takes (see the top of tools/voiceover.py)')
        i += 1
    if p.b is not None and p.b <= p.a and not p.on:
        raise Trouble(f"{where}: it stops (to {p.b:g}) before it starts (from {p.a:g})")
    return p


def read(path):
    """The settings and the lines of a script file."""
    sets, lines, end = {}, [], None
    for n, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        row, where = raw.strip(), f"{path.name}, row {n}"
        if not row or row.startswith("#"):
            continue
        said = re.match(r"(\d+(?:\.\d+)?)\s+(\S.*)$", row)
        name = re.match(r"([a-z ]+):\s*(.*)$", row)
        if raw[0] not in " \t" and said:
            at = float(said[1])
            if lines and at <= lines[-1].at:
                raise Trouble(f"{where}: {at:g} s is not after the line before it ({lines[-1].at:g} s)")
            if said[2].lower() == "end":
                end = at
            else:
                lines.append(Line(at, said[2].strip()))
        elif raw[0] in " \t":
            if not lines:
                raise Trouble(f"{where}: a picture with no line above it")
            lines[-1].pics.append(pic_of(row, where))
        elif name and name[1] in NAMES:
            sets[name[1]] = name[2].strip()
        else:
            raise Trouble(f"{where}: I cannot read this. A line you say starts with its time, a picture is set in, a setting is one of: {', '.join(NAMES)}")
    if not lines:
        raise Trouble(f"{path.name} has no lines in it")
    if not lines[0].pics:
        raise Trouble(f'{path.name}: the first line needs a picture under it')
    for name, may in (("captions", [*PLACE, "off"]), ("game sound", list(GAME)), ("times", ["voice", "written"])):
        if name in sets and sets[name] not in may:
            raise Trouble(f'{path.name}: "{name}" can be {", ".join(may)}, not "{sets[name]}"')
    for a, b in zip(lines, lines[1:]):
        a.long = b.at - a.at
    last = lines[-1]
    last.long = end - last.at if end else max(1.0, len(last.text.split()) / PACE)
    start = lines[0].at
    for l in lines:
        l.start = l.at - start
    return sets, lines


def find(base, name, kinds):
    """The file a name in a script stands for: with or without its ending. The newest, if there are several."""
    p = base / name
    if p.is_file() or p.is_dir():
        return p
    there = [q for k in kinds for q in p.parent.glob(p.name + ".*") if q.suffix.lower() == k and q.stem == p.name]
    return max(there, key=lambda q: q.stat().st_mtime) if there else None


def probe(file):
    """Width, height, seconds, and whether it has sound."""
    said = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(file)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    d = json.loads(said.stdout or "{}")
    v = next((s for s in d.get("streams", []) if s["codec_type"] == "video"), {})
    w, h = v.get("width", 0), v.get("height", 0)
    if any(abs(int(float(x.get("rotation", 0)))) % 180 == 90 for x in v.get("side_data_list", [])):
        w, h = h, w  # filmed on a phone held upright: ffmpeg turns it round by itself
    return w, h, float(d.get("format", {}).get("duration", 0) or 0), any(s["codec_type"] == "audio" for s in d.get("streams", []))


# ------------------------------------------------------------------ the voice


def loudness(file):
    """(LUFS, all that ffmpeg measured) of a sound file; None if it is silent."""
    said = ffmpeg("-hide_banner", "-i", file, "-vn", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-")
    m = json.loads(re.findall(r"\{[^{}]*input_i[^{}]*\}", said)[-1])
    i = float(m["input_i"])
    return (i, m) if i > -69 else (None, m)


def voice_of(file, tmp):
    """The recording cleaned (rumble, hiss, the difference between loud and soft words) and brought to -16 LUFS, as samples."""
    clean = tmp / "clean.wav"
    ffmpeg(*QUIET, "-i", file, "-vn", "-ac", "1", "-ar", R, "-af", "highpass=f=80,afftdn=nr=10:nf=-45,acompressor=threshold=0.09:ratio=3:attack=6:release=140", clean)
    i, _ = loudness(clean)
    if i is None:
        raise Trouble(f"{file.name} is silent")
    raw = tmp / "voice.s16"
    ffmpeg(*QUIET, "-i", clean, "-af", f"volume={-16 - i:.2f}dB,alimiter=limit=0.89:level=0", "-f", "s16le", "-ar", R, "-ac", "1", raw)
    a = array.array("h")
    a.frombytes(raw.read_bytes())
    return a


def heard(a):
    """The stretches of a recording where somebody is speaking: [start, end] in seconds."""
    step = R // 50
    db = []
    for i in range(0, len(a) - step, step):
        s = a[i:i + step:6]
        db.append(10 * math.log10(sum(x * x for x in s) / len(s) / 32768 ** 2 + 1e-9))
    if not db:
        return []
    ranked = sorted(db)
    lo, hi = ranked[len(db) // 10], ranked[int(len(db) * 0.95)]
    level = max(lo + 0.35 * (hi - lo), hi - 32)  # over the room's own hiss, and not so low that a breath is a word
    runs = []
    for i, d in enumerate(db):
        if d < level:
            continue
        t = i / 50
        if runs and t - runs[-1][1] < 0.1:
            runs[-1][1] = t + 0.02
        else:
            runs.append([t, t + 0.02])
    # a click by itself (the phone put down, a tap on the button) is not a word
    far = lambda i, d: (i == 0 or runs[i][0] - runs[i - 1][1] > d) and (i == len(runs) - 1 or runs[i + 1][0] - runs[i][1] > d)
    return [r for i, r in enumerate(runs) if not (r[1] - r[0] < 0.16 and far(i, 0.4))]


def pieces(runs, n):
    """The recording cut into `n` pieces at its longest pauses: [[stretch, ...], ...]."""
    if len(runs) < n:
        raise Trouble(f"I can hear only {len(runs)} separate pieces in the recording, and there should be {n}: one a line, with a second of silence between them")
    gaps = sorted(range(1, len(runs)), key=lambda i: runs[i][0] - runs[i - 1][1], reverse=True)
    out, k = [], 0
    for c in [*sorted(gaps[:n - 1]), len(runs)]:
        out.append(runs[k:c])
        k = c
    return out


def cut(a, lines, skip, gap, tail, tmp):
    """Lay the lines of the recording end to end, and give every line its place by them. Returns the new voice, as a file."""
    spoken = [l for l in lines if l.said]
    cuts = pieces(heard(a), len(spoken) + len(skip))
    bad = [s for s in skip if not 1 <= s <= len(cuts)]
    if bad:
        raise Trouble(f"skip: there is no piece {bad[0]}: they run from 1 to {len(cuts)}")
    print("  what I heard in the recording:")
    clock = lambda t: f"{int(t // 60)}:{t % 60:04.1f}"
    left = iter(spoken)
    kept = [p for i, p in enumerate(cuts, 1) if i not in skip]
    # how fast this person talks: a piece far off that for its words is likely the wrong one
    count = lambda l: len(l.text.replace(" / ", " ").split())
    talk = lambda p: sum(b - a for a, b in p)
    pace = sorted(talk(p) / count(l) for p, l in zip(kept, spoken))[len(kept) // 2]
    for i, p in enumerate(cuts, 1):
        t0, t1 = p[0][0], p[-1][1]
        head = f"  {i:3}  at {clock(t0)}  {t1 - t0:4.1f} s"
        if i in skip:
            print(f"{head}  (skipped)")
            continue
        l = next(left)
        print(f"{head}  {l.text.replace('*', '').replace(' / ', ' ')}")
        want = pace * count(l) + 0.3
        stops = [x[1] for x, y in zip(p, p[1:]) if y[0] - x[1] > 0.45]
        if len(stops) > len(re.findall(r"[.,?!:;](?=\*?\s)", l.text)):  # more than its full stops and commas ask for
            print(f"         ^ stops for a while inside the line, at {', '.join(map(clock, stops))}. Did you say it twice? Then add this to the script, and run it again:   skip: {', '.join(map(str, sorted([*skip, i])))}")
        elif talk(p) > 2.2 * want or talk(p) < 0.4 * (want - 0.3):
            print("         ^ an odd length for these words. Is it the right piece? Listen to the recording there")
    out, t, k = array.array("h"), 0.0, 0
    for l in lines:
        l.start = t
        if l.said:
            p = kept[k]
            k += 1
            parts = [[p[0]]]  # where the line is cut to take the middle out of a long pause
            for u, v in zip(p, p[1:]):
                if v[0] - u[1] > BREATH + 0.05:
                    parts.append([])
                parts[-1].append(v)
            s, l.voiced = array.array("h"), []
            for i, part in enumerate(parts):
                before = BREATH * 0.35 if i else 0.03 if l is lines[0] else 0.06  # the first word is on the first frame
                after = BREATH * 0.65 if i < len(parts) - 1 else 0.14
                x0, x1 = max(0, int((part[0][0] - before) * R)), min(len(a), int((part[-1][1] + after) * R))
                bit = a[x0:x1]
                f = R // 100
                for j in range(min(f, len(bit) // 2)):  # no clicks where it is cut
                    bit[j] = int(bit[j] * j / f)
                    bit[-1 - j] = int(bit[-1 - j] * j / f)
                l.voiced += [(u + (len(s) - x0) / R, v + (len(s) - x0) / R) for u, v in part]
                s.extend(bit)
            l.long = len(s) / R + gap
        else:
            s = array.array("h")
        want = int((t + l.long) * R)
        out.extend(s)
        out.extend(array.array("h", bytes(2 * max(0, want - len(out)))))
        t += l.long
    lines[-1].long += tail - (gap if lines[-1].said else 0)
    to = tmp / "voice-cut.s16"
    to.write_bytes(out.tobytes())
    return to


# ------------------------------------------------------------------ the captions


def chunks(text):
    """A line cut into captions: two or three words each, and never across a full stop or a comma."""
    out = []
    for part in text.split(" / "):
        for clause in re.findall(r"[^.,?!:;]+[.,?!:;]*(?:\s|$)|\S+", part):
            words = clause.split()
            if not words:
                continue
            size = lambda i, j: sum(len(w.strip("*")) + 1 for w in words[i:j]) - 1
            best = {0: (0, None)}
            for j in range(1, len(words) + 1):
                best[j] = min((best[i][0] + (max(0, size(i, j) - 15) ** 2) * 3 + (15 - min(15, size(i, j))) ** 2 + 30 + (400 if j - i > 4 else 0), i) for i in range(max(0, j - 5), j))
            j, cut = len(words), []
            while j:
                i = best[j][1]
                cut.append(" ".join(words[i:j]))
                j = i
            out += cut[::-1]
    return out


def moments(line):
    """[(caption, from, to)] in the video's time, by how long each takes to say."""
    cs = chunks(line.text)
    voiced = line.voiced or [(0, line.long * 0.92)]
    # captions that belong to one breath: up to a full stop or a comma. If the speaker paused that often, every
    # breath of theirs is one of these, and starts when it starts
    breaths = [[]]
    for i, c in enumerate(cs):
        breaths[-1].append(c)
        if c.rstrip("*")[-1] in ".,?!:;" and i < len(cs) - 1:
            breaths.append([])
    rest = sorted(range(1, len(voiced)), key=lambda i: voiced[i][0] - voiced[i - 1][1], reverse=True)[:len(breaths) - 1]
    if len(rest) == len(breaths) - 1 and all(voiced[i][0] - voiced[i - 1][1] > 0.12 for i in rest):
        at = [0, *sorted(rest), len(voiced)]
        talk = [voiced[i:j] for i, j in zip(at, at[1:])]
    else:
        breaths, talk = [cs], [voiced]

    out = []
    for some, said in zip(breaths, talk):
        weight = [sum(c.isalnum() for c in x) + 1.2 * len(x.split()) for x in some]
        total, whole, done = sum(b - a for a, b in said), sum(weight), 0

        def when(part):  # the moment by which this part of the talking is done, the silences left out
            left = part * total
            for a, b in said:
                if left <= b - a + 1e-6:
                    return a + left
                left -= b - a
            return said[-1][1]

        for c, w in zip(some, weight):
            out.append([c, when(done / whole + 1e-6)])
            done += w
    out[0][1] = min(out[0][1], 0.0)  # the first is up from the start of the line
    ends = [x[1] for x in out[1:]] + [line.long]
    return [(c, line.start + a, line.start + b) for (c, a), b in zip(out, ends) if b - a > 0.02]


def ass(lines, place, missing):
    """The captions as a subtitle file for ffmpeg to draw."""
    stamp = lambda t: f"{int(t // 3600)}:{int(t // 60) % 60:02}:{t % 60:05.2f}"
    rows = []
    if place != "off":
        for l in lines:
            if not l.said:
                continue
            for c, a, b in moments(l):
                words = re.sub(r"\*([^*]+)\*", lambda m: f"{{\\c{GOLD}}}{m[1]}{{\\c&HFFFFFF&}}", c)
                pop = "\\fscx86\\fscy86\\t(0,70,\\fscx103\\fscy103)\\t(70,130,\\fscx100\\fscy100)"
                rows.append(f"Dialogue: 1,{stamp(a)},{stamp(b)},Say,,0,0,0,,{{\\an{PLACE[place][0]}\\pos(540,{PLACE[place][1]}){pop}}}{words}")
    for name, a, b in missing:
        rows.append(f"Dialogue: 0,{stamp(a)},{stamp(b)},Card,,0,0,0,,{{\\an5\\pos(540,760)}}{name}\\Ngoes here")
    style = "0,0,0,0,100,100,{gap},0,1,{edge},{drop},5,{side},{side},0,1"
    return "\n".join([
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Say,{FONT},{LETTERS},&HFFFFFF,&HFFFFFF,&H0F0607,&H800F0607," + style.format(gap=-1, edge=11, drop=6, side=SIDE),
        f"Style: Card,{FONT},52,&HC8C8C8,&HC8C8C8,&H303030,&H303030," + style.format(gap=0, edge=0, drop=0, side=80),
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", *rows, "",
    ])


# ------------------------------------------------------------------ the pictures


def share(line):
    """How long each picture under a line is up (s)."""
    if len(line.pics) > 1 and line.said and not any(p.hold for p in line.pics) and len(line.pics) == len(chunks(line.text)):
        ends = [b - line.start for _, _, b in moments(line)]  # one picture a caption: they change together
        if len(ends) == len(line.pics):
            return [b - a for a, b in zip([0, *ends], ends)]
    fixed = sum(p.hold for p in line.pics if p.hold)
    rest = [p for p in line.pics if not p.hold]
    room = line.long - fixed
    k = 1.0
    if rest and room < 0.15 * line.long * len(rest) or not rest:  # the line is too short for what was asked (or nobody takes up the slack)
        room = 0.15 * line.long * len(rest)
        k = (line.long - room) / fixed
    # clips with a `from` and a `to` are given room by how long they are, the others an even share
    span = [p.b - p.a if p.b is not None and not p.on else None for p in rest]
    known = [s for s in span if s]
    even = sum(known) / len(known) if known else 1.0
    whole = sum(s or even for s in span)
    parts = iter((s or even) / whole * room for s in span)
    return [p.hold * k if p.hold else next(parts) for p in line.pics]


def shots(lines, base, fps, draft):
    """Every stretch of picture in order: what file, from where, how fast, and how many frames of the video."""
    out, stopped, t, missing = [], {}, 0.0, []
    seen = {}
    for i, l in enumerate(lines):
        if not l.pics:  # nothing under it: the last picture carries on
            p = lines[i - 1].pics[-1]
            q = Pic(p.name)
            q.on, q.zoom, q.look, q.mute, q.loop, q.b = True, p.zoom, p.look, p.mute, p.loop, p.b
            l.pics = [q]
        for p, long in zip(l.pics, share(l)):
            if p.name not in seen:
                f = find(base, p.name, VIDEO + STILL)
                if f is None:
                    seen[p.name] = (None, None, 0, 0, 0, False)
                elif f.is_dir():
                    files = sorted(f.glob("*.png"))
                    w, h, _, _ = probe(files[0])
                    seen[p.name] = (f, "frames", w, h, len(files) / FRAMES, False)
                else:
                    seen[p.name] = (f, "still" if f.suffix.lower() in STILL else "video", *probe(f))
            p.file, p.kind, w, h, whole, sound = seen[p.name]
            n0, n1 = round(t * fps), round((t + long) * fps)
            t += long
            if n1 <= n0:
                continue
            need = (n1 - n0) / fps
            a = stopped.get(p.name, p.a) if p.on else p.a
            stop = whole if p.b is None else min(p.b, whole or p.b)
            speed = 1.0
            if p.kind in ("video", "frames") and not p.loop:
                if a >= stop - 0.03:
                    raise Trouble(f'{p.name} is only {whole:.1f} s long: nothing is left of it at {a:.1f} s, where "{l.text}" wants it')
                speed = min(1.0, max(0.5, (stop - a) / need))
                if (stop - a) / need < 0.5:
                    print(f'  careful: only {stop - a:.1f} s of {p.name} for the {need:.1f} s of "{l.text.replace('*', '')}": it will stand still at the end')
            stopped[p.name] = a + need * speed
            if p.kind is None:
                if missing and missing[-1][0] == p.name and abs(missing[-1][2] - n0 / fps) < 0.01:
                    missing[-1][2] = n1 / fps
                else:
                    missing.append([p.name, n0 / fps, n1 / fps])
            out.append(dict(p=p, w=w, h=h, a=a, speed=speed, n=n1 - n0, need=need, sound=sound and not p.mute, line=l, whole=whole))
    if missing and not draft:
        names = list(dict.fromkeys(m[0] for m in missing))
        raise Trouble("This footage is not there yet:\n" + "\n".join(f"    {base / n}  (.mp4, .mkv or .mov)" for n in names) + "\nMake it (START-HERE.md says how), or run with --draft to see the video without it.")
    return out, missing


def frame(s, W, H):
    """The filters that cut a picture to the tall frame."""
    p = s["p"]
    if s["w"] * H > s["h"] * W:
        ch = s["h"] / p.zoom
        cw = ch * W / H
    else:
        cw = s["w"] / p.zoom
        ch = cw * H / W
    cw, ch = 2 * round(cw / 2), 2 * round(ch / 2)
    cw, ch = min(cw, s["w"]), min(ch, s["h"])
    x, y = (round((full - part) * max(0, min(100, at)) / 100) for full, part, at in ((s["w"], cw, p.look[0]), (s["h"], ch, p.look[1])))
    out = f"crop={cw}:{ch}:{x}:{y},"
    if p.push:
        k = f"(1+0.05*t/{s['need']:.3f})"
        out += f"scale=w='2*trunc({W}*{k}/2)':h='2*trunc({H}*{k}/2)':eval=frame:out_color_matrix=bt709:out_range=tv,crop={W}:{H},"
    else:
        out += f"scale={W}:{H}:flags=bicubic:out_color_matrix=bt709:out_range=tv,"
    return out + "setsar=1,format=yuv420p"


def picture(list_, W, H, fps, cwd, to, codec):
    """All the pictures one after another, with the captions over them, and no sound."""
    args, chain = [], []
    for i, s in enumerate(list_):
        p, more = s["p"], s["need"] * s["speed"] + 0.2
        if p.kind == "video":
            args += (["-stream_loop", "-1"] if p.loop else []) + ["-threads", "2", "-ss", f"{s['a']:.3f}", "-t", f"{more:.3f}", "-i", p.file]
        elif p.kind == "frames":
            files = sorted(p.file.glob("*.png"))
            first = int(files[0].stem) + min(len(files) - 1, round(s["a"] * FRAMES) % len(files) if p.loop else round(s["a"] * FRAMES))
            # going round it always starts from the first picture: a step is too short for anyone to tell
            args += (["-loop", "1"] if p.loop else []) + ["-framerate", FRAMES, "-start_number", files[0].stem if p.loop else first, "-t", f"{more:.3f}", "-i", p.file / f"%0{len(files[0].stem)}d.png"]
        elif p.kind == "still":
            args += ["-loop", "1", "-framerate", fps, "-t", f"{more:.3f}", "-i", p.file]
        else:
            args += ["-f", "lavfi", "-t", f"{more:.3f}", "-i", f"color=c=0x3a3a44:s={W}x{H}:r={fps}"]
        cut = frame(s, W, H) if p.kind else "setsar=1,format=yuv420p"
        chain.append(f"[{i}:v]setpts=(PTS-STARTPTS)/{s['speed']:.4f},fps={fps},{cut},tpad=stop_mode=clone:stop_duration={s['need']:.3f},trim=end_frame={s['n']},setpts=PTS-STARTPTS[v{i}]")
    chain.append("".join(f"[v{i}]" for i in range(len(list_))) + f"concat=n={len(list_)}:v=1:a=0,ass=captions.ass[out]")
    ffmpeg(*QUIET, *args, "-filter_complex_threads", "2", "-filter_complex", ";".join(chain), "-map", "[out]", "-an", "-r", fps, *codec,
           "-g", fps // 2, "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", to, cwd=cwd)


def encoder(small):
    """The graphics card's encoder if it has one, set as in tools/short.py. Otherwise a few cores and no more."""
    if small:
        return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-threads", "2"]
    try:
        ffmpeg(*QUIET, "-f", "lavfi", "-i", "color=s=256x256:d=0.1", "-c:v", "h264_nvenc", "-f", "null", "-")
        return ["-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0", "-maxrate", "60M", "-bufsize", "120M", "-profile:v", "high"]
    except Trouble:
        return ["-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "4", "-profile:v", "high"]


# ------------------------------------------------------------------ the sound


def game_sound(list_, level, tmp):
    """The footage's own sound, in step with the pictures, brought to `level` LUFS. None if there is none."""
    if level is None or not any(s["sound"] for s in list_):
        return None
    args, chain, k = [], [], 0
    for i, s in enumerate(list_):
        if s["sound"]:
            args += (["-stream_loop", "-1"] if s["p"].loop else []) + ["-ss", f"{s['a']:.3f}", "-t", f"{s['need'] * s['speed'] + 0.1:.3f}", "-vn", "-i", s["p"].file]
            slow = f"atempo={s['speed']:.4f}," if s["speed"] < 0.999 else ""
            chain.append(f"[{k}:a]asetpts=PTS-STARTPTS,aresample={R},aformat=channel_layouts=stereo,{slow}apad,atrim=duration={s['need']:.4f},"
                         f"afade=t=in:d=0.04,afade=t=out:st={max(0, s['need'] - 0.05):.4f}:d=0.05,asetpts=PTS-STARTPTS[a{i}]")
            k += 1
        else:
            chain.append(f"anullsrc=r={R}:cl=stereo,atrim=duration={s['need']:.4f}[a{i}]")
    chain.append("".join(f"[a{i}]" for i in range(len(list_))) + f"concat=n={len(list_)}:v=0:a=1[out]")
    raw, to = tmp / "game-raw.wav", tmp / "game.wav"
    ffmpeg(*QUIET, *args, "-filter_complex", ";".join(chain), "-map", "[out]", "-ar", R, raw)
    i, _ = loudness(raw)
    if i is None:
        return None
    ffmpeg(*QUIET, "-i", raw, "-af", f"volume={min(30, level - i):.2f}dB,alimiter=limit=0.7:level=0", "-ar", R, to)
    return to


def with_music(game, file, long, tmp):
    """The music under the footage's own sound."""
    raw, to = tmp / "music-raw.wav", tmp / "bed.wav"
    ffmpeg(*QUIET, "-stream_loop", "-1", "-t", f"{long:.3f}", "-i", file, "-vn", "-ac", "2", "-ar", R, "-af", f"afade=t=out:st={max(0, long - 0.4):.3f}:d=0.4", raw)
    i, _ = loudness(raw)
    if i is None:
        return game
    level = f"volume={MUSIC - i:.2f}dB"
    if game:
        ffmpeg(*QUIET, "-i", raw, "-i", game, "-filter_complex", f"[0:a]{level}[m];[m][1:a]amix=inputs=2:normalize=0[out]", "-map", "[out]", "-ar", R, to)
    else:
        ffmpeg(*QUIET, "-i", raw, "-af", level, "-ar", R, to)
    return to


def mix(voice, game, long, tmp):
    """The voice over the game, which ducks while somebody is speaking."""
    to = tmp / "mix.wav"
    v = ["-f", "s16le", "-ar", R, "-ac", "1", "-i", voice] if voice else None
    full = f"apad,atrim=duration={long:.4f}"
    if v and game:
        ffmpeg(*QUIET, *v, "-i", game, "-filter_complex",
               f"[0:a]aformat=channel_layouts=stereo,{full},asplit[v][key];[1:a]{full}[g];[g][key]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=320[low];[v][low]amix=inputs=2:normalize=0[out]",
               "-map", "[out]", "-ar", R, to)
    elif v:
        ffmpeg(*QUIET, *v, "-af", f"aformat=channel_layouts=stereo,{full}", "-ar", R, to)
    elif game:
        ffmpeg(*QUIET, "-i", game, "-af", full, "-ar", R, to)
    else:
        return None
    return to


def join(silent, sound, to):
    """Picture and sound in one file, as loud as YouTube plays things: measured first, and then set (as in tools/short.py)."""
    if not sound:
        ffmpeg(*QUIET, "-i", silent, "-c", "copy", "-movflags", "+faststart", to)
        return
    i, m = loudness(sound)
    af = []
    if i is not None:
        af = ["-af", f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"]
    ffmpeg(*QUIET, "-i", silent, "-i", sound, "-map", "0:v", "-map", "1:a", "-c:v", "copy", *af, "-ar", R, "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", to)


# ------------------------------------------------------------------


def make(o):
    path = pathlib.Path(o.script)
    if not path.is_file():
        path = HOME / f"{o.script.removesuffix('.txt')}.txt"
    if not path.is_file():
        there = " ".join(sorted(p.stem for p in HOME.glob("*.txt")))
        raise Trouble(f'No script "{o.script}" in {HOME}. There are: {there or "none"}')
    path = path.resolve()
    base = path.parent
    sets, lines = read(path)
    draft = o.draft or o.plan
    gap, tail = number(sets.get("gap", "0.15"), "gap"), number(sets.get("tail", "0.5"), "tail")
    skip = sorted({int(number(s, "skip")) for s in re.split(r"[,\s]+", sets.get("skip", "")) if s})
    W, H = map(int, (o.size or ("360x640" if o.draft else "1080x1920")).split("x"))
    fps = o.fps or (30 if o.draft else 60)
    print(path.stem, flush=True)
    t0 = time.time()

    with tempfile.TemporaryDirectory(prefix="megalock-voice-") as d:
        tmp = pathlib.Path(d)
        said = sets.get("voice", f"voice/{path.stem}")
        file = find(base, said, SOUND + VIDEO)
        voice = None
        if file and sets.get("times", "voice") == "written":
            a = voice_of(file, tmp)
            voice = tmp / "voice-cut.s16"
            voice.write_bytes(a.tobytes())
        elif file:
            voice = cut(voice_of(file, tmp), lines, skip, gap, tail, tmp)
        elif draft:
            print("  no voice yet: going by the times in the script")
        else:
            raise Trouble(f"There is no voice yet. Save the recording as\n    {base / said}.m4a  (or .mp3, .wav)\nor run with --draft to see the video without it.")

        tune = find(base, sets["music"], SOUND + VIDEO) if sets.get("music") else None
        if sets.get("music") and not tune:
            raise Trouble(f"music: there is no {base / sets['music']}")
        list_, missing = shots(lines, base, fps, draft)
        long = sum(s["n"] for s in list_) / fps
        print("  the video:")
        for l in lines:
            names = ", ".join(dict.fromkeys(p.name + ("" if p.kind else " (NOT THERE YET)") for p in l.pics))
            print(f"  {l.start:5.1f} s  {l.text.replace('*', '').replace(' / ', ' ')}   [{names}]")
        words = sum(len(l.text.replace("/", " ").split()) for l in lines if l.said)
        print(f"  {long:5.1f} s  end. {words} words, {words / long:.1f} a second")
        if o.plan:
            return

        (tmp / "captions.ass").write_text(ass(lines, sets.get("captions", "low"), missing), encoding="utf-8")
        to = pathlib.Path(o.out).resolve() if o.out else base / f"{path.stem}{'-draft' if o.draft else ''}.mp4"
        to.parent.mkdir(parents=True, exist_ok=True)
        small = o.draft or W * H < 600 * 1000
        silent = tmp / "silent.mp4"
        picture(list_, W, H, fps, tmp, silent, encoder(small))
        bed = game_sound(list_, GAME[sets.get("game sound", "normal")], tmp)
        if tune:
            bed = with_music(bed, tune, long, tmp)
        sound = mix(voice, bed, long, tmp)
        join(silent, sound, to)
        print(f"  {to}  {long:.1f} s, {to.stat().st_size / 1e6:.1f} MB, made in {time.time() - t0:.0f} s")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("script", help="the name of a script in shorts/voiceover, or a path to one")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--plan", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--size")
    ap.add_argument("--fps", type=int)
    o = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if not shutil.which("ffmpeg"):
        sys.exit("This needs ffmpeg: https://ffmpeg.org (or: winget install Gyan.FFmpeg)")
    try:
        make(o)
    except Trouble as e:
        sys.exit(f"\n{e}")


if __name__ == "__main__":
    main()
