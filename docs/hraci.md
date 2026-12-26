# Hráči: vzhled a styl střelby

Jak má který hráč vypadat a střílet, kde se to nastavuje a jak se to ladilo. Obecná stavba pohybu, gest a kopu je v `docs/animace.md`.

V souboji má každá strana svého hráče: domácí stejného jako v ostatních hrách, hosté vlastního (`basket.guest`, na začátku Stanley). Obě strany si můžou vybrat i téhož. Hlava, dres a střela se mění při střídání (`dress` v `src/main.ts`), hlava hostů se připraví už na začátku hry, aby se obraz nezasekl.

## Vzhled

### Jak má kdo vypadat

Schváleno 26. 12. 2026. Tělo i dres mají všichni stejné, liší se jen hlavou.

| Hráč | Vzhled | Na čem záleží |
| --- | --- | --- |
| **Čépa** | původní hlava modelu: krátké tmavé vlasy, bez vousů | neměnit |
| **Stanley** | velká pleš od čela až dozadu na temeno, šedivé vlasy jen po stranách, prošedivělá bradka s knírem kolem úst, zaoblená | nad čelem nesmí zůstat pruh vlasů |
| **Tejdy** | černé vlasy, vysoký a velmi pozvolný přechod: boky skoro na kůži, plné vlasy až nahoře; krátký černý plnovous | kotleta plynule navazuje na vlasy i vousy, vousy jdou i pod čelist |
| **Fík** | světle hnědé, rozcuchané a trochu vlnité vlasy, úzké obdélníkové brýle s tenkými obroučkami | střední odstín vlasů, vlny jen jemné |

Medaile patří tomu, kdo hraje, ne postavám: za každého hráče je jedna, za to, že si za něj zahrál.

### Kde se co ladí

Všechno je v `src/looks.ts`, hlavu vymění `Wardrobe`. Polohy jsou v centimetrech na hlavě v klidové póze: x do strany, y dozadu, z nahoru.

| Chci | Kde |
| --- | --- |
| jméno v menu a ve 4. pádě | `LOOKS` |
| jiný tvar vlasů, vousů, brady | `reshape`: posouvá body hlavy, jejich počet se nemění |
| barvu, pleš, přechod do ztracena, kresbu vousů | `MAPS`: kresba do textury hlavy v shaderu |
| co se pozná jako vlasy, spánek nebo okolí ucha | společný začátek v `lookMaterial` (`hairy`, `halo`, `temple`, `skull`, `overEar`) |
| ucho oddělené od lebky | obrys `EAR` |
| brýle | `glasses` |

### Co jsme se při ladění naučili

- **Žádné skutečné vlasy ani vrstvy navíc.** Hra běží i na telefonu; posun bodů a kresba v materiálu hlavy na rychlosti nic znatelného nestojí. Jediná geometrie navíc jsou brýle.
- **Prameny z původní fotografie vypadají nejlíp.** Stačí je přebarvit, jemně zvlnit nebo prosvětlit. Kudrlinky nakreslené přes vlasy vypadaly jako červi.
- **Každý okraj potřebuje nepravidelnost a měkký přechod.** Rovná hranice mezi vlasy a kůží je hned vidět jako nálepka.
- **Pod ostříhanými vlasy musí být nová kůže** (`smoothSkin`). Zbytky původních tmavých vlasů prosvítají hlavně na čele, spáncích a kolem uší.
- **Uši jsou nejtěžší.** Textura tam má odstín kůže a vlasů promíchaný, proto se ucho pozná podle tvaru (`EAR`), ne podle barvy. Kontrolujte je zepředu, z boku i šikmo zezadu.
- **Vyhlazené místo potřebuje i hladký povrch** (`lookFlat`), jinak na pleši zůstane reliéf vlasů. Vlasy a vousy se naopak nesmí lesknout (`lookRough`).
- **Herní kamera ukazuje hlavu zezadu a malou.** Pleš a střih tam rozhodují, vousy jsou vidět jen zblízka a v pohledu od koše.
- **Shadery se překládají předem** (`compile` ve `wear`), jinak hra při výběru hráče škubne.

## Střela

### Jak kdo střílí

