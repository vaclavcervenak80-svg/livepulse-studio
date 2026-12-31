# Licencie a pôvod súčastí — Vaškov vlk

Tento dokument popisuje pôvod kódu a assetov v priečinku `vaskov-vlk/`.

## Kód

- **Pôvodný základ hry (fork/základ):** https://github.com/mreflow/wolf-simulator (repozitória obsahovala balík `frostpine-wolf` s licenciou `ISC` v `package.json`; v repozitári nebol priložený samostatný text licencie).  
  - Použité ako technický základ: Three.js/Vite štruktúra hry, simulácia, render, zvukový/blind režim.
  - Úpravy pre tento projekt: preklad a slovenské UI, TalkBack/aria popisy, dotykové ovládanie, Android/Capacitor balík `sk.vasek.vlk`, názov „Vaškov vlk“, predvolená stredná kvalita + auto-zníženie pri nízkom FPS, nové vlastné obrázky a dokumentácia.

## Knižnice (závislosti)

- `three` (MIT) — 3D render.
- `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` (MIT) — Android WebView wrapper.
- `@fontsource/anton`, `@fontsource/barlow`, `@fontsource/barlow-condensed` (SIL Open Font License 1.1 / podľa balíkov) — lokálne fonty.
- `vite` (MIT) — build nástroj.

Skutočné licenčné texty závislostí sú v ich balíkoch (`node_modules/` po inštalácii) a na npm/GitHub stránkach balíkov.

## Obrázky / grafika

Pôvodné veľké obrazové assety z `mreflow/wolf-simulator` (`wolf.png/.webp`, `spruce.png/.webp`, `surfaces.png/.webp`, `muzzle.png/.webp`, `ridge.png/.webp`) mali nejasný pôvod/licenciu (nebol nájdený LICENSE súbor ani explicitná licencia pre binárne assety v zdrojovom repozitári). Preto boli pre Vaškov vlk **nahradené novými vlastnými CC0 obrázkami** vytvorenými pre tento projekt (programovo vygenerované PNG v tomto repozitári):

- `public/wolf.png` — vlastný CC0 titulný obrázok (tmavý zasnežený les, silueta vlka).
- `public/surfaces.png` — vlastná CC0 textúrna atlasová mapa (kôra/sneh).
- `public/spruce.png` — vlastná CC0 atlas siluety stromu/konárov/krovia.
- `public/muzzle.png` — vlastná CC0 textúra papule.
- `public/ridge.png` — vlastná CC0 panoráma hôr.

WebP verzie môžu byť vytvorené buildom/konverziou z týchto PNG; zdrojom je PNG.

Ikony aplikácie v `android/app/src/main/res/mipmap-*` sú vlastné jednoduché CC0 ikony vytvorené pre tento projekt (bez použitia ochranných známok).

## Zvuk

- Súbory v `public/audio/sfx/*.mp3` a `public/audio/story/*.mp3` pochádzajú zo zdrojového repozitára `mreflow/wolf-simulator` (pôvod/licencia nebola v repozitári explicitne uvedená). **Stav: nejasná licencia.** Sú ponechané len ako funkčný základ hry; pred publikovaním mimo interné testovanie odporúčame nahradiť vlastnými/CC0 zvukmi alebo doplniť overenú licenciu od autora.
- Runtime zvuky (kroky, škrípance, syntetické efekty) sú generované kódom cez Web Audio API.

## Poznámka k publikovaniu

Pred verejným vydaním odporúčame:
1. získať od autora `mreflow/wolf-simulator` explicitné potvrdenie licencie pre kód aj audio assety, alebo audio nahradiť,
2. ponechať tento súbor aktualizovaný pri každom pridanom asseste.
