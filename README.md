# LivePulse Studio

Natívna slovenská Android aplikácia pre TikTok LIVE: skutočné komentáre,
udalosti, pravidlá, body, ciele, slovenské TTS, schválené zvuky darčekov
a čítanie na pozadí.

## TikTok LIVE pripojenie

LivePulse Studio **neobsahuje**, nevytvára ani neukladá TikTok tajomstvá, API
kľúče ani prihlasovacie údaje. Aplikácia sa pripája priamo cez verejné TikTok
LIVE rozhranie iba podľa zadaného TikTok používateľského mena:

1. Na hornom paneli zadajte TikTok `@username` alebo odkaz na profil/LIVE.
2. Stlačte **Pripojiť na LIVE**.
3. Aplikácia overí, či je používateľ práve na LIVE, a začne čítať skutočné
   komentáre, sledovania, zdieľania, darčeky a ukončenie prenosu.
4. Po minimalizovaní, zatvorení z nedávnych aplikácií alebo pri vypnutej
   obrazovke pokračuje čítanie cez poprednú službu s trvalým oznámením
   „LivePulse číta komentáre“ a tlačidlom **Zastaviť**.

Pripojenie nevyžaduje žiadny konektor, prihlásenie ani serverovú službu.
Aplikácia zobrazuje iba zrozumiteľné slovenské stavy a nikdy neukladá citlivé
údaje do logov.

## Funkcie

- Tmavé Stitch-inšpirované rozhranie vo fialovo-azúrovej palete so zaoblenými
  kartami, logom `logo_vasek.png` v hlavičke a podpisom **Vaškova aplikácia**.
- Rozhranie navrhnuté pre TalkBack: veľké dotykové ciele, slovenské popisy,
  oznamovanie zmien stavu a polohy v zoznamoch.
- Skutočný LIVE chat s `uniqueId`, zobrazovaným menom, textom a avatarom.
- Filtrovanie komentárov pre TTS: odstránenie emoji, symbolov, zátvoriek
  (okrúhlych, hranatých aj zložených), opakovaného spamu a lajkov. Všetky
  ostatné komentáre sa čítajú.
- Ohraničená prioritná fronta TTS (30 položiek): staré komentáre sa zahadzujú,
  veľké darčeky majú prednosť.
- Deduplikácia správ, heartbeat, watchdog, exponenciálny reconnect s jitterom,
  obnova po zmene siete a bezpečné zrušenie starého spojenia pred novým.
- Pravidlá a akcie, slovenské TTS, tóny udalostí, body, ciele, história
  prečítaného a lokálna perzistencia odolná voči poškodeným dátam.
- Reset bezpečne zastaví LIVE a vymaže všetky uložené údaje vrátane starých
  databázových súborov.

## Zvuky darčekov

- Schválené zvuky: **Minca, Peniaze, Follow, Ruzicka, Rieka, Pistola, Labut,
  Vlak, Galaxia, Lev2**. Staré názvy zvukov sa pri migrácii bezpečne prevedú na
  tieto schválené zvuky.
- Každý predvolený darček má priradený jeden schválený zvuk; v
  **Akcie → Zvuky** sa dá darček povoliť/zakázať, zmeniť mu zvuk, prehrať
  náhľad, nastaviť hlasitosť a cooldown.
- Hlasovo sa čítajú iba veľké darčeky podľa nastaveného prahu. Malé darčeky sa
  nečítajú, ale ich zvuk sa prehrá podľa mapovania.
- Fronta zvukov je ohraničená na 24 položiek a prehráva sa vždy iba jeden tón.
- Neznámy alebo zakázaný darček zostane bez zvuku, pokiaľ nie je zapnutý
  voliteľný jemný fallback.

## Verzia a artefakt

- `applicationId`: `sk.livepulse.studio`
- Verzia: `1.1.7` (`versionCode 9`)
- Artefakt: `livepulse-studio-debug-apk`
- Min SDK: 26, target SDK: 35

## Lokálne zostavenie

```sh
./gradlew testDebugUnitTest assembleDebug
```

Výstup: `app/build/outputs/apk/debug/app-debug.apk`.

## Podpisovanie a aktualizácia

Signing je oddelený pre debug a release. Bez úplnej sady tajomstiev sa lokálne
zostaví iba debug verzia; release build bez tajomstiev zlyhá. Do repozitára sa
nikdy necommituje keystore ani heslá.

Pre stabilnú in-place aktualizáciu (bez merge a bez zmeny podpisu) nastavte v
GitHub repository Secrets a lokálnom prostredí:

- `LIVE_PULSE_KEYSTORE_BASE64` (v CI sa dekóduje mimo repozitára)
- `LIVE_PULSE_KEYSTORE_PASSWORD`
- `LIVE_PULSE_KEY_ALIAS`
- `LIVE_PULSE_KEY_PASSWORD`

Lokálne sa používa `LIVE_PULSE_KEYSTORE_PATH` namiesto base64. Debug aj release
používajú pri úplnej sade rovnaký pôvodný podpisový certifikát. Zachovajte
`applicationId sk.livepulse.studio`; APK podpísané iným certifikátom nemožno
aktualizovať na existujúcu inštaláciu.
