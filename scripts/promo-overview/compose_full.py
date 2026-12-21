"""Builds the full-overview videos. usage: FULL=<workdir> python3 compose_full.py phone|pc
Workdir holds <kind>/<beat>.wav (voice), <kind>/voice-<kind>.json, scenes-<kind>/<beat>/{list.txt,length.txt}, parts-<kind>/ (output)."""
import os, sys, subprocess, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter
KIND = sys.argv[1]; PC = KIND == "pc"
FULL = os.environ["FULL"]; os.chdir(FULL)
P = f"parts-{KIND}"; os.makedirs(P, exist_ok=True)
W, H = (1920, 1080) if PC else (1080, 1920)
F = "/usr/share/fonts/opentype/inter/"
bold = lambda s: ImageFont.truetype(F + "InterDisplay-Bold.otf", s)
semi = lambda s: ImageFont.truetype(F + "Inter-SemiBold.otf", s)
reg = lambda s: ImageFont.truetype(F + "Inter-Regular.otf", s)
LOGO = Image.open("/home/user/carevigate/demo/carevigate-logo.png").convert("RGBA")
dur = lambda f: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).decode())
VO = lambda k: f"{KIND}/{k}.wav"

if PC:
    SCENES = [("c01", "Пациент", "Сайт в браузере: три языка и тёмная тема"), ("c02", "Пациент", "ИИ-помощник: ближайшие клиники"),
        ("c03", "Пациент", "Симптом → врач и срочность; 103, 102, 112 при опасности"), ("c04", "Пациент", "Каталог клиник: «Открыто сейчас», «Ближе ко мне», рейтинг"),
        ("c05", "Пациент", "Запись: услуга, дата, свободное время врача"), ("c06", "Пациент", "Подтверждение, «Опаздываю», перенос"),
        ("c07", "Пациент", "Маршрут внутри здания в 2D и 3D"), ("c08", "Пациент", "Аптеки, лекарства по расписанию, документы семьи"),
        ("c09", "Клиника", "Кабинет клиники: заявки и визиты"), ("c10", "Клиника", "Расписание врачей и цены на услуги"),
        ("c11", "Клиника", "Аналитика: источники, неявки, загрузка по часам"), ("c12", "Клиника", "QR-плакат для записи без звонка"),
        ("c13", "Владелец", "Рентген: только панель владельца, на проверке Минздрава")]
    CARDS = {"c00": "intro", "c14": "have", "c15": "nothave", "c16": "outro"}
    ORDER = ["c00"] + [s[0] for s in SCENES[:13]] + ["c14", "c15", "c16"]
    SUB = "Полный обзор · версия для компьютера"
else:
    SCENES = [("p01", "Пациент", "Открывается в браузере: три языка, светлая и тёмная тема"), ("p02", "Пациент", "ИИ-помощник находит клиники рядом"),
        ("p03", "Пациент", "Подскажет врача и срочность. Диагноз не ставит"), ("p04", "Пациент", "Если плохо — сразу 103, 102 и 112"),
        ("p05", "Пациент", "Ближайшие аптеки, круглосуточные отмечены"), ("p06", "Пациент", "Клиники: «Открыто сейчас», «Ближе ко мне», рейтинг"),
        ("p07", "Пациент", "Услуга, дата, свободное время — запись за минуту"), ("p08", "Пациент", "Подтверждение и напоминания: Telegram, почта, push"),
        ("p09", "Пациент", "«Опаздываю» и перенос записи"), ("p10", "Пациент", "Путь до кабинета внутри здания — 2D и 3D"),
        ("p11", "Пациент", "Лекарства по расписанию и документы семьи"), ("p12", "Пациент", "Отзывы, лист ожидания, повторная запись, итоги года")]
    CARDS = {"p00": "intro", "p13": "have", "p14": "nothave", "p15": "outro"}
    ORDER = ["p00"] + [s[0] for s in SCENES] + ["p13", "p14", "p15"]
    SUB = "Полный обзор · версия для телефона"
SC = {s[0]: s for s in SCENES}

def background():
    im = Image.new("RGB", (W, H)); top, bot = (8, 22, 58), (22, 64, 170); px = im.load()
    for y in range(H):
        t = y / (H - 1); c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3))
        for x in range(W): px[x, y] = c
    g = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(g)
    d.ellipse((-300, H - 800, 700, H + 300), fill=(59, 130, 246, 90)); d.ellipse((W - 700, -400, W + 300, 500), fill=(99, 102, 241, 70))
    im = im.convert("RGBA"); im.alpha_composite(g.filter(ImageFilter.GaussianBlur(160))); return im
BG = background()

def wrap(draw, text, font, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=font) <= width: cur = t
        else: lines.append(cur); cur = w
    lines.append(cur); return lines

if PC:
    SW, SH = 1500, 844; SX, SY = (W - SW) // 2, 190; BEZ, R = 0, 18
else:
    SH = 1440; SW = round(SH * 780 / 1688); SX, SY = (W - SW) // 2, 400; BEZ, R = 16, 58

