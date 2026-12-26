# LivePulse Studio – Android

LivePulse Studio je natívna aplikácia pre Android 8.0+ (minSdk 26), napísaná v
Kotlin-e. Rozhranie aj návody sú v slovenčine a aplikácia nevyžaduje účet ani
prístup na internet.

## Spustenie

1. Otvor projekt v Android Studio (JDK 17 a Android SDK Platform 35).
2. Počkaj na synchronizáciu Gradle a spusti konfiguráciu `app`.
3. Alebo v termináli zostav a otestuj aplikáciu:

   ```sh
   ./gradlew testDebugUnitTest assembleDebug
   ```

Debug APK vznikne v `app/build/outputs/apk/debug/app-debug.apk`. V GitHub Actions
sa pri každom pushi a pull requeste nahrá ako artefakt
`livepulse-studio-debug-apk`.

## Funkcie

- Prehľad udalostí, komunitných bodov a aktívneho cieľa.
- Chronologický denník udalostí s filtrami, detailom, vymazaním a ručným čítaním.
- Ukladateľné pravidlá udalostí s podmienkou kľúčového slova alebo hodnoty.
- Fronta slovenského systémového TTS, filtre komentárov/sledovaní/zdieľaní,
  ovládanie hlasu a prah veľkého darčeka.
- Syntetizované tóny, bodový rebríček a ciele s priebehom.
- Interný simulátor s testami emoji, zátvoriek, opakovaného spamu a darčekov
  rôznej hodnoty.
- Nastavenia a lokálna perzistencia cez `SharedPreferences`.

## Obmedzenia

Simulátor vytvára iba lokálne testovacie dáta. Aplikácia sa nepripája k TikToku,
nečíta živý chat a neobsahuje neoficiálne scrapovanie, prihlasovacie údaje,
tokeny ani API kľúče. Model udalosti oddeľuje spracovanie udalostí od budúceho
zdroja; akékoľvek živé pripojenie musí používať oficiálne rozhranie. Hlas závisí
od dostupnosti slovenského hlasu v nastaveniach Androidu.
