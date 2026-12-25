---
name: pridat-zvuk
description: Přidá do hry novou hlášku hráče, hlas papouška, smích nebo skutečný zvuk, nebo vymění stávající. Použij, když uživatel chce novou hlášku, jiné znění, jiný hlas nebo zvukový efekt.
---

# Přidání hlášky nebo zvuku

Zvuk vybírá uživatel poslechem, ne ty: slyšet ho neumíš, umíš jen přepis řeči a měření. Proto vždy: vyrobit víc návrhů → předvybrat → dát na poslech → teprve vybraný zapracovat natrvalo.

Osvědčené postupy, slepé uličky, instalace a použitá nastavení jsou v `docs/hlasy.md`. Přečti ho jako první a nezkoušej znovu, co už nefungovalo.

## 1. Ujasnit zadání

- Přesný text, kdo mluví a kdy to má zaznít. Text ber doslova, jen doplň diakritiku a interpunkci.
- Na co uživatel odpověděl, na to se neptej znovu. Schválený hlas hráče je `hrac` („hlas C“).

## 2. Vyrobit návrhy

Potřebuje Python s balíčky podle `docs/hlasy.md`. Nejdřív zjisti, jestli už prostředí někde není, než začneš stahovat několik GB.

**Hlášky** (každá do své složky, ať se nepřepíšou):

```
python tools/voices.py say "Jdeme do béčka!" --length 1.35 --count 8 --seed 1 --out shots/voices/becko
python tools/voices.py check shots/voices/becko/say-*.wav
```

- Délka: asi 1 s na dvě až tři slova. Když přepis komolí krátké slovo, přidej 0,2 s a zkus jiný `--seed`.
- `check` vypíše, co rozumí přepis řeči. Vyřaď návrhy s jiným slovem nebo useknutým koncem; drobnosti jako „bečka“ místo „béčka“ rozhodne poslech.
- Papoušek: `--voice mlady` nebo `--deeper`, volby jsou v tabulce v dokumentaci.

**Skutečné zvuky a smích:** nahrávky z Freesoundu jen s licencí CC0. Zapiš si autora a adresu. Smích zpoza dveří dělá příkaz `door`.

## 3. Dát na výběr

```
python tools/voices.py page shots/vyber "Jdeme do béčka!" shots/voices/becko/say-2.wav shots/voices/becko/say-7.wav shots/voices/becko/say-9.wav
```

- Tři až pět předvybraných návrhů na hlášku. Příkaz jim dá stejnou úpravu jako ve hře, očísluje je od 1 a přidá do `shots/vyber/index.html`; volá se pro každou hlášku zvlášť. Nový výběr začni v prázdné složce.
- `--raw` nechá zvuk bez úpravy křiku (smích, papoušek, skutečné zvuky).
- Stránku i s MP3 ulož jako soukromý artefakt a pošli odkaz. Do zprávy napiš, že jsi zvuky neslyšel, a kterou verzi bys podle přepisu zvolil.
- Zapamatuj si, které číslo na stránce patří kterému souboru; uživatel odpoví třeba „béčko 2“. Vypisuje to příkaz `page`.
- Čekej na výběr. Když se nic nehodí, udělej další kolo s jiným `--seed` podle toho, co vadilo.

## 4. Zapracovat vybrané

```
python tools/voices.py finish shots/voices/becko/say-9.wav shots/voices/becko.wav
python tools/voices.py pack public/assets/sound_shout.mp3 --add shots/voices/becko.wav
```

`pack --add` připojí nahrávku na konec a vypíše úsek `[začátek, délka]`. Při výměně hlášky přidej novou na konec a jen přepiš úsek v kódu.

| Co | Kam patří úsek |
| --- | --- |
| Hláška hráče | `src/lines.ts`: do pole podle příležitosti (`CALLS`, `ANY`, `SHORT`, `BEER_TALK`…) a pole musí být v `LINES`. Kdy zazní po hodu, určuje `remark`, jinak volání `say` v `src/main.ts`. |
| Papoušek | `TAKES.parrot` v `src/sound.ts` a časy slov ve `WORDS` v `src/parrot.ts` |
| Smích | `TAKES.laugh` v `src/sound.ts` |
| Nový druh zvuku | nový soubor `sound_*.mp3`, typ `Clip`, `TAKES` a `VOLUME` v `src/sound.ts` |

- Totéž dvakrát po sobě nemá zaznít.
- Zvuky musí jít přes `Sound`, jinak je nevypne přepínač v Nastavení.
- Do tabulky v `docs/hlasy.md` doplň použité volby a číslo návrhu, u skutečné nahrávky zdroj. Do `public/assets/LICENSES.md` autora a licenci. Hlasy z OmniVoice jsou jen pro nekomerční použití.

## 5. Ověřit

- `npm test` hlídá mimo jiné, že se úseky nepřekrývají. Pro novou příležitost přidej test do `tests/lines.test.ts`.
- `check` na hotovou nahrávku a zkouška v prohlížeči, že hláška zazní ve správnou chvíli, ukáže bublinu a při vypnutých zvucích mlčí.
- Commit a push jen na výslovnou žádost.
