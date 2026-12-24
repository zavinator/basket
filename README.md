# Trestné hody

Basketbalová hra pro prohlížeč a telefon: trestné hody na 10, 20 nebo neomezený počet pokusů, ovládání tahem prstu nebo myši. TypeScript, Three.js, vlastní fyzikální simulace.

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
| `src/physics/rim.ts` | pružně uložená obruč |
| `src/input.ts` | převod tahu na hod |
| `src/guide.ts` | ukazatel tahu |
| `src/sound.ts` | přehrávání nahrávek podle nárazů a pohybu síťky |
| `src/shooter.ts`, `src/skeleton.ts` | pohyb střelce, inverzní kinematika |
| `src/scene.ts`, `src/textures.ts` | hala, koš, světla, kamera |
| `src/game.ts`, `src/main.ts` | menu, kolo a skóre, hlavní smyčka |

## Kde se co ladí

- **Obtížnost:** tabulka `DIFFICULTIES` (přesnost síly a směru, čas na tah) a `IDEAL_LENGTH` (délka tahu) v `src/input.ts`. Zóny ukazatele (`POWER_ZONE`, `BANK_ZONE`, `AIM_ZONE`) hlídá test proti simulaci. Po vypuštění míče už hra do letu nezasahuje.
- **Chování koše a míče:** `src/physics/constants.ts`. Testy zapisují mapu úspěšnosti (rychlost × směr) do `shots/map*.txt`.
- **Střelecký pohyb:** klíčové pózy a `DURATION` na začátku `src/shooter.ts`.

## Vizuální kontrola

Potřebuje nainstalovaný Chrome a běžící `npm run dev`; snímky ukládá do `shots/`.

```
node tools/poses.mjs                              # fáze střely ze tří pohledů
node tools/play.mjs http://localhost:5173 portrait   # celé kolo (desktop | portrait | landscape)
```