def scene_frame(step, total, who, text):
    im = BG.copy(); d = ImageDraw.Draw(im)
    tag = f"{who.upper()}  ·  {step}/{total}"
    if PC:
        d.text((W // 2, 40), tag, font=semi(26), fill=(147, 197, 253), anchor="mm")
        f = bold(40); lines = wrap(d, text, f, 1600); y = 74
        for ln in lines: d.text((W // 2, y), ln, font=f, fill="white", anchor="ma"); y += 50
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((SX, SY - 34 + 18, SX + SW, SY + SH + 18), R, fill=(0, 0, 0, 160))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(24))); d = ImageDraw.Draw(im)
        d.rounded_rectangle((SX, SY - 34, SX + SW, SY + SH), R, fill=(28, 32, 44))
        for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]): d.ellipse((SX + 18 + i * 26, SY - 22, SX + 34 + i * 26, SY - 6), fill=c)
        d.rounded_rectangle((SX + 130, SY - 28, SX + SW - 130, SY - 4), 12, fill=(52, 58, 76)); d.text((SX + SW // 2, SY - 16), "carevigate.com  ·  демо-данные", font=reg(17), fill=(191, 219, 254), anchor="mm")
    else:
        d.text((W // 2, 92), tag, font=semi(30), fill=(147, 197, 253), anchor="mm")
        f = bold(52); lines = wrap(d, text, f, 940); y = 150 + (3 - len(lines)) * 32
        for ln in lines: d.text((W // 2, y), ln, font=f, fill="white", anchor="ma"); y += 66
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((SX - BEZ, SY - BEZ + 24, SX + SW + BEZ, SY + SH + BEZ + 24), R + BEZ, fill=(0, 0, 0, 150))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(28))); d = ImageDraw.Draw(im)
        d.rounded_rectangle((SX - BEZ, SY - BEZ, SX + SW + BEZ, SY + SH + BEZ), R + BEZ, fill=(12, 14, 20), outline=(70, 80, 105), width=3)
        d.text((W // 2, SY + SH + BEZ + 34), "carevigate.com  ·  демо-данные", font=semi(30), fill=(191, 219, 254), anchor="mm")
    return im

mask = Image.new("L", (SW, SH), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, SW - 1, SH - 1), 0 if PC else R, fill=255) if not PC else ImageDraw.Draw(mask).rectangle((0, 0, SW - 1, SH - 1), fill=255)
mask.save(f"{P}/mask.png")

def logo(im, cx, cy, size):
    lg = LOGO.copy(); lg.thumbnail((size, size), Image.LANCZOS); im.alpha_composite(lg, (cx - lg.width // 2, cy - lg.height // 2))

def lst(d, items, x, y, font, width, fill, mark, gap=18):
    for it in items:
        d.text((x, y), mark, font=bold(font.size), fill=(110, 231, 183) if mark == "✓" else (251, 191, 36)); lines = wrap(d, it, font, width)
        for ln in lines: d.text((x + 56, y), ln, font=font, fill=fill); y += int(font.size * 1.3)
        y += gap
    return y

HAVE = ["Сайт работает в открытом доступе", "Больше 50 функций, три языка", "Больше 400 автотестов", "ИИ-помощник знает 16 специальностей и не ставит диагноз", "Весь путь от заявки до напоминания проверен на тестовой клинике", "Кабинет клиники: заявки, расписание, цены, аналитика, QR-плакат"]
NOT = ["Подключённых клиник и реальных пользователей — приведём через бесплатный пилот", "Интеграции с клиническими системами клиник", "Онлайн-оплаты визита", "Приложения в магазинах: пока только сайт", "Сервера в Казахстане — в планах", "Рентген-модуль: на проверке Минздрава, скрыт от пациентов"] + (["Цена подписки (≈ 20 000 ₸/мес) — пока гипотеза"] if PC else [])

def card(name):
    im = BG.copy(); d = ImageDraw.Draw(im)
    if name == "intro":
        if PC: logo(im, W // 2, 330, 300)
        else: logo(im, W // 2, 640, 430)
        cy = 560 if PC else 960; d.text((W // 2, cy), "Carevigate", font=bold(110 if not PC else 100), fill="white", anchor="mm")
        d.text((W // 2, cy + 105), "Навигатор пациента", font=semi(50 if not PC else 46), fill=(191, 219, 254), anchor="mm")
        d.text((W // 2, cy + 190), SUB, font=reg(40 if not PC else 38), fill=(226, 232, 240), anchor="mm")
        d.text((W // 2, H - (140 if PC else 140)), "Все клиники и люди на экранах — демонстрационные данные", font=reg(30 if not PC else 28), fill=(147, 197, 253), anchor="mm")
    elif name in ("have", "nothave"):
        ok = name == "have"
        ti = "Что уже есть" if ok else "Чего пока нет"
        col = (110, 231, 183) if ok else (251, 191, 36)
        if PC:
            d.text((160, 130), ti, font=bold(84), fill=col); d.rounded_rectangle((160, 235, 360, 244), 4, fill=col)
            lst(d, HAVE if ok else NOT, 160, 300, reg(40), 1500, (241, 245, 249), "✓" if ok else "•", 26)
        else:
            d.text((80, 300), ti, font=bold(100), fill=col); d.rounded_rectangle((80, 430, 340, 441), 5, fill=col)
            lst(d, HAVE if ok else NOT, 80, 560, reg(52), 860, (241, 245, 249), "✓" if ok else "•", 44)
    else:
        if PC: logo(im, W // 2, 300, 260)
        else: logo(im, W // 2, 560, 360)
        cy = 520 if PC else 830
        d.text((W // 2, cy), "Carevigate", font=bold(100), fill="white", anchor="mm")
        f = bold(58 if not PC else 52); y = cy + 150
        for ln in ["Ищем первые клиники", "для бесплатного пилота"]: d.text((W // 2, y), ln, font=f, fill="white", anchor="mm"); y += 78
        by = y + 60 if PC else 1250
        d.rounded_rectangle((W // 2 - 300, by, W // 2 + 300, by + 110), 55, fill=(255, 255, 255)); d.text((W // 2, by + 55), "carevigate.com", font=bold(50), fill=(22, 64, 170), anchor="mm")
        d.text((W // 2, by + 190), "Заботиться и вести", font=reg(40), fill=(226, 232, 240), anchor="mm")
    im.convert("RGB").save(f"{P}/{name}.png")

ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]
def run(args): subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"] + args, check=True)

parts = []
REDO = os.environ.get("REDO", "all").split(",")
for beat in ORDER:
    if os.path.exists(f"{P}/{beat}.mp4") and "all" not in REDO and beat not in REDO:
        parts.append(f"{P}/{beat}.mp4"); continue
    if beat in CARDS:
        kind = CARDS[beat]; card(kind); T = dur(VO(beat)) + (1.0 if kind == "intro" else 1.2 if kind != "outro" else 2.4)
        run(["-loop", "1", "-framerate", "30", "-i", f"{P}/{kind}.png", "-i", VO(beat), "-filter_complex",
             f"[0:v]scale={W*2}:{H*2},zoompan=z='min(1+0.0004*on,1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={int(T*30)}:s={W}x{H}:fps=30,fade=t=in:st=0:d=0.5,fade=t=out:st={T-0.45}:d=0.45[v];"
             f"[1:a]adelay=400|400,apad,atrim=0:{T}[a]", "-map", "[v]", "-map", "[a]", "-t", str(T)] + ENC + [f"{P}/{beat}.mp4"])
    else:
        i = [s[0] for s in SCENES].index(beat) + 1; _, who, text = SC[beat]
        scene_frame(i, len(SCENES), who, text).convert("RGB").save(f"{P}/{beat}-frame.png")
        T = max(float(open(f"scenes-{KIND}/{beat}/length.txt").read()), dur(VO(beat)) + 0.9)
        run(["-f", "concat", "-safe", "0", "-i", f"scenes-{KIND}/{beat}/list.txt", "-loop", "1", "-i", f"{P}/{beat}-frame.png", "-i", f"{P}/mask.png", "-i", VO(beat), "-filter_complex",
             f"[0:v]fps=30,scale={SW}:{SH}:flags=lanczos,format=rgba,tpad=stop_mode=clone:stop_duration=5[s];"
             f"[2:v]format=gray,loop=-1:1,fps=30[m];[s][m]alphamerge[sm];"
             f"[1:v]fps=30,format=rgba[bg];[bg][sm]overlay={SX}:{SY}:shortest=1,format=yuv420p,fade=t=in:st=0:d=0.25,fade=t=out:st={T-0.25}:d=0.25[v];"
             f"[3:a]adelay=250|250,apad,atrim=0:{T}[a]", "-map", "[v]", "-map", "[a]", "-t", str(T)] + ENC + [f"{P}/{beat}.mp4"])
    parts.append(f"{P}/{beat}.mp4"); print(beat, round(dur(parts[-1]), 1), "s", flush=True)
with open(f"{P}/all.txt", "w") as f:
    for p in parts: f.write(f"file '{os.path.abspath(p)}'\n")
run(["-f", "concat", "-safe", "0", "-i", f"{P}/all.txt", "-c", "copy", f"{P}/voice-only.mp4"])
run(["-i", f"{P}/voice-only.mp4", "-vn", "-ac", "1", "-ar", "44100", f"{P}/voice.wav"])
cuts = []; acc = 0
for p in parts[:-1]: acc += dur(p); cuts.append(acc)
json.dump(cuts, open(f"{P}/cuts.json", "w"))
subprocess.run(["python3", os.path.join(os.path.dirname(os.path.abspath(__file__)), "music_full.py"), P], check=True)
out = f"Carevigate-Overview-{'PC' if PC else 'Phone'}-RU.mp4"
run(["-i", f"{P}/voice-only.mp4", "-i", f"{P}/mix.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out])
print("total", round(dur(out), 1), "s", os.path.getsize(out) // 1024, "KB")
