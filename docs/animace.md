# Pohyb hráče

Jak je postavený hráč, čím se jeho pohyb řídí, jak ho upravit a zkontrolovat. Čím se liší střela jednotlivých hráčů, je v `docs/hraci.md`. Licence modelu je v `public/assets/LICENSES.md`.

## Model

- `player.fbx` je Microsoft Rocketbox Sports_Male_04 s kostrou `Bip01_*`. Nemá žádnou hotovou animaci a **veškerý pohyb se počítá v kódu**, Blender ani motion capture se nepoužívá.
- Každý snímek začíná klidovou pózou ze souboru, na ni se skládá pohyb těla a paže a nohy dopočítá inverzní kinematika (`Limb` v `src/skeleton.ts`).
- Souřadnice jsou v metrech: +x vpravo, +y nahoru, **koš je směrem k −z**. Hráč stojí v bodě `STAND`, do strany podle svého stylu. Kosti samotné jsou v centimetrech.
- Při velkém zvednutí paže by se rameno zaškrtilo, proto má pomocnou kost (`JointHelper`). Část otočení zápěstí přebírá předloktí.
- Vzhled: textury `player_*.webp`, jemnější jsou v `public/assets/hi/`, materiál kůže a dresu v `src/skin.ts`, dres hostů přepíná `Shooter.dress`.

## Z čeho se pohyb skládá

| Pohyb | Kde | Čím se ladí |
| --- | --- | --- |
| Hod, spuštění rukou, chycení míče | `src/shooter.ts` | fáze `STAGE`, trvání `DURATION`, tělo `BODY`, dlaně `RIGHT_HAND` a `LEFT_HAND`, prsty `*_CURL`, míč `BALL_*` |
| Čím se liší střela hráčů | `src/styles.ts` | trvání prvních tří fází, míč v podřepu a nad čelem, tělo, dlaně, druhá ruka, postavení; viz `docs/hraci.md` |
| Trojka z výskoku | `src/jump.ts`, `src/shooter.ts` | časy a rychlost odrazu `JUMP`, natažení paže `PUSH`, pózy v `jumpPose`; paže a míč jedou po stejných fázích jako u hodu ze země |
| Čekání na míč | `src/shooter.ts` | `DURATION.ready` (kolik před doletem se ruce zvednou), `REACH` (jak daleko jdou naproti) |
| Gesta po hodu | `src/moves.ts` | klíčové pózy v `MOVES`; která gesta se k hlášce hodí, určuje `moves` v `src/lines.ts`, hra z nich jedno vybere. Někdy hráč hlášku neřekne a udělá jen gesto, jak často, určuje `reaction`; když některé beze slov nedává smysl, uvádí se náhradní v `quiet` |
| Zamávání na pozdrav | `src/moves.ts` | gesto `hello`; míč jde do podpaží jako při salutování (`tuck` v `src/shooter.ts`) a před hodem, kopem i salutem se nejdřív za 0,25 s vrátí do rukou |
| Nakopnutí | `src/kick.ts` | tabulka `KEYS`; čas a místo nárazu (`KICK_HIT`, `KICK_FROM`) neměnit, určují let míče |
| Zasalutování | `src/shooter.ts` | `SALUTE` a okolní konstanty |

Fáze jsou 0 postoj, 1 podřep, 2 míč nad čelem, 3 vypuštění, 4 doznění, 5 spuštěné ruce, 6 držení chyceného míče. Mezi nimi se přechází plynule, `stage` je proto desetinné číslo. Přes to se přičítá dýchání, přenášení váhy, pohled za míčem (`watched`) a gesto.

`src/main.ts` hráči jen říká, co se děje: `press`, `shoot`, `prepareCatch`, `react`, `startKick` a každý snímek `incoming` (za kolik sekund míč doletí).

## Co se nesmí rozbít

