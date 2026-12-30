# Moje heslá 2026

Natívna Android aplikácia (Kotlin + Jetpack Compose) pre lokálny šifrovaný trezor hesiel.
Balík: `sk.vasek.hesla`. Dizajn v štýle Stitch: tmavomodré pozadie (`#081A3A`), biela a žltá (`#FFD23F`) ako akcenty, veľké prehľadné prvky a dotykové ciele aspoň 48 dp.

## Obrazovky
1. **Úvod / prihlásenie** – nastavenie alebo zadanie PIN kódu trezora, voliteľné biometrické odomknutie, reálne prihlásenie cez Google (Credential Manager).
2. **Zoznam hesiel** – vyhľadávanie, zámok trezora, nastavenia, pridanie záznamu.
3. **Detail hesla** – zobrazenie/skrytie a kopírovanie hesla, úprava, odstránenie s potvrdením.
4. **Pridať / upraviť heslo** – validácia polí, generátor silného hesla (`SecureRandom`).
5. **Nastavenia a bezpečnosť** – informácie o šifrovaní, stav Google prihlásenia, biometria, zmena PIN kódu.

## Šifrovanie a ochrana údajov
- Všetky záznamy sú uložené **lokálne a šifrovane** v súkromnom súbore aplikácie (`filesDir/vault.enc`). Na disku nie je plaintext, ani názvy služieb.
- **AES-256-GCM** s autentifikovaným AAD; kľúč trezora (VDK) je náhodný 256-bitový kľúč, ktorý sa nikdy neukladá v plaintexte.
- VDK je zabalený dvoma nezávislými kľúčmi:
  - neexportovateľný **Android Keystore** kľúč zariadenia (TEE/StrongBox, ak je dostupný),
  - kľúč odvodený z PIN kódu cez **PBKDF2WithHmacSHA256** (120 000 iterácií, 16-bajtová soľ).
- Odomknutie preto vyžaduje **PIN aj kľúč z Keystore** (porovnanie v konštantnom čase). Biometria (`BiometricPrompt` s `CryptoObject`) je voliteľná skratka.
- `allowBackup=false`, zálohovanie a prenos dát sú vypnuté (`backup_rules.xml`, `data_extraction_rules.xml`).
- **Žiadny server, žiadne odosielanie hesiel, žiadne logovanie hesiel ani PIN kódu.**

## Prihlásenie cez Google (Credential Manager)
Použitá je reálna implementácia `androidx.credentials` + `GetGoogleIdOption` (Sign in with Google). Neexistuje žiadny fake ani mock úspech – `GoogleAuthResult.Success` nastáva iba po získaní platného `GoogleIdTokenCredential` od Android Credential Manageru.

### Čo treba doplniť pre funkčné Google prihlásenie
1. V Google Cloud Console vytvorte **OAuth 2.0 Client ID** typu **Web application** pre projekt prepojený s vašou aplikáciou (Android klientske ID s SHA-1 podpisom musí byť v tom istom projekte).
2. Do `local.properties` v priečinku `moje-hesla` pridajte riadok (pozri `local.properties.example`):
   ```properties
   googleWebClientId=1234567890-abcdefg.apps.googleusercontent.com
   ```
   Alternatívne možno hodnotu odovzdať cez `-PgoogleWebClientId=...`.
3. Zostavte aplikáciu znova (`GOOGLE_WEB_CLIENT_ID` sa vkladá do `BuildConfig` počas buildu).

**Ak `googleWebClientId` chýba**, tlačidlo Google prihlásenia jasne oznámi, čo treba doplniť, a nevráti falošný úspech. **Lokálny šifrovaný trezor funguje plne aj bez Google účtu** – Google prihlásenie nikdy neodemyká šifrovaný trezor, ten ostáva viazaný na PIN + Android Keystore tohto zariadenia.

## Prístupnosť (TalkBack)
- Všetky texty a slovenské prístupné popisy sú v `res/values/strings.xml`.
- `contentDescription` pri každej interaktívnej ikone a tlačidle, `heading()` pre nadpisy, `stateDescription` pre prepínače, zlučovanie sémantiky pri položkách zoznamu (čitateľné „Názov, používateľ, Detail hesla“).
- Poradie fokusu zodpovedá vizuálnemu poradiu (zhora nadol); dekoratívne ikony sú z fokusu vylúčené.
- Minimálna veľkosť dotykových cieľov 48 dp, vysoký kontrast (biela/žltá na tmavomodrom).
- Výsledky akcií (odomknutie, zamknutie, uloženie, odstránenie, zobrazenie/skrytie hesla, kopírovanie, vygenerovanie hesla, zmena PIN) sa oznamujú cez `announceForAccessibility`.

## Kontroly
Odporúčané JDK 17 (lint v AGP 8.7.3 nepodporuje JDK 25):
```bash
cd moje-hesla
JAVA_HOME=/usr/lib/jvm/temurin-17-jdk-amd64 gradle clean assembleDebug lintDebug testDebugUnitTest assembleDebugAndroidTest
```
- `testDebugUnitTest` spustí 24 jednotkových testov (šifrovanie, úložisko, validácia, generátor) a 4 Compose UI testy cez Robolectric (`ScreensRobolectricTest`) bez potreby emulátora.
- `assembleDebugAndroidTest` overí kompiláciu inštrumentačných UI testov (`src/androidTest`); na spustenie na zariadení/emulátore:
```bash
gradle connectedDebugAndroidTest
```
Lint má 0 chýb; zostávajú iba informačné upozornenia `GradleDependency` o novších verziách knižníc, ktoré si vyžadujú novší AGP.
