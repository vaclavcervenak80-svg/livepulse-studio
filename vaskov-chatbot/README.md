# Vaškov chatbot 2026

Samostatná prémiová Android aplikácia v Kotlin + Jetpack Compose (Material 3) s balíkom `sk.vasek.chatbot`.
Projekt je nezávislý od ostatných priečinkov repozitára a používa kompatibilné verzie s existujúcim projektom `music-player` (AGP 8.7.3, Kotlin 2.0.21, Java 17, compileSdk 35, targetSdk 35, minSdk 26).

## Spustenie

Z priečinka `vaskov-chatbot`:

```bash
gradle testDebugUnitTest assembleDebug
```

Voliteľne lint (v tomto prostredí s JDK 21; JDK 25 má známy problém s lint parserom AGP 8.7.3):

```bash
JAVA_HOME=/usr/lib/jvm/temurin-21-jdk-amd64 gradle lintDebug
```

Výsledný APK: `app/build/outputs/apk/debug/app-debug.apk`.
Aplikácia je podpísaná pevným (fixed) podpisovacím konfiguračným profilom `fixed` s lokálnym testovacím keystorom `app/keystore/vaskov-chatbot.jks` pre debug aj release zostavenie. Pre reálne nasadenie keystore nahraďte vlastným a nikdy ho nevkladajte do verejného repozitára.

Inštalácia na pripojené zariadenie alebo emulátor:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Architektúra

- `domain/` – doménové modely (`ChatMessage`, `ChatStatus`, `ChatUiState`), `StyleProfile` (všeobecný štýlový profil a transparentné označenie AI), `LocalReplyEngine` (lokálne odpovede bez siete) a `ModelNameValidator` (validácia ľubovoľného názvu/ID modelu).
- `data/` – `ChatRepository`, `ChatPreferencesRepository` (Jetpack DataStore pre históriu a názov modelu) a `ChatHistoryCodec` (JSON kódovanie/dekódovanie histórie).
- `ui/ChatViewModel.kt` – jednosmerný tok stavu, odosielanie správ, stav generovania, vymazanie histórie, vkladanie/uloženie modelu, oznámenia pre prístupnosť.
- `ui/chat/`, `ui/settings/`, `ui/theme/` – Compose obrazovky chatu a nastavení, prémiový tmavomodro-tyrkusový vizuálny štýl, slovenské reťazce v `res/values/strings.xml`.
- `app/src/test/` – JUnit testy štýlového profilu, validácie a vkladania modelu, histórie a stavu chatu.

História chatu aj názov modelu sa ukladajú iba lokálne v DataStore. Aplikácia nepožaduje API kľúč, neobsahuje žiadny API kľúč v zdrojovom kóde ani logoch a neodosiela správy do siete. Názov modelu je voľné textové pole (nie pevný zoznam) s tlačidlom „Vložiť zo schránky“, s vymazaním/úpravou a validáciou prázdneho vstupu.

## Prístupnosť (TalkBack)

- Všetky interaktívne prvky majú slovenské `contentDescription` a nadpisy (`semantics { heading() }`).
- Logické poradie fokusu: horná lišta → oznámenia → zoznam správ/kópie → pole na písanie → odoslanie.
- Jeden `liveRegion = LiveRegionMode.Polite` pre stav generovania a oznámenia (nová odpoveď, vymazanie histórie, uloženie/vloženie modelu, chyba prázdnej správy) bez zbytočného opakovania.
- Všetky dotykové ciele majú minimálne 48 dp (tlačidlo odoslania 56 dp).
- Typografia používa `sp` a priateľské rozloženie pre zväčšenie písma; farebný kontrast spĺňa požiadavky vysokej čitateľnosti.
- Žiadna informácia nie je vyjadrená iba farbou: odosielateľ je vždy textovo označený („Vy“ / „Vaškov chatbot“), chyby majú textový popis a ikony majú popisy.
- Plná ovládateľnosť bez zraku aj klávesnicou (Compose-semantika, štandardné TalkBack gestá).

## Obmedzenia

- Odpovede generuje **lokálny, offline generátor** na základe všeobecných pravidiel a štýlového profilu; nie je pripojený na externé LLM API. Zadaný názov/ID modelu sa uloží a zobrazí, ale nepoužíva sa na žiadne sieťové volanie.
- Aplikácia **nie je prepojená na skutočného Vaška**. Používa iba všeobecné zásady a transparentne uvádza: „Som AI chatbot, nie skutočný Vaško.“
- Zámerne nevymýšľa, neuchováva ani nezobrazuje súkromné správy, spomienky ani osobné fakty. Žiadosti o také údaje slušne odmietne.
- Bez prístupu na internet nie je možné použiť externý model; pripojenie vlastného API by si vyžadovalo samostatnú bezpečnú konfiguráciu (napr. Android Keystore), ktorá nie je súčasťou tohto balíka.
