---
name: pridat-prekvapeni
description: Přidá do hry medaili nebo překvapení v hale - něco, na co se dá klepnout, co se samo stane nebo co hráč řekne - případně je upraví. Použij, když uživatel chce novou medaili, jiný text nebo znak medaile, nebo aby něco v hale reagovalo na klepnutí.
---

# Přidání medaile nebo překvapení

Medaile často odkazují na skutečné lidi a místní historky, které neznáš. Jméno, znak a význam proto ber od uživatele, nevymýšlej je.

## 1. Ujasnit zadání

- Za co přesně medaile je a kdy přijde: hned, nebo až něco skončí. Kdy se to dít nemá (na čas, za letu míče, v menu)?
- Text má napovědět, ale neprozradit místo. Když ho uživatel nedal, navrhni ho a v odpovědi upozorni, že je tvůj.
- Nový zvuk nebo hlas patří do skillu `pridat-zvuk`, gesto do `uprav-animaci`, medaile za hráče do `uprav-hrace`. Zvuky a gesta jdou nejdřív ke schválení.

## 2. Medaile

Vše je v `src/medals.ts`:

- Řádek do správné skupiny v `MEDAL_GROUPS`. Zkontroluj, že se znak neplete s jinou medailí; na malém kolečku musí být čitelný.
- Text je krátký (nejvýš asi 40 znaků), v rozkazu s tykáním, bez tečky a s číslicemi: „Dej 5 šestek za sebou“, „Tref roh desky“. Výjimkou jsou hlášky a narážky na lidi („Hudry, hudry“).
- `anyLevel: true` u všeho, co nezávisí na obtížnosti.
- Co hráč objeví: jméno do `Discovery` a udělit `game.found('…')`. Opakované volání nevadí, medaile je jen jednou.
- Za hlášku stačí `medal` u řádku v `src/lines.ts`, u správce v `SAYINGS` v `src/parrot.ts`.
- Za hody a kola: podmínka v `record` nebo `finish` a vlastní test.
- Do testu „každé překvapení v hale má svou medaili“ v `tests/medals.test.ts` doplň nové jméno.

## 3. Klepnutí na věc v hale

- Poloha a rozměr věci patří do `src/hall.ts` nebo `src/physics/constants.ts`, ze stejných čísel se kreslí i trefuje. Trefení počítá `rig.hits`; co visí čelem ke hráči, potřebuje `facing: '+z'`, jinak se bere jako věc na boční stěně.
- V `listenForSwipes` v `src/main.ts` přidej věc na **obě** místa:
  - `onPress`: do seznamu, u kterého se hráč nezačne hned chystat k hodu,
  - `onCancel`: co se po klepnutí stane, jako další `else if`. Dotykové plochy se zvětšují pro prst, takže se na telefonu můžou překrývat a jedno klepnutí smí spustit jen jednu věc.
- Má-li to jít i za letu míče nebo při gestu, patří to do `tapClocks`. Stisk v panelu tahu se tam vynechává, hráč si v něm chystá další hod.
- Na čas (`game.hurry`) klepnutí nic nedělá.
- Co běží v čase, posouvej v `update` přes `dt`, ne časovačem prohlížeče, aby se to zastavilo s pauzou. Vzor je `src/shotclock.ts`.
- Zhasnutá nebo nehybná věc musí vypadat přesně jako dřív a nesmí se kvůli ní nic překreslovat každý snímek. Po změně `src/hall.ts` spusť `npm run bake`.
- Zvuky jen přes `sound?.…`, jinak je nevypne přepínač v Nastavení.

## 4. Ověřit

- `npx tsc --noEmit`, `npm test`, `npm run build`, `node tools/play.mjs` na počítači i na telefonu.
- Skutečné klepnutí v prohlížeči: v dev verzi je `window.basket`, `pause(true)` zastaví hru a `step(1 / 60)` ji posouvá, místo na obrazovce dá `rig.rect`. Projdi všechny pohledy kamery, telefon na výšku i na šířku a ukazatel tahu vlevo. Tlačítka v rohu můžou věc zakrýt.
- Klepnutí za letu míče, opakované klepnutí a klepnutí, když zrovna něco mluví nebo běží.
- Že medaile přijde jen jednou a ve správnou chvíli; prohlédni si snímek oznámení.

Uživateli napiš, odkud na věc nejde klepnout. V `CHANGELOG.md` se místa překvapení neprozrazují. Commit a push jen na výslovnou žádost.
