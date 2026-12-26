# Hráči: styl střelby

Jak má který hráč střílet, kde se to nastavuje a jak se to ladilo. Obecná stavba pohybu, gest a kopu je v `docs/animace.md`.

## Jak kdo střílí

Platí pro trestné hody, uživatel je schválil 26. 12. 2026. Z výskoku zatím střílejí všichni stejně (`jumper` v `src/styles.ts`), levák zrcadlově.

| Hráč | Jak střílí | Na čem záleží |
| --- | --- | --- |
| **Čépa** | klasicky pravou, od pasu nad čelo a jedním tahem do koše | je to původní střela hry; měnit ji jen na výslovné přání |
| **Stanley** | míč jde nad hlavu **současně** s pokrčením nohou a odtud se vystřelí | míč je těsně nad středem hlavy a trochu vzadu, ale hlavy se nedotkne |
| **Tejdy** | hluboký podřep, míč nízko, dole krátce setrvá (`dwell`), střílí **levou** | střílející dlaň drží míč shora, druhá z boku; stojí zrcadlově na druhé straně osy koše |
| **Fík** | pravou, ale levá výrazně pomáhá a tlačí až do vypuštění (`both`) | ruce blíž u sebe než ostatní, levá ale ne těsně u pravé |

U všech platí, že míč jde blízko středu těla, ne před ramenem.

## Co se nesmí rozbít

- **Styl nemá vliv na úspěšnost.** Míč každému odlétá z bodu `RELEASE` stejnou rychlostí. Když má jít blíž ke středu těla, posune se hráč (`stand`), ne míč.
- **Ani na čas.** Tejdymu trvá hod o 0,3 s déle, proto se jeho pohyb při hře na čas zkrátí (`hurried`).
- **Na postavení závisí i další pohyby.** Kop je rozvržený na `KICK_STAND`; hráč k němu krokem uhne, takže se nárt s míčem potká vždy ve stejném místě. Míč v podpaží, chycení a směr salutu se počítají od skutečného postavení.

## Levák

Celá střela se počítá pro praváka a nakonec překlopí podle osy koše (`turnOver` v `src/shooter.ts`), hodnoty ve stylu proto vždy popisují praváka.

- Zrcadlí se i kop, pozdrav a gesta: co ostatní dělají pravou, dělá Tejdy levou.
- **Salutuje se vždycky pravou** s míčem v levém podpaží.
- Pohled hlavy se nezrcadlí; u gesta `jordan` musí mířit na tribunu.
- Nesouvisí to s volbou ukazatele vlevo v nastavení, ta mění jen ovládání a kameru.

## Kde se co ladí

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

## Co jsme se při ladění naučili

- **Zápěstí se nesmí zlomit.** V podřepu je předloktí skoro vodorovné, a když prsty mířily nahoru, ohnulo se zápěstí o 144° a hráč míč divně podebral. Dlaň proto míří po směru předloktí; ohyb do 85° vypadá přirozeně.
- **Po hodu se ruka neotáčí přímo.** Nejkratší cesta z natažené ruky do svěšené přetočila zápěstí o 122°. Dlaně jdou přes mezipolohu `LOWERING`.
- **Palec byl 2 cm uvnitř míče.** Kořen palce se při držení odtáhne (`THUMB`) a po vypuštění uvolní.
- **Druhá ruka po hodu nesmí zůstat viset.** Držela se nahoře 0,6 s jako střílející a působila zamrzle. Teď klesá hned (`HELPER_DOWN`).
- **Míč shora, ne zespodu.** S rukama pod míčem a nataženými pažemi vypadal Tejdyho podřep, jako by míč zvedal ze země.
- **U Fíka levá ruka předběhla míč,** dokud měla vlastní dráhu. S `both` se drží míče až do vypuštění.
- **Kdo stojí jinde, musí tam mít i míč.** Jinak ruce při chycení projdou dresem.
- **Hlava potřebuje místo.** Střed dlaně a předloktí má být aspoň 13 cm od středu lebky, střed míče aspoň 23 cm. U výskoku je celá dráha jiná: s postojem pro trestný hod by míč prošel hlavou a jiná poloha nad čelem to sama nespraví.

## Postup

1. **Upřesnit zadání** a držet se ho doslova. Když uživatel řekne „jinak je to dobré“, nic dalšího neměnit.
2. **Upravit** `src/styles.ts`, změřit a natočit:

   ```
   node tools/strela.mjs tejdy                 # čísla; druhý údaj „three“ měří trojku
   node tools/film.mjs hod http://localhost:5173 po tejdy
   ```

3. **Ukázat ke schválení.** `node tools/ukazka/build.mjs` sestaví do `shots/ukazka` samostatnou stránku, kde hráči házejí pořád dokola a dá se přepínat hráč, pohled a zpomalení. Uloží se jako soukromý artefakt (stejná stránka jede i na `/tools/ukazka/index.html` u `npm run dev`). Na malých věcech, jako je palec nebo zápěstí, uživatel pozná víc než měření, proto nejméně jedno kolo připomínek patří k věci.
4. **Prověřit všechno ostatní,** když se změnilo postavení nebo ruka: `kop`, `salut`, `gesto:hello`, `vyskok`, `cekani` a gesta po hodu v `tools/film.mjs` a pohledy kamery, jestli hráč nezakrývá koš.
5. **Zapsat sem,** co se ukázalo.

### Co znamenají čísla z `tools/strela.mjs`

| Údaj | Má být |
| --- | --- |
| `hod` | doba od stisku po vypuštění [s] |
| `míčOdStředu` | při vypuštění 10 cm, u Fíka 4,5 cm; trojka zatím 17 cm |
| `rukaOdHlavy`, `míčOdHlavy` | nejméně 13 a 23 cm od středu lebky; trojka zatím 9 a 22 cm |
| `palecVMíči` | nejvýš 3 mm |
| `zápěstíSMíčem`, `zápěstíPoHodu` | nejvýš 85° |
| `trup` | nad 1; menší číslo znamená ruku uvnitř těla |
| `dal` | musí být `true`, jinak se změnilo vypuštění míče |
