# Moje prompty a moje správy 2026

Samostatná offline Android aplikácia pre slovenských používateľov.
Balík: `sk.vasek.prompty2026`, minSdk 23, targetSdk 35, Material 3 + Compose.

## Funkcie

- **Dominantné tlačidlo DIKTOVAŤ** (112 dp, gradient, hneď pod nadpisom) – offline diktovanie cez TinyASR so slovenským jazykom (`sk`). Počas nahrávania sa mení na **ZASTAVIŤ A SPRACOVAŤ**; maximálna dĺžka záznamu je 120 s.
- **Predvídateľné čistenie promptu** s voliteľnými prepínačmi:
  - medzery (vrátane nezlomných medzier, tabulátorov a koncov riadkov),
  - interpunkcia (medzery pred/za značkami, opakované značky; chráni `...` a desatinnú čiaru/bodku),
  - veľké písmená na začiatku viet a slovenské „Ja“,
  - odseky (zachová explicitné prázdne riadky, dlhé bloky delí na hraniciach viet, nezlučuje odrážky),
  - opatrné odstránenie výplňových slov **len** zo známeho uzavretého zoznamu `ehm, hm, mmm, uh, um, akože, proste, vlastne, teda, čiže`, **len** ak stoja samostatne a vo vete zostáva aspoň jedno iné slovo (napr. „prostredie“ zostáva nedotknuté).
- **Kopírovanie do schránky**, **lokálne ukladanie** „mojich promptov“ a „mojich správ“ do súboru aplikácie (bez cloudu), **vyhľadávanie** bez ohľadu na diakritiku, **otvorenie v editore**, **odstránenie** a **zdieľanie** cez systémový hárok.
- **Žiadne INTERNET oprávnenie** – zvuk ani text nikdy neopúšťajú zariadenie. Jediné runtime oprávnenie je `RECORD_AUDIO`.

## Prístupnosť (TalkBack)

- Všetky interaktívne prvky majú slovenské popisy s diakritikou (`contentDescription` cez `strings.xml`); dekoratívne ikony sú skryté pred TalkBackom (`contentDescription = null`).
- Poradie čítania zodpovedá poradiu vykreslenia: nadpis → **DIKTOVAŤ** → stav (LiveRegion) → editor → možnosti čistenia → akcie → záložky → zoznam.
- Dotykové plochy: DIKTOVAŤ 112 dp, ostatné tlačidlá ≥ 48–60 dp, čipy ≥ 52 dp.
- Vysoký kontrast (biela/bledomodrá na tmavom indigovom gradientskom pozadí), všetky veľkosti písma v `sp` (rešpektuje dynamické zväčšenie písma v systéme).
- Stavové hlášky a potvrdenia používajú `LiveRegionMode.Polite` / `Snackbar`.

## Offline ASR: TinyASR a slovenský model – čestná správa o overení

| Položka | Stav overenia |
| --- | --- |
| Knižnica | [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), pinnutý commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`; `Cargo.toml` aj `LICENSE` uvádzajú **Apache License 2.0**, bez externých Rust závislostí. Kópia licencie: `LICENSES/TinyASR-APACHE-2.0.txt`. |
| Slovenský model | `models/pl-cs-sk.tzf.gz` (~30,4 MiB gz, 39,7 MB dekomprimovaný) – podľa README upstreamu je **súčasťou Apache-2.0 licencie** knižnice vrátane `models/`. **Overené načítaním**: `tinyasr_load_file()` + `tinyasr_lang()` (API v10) vrátilo jazyky `pl, cs, sk`; následne `tinyasr_file_new(m, "sk", ...)` a spracovanie tichej 2 s ukážky prebehlo bez chyby (0 dielov textu). |
| VAD | `models/silero_vad.onnx.gz` – v README upstreamu uvedené ako **MIT** ([Silero VAD](https://github.com/snakers4/silero-vad)); overené spoločným načítaním s modelom. |
| Trénovacie dáta | Podľa README upstreamu primárne **YODAS v3 (CC BY 3.0)**. Jednotlivé zdroje v tomto datasete sme samostatne neauditovali. |
| Natívny mostík | Vlastný `app/src/main/cpp/tinyasr_jni.cpp` (Apache-2.0) volá iba verejné C API `tinyasr.h`; skompilovaný pre `arm64-v8a` a `x86_64` s Android NDK 27 a rustc 1.100. |
| **Čo sa NEpodarilo overiť** | **Reálne diktovanie z mikrofónu na fyzickom Androide**, kvalita/úspecnosť rozpoznávania slovenskej reči v reálnom prostredí a skutočný beh TalkBack na zariadení – v tomto build prostredí nie je dostupné Android zariadenie ani emulátor so zvukovým vstupom. Tieto body je potrebné overiť na zariadení. |
| Bezpečný fallback | Ak natívna knižnica alebo model zlyhá pri načítaní, `AsrEngineFactory` vráti `UnavailableAsrEngine` s konkrétnym dôvodom v slovenčine; aplikácia necháva plne funkčné ručné zadávanie, čistenie, kopírovanie, ukladanie a zdieľanie. Žiadny neoverený ani vymyslený model sa nezabáľa. |

Zopakovanie prípravy natívnych binárok a modelov (pinnutý commit, Apache-2.0):
```bash
scripts/prepare-tinyasr.sh
```
Súbor `app/src/main/assets/tinyasr/pl-cs-sk.tzf` má SHA-256
`85fe86f3c4dd21c290d8e564def1b3c0b45c92590a39f17baf3205d16189ca84`,
`silero_vad.onnx` má SHA-256
`f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31`.

## Zostavenie a testy

Vyžaduje JDK 17 (wrapper gradle 8.9):
```bash
cd moje-prompty
JAVA_HOME=/usr/lib/jvm/temurin-17-jdk-amd64 ./gradlew lintDebug test assembleDebug
```
Výstup: `app/build/outputs/apk/debug/app-debug.apk` (podpísaný štandardným debug podpisom).
Release APK nebolo možné zostaviť bez podpisového kľúča; existujúce podpisovanie a balík `sk.livepulse.studio` v repozitári neboli upravené.

Unit testy (`app/src/test/java/sk/vasek/prompty2026/`): 18 testov pre čistenie promptu, JSON kodek, repositórium (pridanie/úprava/vymazanie, vyhľadávanie bez diakritiky) a pretrvávanie do súboru.
