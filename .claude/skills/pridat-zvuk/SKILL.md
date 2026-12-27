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

Potřebuje Python s balíčky podle `docs/hlasy.md`. **Než cokoli stáhneš nebo nainstaluješ, ověř, co už na počítači je** (model má přes 3 GB):

- `shots/voicegen/prostredi.txt` (mimo git) říká, kde je hotový Python a model. Když se změní, soubor oprav.
- Model bývá v `~/.cache/huggingface/hub/models--k2-fsa--OmniVoice`, odkud se načte sám. Jinou složku dostane `say` přes `--model`.
- Spouštěj s `USE_HUB_KERNELS=0`. Vlastní pomocné skripty dávej do `shots/voicegen/`, ne přímo do `shots/`: tamní soubory mají jména jako knihovny (`h2.py`) a import by načetl je.
- Pro víc hlášek najednou načti model jen jednou: skript, který si vezme `VOICES`, `slower` a `trim` z `tools/voices.py` a volá `generate` v cyklu, udělá osm návrhů za necelé dvě sekundy. `check` jde pustit souběžně po částech.
- Cizí jména piš foneticky („Majkl Džordn“) a vyrob i verzi s původním zápisem; výslovnost rozhodne poslech. Do bubliny ve hře patří správný pravopis.

**Hlášky** (každá do své složky, ať se nepřepíšou):

```
python tools/voices.py say "Jdeme do béčka!" --length 1.35 --count 8 --seed 1 --out shots/voices/becko
python tools/voices.py check shots/voices/becko/say-*.wav
```

- Délka: asi 1 s na dvě až tři slova a k tomu 0,3 až 0,5 s navíc, jinak bývá konec useknutý. Konec nikdy nedodělávej uměle, zní to roboticky. Když přepis komolí krátké slovo, přidej 0,2 s a zkus jiný `--seed`.
- `check` vypíše, co rozumí přepis řeči. Vyřaď návrhy s jiným slovem nebo useknutým koncem; drobnosti jako „bečka“ místo „béčka“ rozhodne poslech.
- Papoušek: `--voice spravce`, schválený hlas správce.

**Skutečné zvuky a smích:** nahrávky z Freesoundu jen s licencí CC0. Zapiš si autora a adresu. Smích zpoza dveří dělá příkaz `door`. Freesound při více dotazech najednou odmítá, stahuj postupně.

**Vypočítané zvuky:** když žádná nahrávka nesedí (klakson, pípnutí), spočítej zvuk skriptem v `tools/` podle vzoru `tools/klakson.py`. Uživatel zvuk těžko popisuje slovy, proto mu dej několik výrazně odlišných a od nejbližšího udělej v dalším kole varianty. K poslechu přidej ozvěnu haly, do hry patří zvuk bez ní.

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
python tools/voices.py keep "Jdeme do béčka!" shots/voices/becko/say-9.wav
python tools/voices.py build
```

`keep` uloží vybraný návrh bezeztrátově do `tools/voices/originals/hrac/` pod jménem podle textu, patří do gitu. Do `src/lines.ts` přidej řádek s `take: [0, 0]` a `build` složí celý `sound_shout.mp3` z originálů a úseky doplní. Text v `keep` a v `src/lines.ts` musí být stejný.

**Nikdy nepřidávej do hotového MP3**, každá další komprese zhoršuje i starší hlášky. Totéž platí pro papouška a smích: originál ulož do `tools/voices/originals/` a soubor slož celý znovu příkazem `pack`. Při vyřazení hlášky smaž řádek v `src/lines.ts`, spusť `build` a smaž i její originál a řádek v `docs/hlasy.md`. Vyřazené a nevybrané hlášky se nikam neukládají a dokumentace je nezmiňuje.

| Co | Kam patří úsek |
| --- | --- |
| Hláška hráče | `src/lines.ts`: do pole podle příležitosti (`CALLS`, `ANY`, `SHORT`, `BEER_TALK`, `UNLUCKY`, `HOT`…) a pole musí být v `LINES`. Kdy zazní po hodu, určuje `remark`, smůlu a série hlídá `Mood`, jinak volání `say` v `src/main.ts`. |
| Papoušek | `TAKES.parrot` v `src/sound.ts` a text, délka a časy slov v `SAYINGS` v `src/parrot.ts`. Pořadí má význam: první je na klepnutí, další tři sám od sebe, zbytek odpovědi (`REPLIES`) ve stejném pořadí jako `GREETINGS`. |
| Smích | `TAKES.laugh` v `src/sound.ts` |
| Nový druh zvuku | nový soubor `sound_*.mp3`, typ `Clip`, `TAKES` a `VOLUME` v `src/sound.ts`. Co má znít celé i s tichým začátkem, patří i do `VOICES`. Hlasitost nastav podle měření vůči ostatním a řekni uživateli, ať ji posoudí. |

- Totéž dvakrát po sobě nemá zaznít.
- Zvuky musí jít přes `Sound`, jinak je nevypne přepínač v Nastavení.
- Do tabulky v `docs/hlasy.md` doplň použité volby a číslo návrhu, u skutečné nahrávky zdroj. Do `public/assets/LICENSES.md` autora a licenci. Hlasy z OmniVoice jsou jen pro nekomerční použití.

## 5. Ověřit

- `npm test` hlídá mimo jiné, že se úseky nepřekrývají. Pro novou příležitost přidej test do `tests/lines.test.ts`.
- `check` na hotovou nahrávku a zkouška v prohlížeči, že hláška zazní ve správnou chvíli, ukáže bublinu a při vypnutých zvucích mlčí.
- Commit a push jen na výslovnou žádost.
