"""Vyrobí klakson časomíry public/assets/sound_horn.mp3: drsný tón 800 Hz, desetkrát za vteřinu přerušený.

python tools/klakson.py [cíl.mp3]"""
import sys

import numpy as np
from scipy.signal import butter, sosfilt

from voices import RATE, joined

LENGTH, TONE, PULSES, SHARE = 1.5, 800, 10, .55
t = np.arange(int(LENGTH * RATE)) / RATE


def band(x, low, high):
    y = sosfilt(butter(2, [low, high], 'band', fs=RATE, output='sos'), x)
    return y / np.abs(y).max()


phase = np.cumsum(np.full(len(t), TONE)) / RATE
buzz = sum(np.sin(2 * np.pi * h * phase) * (1 if h % 2 else .45) / h for h in range(1, 24) if TONE * h < 9000)
buzz = np.tanh(2.2 * buzz)
# malá houkačka nejvíc zní ve dvou pásmech
horn = .5 * buzz / np.abs(buzz).max() + .8 * band(buzz, 500, 1400) + .9 * band(buzz, 2300, 3600)
edge = int(.006 * RATE)
horn *= np.convolve((t * PULSES) % 1 < SHARE, np.ones(edge) / edge, 'same')
fade = int(.02 * RATE)
horn[-fade:] *= np.linspace(1, 0, fade)
print(joined(sys.argv[1] if len(sys.argv) > 1 else 'public/assets/sound_horn.mp3', [horn / np.abs(horn).max()], 96)[0])
