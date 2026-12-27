---
name: uprav-animaci
description: Upraví nebo přidá pohyb hráče - hod, čekání na míč, chycení, gesta po hodu, kop, salutování, postoj. Použij, když uživatel chce změnit animaci nebo držení těla hráče, přidat gesto, nebo když pohyb působí strnule či nepřirozeně.
---

# Úprava pohybu hráče

Stavba hráče, místa, kde se co ladí, osvědčené postupy a slepé uličky jsou v `docs/animace.md`. Přečti ho jako první a nezkoušej znovu, co už nefungovalo. Jak má střílet který hráč a jak se to ladí a schvaluje, je v `docs/hraci.md`.

## Postup

1. **Natoč, jak to vypadá teď:** `node tools/film.mjs cekani|hod|vyskok|kop|salut|gesto:<název> [url] pred [hráč]` a snímky si prohlédni. Teprve z nich pojmenuj, co je špatně: póza, načasování, nebo souhra těla a rukou. Pohyb, který působí strnule, má většinou špatné načasování, ne pózu.
2. **Uprav co nejmenší místo** podle tabulky v dokumentaci. Dodrž, co se nesmí rozbít: vypuštění míče, shodu fáze 6 s fází 0 a délku gesta.
3. **Natoč totéž znovu** se značkou `po` a porovnej filmy i vypsaná čísla. Skok nebo trhnutí nemá být výrazně větší než předtím.
4. **Nové gesto** přidej podle části „Jak přidat gesto“ v dokumentaci. Když ho uživatel teprve navrhuje, ukaž ho nejdřív v ukázce a zeptej se, kdy ho má hráč dělat; hláškám ho přiřaď až po schválení.
5. **Změněné nebo nové gesto ukaž ke schválení:** `node tools/ukazka/build.mjs gesta` a složku `shots/gesta` ulož jako soukromý artefakt; když už existuje, aktualizuj ho. Uživatel připomínky píše podle čísel gest, jejich pořadí proto neměň. Zkontroluj ho předtím po snímcích zepředu, zboku i zezadu.
6. **Ověř:** `npx tsc --noEmit`, `npm test` a jeden celý zápas `node tools/play.mjs`. Pohyb zkus i s levákem (hráč `tejdy`).
7. **Doplň `docs/animace.md`,** když se ukázalo něco nového, hlavně co nepomohlo.

## Co říct uživateli

- Co bylo příčinou a co je jinak. Ze snímků nepoznáš, jak pohyb působí naživo, to posoudí uživatel.
- Když se ptá, jestli nebyla starší verze lepší, natoč obě a odpověz podle nich, i když to znamená vrátit se zpátky.
- Commit a push jen na výslovnou žádost.
