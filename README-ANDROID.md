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
`livepulse-studio-debug-apk`. Workflow overuje package `sk.livepulse.studio`,
verziu `1.1.0` a versionCode `2` a pridáva SHA-256 do summary.

## Funkcie

- Prehľad udalostí, komunitných bodov a aktívneho cieľa.
- Chronologický denník udalostí s filtrami, detailom, vymazaním a ručným čítaním.
- Ukladateľné pravidlá udalostí s podmienkou kľúčového slova alebo hodnoty.
- Fronta slovenského systémového TTS, filtre komentárov/sledovaní/zdieľaní,
  ovládanie hlasu a prah veľkého darčeka.
- Syntetizované tóny, bodový rebríček a ciele s priebehom.
- Konfigurovateľný WebSocket LIVE konektor pre autorizované serverové pripojenie.
- Schválený zoznam darčekov s povolením/zakázaním, stabilným priradeným
  generovaným zvukom, náhľadom, hlasitosťou, cooldownom a voliteľným fallbackom.
- Interný, jasne označený simulátor s testami emoji, zátvoriek, opakovaného spamu a darčekov
  rôznej hodnoty.
- Nastavenia a lokálna perzistencia cez `SharedPreferences`.

## Obmedzenia

V reálnom režime aplikácia neprodukuje falošné mená ani komentáre. TikTok LIVE
pripojenie vyžaduje vlastný autorizovaný konektor. Endpoint a API kľúč sa
nastavujú v aplikácii; kľúč sa šifruje cez Android Keystore. GitHub Actions nemá
TikTok LIVE účet a nemožno v CI overiť skutočný chat.

Konektor musí dodržať TikTok podmienky, nepoužívať obídenie CAPTCHA, CAPTCHu ani
prístupových ochrán. Debug APK v CI nepoužíva produkčný podpis a nemusí podporovať
in-place aktualizáciu nad inou debug alebo release inštaláciou. Pre aktualizáciu
sa použije jedinečný release keystore uložený ako GitHub Secret.
