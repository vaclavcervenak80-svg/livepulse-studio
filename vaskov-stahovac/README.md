# Vaškov sťahovač

Originálna slovenská Android aplikácia na bezpečné sťahovanie **vlastných, licencovaných alebo používateľom výslovne oprávnených médií** z priamych odkazov a nešifrovaných HLS streamov.

- **Balík:** `sk.vasek.stahovac`
- **Verzia:** 1.0 (`versionCode = 1`)
- **Minimálny SDK:** Android 8.0 (API 26), **targetSdk / compileSdk:** 35
- **Cieľové zariadenie:** Samsung Galaxy A54, prvotriedna podpora TalkBacku
- **Vzhľad:** Material Design 3, jemný svetlý gradient, zaoblené karty, veľké písmo a vysoký kontrast

Aplikácia je samostatný projekt v priečinku `vaskov-stahovac`. Nemení existujúce projekty v repozitári, neobsahuje analytiku, reklamy ani tajné kľúče.

---

## Právne upozornenie (povinné čítanie)

Vaškov sťahovač **nesmie** slúžiť na sťahovanie cudzích autorských diel bez oprávnenia.

- Aplikácia povoľuje iba **priame odkazy** (`http` / `https`) a **nešifrované HLS** streamy (`.m3u8`), ku ktorým máte vlastné alebo výslovne udelené právo.
- **Odmietne** odkazy na domény **YouTube, TikTok, Facebook a Instagram** (vrátane subdomén) s jasnou slovenskou hláškou. Aplikáciu nevyužíva na scrapovanie ani obchádzanie týchto služieb.
- **Neobchádza DRM, šifrovanie HLS, paywally, prihlasovanie, regionálne obmedzenia ani iné technické ochrany.** Ak HLS zoznam obsahuje `#EXT-X-KEY` s inou metódou než `NONE`, `#EXT-X-SESSION-KEY` alebo DRM metadata, sťahovanie sa odmietne.
- Odkazy s vloženými prihlasovacími údajmi (`user:pass@host`), miestne/systémové adresy a presmerovania na zakázané domény sú odmietnuté.
- Používateľ zodpovedá za to, že má k stiahanému obsahu právny nárok. Pri pochybnostiach súbor nesťahujte.

---

## Čo aplikácia umožňuje

| Funkcia | Popis |
| --- | --- |
| Vloženie odkazu | Schránka, zdieľaný odkaz (`ACTION_SEND`, text/plain), overenie URL a zobrazenie názvu, typu a veľkosti (ak ju server uvádza) |
| Výber kvality | HLS varianty zoradené podľa bitrate/rozlíšenia; pri priamom súbore pôvodná kvalita; predvolená kvalita v nastaveniach |
| Sťahovanie na pozadí | Foreground služba s trvalou notifikáciou, percentami a ovládaním (Pozastaviť / Pokračovať / Zrušiť / Opakovať) |
| Obnova stavu | Čiastočné súbory a metadata sa ukladajú; po reštarte sa rozpracované sťahovanie **nikdy nespustí samo**, ale ponúkne Pokračovať |
|TalkBack | Slovenské popisy všetkých ovládačov, logické poradie čítania, hovorené oznámenia s obmedzením frekvencie (min. 12 s / 20 %), nastaviteľná veľkosť textu |
| Knižnica | Zoznam dokončených videí a zvukov s filtrami, prehrávač s veľkými tlačidlami, posun ±10 s, zapamätanie a obnovenie pozície, odstránenie, zdieľanie/otvorenie |
| Ukladanie | Úložisko aplikácie (`Android/data/sk.vasek.stahovac/files/Download`, bez povolení) alebo verejný priečinok `Stiahnuté/Vaškov sťahovač` cez MediaStore (Android 10+) |
| Nastavenia | Predvolená kvalita, iba Wi-Fi, hovorený priebeh, veľkosť textu, miesto ukladania |

### Hlavná obrazovka a poradie pre TalkBack

Dotykové ciele sú minimálne **64 dp**, najväčšie je primárne tlačidlo **VLOŽIŤ ODKAZ** (136 dp). Poradie čítania je vynútené atribútmi `accessibilityTraversalBefore` aj `nextFocus*`:

1. **VLOŽIŤ ODKAZ** (136 dp)
2. **STIAHNUŤ** (80 dp)
3. **Moje stiahnuté** (72 dp)
4. **Nastavenia** (72 dp)

Dekoratívny gradient a hlavička sú pred čítačkou obrazovky skryté (`noHideDescendants`), aby prvé zameralie patrilo najväčšiemu tlačidlu. Gradient je len na pozadí; všetok text a ovládače sú na plných kontrastných kartách.

---

## Návod na použitie

1. Spustite **Vaškov sťahovač**. Prvýkrát povolte notifikácie (potrebné pre priebeh na pozadí a ovládanie).
2. Stlačte **VLOŽIŤ ODKAZ** alebo otvorte odkaz z inej aplikácie cez *Zdieľať* → *Vaškov sťahovač*.
3. Vložte odkaz zo schránky alebo ho zadajte a stlačte **Skontrolovať odkaz**.
4. Aplikácia zobrazí názov, typ, veľkosť (ak je známa) a ponúkne dostupné kvality. Zakázané domény, šifrované HLS a neplatné odkazy sa ihneď odmietnu slovenskou hláškou.
5. Stlačte **Spustiť sťahovanie**. Priebeh uvidíte v obrazovke **STIAHNUŤ** a v notifikácii; tam možno sťahovanie pozastaviť, obnoviť, zrušiť alebo opakovať po chybe.
6. Po dokončení otvorte **Moje stiahnuté** → vyberte súbor → prehrávač si automaticky pamäta pozíciu a pri ďalšom otvorení v nej pokračuje. Tlačidlom **Zdieľať alebo otvoriť** súbor odovzdáte inej aplikácii, **Odstrániť** ho natrvalo vymaže.