- **Vypuštění míče.** Dráha ruky končí přesně v bodě `RELEASE` a s rychlostí, se kterou míč přebírá simulace. Změna by změnila obtížnost.
- **Jmenovitý hod z výskoku.** `RELEASE` u trojky posouvá `SPOTS.three` a výška vypuštění závisí na okamžiku skoku. Po změně `JUMP` nebo `PUSH` je nutné přepočítat zóny v `SPOTS.three`, hlídá je `tests/jump.test.ts`.
- **Levák.** Paže se počítají pro praváka a nakonec překlopí. Nový pohyb proto vyzkoušejte i s Tejdym.
- **Chycení.** Při něm `reset` skočí do fáze 0. Fáze 6 proto musí být stejná póza jako 0 a všechno přidané navíc se do té chvíle musí vrátit na nulu, jinak ruce cuknou.
- **Délka gesta.** Od minutého hodu do chycení jsou asi 2 s, gesto smí trvat nejvýš 1,8 s (hlídá test). Přihrávka ho za 0,35 s utlumí.
- **Kostra se přepočítává jednou.** `rotateWorld` a `setWorldQuat` kost jen natočí; matice potomků spočítá až `updateMatrixWorld` po natočení trupu a na konci `Limb.solve`. Kdo čte polohu kosti (`worldPos`) dřív, musí ji předtím přepočítat jako `turnHead`. Volání po každé kosti stálo o 60 % víc času.
- **Zpomalený záběr kopu** ukazuje hráče podle času (`showKick`) a pak ho vrací do původního stavu.

## Co se osvědčilo

- **Pohyb má řídit událost, ne pevný čas.** Čekání působilo strnule, protože hráč zvedl ruce hned po přihrávce a půl vteřiny je držel bez hnutí. Úpravy samotné pózy nepomohly, pomohlo až načasování podle doletu míče.
- **Dlaně natočené proti míči vypadají nepřirozeně.** Ruce mají být uvolněné, napůl k sobě.
- **Nesouměrnost.** Levá ruka začíná o chvilku jindy než pravá, svěšené ruce se drobně liší.
- **Tělo se hýbe s rukama.** Stačí málo: pokles boků o 2 až 5 cm a předklon o 0,06 rad. Po chycení se hráč zhoupne v kolenou.
- **Klíčovou pózou se prochází, nezastavuje se v ní.** Zastavení uprostřed pohybu je hned vidět. Hladký průchod bez překmitu dělají `through`, `hermite` a `kickPose`.
- **Ruka jde obloukem před tělem,** přímá cesta mezi pózami vede skrz trup.
- **Hlava je zezadu málo vidět.** Zavrtění hlavou potřebuje natočení aspoň 0,7 rad, menší v herní kameře zanikne.
- **Klíční kosti visí v kostře na krku,** ne na hrudi. Otočení krku proto otáčí i ramena a vrtění hlavou vypadalo jako kroucení rameny. `turnHead` v `src/shooter.ts` ramena ukotví; hráč se při něm navíc nedívá za míčem, jinak by se hlava kývala jen na jednu stranu.
- **Čeho se ruka dotýká, od toho se má počítat.** Dlaně při plácnutí mířily podle ramen a minuly stehna o 20 cm. S `onThigh` (stehno) a `onHead` (hlava) sedí v každém podřepu i předklonu.
- **Dotek měřit na povrchu ruky, ne na kostech, a se znaménkem.** Vzdálenost dlaně od látky vypadala v pořádku, a prsty byly přitom 3,5 cm v trenkách. Rozhoduje nejhlubší bod každého prstu; samotné oddálení nestačí, ruka se musí i natočit podle stehna.
- **Náraz musí do poslední chvíle zrychlovat** (`hit` u pózy). Se stejným zpomalením jako jinde ruka na stehno jen dosedla.
- **Co hráč už dělá, to nemá gesto začínat znovu.** Hod se vyhodnotí, až když střílející ruka klesá, a gesto `follow` ji zvedalo zpátky. Hráč, kterému by další koš udělal sérii (`Mood.proud`), proto ruku nechá nahoře sám (`savor`) a gesto ji tam jen podrží. Nepoužívejte `follow` u hlášky, před kterou `proud` neplatí; hlídá to test.
- **Kop se navrhuje v úhlech kyčle a kolena,** polohy špičky se z nich dopočítají. Při odhadu od oka mělo koleno při nárazu jen 101° a noha se napnula, až když byl míč pryč. Teď má 149° a noha je nejrychlejší kolem nárazu.
- **Úplně propnutá paže loktem cukne,** jakmile se začne krčit. Míč se proto před kopem drží blíž u těla (`held` v `kickBall`).
- **Za míčem jdou hlavně oči, ne hlava.** Když hlava mířila přesně na míč, při každém odrazu od země kývla a po kopu se během pár vteřin až pětkrát překlopila nahoru a dolů. Pohled má proto necitlivé pásmo (`EYES`), nejmenší vzdálenost (`NEAR`) a pružinu, která rychlé poskakování vyhladí (`follow` v `src/shooter.ts`).
- **Při kopu zůstává hlava dole i přes náraz** a zvedá se až s došvihem; dřív se zvedla za desetinu vteřiny a trhla.
- **Pohyb s míčem v rukou navazuje na `ballPos`,** ne na `BALL_IDLE`. Těsně po chycení se míč ještě zhoupne a jinak by při mávání, salutu nebo kopu poskočil.
- **Loket určuje `pole`** (u gest `elbow`). Když paže vypadá zlomeně, bývá chyba v něm, ne v poloze zápěstí.
- **Gesta jsou v délkách paže a poloměrech lebky,** aby seděla i na jinak velkou postavu. Popisuje se pravá paže, levá se zrcadlí.