Trestné hody i trojky z výskoku uživatel schválil 26. 12. 2026. Tabulka popisuje trestný hod, výskok je v části [Střela z výskoku](#střela-z-výskoku).

| Hráč | Jak střílí | Na čem záleží |
| --- | --- | --- |
| **Čépa** | klasicky pravou, od pasu nad čelo a jedním tahem do koše | je to původní střela hry; měnit ji jen na výslovné přání |
| **Stanley** | míč jde nad hlavu **současně** s pokrčením nohou a odtud se vystřelí | míč je těsně nad středem hlavy a trochu vzadu, ale hlavy se nedotkne |
| **Tejdy** | hluboký podřep, míč nízko, dole krátce setrvá (`dwell`), střílí **levou** | střílející dlaň drží míč shora, druhá z boku; stojí zrcadlově na druhé straně osy koše |
| **Fík** | pravou, ale levá výrazně pomáhá a tlačí až do vypuštění (`both`) | ruce blíž u sebe než ostatní, levá ale ne těsně u pravé |

U všech platí, že míč jde blízko středu těla, ne před ramenem.

### Co se nesmí rozbít

- **Styl nemá vliv na úspěšnost.** Míč každému odlétá z bodu `RELEASE` stejnou rychlostí. Když má jít blíž ke středu těla, posune se hráč (`stand`), ne míč.
- **Ani na čas.** Tejdymu trvá hod o 0,3 s déle, proto se jeho pohyb při hře na čas zkrátí (`hurried`).
- **Na postavení závisí i další pohyby.** Kop je rozvržený na `KICK_STAND`; hráč k němu krokem uhne, takže se nárt s míčem potká vždy ve stejném místě. Míč v podpaží, chycení a směr salutu se počítají od skutečného postavení.

### Střela z výskoku

Vychází z trestného hodu téhož hráče. `JUMPS` v `src/styles.ts` říká jen to, čím se liší, a `jumper` obojí spojí.

| Hráč | Jak střílí z výskoku |
| --- | --- |
| **Čépa** | stejně jako dřív, jen má míč blíž ke středu těla |
| **Stanley** | míč je nad hlavou už v podřepu, vyskočí s ním a odtud vystřelí |
| **Tejdy** | pokrčí se o 9 cm hlouběji (`deep`), míč nízko, střílí levou; výdrž dole nemá, nezbývá na ni čas |
| **Fík** | levá drží míč až do vypuštění a po hodu jdou nahoru obě ruce |

Jak na úpravu nebo na nového hráče:

1. **Začít od trestného hodu.** Teprve když je hotový, doplnit do `JUMPS` rozdíly. Polohy míče platí pro stojícího hráče, výšku výskoku přičte `src/shooter.ts` sám.
2. **Nechat načasování být.** `toDip` + `toSet` musí dát `JUMP.set` (0,4 s) a natažení paže je pro všechny `PUSH`. Rozdělení mezi obě části je volné: Stanley má `toDip` 0,3 s, aby stihl zvednout míč nad hlavu.
3. **Najít `set` a `arc` společně.** Míč se do bodu vypuštění natahuje z klidu velkou rychlostí, a než se rozjede nahoru, zhoupne se asi o 10 cm dozadu a dolů, tedy do hlavy. `arc` dráhu vyklene nahoru a dopředu; na začátku a na konci je nulový, takže vypuštění nezmění.
4. **Změřit hod brzy, na vrcholu i v pádu,** tedy s prstem drženým 0,3, 0,59 a 0,8 s. Co projde na vrcholu, může jít hlavou při hodu v pádu.
5. **Zkontrolovat druhou ruku.** Když míč opouští moc brzy (`leave`), projede jeho okrajem palec. U Stanleyho pomohlo `leave` zvětšit na 6, menší hodnota to zhoršila.

Co nepomohlo: posunout jen `set` (míč šel hlavou dál) a nechat hráče stát dál od osy koše (hlavě se míč vyhnul, ale letěl od ramene).

### Levák

Celá střela se počítá pro praváka a nakonec překlopí podle osy koše (`turnOver` v `src/shooter.ts`), hodnoty ve stylu proto vždy popisují praváka.

- Zrcadlí se i kop, pozdrav a gesta: co ostatní dělají pravou, dělá Tejdy levou.
- **Salutuje se vždycky pravou** s míčem v levém podpaží.
- Pohled hlavy se nezrcadlí; u gesta `jordan` musí mířit na tribunu.
- Nesouvisí to s volbou ukazatele vlevo v nastavení, ta mění jen ovládání a kameru.

### Kde se co ladí

Všechno je v `src/styles.ts`, každá položka tam má popis. Fáze jsou stejné jako v `docs/animace.md`; co styl neuvádí, bere se ze společných tabulek v `src/shooter.ts`.

| Chci | Položka |
| --- | --- |
| hlubší podřep, předklon, záklon hlavy | `body` |
| míč níž, výš, blíž k hlavě | `dip` (v podřepu), `set` (před natažením paže) |
| aby míč cestou nahoru obešel obličej | `bulge` |
| jinak natočené dlaně | `right` (střílející), `left` (druhá) |
| pomalejší nebo rychlejší část pohybu, výdrž dole | `toDip`, `toSet`, `push`, `dwell`, `sink` |
| co dělá druhá ruka | `both`, `leave`, `helper`, `helperShoulder` |
| míč blíž ke středu těla | `stand` |
| cokoli jen u střely z výskoku | `JUMPS`; navíc `arc` (vyklenutí dráhy při natažení paže) a `deep` (hlubší podřep) |

### Co jsme se při ladění naučili

- **Zápěstí se nesmí zlomit.** V podřepu je předloktí skoro vodorovné, a když prsty mířily nahoru, ohnulo se zápěstí o 144° a hráč míč divně podebral. Dlaň proto míří po směru předloktí; ohyb do 85° vypadá přirozeně.
- **Po hodu se ruka neotáčí přímo.** Nejkratší cesta z natažené ruky do svěšené přetočila zápěstí o 122°. Dlaně jdou přes mezipolohu `LOWERING`.
- **Palec byl 2 cm uvnitř míče.** Kořen palce se při držení odtáhne (`THUMB`) a po vypuštění uvolní.
- **Druhá ruka po hodu nesmí zůstat viset.** Držela se nahoře 0,6 s jako střílející a působila zamrzle. Teď klesá hned (`HELPER_DOWN`).
- **Míč shora, ne zespodu.** S rukama pod míčem a nataženými pažemi vypadal Tejdyho podřep, jako by míč zvedal ze země.
- **U Fíka levá ruka předběhla míč,** dokud měla vlastní dráhu. S `both` se drží míče až do vypuštění.
- **Kdo stojí jinde, musí tam mít i míč.** Jinak ruce při chycení projdou dresem.
- **Hlava potřebuje místo.** Střed dlaně a předloktí má být aspoň 13 cm od středu lebky, střed míče aspoň 23 cm. U výskoku je dráha jiná, viz [Střela z výskoku](#střela-z-výskoku).

## Postup

1. **Upřesnit zadání** a držet se ho doslova. Když uživatel řekne „jinak je to dobré“, nic dalšího neměnit.
   - Předlohy jen prohlédnout. Fotky lidí se nikam neukládají, nekopírují do projektu a nedělají se z nich textury.
2. **Upravit** `src/looks.ts` nebo `src/styles.ts`. Vzhled prohlédnout zepředu, z boku, zezadu a v herní kameře, střelu změřit a natočit:

   ```
   node tools/strela.mjs tejdy                 # čísla; druhý údaj „three“ měří trojku
   node tools/film.mjs hod http://localhost:5173 po tejdy
   node tools/film.mjs vyskok:0.8 http://localhost:5173 po tejdy   # i vyskok:0.3 a vyskok
   ```

3. **Ukázat ke schválení.** `node tools/ukazka/build.mjs` sestaví do `shots/ukazka` samostatnou stránku, kde hráči házejí pořád dokola a dá se přepínat hráč, šestka a trojka, pohled (i zblízka na obličej) a zpomalení. Uloží se jako soukromý artefakt (stejná stránka jede i na `/tools/ukazka/index.html` u `npm run dev`). Na malých věcech, jako je palec nebo zápěstí, uživatel pozná víc než měření, proto nejméně jedno kolo připomínek patří k věci.
4. **Prověřit hru.** Po změně vzhledu rychlost (`node tools/gpu.mjs`) a výběr v menu. Po změně střely všechno ostatní, když se změnilo postavení nebo ruka: `kop`, `salut`, `gesto:hello`, `vyskok`, `cekani` a gesta po hodu v `tools/film.mjs` a pohledy kamery, jestli hráč nezakrývá koš.
5. **Zapsat sem,** co se ukázalo.

### Co znamenají čísla z `tools/strela.mjs`

| Údaj | Má být |
| --- | --- |
| `hod` | doba od stisku po vypuštění [s] |
| `míčOdStředu` | při vypuštění 10 cm, u Fíka 4,5 cm, i u trojky |
| `rukaOdHlavy`, `míčOdHlavy` | nejméně 13 a 23 cm od středu lebky, i u trojky |
| `palecVMíči` | nejvýš 3 mm, u trojky 5 mm |
| `zápěstíSMíčem`, `zápěstíPoHodu` | nejvýš 85° |
| `trup` | nad 1; menší číslo znamená ruku uvnitř těla |
| `dal` | musí být `true`, jinak se změnilo vypuštění míče |
