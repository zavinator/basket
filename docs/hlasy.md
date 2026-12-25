# Hlasy a smích

Jak vznikly nahrávky `sound_shout.mp3` (hráč), `sound_parrot.mp3` („Hudry, hudry!“) a `sound_laugh.mp3` (smích správce) a jak přidat další. Licence jsou v `public/assets/LICENSES.md`.

## Co se osvědčilo

- **Hlas s českou výslovností dělá model [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice)**, který napodobí krátkou předlohu. Předlohy jsou v `tools/voices/`: `hrac.wav` je schválený hlas hráče („hlas C“, rozčilený), `mlady.wav` druhý, vyšší. Obě vytvořil OmniVoice podle vzorku z modelu [Bark](https://github.com/suno-ai/bark).
- **H musí být měkké.** Hlasy z bulharštiny, polštiny, ruštiny nebo slovinštiny (Piper) říkají „Chudry“. Maďarský hlas H má, ale česky vyslovuje jen přibližně.
- **Nezpomalovat.** Hloubka získaná pomalejším přehráním zní nad `--deeper 1.1` divně; u verze 23 se proto část zpomalení vrací zpátky přes `--speed`.
- **Křik nestačí napsat s vykřičníkem.** Rozhoduje předloha, která sama křičí, a úprava `--shout`.
- **Smích z modelu nefungoval** (hluboký, pomalý). Dobré jsou skutečné nahrávky „evil laugh“ z [Freesoundu](https://freesound.org) s licencí CC0; nejlépe vyšly ty se 4 až 5 „ha“ za vteřinu.
- Model dává pokaždé něco jiného, proto se dělá víc návrhů a vybírá se poslechem. Předvýběr usnadní přepis řeči (faster-whisper): co nepozná, tomu nerozumí ani hráč. Dělá to příkaz `check` a stránku k poslechu připraví `page`.
- Celý postup i s výběrem popisuje skill `.claude/skills/pridat-zvuk`.

## Příprava

Python 3.13 a ideálně grafická karta NVIDIA (jinak je to pomalé). Model má několik GB a stáhne se sám.

```
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
pip install omnivoice==0.2.1 soundfile scipy pyworld lameenc faster-whisper
```

Když si `omnivoice` stěžuje na balíček `kernels`, odinstalujte ho a nastavte `USE_HUB_KERNELS=0`.

## Nová hláška hráče

1. `python tools/voices.py say "Nová hláška!" --length 1.4` uloží pět návrhů do `shots/voices/`. Délka je asi 1 s na dvě až tři slova; jiný `--seed` dá jiné návrhy.
2. Vyberte jeden poslechem a dejte mu hlasitost křiku: `python tools/voices.py finish shots/voices/say-2.wav nova.wav`.
3. `python tools/voices.py pack public/assets/sound_shout.mp3 --add nova.wav` ji připojí na konec a vypíše úsek `[začátek, délka]`.
4. Řádek s textem a úsekem přidejte v `src/lines.ts` do `CALLS` (volání, ať se rozsvítí) nebo k hláškám po minutém hodu; kdy zazní, určuje `remark`.

Při každém `--add` se celý soubor znovu komprimuje. Po několika přidáních je lepší složit ho z WAV znovu, viz tabulka.

## Papoušek a smích

- **Papoušek:** nahrávky vybírá náhodně `Parrot.talk`. Nová potřebuje úsek v `TAKES.parrot` (`src/sound.ts`) a časy obou slov ve `WORDS` (`src/parrot.ts`), při kterých otevírá zobák. Do 1,6 s.
- **Smích:** `python tools/voices.py door smich.mp3 hotovo.wav --start 1 --length 3.9` ho ztlumí, jako by zněl za dveřmi. Úsek patří do `TAKES.laugh`; hra vybírá náhodně, jen ne dvakrát po sobě tentýž.

## Použitá nastavení

Všechno jsou volby příkazu `say`; „návrh“ je číslo vybraného souboru. Se stejnou verzí balíčků vyjde totéž.

| Hláška | Další volby | Návrh |
| --- | --- | --- |
| Papoušku, rozsviť! | `--length 1.45 --seed 170` | 1 |
| Papoušku, světlo! | `--length 1.4 --seed 171` | 2 |
| Papoušku, vždyť nevidím na koš! | `--length 1.9 --seed 172` | 1 |
| Haló, správče, ještě hrajeme! | `--length 1.9 --seed 173` | 4 |
| Kdo zase zhasnul?! | `--length 1.6 --seed 209 --count 4` | 1 |
| Papoušku, my tu ještě jsme! | `--length 1.9 --seed 159` | 0 |
| Hej! To mám házet poslepu?! | `--length 1.9 --seed 160` | 1 |
| Papoušku, co blbneš?! | `--length 1.5 --seed 161` | 3 |
| No tak, správče, světla! | `--length 1.7 --seed 162` | 2 |
| Haló! Tady se hraje! | `--length 1.6 --seed 163` | 0 |
| Airball! | `--lang en --length 0.85 --seed 259` | 3 |
| Haluz! | `--length 0.7 --seed 204 --count 12` | 6 |
| Das ist wenig! | `--lang de --length 1.2 --seed 208 --count 10` | 4 |
| To je málo. | `--length 1.15 --seed 207 --count 8` | 4 |
| Cihla! | `--length 0.75 --seed 223 --count 6` | 1 |
| To snad ne! | `--length 0.9 --seed 218 --count 6` | 3 |
| Ježišmarja! | `--length 1.05 --seed 228 --count 6` | 0 |
| Do prdele, na roh desky! | `--length 1.7 --seed 1 --count 8` | 2 |
| Jdeme do béčka! | `--length 1.35 --seed 21 --count 12` | 9 |
| Už se těším do besedy! | `--length 1.6 --seed 11 --count 8` | 6 |
| Kdo prohraje, platí panáky! | `--length 1.9 --seed 12 --count 8` | 5 |
| Hudry, hudry! (25) | `--deeper 1.06 --length 0.75 --seed 279` | 2 |
| Hudry, hudry! (28) | `--voice mlady --deeper 1.1 --length 0.75 --seed 280` | 2 |
| Hudry, hudry! (23) | `--deeper 1.2 --length 1.2 --seed 264` | 4 |

Hráč se dokončil příkazem `finish` beze změn, papoušek s `--shout 2.2`, verze 23 navíc s `--speed 1.06 --rasp 0.35`.

| Smích | Zdroj | Úsek (`--start`, `--length`) |
| --- | --- | --- |
| L1 | https://freesound.org/s/466057/ | 1.05, 3.9 |
| L2 | https://freesound.org/s/258017/ | 0.25, 3.15 |
| L5 | https://freesound.org/s/826405/ | 0.05, 3.7 |
