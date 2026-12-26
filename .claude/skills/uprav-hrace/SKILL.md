---
name: uprav-hrace
description: Upraví vzhled nebo styl střelby hráče na výběr (Čépa, Stanley, Tejdy, Fík), nebo přidá dalšího hráče. Použij, když uživatel chce jiné vlasy, vousy, brýle nebo způsob střelby konkrétního hráče, nebo nového hráče.
---

# Úprava hráče na výběr

Jak má který hráč vypadat a střílet, kde se to nastavuje, co se osvědčilo a co ne, je v `docs/hraci.md`. Přečti ho jako první. Schválené věci bez vyžádání neměň, hlavně Čépu.

Pohyby společné všem (gesta, kop, salut, chycení) patří do skillu `uprav-animaci`.

## Postup

1. **Ujasni zadání.** Zapiš si, co přesně uživatel chce, a drž se toho. Na co už odpověděl, na to se neptej.
   - Předlohu, kterou pošle, jen prohlédni. Fotky lidí nikam neukládej, nekopíruj do projektu a nedělej z nich textury.
2. **Uprav co nejmenší místo:** vzhled v `src/looks.ts`, střelu v `src/styles.ts`. Tabulky „chci – kde“ jsou v dokumentaci.
   - Střela z výskoku vychází z trestného hodu: co má platit jen pro ni, patří do `JUMPS`. Po změně trestného hodu proto zkontroluj i trojku.
3. **Prohlédni si to sám** dřív než uživatel: vzhled zepředu, z boku, zezadu a v herní kameře, střelu přes `node tools/strela.mjs` a `node tools/film.mjs hod <url> <značka> <hráč>`. Trojku z výskoku přes `strela.mjs <hráč> three` a filmy `vyskok:0.3`, `vyskok` a `vyskok:0.8`.
4. **Dej to ke schválení.** `node tools/ukazka/build.mjs` a složku `shots/ukazka` ulož jako soukromý artefakt; když už existuje, aktualizuj ho na stejné adrese. Napiš, co je jinak a co jsi nemohl ověřit. Připomínky zapracuj u všech hráčů, kterých se týkají.
5. **Po schválení ověř hru:** `npx tsc --noEmit`, `npm test`, `node tools/play.mjs`. Po změně střely nebo postavení i kop, salut, pozdrav, výskok a gesta u praváka i leváka.
6. **Doplň `docs/hraci.md`:** nové rozhodnutí do tabulky hráčů a co se ukázalo, hlavně co nepomohlo.

## Nový hráč

- `LookName` a `LOOKS` v `src/looks.ts` (jméno i ve 4. pádě), vzhled v `reshape` a `MAPS`.
- `STYLES` a `JUMPS` v `src/styles.ts`; bez vlastní střely stačí `cepa`. Nejdřív trestný hod, potom výskok podle části „Střela z výskoku“ v dokumentaci.
- Medaile v `src/medals.ts` jen tak, jak ji uživatel chce. Žádné další nepřidávej.
- Popis střely do `ABOUT` v `tools/ukazka/viewer.ts` a řádky do tabulek v `docs/hraci.md`.
- Zkontroluj, že se výběr hráčů v menu vejde i na telefon široký 320 px.

Commit a push jen na výslovnou žádost.
