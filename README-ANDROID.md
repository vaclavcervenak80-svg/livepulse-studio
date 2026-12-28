# LivePulse Studio – Android

LivePulse Studio je natívna aplikácia pre Android 8.0+ (minSdk 26), napísaná v
Kotlin-e. Rozhranie aj návody sú v slovenčine. Aplikácia nevyžaduje TikTok účet
ani prihlásenie; na čítanie LIVE potrebuje internetové pripojenie.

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
verziu `1.1.6` a versionCode `8` a pridáva SHA-256 do summary.

## Funkcie

- Prehľad udalostí, komunitných bodov a aktívneho cieľa s rýchlymi akciami.
- Chronologický denník LIVE udalostí s filtrami, detailom, vymazaním a ručným
  čítaním.
- Ukladateľné pravidlá udalostí s podmienkou kľúčového slova alebo hodnoty.
- Fronta slovenského systémového TTS, filtre komentárov/sledovaní/zdieľaní,
  ovládanie hlasu a prah veľkého darčeka.
- Syntetizované tóny, bodový rebríček a ciele s priebehom.
- Priame čítanie TikTok LIVE podľa používateľského mena bez konektora, API
  kľúča, loginu alebo tajomstiev v aplikácii.
- Schválené zvuky darčekov: Minca, Peniaze, Follow, Ruzicka, Rieka, Pistola,
  Labut, Vlak, Galaxia, Lev2, s povolením/zakázaním, náhľadom, hlasitosťou,
  cooldownom a voliteľným fallbackom.
- Čítanie na pozadí cez foreground službu s oznámením „LivePulse číta komentáre“
  a akciou **Zastaviť**; pokračuje po minimalizovaní, zatvorení z nedávnych
  aplikácií aj pri vypnutej obrazovke.
- Nastavenia a lokálna perzistencia cez `SharedPreferences` s bezpečným
  spracovaním poškodených dát.

## Obmedzenia

Aplikácia neprodukuje falošné mená ani komentáre a neobsahuje testovací ani
simulačný režim. Riadia sa iba skutočné TikTok LIVE udalosti. GitHub Actions
nemá TikTok LIVE účet ani reálny prenos, preto skutočné pripojenie treba overiť
na fyzickom Android zariadení s aktívnym LIVE streamom.

Aplikácia žiadnym spôsobom neobchádza CAPTCHA ani prístupové ochrany. Debug APK v
CI používa pri nakonfigurovaných tajomstvách pôvodný podpisový certifikát, aby
bola možná in-place aktualizácia; bez tajomstiev sa zostaví iba lokálny debug
build. Pre aktualizáciu sa používa jedinečný release keystore uložený ako GitHub
Secret a nikdy sa necommituje do repozitára.