### Podporované formáty HLS

- Master playlisty `#EXT-X-STREAM-INF` (výber variantu) aj priame media playlisty `#EXTINF`.
- Nešifrované MPEG-TS segmenty (`.ts`) a CMAF/fMP4 s iniciálnym segmentom `#EXT-X-MAP` (výstup `.mp4`).
- Režim `#EXT-X-KEY:METHOD=NONE` je povolený; akýkoľvek iný `METHOD`, `#EXT-X-SESSION-KEY`, DRM značky alebo `#EXT-X-BYTERANGE` sú odmietnuté.

---

## Minimálne povolenia

| Povolenie | Účel |
| --- | --- |
| `INTERNET`, `ACCESS_NETWORK_STATE` | priame sťahovanie a kontrola Wi-Fi / pripojenia |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` | sťahovanie na pozadí s notifikáciou |
| `POST_NOTIFICATIONS` | zobrazenie priebehu a ovládanie (od Androidu 13 nutné povoliť) |
| `RECEIVE_BOOT_COMPLETED` | oznámenie o pozastavení sťahovania po reštarte |

Aplikácia **nepotrebuje** oprávnenie na čítanie ani zápis úložiska (`READ/WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`), ani prístup k polohe, kontaktom či fotkám.

---

## Architektúra

```text
vaskov-stahovac/
├── app/src/main/java/sk/vasek/stahovac/
│   ├── VaskovApp.kt                 # singletony preferences, store, engine
│   ├── domain/                      # čistý Kotlin, bez Android závislostí
│   │   ├── DownloadModels.kt        # modely, QualitySelector
│   │   ├── UrlPolicy.kt             # validácia URL, zoznam zakázaných domén
│   │   ├── HlsParser.kt             # HLS varianty, segmenty, detekcia DRM
│   │   ├── DownloadStateMachine.kt  # prechody stavov, percentá, obnova
│   │   └── Formatters.kt            # veľkosti, čas, názvy súborov
│   ├── data/
│   │   ├── Preferences.kt           # SharedPreferences
│   │   ├── DownloadStore.kt         # atomická JSON perzistencia
│   │   ├── NetworkClient.kt         # HttpURLConnection + overenie presmerovaní
│   │   ├── LinkInspector.kt         # HEAD/GET, metadata, výber kvalít
│   │   ├── MediaStorage.kt          # úložisko aplikácie / MediaStore / FileProvider
│   │   └── DownloadEngine.kt        # sekvenčné sťahovanie, pauza, resume, HLS
│   ├── service/
│   │   ├── DownloadService.kt       # foreground služba
│   │   ├── NotificationHelper.kt    # notifikačný kanál a akcie
│   │   └── BootReceiver.kt          # obnova po reštarte
│   └── ui/                          # Activity, adaptéry, Material 3 rozloženia
└── app/src/test/java/sk/vasek/stahovac/
    ├── UrlPolicyTest.kt
    ├── HlsParserTest.kt
    └── DownloadStateMachineTest.kt
```

Použité sú iba stabilné oficiálne knižnice: AndroidX Core/AppCompat/RecyclerView/Activity/Lifecycle, Material Components 3, AndroidX Media3 (ExoPlayer + HLS + UI), Kotlin Coroutines a JUnit 4 pre testy.

---

## Zostavenie a testy

V priečinku `vaskov-stahovac` (Gradle 8.9 wrapper, JDK 17):

```bash
JAVA_HOME=/usr/lib/jvm/temurin-17-jdk-amd64 ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug
```

Výstup: `app/build/outputs/apk/debug/app-debug.apk` (ladiaca verzia podpísaná štandardným debug kľúčom SDK; repozitár neobsahuje žiadny produkčný podpisový kľúč).

---

## Známe obmedzenia

- Podporované sú **priame súbory** a **nešifrované HLS**; DASH, `#EXT-X-BYTERANGE`, šifrované/DRM streamy a webové stránky s extrakciou odkazov nie sú podporované zámerne.
- Pri HLS sa priebeh v percentách počíta z počtu stiahnutých častí, kým sa po dokončení nevyplní presná veľkosť výsledného súboru (server často neudáva veľkosť jednotlivých segmentov vopred).
- Ak server neponúka `Accept-Ranges: bytes`, pokračovanie po pozastavení začne daný priamy súbor od začiatku; už stiahnuté HLS časti sa však vždy zachovajú.
- Prehrávač vychádza z AndroidX Media3; niektoré exotické kodeky závisia od dostupnosti dekodéra na konkrétnom zariadení (na Galaxy A54 sú štandardné H.264/AAC/MP3 podporované). Súbor vždy možno otvoriť aj v inej aplikácii cez *Zdieľať alebo otvoriť*.
- Na Androide 8–9 je miesto ukladania iba úložisko aplikácie; voľba MediaStore je dostupná od Androidu 10 (API 29).
