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
| Knižnica | Vyhľadávanie, filter (všetko/video/zvuk), zoradenie (najnovšie/najstaršie/názov/veľkosť), premenovanie, zdieľanie a odstránenie; prehrávač s veľkými tlačidlami, posun ±10 s, zapamätanie a obnovenie pozície |
| Ukladanie | Úložisko aplikácie (`Android/data/sk.vasek.stahovac/files/Download`, bez povolení) alebo verejný priečinok `Stiahnuté/Vaškov sťahovač` cez MediaStore (Android 10+) |
| Nastavenia | Predvolená kvalita, iba Wi-Fi, hovorený priebeh, veľkosť textu, miesto ukladania |

### Hlavná obrazovka a poradie pre TalkBack

Dotykové ciele sú minimálne **48 dp**, najväčšie je primárne tlačidlo **VLOŽIŤ ODKAZ** (136 dp). Poradie čítania je v Compose vynútené atribútom `semantics { traversalIndex = -1f }` na hlavnom tlačidle a tým, že hlavička sa číta ako jeden uzol:

1. **VLOŽIŤ ODKAZ** (136 dp)
2. **STIAHNUŤ** (80 dp) + živý stav počtu aktívnych sťahovaní (`liveRegion`)
3. **Moje stiahnuté** (72 dp)
4. **Nastavenia** (72 dp)

Dekoratívny gradient a ikony bez textu nemajú žiadnu semantiku, takže čítačka obrazovky ich preskočí. Gradient je len na pozadí; všetok text a ovládače sú na plných kontrastných kartách. Stav (napr. „2 aktívne sťahovania“) je vždy aj textom, nikdy nie iba farbou.

---

## Návod na použitie

1. Spustite **Vaškov sťahovač**. Prvýkrát povolte notifikácie (potrebné pre priebeh na pozadí a ovládanie).
2. Stlačte **VLOŽIŤ ODKAZ** alebo otvorte odkaz z inej aplikácie cez *Zdieľať* → *Vaškov sťahovač*.
3. Vložte odkaz zo schránky alebo ho zadajte a stlačte **Skontrolovať odkaz**.
4. Aplikácia zobrazí názov, typ, veľkosť (ak je známa) a ponúkne dostupné kvality. Zakázané domény, šifrované HLS a neplatné odkazy sa ihneď odmietnu slovenskou hláškou.
5. Stlačte **Spustiť sťahovanie**. Priebeh uvidíte v obrazovke **STIAHNUŤ** a v notifikácii; tam možno sťahovanie pozastaviť, obnoviť, zrušiť alebo opakovať po chybe.
6. Po dokončení otvorte **Moje stiahnuté** → vyberte súbor → prehrávač si automaticky pamätá pozíciu a pri ďalšom otvorení v nej pokračuje. Tlačidlom **Zdieľať** súbor odovzdáte inej aplikácii, **Odstrániť** ho po potvrdení natrvalo vymaže. V zozname kariet rovnaké príkazy nájdete pod tlačidlom **Akcie pre …** (Premenovať / Zdieľať / Odstrániť).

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
│   │   ├── ProgressMetrics.kt       # rýchlosť (SpeedMeter) a odhad času
│   │   └── Formatters.kt            # veľkosti, čas, názvy súborov
│   ├── data/
│   │   ├── Preferences.kt           # SharedPreferences + textScaleFlow
│   │   ├── DownloadStore.kt         # atomická JSON perzistencia, items: StateFlow
│   │   ├── NetworkClient.kt         # HttpURLConnection + overenie presmerovaní
│   │   ├── LinkInspector.kt         # HEAD/GET, metadata, výber kvalít
│   │   ├── MediaStorage.kt          # úložisko aplikácie / MediaStore / FileProvider
│   │   └── DownloadEngine.kt        # sekvenčné sťahovanie, pauza, resume, HLS
│   ├── service/
│   │   ├── DownloadService.kt       # foreground služba
│   │   ├── NotificationHelper.kt    # notifikačný kanál a akcie
│   │   ├── DownloadController.kt    # čisté API pre rozhranie (enqueue/perform)
│   │   └── BootReceiver.kt          # obnova po reštarte
│   └── ui/                          # Jetpack Compose, jedna aktivita
│       ├── MainActivity.kt          # edge-to-edge, zväčšenie textu, oznámenia
│       ├── AppNav.kt                # Navigation Compose, trasy a prechody
│       ├── VaskovViewModel.kt       # spoločný základ ViewModelov + factory
│       ├── theme/                   # paleta, typografia, gradient pozadia
│       ├── common/Components.kt     # AppScreen, tlačidlá, karty, ErrorBox…
│       ├── home/  link/  downloads/ # obrazovky + ViewModel
│       └── library/  player/  settings/
├── app/src/test/java/sk/vasek/stahovac/
│   ├── UrlPolicyTest.kt            # 9 testov
│   ├── HlsParserTest.kt            # 7 testov
│   ├── DownloadStateMachineTest.kt # 7 testov
│   ├── ProgressMetricsTest.kt      # 14 testov (rýchlosť, odhad času)
│   ├── FormattersTest.kt           # 15 testov (slovenské formáty)
│   └── QualitySelectorTest.kt      # 7 testov (výber kvality)
└── app/src/androidTest/java/sk/vasek/stahovac/
    └── HomeScreenTest.kt           # 3 Compose UI testy prístupnosti
