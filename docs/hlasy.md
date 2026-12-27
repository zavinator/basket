# Hlasy, smích a klakson

Jak vznikly nahrávky `sound_shout.mp3` (hráč), `sound_parrot.mp3` (správce Papoušek), `sound_laugh.mp3` (smích správce) a `sound_horn.mp3` (klakson časomíry) a jak přidat další. Licence jsou v `public/assets/LICENSES.md`.

## Co se osvědčilo

- **Hlas s českou výslovností dělá model [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice)**, který napodobí krátkou předlohu. Předlohy jsou v `tools/voices/`: `hrac.wav` je schválený hlas hráče („hlas C“, rozčilený), `mlady.wav` druhý, vyšší. Obě vytvořil OmniVoice podle vzorku z modelu [Bark](https://github.com/suno-ai/bark). `spravce.wav` je schválený hlas správce Papouška.
- **Úplně nový hlas** umí OmniVoice vymyslet i bez předlohy: `generate` se místo `ref_audio` předá popis `instruct`, u správce `male, elderly, low pitch`. Pokaždé vyjde trochu jiný člověk, proto se jeden návrh uloží jako předloha a další hlášky se dělají podle něj.
- **H musí být měkké.** Hlasy z bulharštiny, polštiny, ruštiny nebo slovinštiny (Piper) říkají „Chudry“. Maďarský hlas H má, ale česky vyslovuje jen přibližně.
- **Nezpomalovat.** Hloubka získaná pomalejším přehráním zní nad `--deeper 1.1` divně; u verze 23 se proto část zpomalení vrací zpátky přes `--speed`.
- **Křik nestačí napsat s vykřičníkem.** Rozhoduje předloha, která sama křičí, a úprava `--shout`.
- **Smích z modelu nefungoval** (hluboký, pomalý). Dobré jsou skutečné nahrávky „evil laugh“ z [Freesoundu](https://freesound.org) s licencí CC0; nejlépe vyšly ty se 4 až 5 „ha“ za vteřinu.
- Model dává pokaždé něco jiného, proto se dělá víc návrhů a vybírá se poslechem. Předvýběr usnadní přepis řeči (faster-whisper): co nepozná, tomu nerozumí ani hráč. Dělá to příkaz `check` a stránku k poslechu připraví `page`.
- **Useknuté konce dělala knihovna.** OmniVoice sama ztlumí prvních a posledních 100 ms, jenže hlas často zní až do konce zadané délky. Pomáhá delší `--length` (o 0,3 až 0,5 s) a víc návrhů: vyberte ten, který domluví dřív, než čas vyprší. Umělé doznívání zní roboticky a vypnuté ztlumení také nepomohlo, obojí uživatel odmítl.
- **Jednoslabičné výkřiky** model natahuje až do konce délky. Nechte ho říct větu („Jó! Dal jsem koš!“) a uložte jen první slovo až po pauzu za ním.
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
3. Vybraný návrh (před úpravou křiku) uložte: `python tools/voices.py keep "Nová hláška!" shots/voices/say-2.wav`.
4. Řádek s textem a prázdným úsekem `take: [0, 0]` přidejte v `src/lines.ts` do `CALLS` (volání, ať se rozsvítí) nebo k hláškám po minutém hodu; kdy zazní, určuje `remark`.

5. `python tools/voices.py build` složí `sound_shout.mp3` ze všech originálů a úseky v `src/lines.ts` doplní sám.

## Originály

V `tools/voices/originals/` jsou bezeztrátově (FLAC) všechny vybrané nahrávky: `hrac/` přímo z modelu před úpravou křiku, i ty později vyřazené, `papousek/` a `smich/`. MP3 se skládá vždy celé z nich, nikdy se k němu nepřipojuje, jinak by se starší hlášky při každém přidání znovu komprimovaly a zhoršovaly.

## Papoušek a smích

- **Papoušek:** na kliknutí říká vždy první hlášku ze `SAYINGS` (`src/parrot.ts`), sám od sebe střídá další tři a na konci jsou odpovědi na pozdravy hráče (`REPLIES`, ve stejném pořadí jako `GREETINGS`). Nová tam potřebuje text, délku a časy slov, při kterých otevírá zobák, a úsek v `TAKES.parrot` (`src/sound.ts`). Soubor se skládá celý znovu: každý originál upravit `finish --shout 2.2` a výsledky v pořadí ze `SAYINGS` předat příkazu `pack`.
- **Odpovědi správce:** přijdou, až hráč domluví, a jen když správce ještě sedí a hráč mezitím nezavolal nic jiného. Hláška s `wave: true` se říká s mávnutím křídla (`WAVE`), s `medal` za ni hráč dostane medaili. „Zdár!“ uživatel nechtěl, místo něj je „Dobrej!“.
- **Smích:** `python tools/voices.py door smich.mp3 hotovo.wav --start 1 --length 3.9` ho ztlumí, jako by zněl za dveřmi. Úsek patří do `TAKES.laugh`; hra vybírá náhodně, jen ne dvakrát po sobě tentýž. Když do něj hráč něco zavolá, smích se ztiší, aby hlášku nepřehlušil.
- **Výběr hlášek a gest** dělá `pick` ze `src/variety.ts`: losuje z té třetiny možností, které nezazněly nejdéle. Pořadí je společné pro všechny příležitosti a počítá se jen to, co opravdu zaznělo nebo co hráč naznačil gestem (`use`).

## Klakson

Zvuk má připomínat časomíru Nisasport ve skutečné hale: krátký, drsný a přerušovaný tón. Skutečná nahrávka se nenašla a souvislé klaksony z Freesoundu nebyly ono, proto ho počítá `python tools/klakson.py` (výsledek je pokaždé stejný). Schválená podoba (27. 12. 2026) má 800 Hz, deset přerušení za vteřinu a 1,5 s.

- Nevybrané varianty: hlubší (620 Hz), vyšší (1050 Hz), pomalejší a rychlejší přerušování, měkčí tón, střídání dvou tónů a délka 1 s.
- Soubor je bez ozvěny, tu přidává hra jako ostatním zvukům (`Sound`). Ukázka k poslechu ji mít musí, jinak zní jinak než ve hře.
- Přehrává se vždy stejně vysoko, ostatní zvuky se náhodně trochu liší.

## Použitá nastavení

Všechno jsou volby příkazu `say`; „návrh“ je číslo vybraného souboru. Se stejnou verzí balíčků vyjde totéž.

| Hláška | Další volby | Návrh |
| --- | --- | --- |
| Papoušku, rozsviť! | `--length 1.45 --seed 170` | 1 |
| Papoušku, vždyť nevidím na koš! | `--length 1.9 --seed 172` | 1 |
| Haló, správče, ještě hrajeme! | `--length 1.9 --seed 173` | 4 |
| Kdo zase zhasnul?! | `--length 1.6 --seed 209 --count 4` | 1 |
| Hej! To mám házet poslepu?! | `--length 1.9 --seed 160` | 1 |
| No tak, správče, světla! | `--length 1.7 --seed 162` | 2 |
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
| Já se na to… | `--length 1 --seed 31 --count 8` | 4 |
| To snad není možný! | `--length 1.35 --seed 31 --count 8` | 2 |
| Ten koš je nějakej malej! | `--length 1.75 --seed 31 --count 8` | 4 |
| To je tím míčem! | `--length 1.2 --seed 31 --count 8` | 0 |
| Teď v tom brouzdám, teď v tom brouzdám! | `--length 2.5 --seed 31 --count 8` | 6 |
| No konečně! | `--length 1 --seed 31 --count 8` | 0 |
| Padá to tam samo! | `--length 1.4 --seed 31 --count 8` | 2 |
| Dneska mi to lepí! | `--length 1.35 --seed 31 --count 8` | 1 |
| To může hrát koza s prasetem! | `--length 2 --seed 31 --count 8` | 2 |
| To bych dal i po pěti pivech! | `--length 1.95 --seed 31 --count 8` | 5 |
| Říkejte mi Majkl Džordn! | `--length 1.8 --seed 31 --count 8` | 2 |
| Hotovej Majkl Džordn! | `--length 1.6 --seed 31 --count 8` | 0 |
| Tak jsem to chtěl! | `--length 1.9 --seed 61 --count 8` | 7 |
| Pěkně čistej! | `--length 1.4 --seed 62 --count 8` | 5 |
| Taková veverka! | `--length 1.9 --seed 62 --count 8` | 0 |
| Jó! (začátek z „Jó! Dal jsem koš!“) | `--length 2.2 --seed 81 --count 8` | 7 |
| Jó, to je bomba! (začátek z „Jó, to je bomba! Dal jsem koš!“) | `--length 3 --seed 95 --count 8` | 6 |
| Málo! (začátek z „Málo! To nedoletělo!“) | `--length 2.5 --seed 124 --count 8` | 2 |
| Né! (začátek z „Nééé! Zase vedle!“) | `--length 2.6 --seed 121 --count 8` | 5 |
| To snad není pravda! (začátek z „To snad není pravda! To byl koš!“) | `--length 3.4 --seed 127 --count 8` | 5 |
| Krása střídá nádheru! (začátek z „Krása střídá nádheru! Dal jsem koš!“) | `--length 3.5 --seed 129 --count 8` | 2 |
| To jsme si je dali! (začátek z „To jsme si je dali! Dal jsem koš!“) | `--length 3.2 --seed 131 --count 8` | 7 |
| Moc! (začátek z „Móóc! To přeletělo!“) | `--length 2.7 --seed 143 --count 8` | 3 |
| To je moc! (začátek z „To je moc! Zase vedle!“) | `--length 2.7 --seed 144 --count 8` | 0 |
| Ale próč, co blbneš?! | `--length 1.7 --seed 160 --count 8` | 2 |
| Doprčic! (začátek z „Doprčic! To byl koš!“) | `--length 2.7 --seed 181 --count 8` | 7 |
| To je škoda! (začátek z „To je škoda! To byl koš!“) | `--length 3 --seed 184 --count 8` | 7 |
| Dobrý den, pane správče! | `--length 1.7 --seed 41 --count 8` | 7 |
| Pane správče, dal bych si uzenku! | `--length 2.15 --seed 41 --count 8` | 2 |
| Pane správče, jedno pivečko! | `--length 1.95 --seed 41 --count 8` | 3 |
| Six seven! (sedmý koš) | `--lang en --length 1.1 --seed 671 --count 8` | 5 |
| Takovej haluz! | `--length 1.4 --seed 703 --count 10` | 7 |
| Jak do míchačky! (začátek z „Jak do míchačky! Dal jsem koš!“) | `--length 3 --seed 711 --count 8` | 7 |
| Slává! (začátek z „Slávááá! Dal jsem koš!“) | `--length 3.4 --seed 712 --count 8` | 6 |
| Čistá hra! (začátek z „Čistá hra! Dal jsem koš!“) | `--length 2.7 --seed 710 --count 10` | 0 |
| Týý voéé! (začátek z „Týýý voééé! Zase vedle!“) | `--length 3.4 --seed 724 --count 10` | 7 |
| Drncák! (začátek z „Drncák! Dal jsem koš!“) | `--length 2.6 --seed 721 --count 10` | 4 |
| Dej, dej! (začátek z „Dej, dej! Přihraj mi to!“) | `--length 2.6 --seed 732 --count 10` | 2 |
| Dobrou noc! | `--length 1.2 --seed 741 --count 10` | 7 |
| Hrajeme o pivo! (začátek z „Hrajeme o pivo! Jdeme na to!“) | `--length 2.8 --seed 762 --count 10` | 8 |
| Zhasínejte na tom záchodě! (správce) | `--voice spravce --length 2.3 --seed 401 --count 12` | 9 |
| Hergot, zhasínej na tom hajzlu! (správce, vyřazená) | `--voice spravce --length 2.5 --seed 501 --count 14` | 0 |
| Nedáš! (správce) | `--voice spravce --length 1.1 --seed 403 --count 12` | 0 |
| Hudry, hudry! (správce, na kliknutí) | `--voice spravce --length 1.3 --seed 405 --count 12` | 10 |
| Hudry, hudry! (správce, sám od sebe) | `--voice spravce --length 1.6 --seed 406 --count 12` | 7 |
| Dobrej! (správce, začátek z „Dobrej! Tak jak to jde?“) | `--voice spravce --length 2.4 --seed 812 --count 14` | 7 |
| Pivo, né? (správce, začátek z „Pivo, né? To já bych si dal.“) | `--voice spravce --length 2.9 --seed 804 --count 12` | 0 |
| Jelita si tady dali sraz! (správce) | `--voice spravce --length 2.3 --seed 805 --count 14` | 6 |
| Hudry, hudry! (25, vyřazená) | `--deeper 1.06 --length 0.75 --seed 279` | 2 |
| Hudry, hudry! (28, vyřazená) | `--voice mlady --deeper 1.1 --length 0.75 --seed 280` | 2 |

Hráč se dokončil příkazem `finish` beze změn, papoušek s `--shout 2.2`. Originály `papousek` jsou před touto úpravou, jen vyřazená `23` a smích po ní.

| Smích | Zdroj | Úsek (`--start`, `--length`) |
| --- | --- | --- |
| L1 | https://freesound.org/s/466057/ | 1.05, 3.9 |
| L2 | https://freesound.org/s/258017/ | 0.25, 3.15 |
| L5 | https://freesound.org/s/826405/ | 0.05, 3.7 |