## Jak přidat gesto

1. **Název** přidejte do `Move` v `src/moves.ts` a do seznamu v `tests/moves.test.ts`.
2. **Pózy** přidejte do `MOVES` tamtéž. První je nástup, poslední se drží, než se hráč uvolní. Gesto má trvat nejvýš 1,8 s i s návratem 0,45 s, poslední póza tedy může být v čase 1,35 s.
   - `crouch`, `lean`, `nod`, `shake`, `shrug` se přičítají k postoji, `tilt` ukloní hlavu ke střílející ruce. Tělo má vždy trochu pomáhat rukám.
   - Paže se popisuje pravá, levá se zrcadlí a levák si je prohodí sám. `null` nechá paži, jak je.
   - `wrist` je od ramene v délkách paže a musí být kratší než 1. `palm` je směr dlaně, `fingers` prstů, `elbow` lokte, `curl` ohnutí prstů.
   - Dotek hlavy nebo stehna: `onHead`, `onThigh`. Náraz: `hit` u pózy, do které se udeří.
3. **Ukázka.** Přidejte řádek do `GESTURES` v `tools/gesta/viewer.ts` (název, kdy se používá, po koši nebo minutém hodu) a sestavte ji: `node tools/ukazka/build.mjs gesta`. Složka `shots/gesta` se uloží jako soukromý artefakt. Gesta jsou v ní očíslovaná, jdou pustit postupně, zpomalit a krokovat po snímku. Nové přidávejte na konec, aby se čísla neposunula.
4. **Kontrola.** Projděte ho po snímcích zepředu, zboku i zezadu u praváka i leváka: zlomené zápěstí, ruka v těle, nedotažený dotek, zbytečný pohyb před gestem. Skok a trhnutí změří `tools/film.mjs`.
5. **Zapojení do hry** až po schválení: `moves` u hlášky v `src/lines.ts`. Když bez hlášky nedává smysl, uveďte náhradu v `quiet`.

## Z čeho vychází střela z výskoku

Čísla v `src/jump.ts` jsou z měření skutečných hráčů:

- Daleké střely se vypouštějí těsně před vrcholem výskoku nebo na něm. Pohyb těla vzhůru pomůže míči dál, ale čím dřív se hodí, tím hůř se míří ([Okazaki a Rodacki 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3737873)). Proto předčasný hod ve hře přeletí, hod v pádu nedoletí a oba zvětší nepřesnost tahu.
- Trojka ze 6,75 m odchází rychlostí asi 8,7 m/s pod úhlem 50°, trestný hod 7,0 m/s pod 53°. Boky se při trojce zvednou o 0,52 m, při šestce o 0,28 m ([Slegers a kol. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8256521/)).
- Trup je při vypuštění skoro svisle a koleno v podřepu mívá kolem 104°. Při vypuštění trojky je koleno skoro propnuté, 165 až 172° ([Frontiers 2026](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2026.1732293/full)).
- Odraz dokončují kotníky: špička opouští zem poslední a ve vzduchu míří chodidlo dolů o 50 až 60°. Odečteno z [časosběru výskoku](https://commons.wikimedia.org/wiki/File:Jump-shot.gif) a fotek hráčů na Wikimedia Commons. S chodidlem skloněným jen o 35° a pokrčeným kolenem vypadal výskok nedotaženě.

Výskok trvá od stisku stejně dlouho, ať hráč drží prst jakkoli. Dobou držení si vybírá okamžik vypuštění, ne sílu odrazu.

## Jak pohyb zkontrolovat

Z jednoho snímku se pohyb posoudit nedá. S běžícím `npm run dev`:

```
node tools/film.mjs cekani          # od přihrávky po chycení
node tools/film.mjs hod             # podřep, hod a spuštění rukou
node tools/film.mjs vyskok:0.59     # trojka; číslo je doba držení prstu [s]
node tools/film.mjs kop
node tools/film.mjs salut
node tools/film.mjs gesto:punch     # název z `Move` v src/moves.ts
node tools/film.mjs hod http://localhost:5173 po tejdy   # značka a hráč
node tools/strela.mjs               # střela všech hráčů v číslech, viz docs/hraci.md
node tools/poses.mjs                # fáze střely ve větším rozlišení
```

`film.mjs` uloží `shots/film-*.jpg` s dvanácti snímky za sebou zboku, zepředu a z herní kamery. Hledejte místa, kde se víc snímků po sobě nic neděje, a místa, kde se póza mezi dvěma snímky změní moc. Rozhoduje herní kamera: hráč je v ní malý a zezadu, jemnosti v ní nejsou vidět.

Nástroj také vypíše největší skok a trhnutí kostí za 1/120 s. Hodnoty Čépy z 26. 12. 2026 pro porovnání:

| Film | Skok [mm] | Trhnutí [mm] |
| --- | --- | --- |
| `cekani` | 15 | 14 (chycení) |
| `hod` | 75 | 50 (pravý loket při vypuštění); Stanley 103 a 92, Tejdy 77 a 49, Fík 77 a 77 |
| `vyskok` | 80 | 85 |
| `vyskok:0.1` (hod hned při odrazu) | 68 | 31 |
| `vyskok:0.8` (hod v pádu) | 69 | 78 |
| `kop` | 61 | 16 |
| `salut` | 23 | 2 |
| `gesto:punch` | 47 | 11 |

Trhnutí u výskoku dělá loket při vypuštění a záleží na tom, jak do něj padne krok 1/120 s: stejná střela vyjde jednou 35, podruhé 85 mm. Dvě verze proto porovnávejte na víc dobách držení, ne podle jednoho čísla.

### Srovnání se starší verzí

Nová verze nemá být horší než stará, proto je dobré vidět obě vedle sebe. Složka `shots/` není v gitu:

```
mkdir shots/stara
git archive <commit> | tar -x -C shots/stara
cd shots/stara && npx vite --port 5174
node tools/film.mjs cekani http://localhost:5174 stara
```

Poslední příkaz se spouští z kořene projektu. Složku po srovnání smažte, jinak její testy spouští i `npm test`.

## S čím se počítá do budoucna

Zatím se nedělá, ale úpravy by tomu neměly bránit: různě velcí a silní hráči. Nové polohy rukou proto odvozujte od ramen, hlavy nebo míče, ne od pevných bodů v prostoru, a nepředpokládejte, že střílí vždy pravá.
