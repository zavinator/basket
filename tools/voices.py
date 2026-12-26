"""Hlasy do hry: vytvoření hlášky, úprava zvuku a složení nahrávky. Postup a použitá nastavení jsou v docs/hlasy.md.

python tools/voices.py say "Kdo zase zhasnul?!" --length 1.6      # návrhy shots/voices/say-0.wav, ...
python tools/voices.py check shots/voices/say-*.wav             # přepis řeči: je návrhu rozumět?
python tools/voices.py page shots/vyber "Text" a.wav b.wav      # stránka s očíslovanými návrhy k poslechu
python tools/voices.py finish navrh.wav hotovo.wav --shout 2.6    # srovnaná hlasitost, volitelně rychlost a chrapot
python tools/voices.py door smich.mp3 hotovo.wav --start 1 --length 3.9
python tools/voices.py keep "Kdo zase zhasnul?!" shots/voices/say-1.wav     # vybraný návrh bezeztrátově do tools/voices/originals/hrac
python tools/voices.py build                                    # složí z originálů sound_shout.mp3 a doplní úseky do src/lines.ts
python tools/voices.py pack public/assets/sound_parrot.mp3 a.wav b.wav   # složí celý soubor z nahrávek a vypíše úseky
"""
import argparse
import glob
import html
import json
import os
import re
import sys
import unicodedata

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

RATE = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
# vybrané nahrávky přímo z modelu, před úpravou a kompresí
ORIGINALS = os.path.join(HERE, 'voices', 'originals', 'hrac')
# předlohy, podle kterých model napodobí hlas, a co se v nich říká
VOICES = {
    'hrac': ('hrac.wav', 'Haló, správče, ještě hrajeme!'),
    'mlady': ('mlady.wav', 'Papoušku, rozsviť!'),
    'spravce': ('spravce.wav', 'Zhasínejte na tom záchodě!'),
}


def trim(x, rate, level):
    width = int(.01 * rate)
    loud = np.where(np.convolve(np.abs(x), np.ones(width) / width, 'same') > level * np.abs(np.convolve(np.abs(x), np.ones(width) / width, 'same')).max())[0]
    return x[max(0, loud[0] - width):loud[-1] + 4 * width]


def slower(x, rate, size):
    """Převede na 44,1 kHz a přehraje `size`krát pomaleji a hlouběji. Nad 1,1 už zní nepřirozeně zpomaleně."""
    return resample_poly(x, int(round(RATE * size / 50)), int(round(rate / 50)))


def band(low, high, kind='band', order=2):
    return butter(order, [low, high] if high else low, kind, fs=RATE, output='sos')


def peak(y):
    return .92 * y / np.abs(y).max()


def shout(y, drive):
    """Křik zblízka: srovnaná síla, víc středů a lehké přebuzení."""
    env = np.sqrt(np.convolve(y ** 2, np.ones(900) / 900, 'same'))
    env /= env.max()
    y = y * np.clip(env, .04, 1) ** -.35 * np.clip((env - .004) / .015, 0, 1)
    y = sosfilt(band(90, None, 'high'), y)
    y = y + .9 * sosfilt(band(900, 3600), y)
    return peak(np.tanh(drive * y / np.abs(y).max()))


def rasp(y, amount):
    """Chrapot: hlasivky kmitají střídavě silněji a slaběji."""
    import pyworld
    f, t = pyworld.harvest(y[::2].astype(float), RATE / 2, f0_floor=60, f0_ceil=300)
    at = np.arange(len(y)) / RATE
    voiced = f > 0
    phase = np.cumsum(np.interp(at, t[voiced], f[voiced])) / RATE
    cycle = phase.astype(int)
    jag = np.random.default_rng(0).random(cycle[-1] + 3)
    dip = amount * np.interp(at, t, voiced.astype(float)) * ((cycle % 2) * .6 + .5 * jag[cycle]) * np.sin(np.pi * (phase % 1)) ** .6
    return peak(y * (1 - np.clip(dip, 0, .92)))


