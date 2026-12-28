# Trestné hody

Basketbalová hra pro prohlížeč a telefon: trestné hody a trojky z výskoku v šesti režimech (10 a 20 hodů, na čas, tři životy, volná hra, dva hráči), medaile, pět pohledů kamery a hala s řadou překvapení, ovládání tahem prstu nebo myši. TypeScript, Three.js, vlastní fyzikální simulace.

**Hrát:** https://zavinator.github.io/basket/ (po každém pushi do `main` se zveřejní nová verze)

## Spuštění

```
npm install
npm run dev              # http://localhost:5173
npm run dev -- --host    # navíc dostupné z telefonu ve stejné síti
npm test
npm run build            # statický web v dist/
```

Na Windows spouštějte testy ze složky zapsané s velkým písmenem disku (`C:\...`). S malým `c:\` Vitest skončí chybou „failed to find the current suite“.

## Struktura

| Soubor | Obsah |
| --- | --- |
| `src/physics/constants.ts` | rozměry, hmotnosti, odrazivost, tření, síťka |
| `src/physics/simulation.ts` | let míče, kontakty, uznání koše (krok 1 ms) |
| `src/physics/net.ts` | síťka a její vzájemné působení s míčem |
| `tools/sitka/krok.ts`, `src/physics/net.wasm` | krok síťky ve WebAssembly a jeho přeložená podoba |
| `src/physics/rim.ts` | pružně uložená obruč |
| `src/input.ts` | převod tahu na hod |
| `src/jump.ts` | trojka z výskoku: načasování, jeho vliv na hod a pohyb těla |
| `src/guide.ts` | ukazatel tahu a výskoku |
| `src/sound.ts` | přehrávání nahrávek podle nárazů a pohybu síťky, ozvěna haly |
| `src/music.ts` | hudba na pozadí v náhodném pořadí |
| `src/replay.ts` | zpomalený záběr zajímavého koše (`isSpecial`) |
| `src/kick.ts` | nakopnutí míče: pohyb hráče, síla, dráha a kdy se nabídne |
| `src/parrot.ts` | papoušek na ochozu: model, let, chování |
| `src/clip.ts` | ukázka z YouTube, která se po klepnutí přehraje na nástěnce |
| `src/daylight.ts` | světlo za okny podle skutečné polohy slunce |
| `src/lines.ts` | co hráč volá a utrousí a kdy |
| `src/shotclock.ts` | odpočet na měřiči 24 vteřin nad košem |
| `src/lamps.ts` | zářivky: okruh, který se dá zhasnout, a blikání při rozsvícení |
| `src/shooter.ts`, `src/moves.ts`, `src/skeleton.ts` | pohyb střelce, gesta po hodu, inverzní kinematika; návod je v `docs/animace.md` |
| `src/styles.ts` | čím se liší střela jednotlivých hráčů; návod je v `docs/hraci.md` |
| `src/skin.ts` | kůže, úplet a oči hráče |
| `src/looks.ts` | hráči na výběr: vlasy, vousy a brýle; návod je v `docs/hraci.md` |
| `src/hall.ts` | tvar nehybné haly, zářivky, odrazivost ploch |
| `src/bench.ts` | věci hráče na lavici: ručník a taška |
| `src/silhouettes.ts` | siluety sportovců a kresba plakátu obkreslené z fotografií |
| `src/progress.ts` | ukazatel načítání |
| `src/back.ts` | tlačítko Zpět: ze hry do pauzy, z pauzy do menu |
| `src/variety.ts` | výběr hlášek a gest tak, aby se neopakovaly |
| `src/haptics.ts` | vibrace telefonu při nárazu do koše |
| `src/offline.ts`, `public/sw.js` | hraní bez internetu a přechod na novou verzi |
| `src/changelog.ts` | verze a seznam změn v menu, čte `CHANGELOG.md` |
| `src/floor.ts` | lakovaná palubovka se zrcadlovým odrazem |
| `src/scene.ts`, `src/textures.ts` | materiály, koš, světla, kamera, výsledný obraz |
| `src/detail.ts` | jemnější textury pro počítače |
| `tools/klakson.py` | výroba klaksonu časomíry `sound_horn.mp3`, schválená podoba je 800 Hz a 1,5 s |
| `tools/voices.py`, `docs/hlasy.md` | tvorba hlasů a smíchu a návod, jak přidat další |
| `tools/ukazka/`, `tools/gesta/`, `tools/strela.mjs` | ukázka střelby a gest ke schválení a měření střely |
| `tools/bake.mjs` | výpočet osvětlení haly sledováním paprsků |
| `src/game.ts`, `src/main.ts` | menu, herní režimy (`MODES`) a skóre, hlavní smyčka |
| `src/medals.ts`, `src/storage.ts` | medaile a ukládání postupu v prohlížeči |

## Kde se co ladí

- **Obtížnost:** tabulka `DIFFICULTIES` (přesnost síly a směru, čas na tah) a `IDEAL_LENGTH` (délka tahu) v `src/input.ts`. Za čistý se bere i koš, při kterém míč obruč jen lízne (`GRAZE` v `src/physics/simulation.ts`). Zóny ukazatele (`POWER_ZONE`, `BANK_ZONE`, `AIM_ZONE`) hlídá test proti simulaci. Tah obloukem mimo kužel dává boční rotaci (`swipeSpin`, `MAX_SIDESPIN`); jako točený se koš počítá až od poloviny největší rotace (`isSpun`). Po vypuštění míče už hra do letu nezasahuje; až odskákaný míč vrátí střelci (`Simulation.pass`).
- **Trojky:** odkud se střílí a jaký je jmenovitý hod, určuje `SPOTS` v `src/input.ts`. Podržením prstu hráč vyskočí (`JUMP` v `src/jump.ts`) a tahem hodí stejně jako šestku. V zeleném úseku kolem vrcholu výskoku rozhoduje jen tah; dřív vypuštěný hod letí dál, v pádu je kratší a v obou případech je víc znát nepřesnost tahu (`jumpShot`). Jak přísně se načasování bere, určuje `jumpGain` u obtížností. Nejlepší výsledky se u trojek ukládají zvlášť.
- **Vydání:** těsně před pushem přidejte nahoru do `CHANGELOG.md` nadpis `## D. M. RRRR H:MM` a stručné změny od minulého pushe; menu z něj bere označení verze. Srovnává se vždy to, co hráč uvidí teď, s tím, co bylo naposledy nasazené (`git diff origin/main`), ne s rozpracovanými verzemi mezitím: co je pro hráče nové, píše se jako nové (ne „hudba hraje už v menu“, když žádná hudba předtím nebyla), a chyby, které vznikly i zmizely mezi dvěma pushi, tam nepatří. Kde jsou schovaná překvapení, se neprozrazuje. Vydání ze starších dnů se slučují do jednoho za den bez času a nechává se v nich jen to, co ještě platí. Sestavení mimo GitHub se označí jako náhled.
- **Aktualizace a hraní bez internetu:** platí jen pro sestavení z GitHubu. S internetem se stránka vždy ptá serveru, uložená se použije, jen když neodpoví do 3 s. Soubory mají v adrese otisk obsahu, takže se po vydání stáhnou jen změněné a nic se nemusí číslovat ručně. Hra otevřená na pozadí po návratu novou verzi nabídne v menu.
- **Kamera:** pohledy `CAMERA_VIEWS` v `src/scene.ts`, za hry je přepíná tlačítko nebo klávesa C. Esc hru pozastaví.
- **Chování koše a míče:** `src/physics/constants.ts`. Po změně `tools/sitka/krok.ts` spusťte `npm run sitka`, jinak hra počítá síťku postaru; po změně konstant to potřeba není. Testy zapisují mapu úspěšnosti (rychlost × směr) do `shots/map*.txt`.
- **Hala:** po změně `src/hall.ts` spusťte `npm run bake` (asi minutu), jinak osvětlení neodpovídá geometrii a hlídá to test. Světlo lamp a oken se ukládá zvlášť, aby šlo okna ztlumit podle denní doby. Stínění koutů i odražené světlo jsou už v tomto výpočtu, ambient occlusion v obraze proto nic viditelného nepřidá. Barvy materiálů jsou v `hallMaterials` v `src/scene.ts`.
- **Výkon:** na telefonu hra běží nejvýš na 60 FPS, aby se nezahřál a nezpomalil. Odraz v podlaze se kreslí jen pro tu část obrazu, kde je podlaha, a záře se přičítá až ve výstupním shaderu. Hra začíná na plné kvalitě a při nízkém FPS nebo pár vteřinách škubání přechází na úspornější stupeň z tabulky `LEVELS` v `src/scene.ts`: nejdřív kreslí odraz a stíny jen každý druhý snímek, pak ubírá rozlišení, záři a vyhlazení hran. Čipy Adreno 610–629 kreslí bez vyhlazení hran vždy, protože se při něm zasekávají a systém pak grafiku vypne. Po 10 s plynulého běhu zkusí stupeň zpět a poslední stupeň si pamatuje. Když prohlížeč hře vezme grafiku (`webglcontextlost`), rozehrané kolo počká a grafika se obnoví na stupni bez záře a vyhlazení hran; lepší hra zkusí až po novém načtení stránky. Čip, kvalitu a hod při pádu ukáže hlášení a do zavření stránky i „Novinky a autor“. Kreslené textury musí vznikat přes `drawn` v `src/textures.ts`: jejich plátno se po nahrání do grafické karty uvolní a po pádu se nakreslí znovu. Na plné kvalitě po 3 s dotáhne textury z `public/assets/hi/` (jen na počítači). Čas grafické karty na snímek měří `node tools/gpu.mjs`.
- **Hráči:** všichni mají stejný model, liší se hlavou a střelou. Střelu mění `src/styles.ts`, jak má kdo vypadat a střílet a jak se to ladí, je v `docs/hraci.md`; na úspěšnost nemá vliv. `src/looks.ts` posouvá její body (`reshape`) a vlasy a vousy dokresluje do textury v shaderu (`MAPS`); žádné skutečné vlasy, aby hra nezpomalila. Navíc má jen Fík brýle. Medaile za hráče jsou v `src/medals.ts`.
- **Medaile a překvapení v hale:** co se dá dělat klepnutím, jak se uděluje medaile a co je potřeba ohlídat, popisuje skill `.claude/skills/pridat-prekvapeni`.
- **Klakson časomíry:** zní na konci kola s daným počtem hodů, při výsledku souboje a přesně s koncem hry na čas (`sound.horn()` v `src/main.ts`), hlasitost je `VOLUME.horn` v `src/sound.ts`. Jak vznikl, je v `docs/hlasy.md`.
- **Pohyb hráče:** hod, čekání na míč, gesta i kop popisuje `docs/animace.md`.

## Vizuální kontrola

Potřebuje nainstalovaný Chrome a běžící `npm run dev`; snímky ukládá do `shots/`.

```
node tools/look.mjs                               # hala z několika míst
node tools/cameras.mjs                            # všechny pohledy kamery před hodem a za letu
node tools/poses.mjs                              # fáze střely ze tří pohledů
node tools/film.mjs cekani                        # pohyb hráče po snímcích (hod | vyskok | cekani | kop | gesto:punch)
node tools/play.mjs http://localhost:5173 portrait   # celé kolo (desktop | portrait | landscape)
```