```

Použité sú iba stabilné oficiálne knižnicy: AndroidX Core / Activity / Lifecycle, **Jetpack Compose + Material 3** (Compose BOM 2024.10.01), Navigation Compose, AndroidX Media3 (ExoPlayer + HLS + UI), Kotlin Coroutines a JUnit 4 pre testy. AppCompat, Material Components (XML), ConstraintLayout, RecyclerView, viewBinding a XML layouty boli odstránené – rozhranie je výhradne v Compose.

Rozhranie je jedno-aktívkové (`MainActivity`), takže sa zachováva stav pri otáčaní zariadenia, spätná navigácia funguje štandardne a zdieľané odkazy (`ACTION_SEND`) aj notifikácie prichádzajú do rovnakej obrazovky.

---

## Zostavenie a testy

V priečinku `vaskov-stahovac` (Gradle 8.9 wrapper, JDK 17):

```bash
JAVA_HOME=/usr/lib/jvm/temurin-17-jdk-amd64 ./gradlew --no-daemon \
  :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest :app:lintDebug
```

Výstup: `app/build/outputs/apk/debug/app-debug.apk` (ladiaca verzia podpísaná štandardným debug kľúčom SDK; repozitár neobsahuje žiadny produkčný podpisový kľúč). Balík `sk.vasek.stahovac`, `versionCode = 1`, `versionName = "1.0"` zostali nezmenené.

### Skutočné výsledky posledného behu

| Príkaz | Výsledok |
| --- | --- |
| `:app:testDebugUnitTest` | **BUILD SUCCESSFUL** – 59 testov, 0 chýb, 0 preskočených (UrlPolicy 9, HlsParser 7, DownloadStateMachine 7, ProgressMetrics 14, Formatters 15, QualitySelector 7) |
| `:app:assembleDebug` | **BUILD SUCCESSFUL** – `app-debug.apk` (13 673 349 B ≈ 13,7 MB) |
| `:app:assembleDebugAndroidTest` | **BUILD SUCCESSFUL** – testovací APK zostavený |
| `:app:lintDebug` | **BUILD SUCCESSFUL** – 0 chýb, 13 varovaní |

O varovaniach lintu úprimne: 12 je „k dispozícii novšia verzia knižnice“ (`GradleDependency` – verzie sú zámerne udržiavané na Compose BOM 2024.10.01 / Media3 1.5.1) a 1 je `OldTargetApi` (`targetSdk = 35`, lint považuje za najnovší 36 – `targetSdk` sa zámerne nemenil, aby sa zachovala pôvodná konfigurácia aplikácie).

**UI testy sa v tomto prostredí iba skompilujú, nespúšťajú sa.** Repozitárny runner nemá emulátor ani pripojené zariadenie, takže `connectedDebugAndroidTest` nebolo spustené; `HomeScreenTest` (3 testy: najväčší ovládací prvok, prítomnosť všetkých hlavných tlačidiel, navigácia na obrazovku odkazu) je pripravený na spustenie na zariadení.

```bash
# na pripojenom zariadeni alebo emulátore:
JAVA_HOME=/usr/lib/jvm/temurin-17-jdk-amd64 ./gradlew :app:connectedDebugAndroidTest
```

---

## Prístupnosť (TalkBack)

- **Slovenčina všade:** všetky `contentDescription`, `stateDescription`, názvy tlačidiel a chybové hlášky sú po slovensky (`res/values/strings.xml`).
- **Veľké cieľe:** primárne tlačidlá 136/80/72 dp, ostatné ovládače minimálne 48 dp (`defaultMinSize`).
- **Stav nie je len farba:** každý stav má textový popis („Pozastavené · 45 %“) a ikonu; farba je doplnková.
- **Živé oznámenia:** `liveRegion` na chybách, načítavaní a stave sťahovaní; okamžité potvrdenia akcií (pozastaviť/obnoviť/zrušiť) cez `announceForAccessibility`.
- **Hovorený priebeh:** engine posielá oznámenia najmenej raz za 12 s alebo 20 % pokroku; v nastaveniach sa dá vypnúť (`Hovorený priebeh`).
- **Veľkosť písma:** v nastaveniach aplikácie (Malý/Štandardný/Veľký/Obrovský) cez `CompositionLocalProvider(LocalDensity …)`, vždy vynásobené systémovým škálovaním – zmena je okamžitá, bez reštartu.
- **Poradie čítania** domovskej obrazovky je vynútené `traversalIndex`; dekoratívne ikony a gradient nemajú semantiku.

---

## Známe obmedzenia

- Podporované sú **priame súbory** a **nešifrované HLS**; DASH, `#EXT-X-BYTERANGE`, šifrované/DRM streamy a webové stránky s extrakciou odkazov nie sú podporované zámerne.
- Pri HLS sa priebeh v percentách počíta z počtu stiahnutých častí, kým sa po dokončení nevyplní presná veľkosť výsledného súboru (server často neudáva veľkosť jednotlivých segmentov vopred).
- Ak server neponúka `Accept-Ranges: bytes`, pokračovanie po pozastavení začne daný priamy súbor od začiatku; už stiahnuté HLS časti sa však vždy zachovajú.
- Prehrávač vychádza z AndroidX Media3; niektoré exotické kodeky závisia od dostupnosti dekodéra na konkrétnom zariadení (na Galaxy A54 sú štandardné H.264/AAC/MP3 podporované). Súbor vždy možno otvoriť aj v inej aplikácii cez *Zdieľať alebo otvoriť*.
- Na Androide 8–9 je miesto ukladania iba úložisko aplikácie; voľba MediaStore je dostupná od Androidu 10 (API 29).
- **Nie je tmavá téma.** Rozhranie používa jednu svetlú schému (`VaskovTheme`); tmavý režim by si vyžadoval vlastnú paletu a overenie kontrastu, čím sa táto verzia zaoberá. Systémový tmavý režim sa preto prejaví iba ako svetlá aplikácia.
- Cesta `mipmap-anydpi` obsahuje iba adaptive icon (minSdk 26 = API adaptive icon); PNG náhrady nie sú potrebné.
- UI testy vyžadujú zariadenie alebo emulátor – v tomto prostredí sa iba skompilujú (pozri vyššie).