def say(a):
    import torch
    from omnivoice import OmniVoice
    name, words = VOICES[a.voice]
    x, rate = sf.read(os.path.join(HERE, 'voices', name))
    os.makedirs(a.out, exist_ok=True)
    reference = os.path.join(a.out, 'predloha.wav')
    y = slower(trim(x, rate, .02), rate, a.deeper)
    sf.write(reference, .9 * y / np.abs(y).max(), RATE)
    model = OmniVoice.from_pretrained(a.model, device_map='cuda:0' if torch.cuda.is_available() else 'cpu', dtype=torch.float16, use_kernels=False)
    torch.manual_seed(a.seed)
    options = dict(text=a.text, language=a.lang, ref_audio=reference, ref_text=words, **({'duration': a.length} if a.length else {}))
    for i, wave in enumerate(model.generate(**{key: [value] * a.count for key, value in options.items()})):
        path = os.path.join(a.out, f'say-{i}.wav')
        sf.write(path, np.asarray(wave).squeeze(), 24000)
        print(path)


def check(a):
    from faster_whisper import WhisperModel
    model = WhisperModel('small', device='cpu', compute_type='int8')
    # Windows hvězdičku sám nerozvine
    for path in sorted(sum([glob.glob(name) for name in a.sources], [])):
        x, rate = sf.read(path, dtype='float32')
        x = x.mean(1) if x.ndim > 1 else x
        parts, _ = model.transcribe(resample_poly(x, 160, rate // 100), language=a.lang, beam_size=5)
        print(f'{path} ({len(x) / rate:.2f} s): {" ".join(part.text.strip() for part in parts)}', flush=True)


def finished(source, speed=1, drive=2.6, rough=0):
    x, rate = sf.read(source)
    y = shout(slower(trim(x, rate, .01), rate, 1 / speed), drive)
    if rough:
        y = rasp(y, rough)
    y = trim(y, RATE, .008)
    fade = int(.03 * RATE)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


def finish(a):
    sf.write(a.target, finished(a.source, a.speed, a.shout, a.rasp), RATE)


PAGE = '''<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Výběr zvuků</title>
<meta name="claude:search" content="Návrhy hlášek a zvuků do hry k poslechu. U každého textu je několik očíslovaných verzí, ze kterých se vybírá.">
<style>:root{color-scheme:light dark}body{max-width:900px;margin:auto;padding:28px 20px 60px;font:17px/1.5 system-ui,sans-serif;background:light-dark(#f4f1ea,#15181c);color:light-dark(#1f2328,#eceae4)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}h1{margin:0 0 6px}h2{font-size:20px;margin:30px 0 8px}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}audio{display:block;width:100%}</style></head><body>
<h1>Výběr zvuků</h1><p>Ke každé hlášce napište číslo verze, která se má dostat do hry.</p>'''


def page(a):
    """Přidá na stránku jednu hlášku s očíslovanými verzemi."""
    os.makedirs(a.folder, exist_ok=True)
    store = os.path.join(a.folder, 'vyber.json')
    items = json.load(open(store, encoding='utf8')) if os.path.exists(store) else []
    files = []
    for i, source in enumerate(a.sources, 1):
        name = f'{len(items) + 1}-{i}.mp3'
        x, rate = sf.read(source)
        x = x.mean(1) if x.ndim > 1 else x
        mp3(os.path.join(a.folder, name), peak(slower(x, rate, 1)) if a.raw else finished(source), 96)
        files.append(name)
        print(f'{a.text} {i} = {source}')
    items.append([a.text, files])
    json.dump(items, open(store, 'w', encoding='utf8'), ensure_ascii=False)
    body = ''.join(f'<h2>{html.escape(text)}</h2><section>' + ''.join(f'<div>Verze {i}<audio controls preload="none" src="{name}"></audio></div>' for i, name in enumerate(names, 1)) + '</section>' for text, names in items)
    with open(os.path.join(a.folder, 'index.html'), 'w', encoding='utf8') as file:
        file.write(PAGE + body + '</body></html>')


def door(a):
    """Zvuk zpoza dveří: ubere nejvyšší výšky a přidá krátkou ozvěnu chodby."""
    x, rate = sf.read(a.source)
    x = x.mean(1) if x.ndim > 1 else x
    x = x[int(a.start * rate):int((a.start + a.length) * rate)]
    fade = int(.25 * rate)
    x[-fade:] *= np.linspace(1, 0, fade)
    n = int(.45 * RATE)
    echo = np.random.default_rng(0).standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    echo /= np.sqrt(np.sum(echo ** 2))
    y = np.concatenate([slower(x, rate, 1), np.zeros(n)])
    sf.write(a.target, peak(sosfilt(band(170, 3400), .8 * y + .45 * fftconvolve(y, echo)[:len(y)])), RATE)


def mp3(path, y, rate):
    import lameenc
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(rate)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    encoder.silence()
    data = encoder.encode((y * 32767).astype(np.int16).tobytes()) + encoder.flush()
    with open(path, 'wb') as file:
        file.write(data)


def joined(target, takes, rate):
    """Uloží nahrávky za sebou do MP3 a vrátí jejich úseky [začátek, délka]."""
    parts, places = [], []
    for y in takes:
        length = np.ceil((len(y) / RATE + .03) * 20) / 20
        start = np.ceil(sum(map(len, parts)) / RATE * 20) / 20
        parts.append(np.zeros(int(round((start + .03) * RATE)) - sum(map(len, parts))))
        parts.append(np.concatenate([y, np.zeros(int(round((length + .07) * RATE)) - len(y))]))
        places.append(f'[{start:g}, {length:g}]')
    mp3(target, np.concatenate(parts), rate)
    return places


def pack(a):
    """Složí hotové nahrávky do MP3. Vždy celý soubor: připojovat k MP3 by znamenalo znovu komprimovat, co v něm už je."""
    takes = []
    for path in a.sources:
        y, rate = sf.read(path)
        assert rate == RATE, path
        takes.append(y)
    for path, place in zip(a.sources, joined(a.target, takes, a.rate)):
        print(f'{os.path.basename(path)}: {place}')


def slug(text):
    """Jméno souboru z textu hlášky."""
    plain = unicodedata.normalize('NFD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub('[^a-z0-9]+', '-', plain).strip('-')


def original(text):
    return os.path.join(ORIGINALS, slug(text) + '.flac')


def keep(a):
    x, rate = sf.read(a.source, dtype='int16')
    sf.write(original(a.text), x, rate)
    print(original(a.text))


def build(a):
    """Složí hlášky hráče z originálů v pořadí, v jakém jsou v src/lines.ts, a přepíše tam jejich úseky."""
    root = os.path.dirname(HERE)
    code = os.path.join(root, 'src', 'lines.ts')
    with open(code, encoding='utf8', newline='') as file:
        source = file.read()
    line = re.compile(r"(text: '([^']+)', take: )\[[^\]]*\]")
    takes = [finished(original(text)) for _, text in line.findall(source)]
    places = iter(joined(os.path.join(root, 'public', 'assets', 'sound_shout.mp3'), takes, 64))
    with open(code, 'w', encoding='utf8', newline='') as file:
        file.write(line.sub(lambda m: m[1] + next(places), source))
    print(f'{len(takes)} hlášek')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8')
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)
    p = commands.add_parser('say')
    p.add_argument('text')
    p.add_argument('--voice', choices=VOICES, default='hrac')
    p.add_argument('--deeper', type=float, default=1, help='o kolik prohloubit předlohu')
    p.add_argument('--lang', default='cs')
    p.add_argument('--length', type=float, help='délka [s], krátkou hlášku model jinak natahuje')
    p.add_argument('--count', type=int, default=5)
    p.add_argument('--seed', type=int, default=1)
    p.add_argument('--out', default='shots/voices')
    p.add_argument('--model', default='k2-fsa/OmniVoice', help='název na Hugging Face nebo složka')
    p.set_defaults(run=say)
    p = commands.add_parser('check')
    p.add_argument('sources', nargs='+')
    p.add_argument('--lang', default='cs')
    p.set_defaults(run=check)
    p = commands.add_parser('page')
    p.add_argument('folder')
    p.add_argument('text')
    p.add_argument('sources', nargs='+')
    p.add_argument('--raw', action='store_true', help='bez úpravy křiku')
    p.set_defaults(run=page)
    p = commands.add_parser('finish')
    p.add_argument('source')
    p.add_argument('target')
    p.add_argument('--speed', type=float, default=1)
    p.add_argument('--shout', type=float, default=2.6)
    p.add_argument('--rasp', type=float, default=0)
    p.set_defaults(run=finish)
    p = commands.add_parser('door')
    p.add_argument('source')
    p.add_argument('target')
    p.add_argument('--start', type=float, default=0)
    p.add_argument('--length', type=float, required=True)
    p.set_defaults(run=door)
    p = commands.add_parser('pack')
    p.add_argument('target')
    p.add_argument('sources', nargs='+')
    p.add_argument('--rate', type=int, default=64)
    p.set_defaults(run=pack)
    p = commands.add_parser('keep')
    p.add_argument('text')
    p.add_argument('source')
    p.set_defaults(run=keep)
    p = commands.add_parser('build')
    p.set_defaults(run=build)
    args = parser.parse_args()
    args.run(args)
