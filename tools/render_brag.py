from __future__ import annotations

import math
import shutil
import subprocess
import wave
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1920, 1080
FPS = 30
BG = "#030303"
PANEL = "#1a1a1b"
TEXT = "#d7dadc"
MUTED = "#818384"
ACCENT = "#ff4500"
RED, BLUE, GREEN, YELLOW, PURPLE = "#e74c3c", "#3498db", "#2ecc71", "#f1c40f", "#9b59b6"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = Path("C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf")
    return ImageFont.truetype(str(path), size)


def text(draw: ImageDraw.ImageDraw, xy: tuple[int, int], value: str, size: int,
         fill: str = TEXT, bold: bool = False, anchor: str | None = None) -> None:
    draw.text(xy, value, font=font(size, bold), fill=fill, anchor=anchor)


def rounded(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int],
            fill: str, radius: int = 24, outline: str | None = None, width: int = 2) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def badge(draw: ImageDraw.ImageDraw, label: str, x: int = 88, y: int = 72) -> None:
    rounded(draw, (x, y, x + 250, y + 38), "#25130d", 19, ACCENT, 1)
    text(draw, (x + 125, y + 19), label, 16, ACCENT, True, "mm")


def base(title: str, kicker: str, slide: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    for x in range(0, WIDTH, 80):
        draw.line((x, 0, x, HEIGHT), fill="#0d0d0e", width=1)
    for y in range(0, HEIGHT, 80):
        draw.line((0, y, WIDTH, y), fill="#0d0d0e", width=1)
    draw.ellipse((1450, -300, 2200, 450), fill="#211109")
    draw.ellipse((-350, 760, 280, 1390), fill="#101a1c")
    badge(draw, "CONCEPT / IN BUILD")
    text(draw, (88, 190), kicker.upper(), 20, ACCENT, True)
    text(draw, (88, 230), title, 64, TEXT, True)
    text(draw, (1830, 1010), f"DRIFT  /  {slide:02d}", 16, MUTED, True, "ra")
    return image, draw


def board(draw: ImageDraw.ImageDraw, x: int, y: int, size: int = 420, hidden: set[int] | None = None) -> None:
    colors = [RED, BLUE, GREEN, YELLOW, PURPLE]
    hidden = hidden or set()
    cell = size // 5
    rounded(draw, (x - 20, y - 20, x + size + 20, y + size + 20), "#101112", 28, "#343536", 2)
    for idx in range(25):
        row, col = divmod(idx, 5)
        px, py = x + col * cell, y + row * cell
        if idx in hidden:
            rounded(draw, (px + 8, py + 8, px + cell - 8, py + cell - 8), "#505156", 16)
            draw.line((px + 28, py + 28, px + cell - 28, py + cell - 28), fill="#777980", width=4)
            draw.line((px + cell - 28, py + 28, px + 28, py + cell - 28), fill="#777980", width=4)
        else:
            color = colors[(idx * 3 + row + col) % len(colors)]
            rounded(draw, (px + 8, py + 8, px + cell - 8, py + cell - 8), color, 16)
            draw.ellipse((px + cell // 2 - 15, py + cell // 2 - 15,
                          px + cell // 2 + 15, py + cell // 2 + 15), fill="#ffffff")


def mutation_card(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, name: str,
                  description: str, color: str, percent: str | None = None,
                  selected: bool = False) -> None:
    outline = color if selected else "#343536"
    rounded(draw, (x, y, x + w, y + 112), PANEL, 18, outline, 3 if selected else 1)
    draw.ellipse((x + 22, y + 26, x + 66, y + 70), fill=color)
    text(draw, (x + 88, y + 22), name, 25, TEXT, True)
    text(draw, (x + 88, y + 61), description, 17, MUTED)
    if percent:
        text(draw, (x + w - 24, y + 56), percent, 22, color, True, "rm")


def render_scenes(work: Path) -> list[Path]:
    scenes: list[Path] = []

    image, draw = base("What if players voted on the rules?", "The problem", 1)
    text(draw, (88, 365), "Reddit already knows how to vote.", 36, TEXT, True)
    text(draw, (88, 425), "But daily games usually stay the same.", 34, MUTED)
    text(draw, (88, 508), "Fixed board. Fixed rules. Fixed reason to return.", 28, MUTED)
    draw.line((88, 650, 1030, 650), fill="#343536", width=2)
    text(draw, (88, 705), "The missing move:", 22, ACCENT, True)
    text(draw, (88, 760), "let the community design tomorrow.", 42, TEXT, True)
    for i, (label, color) in enumerate([("PLAY", BLUE), ("VOTE", ACCENT), ("REPEAT", GREEN)]):
        xx = 1240 + i * 200
        draw.ellipse((xx, 400, xx + 126, 526), fill=color)
        text(draw, (xx + 63, 463), str(i + 1), 34, BG, True, "mm")
        text(draw, (xx + 63, 570), label, 19, TEXT, True, "ma")
    path = work / "scene-01-hook.png"
    image.save(path)
    scenes.append(path)

    image, draw = base("DRIFT plays itself into existence.", "The solution", 2)
    text(draw, (88, 360), "A daily 5×5 match-3", 38, TEXT, True)
    text(draw, (88, 412), "where the rules evolve by community vote.", 30, MUTED)
    board(draw, 1120, 292, 430)
    text(draw, (1335, 785), "GENESIS", 24, ACCENT, True, "ma")
    text(draw, (1335, 827), "simple today", 20, MUTED, anchor="ma")
    draw.line((650, 530, 1035, 530), fill=ACCENT, width=5)
    draw.polygon([(1035, 530), (985, 505), (985, 555)], fill=ACCENT)
    text(draw, (88, 560), "Same core game.", 28, TEXT, True)
    text(draw, (88, 610), "A different organism tomorrow.", 28, ACCENT, True)
    path = work / "scene-02-solution.png"
    image.save(path)
    scenes.append(path)

    image, draw = base("One loop. Infinite directions.", "The daily loop", 3)
    steps = [
        ("01", "PLAY", "Everyone faces the same board.", BLUE),
        ("02", "VOTE", "Pick one of three mutations.", ACCENT),
        ("03", "MUTATE", "The winner becomes tomorrow.", GREEN),
    ]
    for i, (number, name, desc, color) in enumerate(steps):
        x = 110 + i * 600
        draw.ellipse((x, 340, x + 108, 448), fill=color)
        text(draw, (x + 54, 394), number, 27, BG, True, "mm")
        text(draw, (x, 500), name, 27, color, True)
        text(draw, (x, 550), desc, 21, TEXT)
        if i < 2:
            draw.line((x + 145, 394, x + 515, 394), fill="#343536", width=4)
            draw.polygon([(x + 515, 394), (x + 482, 375), (x + 482, 413)], fill="#343536")
    rounded(draw, (110, 730, 1800, 875), PANEL, 24, "#343536", 1)
    text(draw, (160, 795), "Tomorrow's game is whatever we vote for tonight.", 34, TEXT, True)
    path = work / "scene-03-loop.png"
    image.save(path)
    scenes.append(path)

    image, draw = base("The community becomes the game designer.", "Why Reddit", 4)
    rounded(draw, (90, 340, 850, 980), PANEL, 28, "#343536", 1)
    text(draw, (145, 410), "VOTE FOR TOMORROW'S", 20, ACCENT, True)
    text(draw, (145, 447), "MUTATION", 38, TEXT, True)
    mutation_card(draw, 145, 540, 650, "Gravity", "Tiles fall after every match.", BLUE, "47%", True)
    mutation_card(draw, 145, 675, 650, "Fog of War", "Three tiles stay hidden.", PURPLE, "31%")
    mutation_card(draw, 145, 810, 650, "Time Bomb", "One tile has five moves.", RED, "22%")
    text(draw, (1020, 390), "Voting is already native here.", 34, TEXT, True)
    text(draw, (1020, 455), "DRIFT turns it into game design.", 34, ACCENT, True)
    draw.line((1020, 570, 1760, 570), fill="#343536", width=2)
    for i, line in enumerate(["Interactive post", "Low-friction daily play", "A shared decision every day"]):
        draw.ellipse((1030, 640 + i * 72, 1050, 660 + i * 72), fill=[BLUE, GREEN, YELLOW][i])
        text(draw, (1080, 630 + i * 72), line, 25, TEXT)
    path = work / "scene-04-reddit.png"
    image.save(path)
    scenes.append(path)

    image, draw = base("Watch the game evolve.", "The reason to return", 5)
    text(draw, (88, 350), "Every mutation leaves a trace.", 33, TEXT, True)
    text(draw, (88, 405), "Every seventh day, the community removes one.", 25, MUTED)
    x0, y0 = 180, 670
    draw.line((x0, y0, 1690, y0), fill="#343536", width=6)
    nodes = [("GENESIS", BLUE), ("FOG", PURPLE), ("GRAVITY", BLUE), ("BOMB", RED),
             ("MIRROR", YELLOW), ("FROZEN", GREEN), ("EXTINCTION", ACCENT)]
    for i, (label, color) in enumerate(nodes):
        x = x0 + i * 250
        draw.ellipse((x - 23, y0 - 23, x + 23, y0 + 23), fill=color)
        text(draw, (x, y0 + 58), label, 16, TEXT, True, "ma")
        text(draw, (x, y0 - 70), f"DAY {i + 1}", 15, MUTED, True, "ms")
    text(draw, (88, 885), "What did the game become?", 42, ACCENT, True)
    path = work / "scene-05-dna.png"
    image.save(path)
    scenes.append(path)

    image, draw = base("Play once. Vote once. Come back tomorrow.", "The close", 6)
    text(draw, (88, 375), "DRIFT", 104, TEXT, True)
    text(draw, (94, 495), "The daily game that rewrites its own rules.", 33, ACCENT, True)
    draw.line((94, 590, 910, 590), fill="#343536", width=2)
    text(draw, (94, 650), "Built for Reddit.", 28, TEXT, True)
    text(draw, (94, 700), "Built on Devvit.", 28, TEXT, True)
    text(draw, (94, 750), "Built by the community.", 28, TEXT, True)
    board(draw, 1290, 350, 360, {2, 8, 19})
    text(draw, (1470, 800), "CONCEPT PROTOTYPE / IN BUILD", 18, MUTED, True, "ma")
    path = work / "scene-06-close.png"
    image.save(path)
    scenes.append(path)

    return scenes


def write_audio(path: Path, duration: float = 60.0) -> None:
    sample_rate = 44100
    total = int(sample_rate * duration)
    notes = [220.0, 277.18, 329.63, 440.0]
    with wave.open(str(path), "w") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(sample_rate)
        for i in range(total):
            t = i / sample_rate
            beat = int(t * 2) % 4
            pulse = math.exp(-((t * 2) % 1) * 7)
            pad = sum(math.sin(2 * math.pi * note * t) for note in notes[beat:beat + 2]) * 0.035
            bass = math.sin(2 * math.pi * notes[beat] * 0.5 * t) * 0.06
            click = math.sin(2 * math.pi * 1500 * t) * pulse * 0.012
            envelope = min(1.0, t / 1.5, (duration - t) / 1.5)
            value = int(max(-1.0, min(1.0, (pad + bass + click) * envelope)) * 32767)
            output.writeframesraw(value.to_bytes(2, "little", signed=True) * 2)


def render_video(scenes: list[Path], audio: Path, output: Path) -> None:
    inputs: list[str] = []
    for scene in scenes:
        inputs.extend(["-loop", "1", "-t", "10.5", "-i", str(scene)])
    filters = []
    for i in range(len(scenes)):
        filters.append(
            f"[{i}:v]zoompan=z='min(zoom+0.00035,1.04)':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=300:s={WIDTH}x{HEIGHT}:fps={FPS},format=yuv420p[v{i}]"
        )
    current = "v0"
    for i in range(1, len(scenes)):
        out = f"xf{i}"
        offset = i * 10.5 - 0.6
        filters.append(f"[{current}][v{i}]xfade=transition=fadeblack:duration=0.6:offset={offset}[{out}]")
        current = out
    command = [
        "ffmpeg", "-y", *inputs, "-i", str(audio),
        "-filter_complex", ";".join(filters),
        "-map", f"[{current}]", "-map", f"{len(scenes)}:a",
        "-t", "60", "-r", str(FPS), "-c:v", "libx264", "-crf", "18",
        "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart", str(output),
    ]
    subprocess.run(command, check=True)


def main() -> None:
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("FFmpeg was not found on PATH. Install FFmpeg and rerun this script.")
    try:
        import PIL  # noqa: F401
    except ImportError as error:
        raise RuntimeError("Pillow is required. Install it with: python -m pip install Pillow") from error

    base_output = ROOT / "brag-output"
    if base_output.exists():
        stamp = datetime.now().strftime("%Y-%m-%d-%H%M%S-%f")
        output_dir = ROOT / f"brag-output-{stamp}"
    else:
        output_dir = base_output
    work = output_dir / "work"
    work.mkdir(parents=True, exist_ok=True)

    scenes = render_scenes(work)
    audio = work / "music.wav"
    write_audio(audio)
    video = output_dir / "brag.mp4"
    render_video(scenes, audio, video)
    poster = output_dir / "brag.jpg"
    shutil.copyfile(scenes[0], poster)
    (output_dir / "brag-plan.md").write_text(
        "# DRIFT — 60-second concept video\n\n"
        "A polished hackathon pitch for DRIFT, framed honestly as a concept prototype in build.\n\n"
        "Narrative: Reddit problem → community-designed daily game → play/vote/mutate loop → "
        "Reddit-native rationale → DNA history and Extinction Event → Devvit close.\n\n"
        "The target UX is based on docs/04-concept-drift.md and docs/07-game-design-spec.md. "
        "The current repository has the shared contract and design tokens, but not yet the "
        "playable grid, vote UI, DNA renderer, or scheduler; the video labels those visuals as concept.\n",
        encoding="utf-8",
    )
    (output_dir / "share-copy.txt").write_text(
        "What if Reddit voted on the rules of its daily game? DRIFT turns every community vote "
        "into tomorrow’s mutation—so the game keeps evolving with the people playing it. "
        "A concept prototype for Reddit’s Game of the Day Hackathon.\n",
        encoding="utf-8",
    )
    print(output_dir)


if __name__ == "__main__":
    main()
