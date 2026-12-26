# LivePulse Studio

Natívna slovenská Android aplikácia pre TikTok LIVE: skutočný chat, udalosti,
pravidlá, body, ciele, TTS, zvuky a overlayové nastavenia.

## TikTok LIVE pripojenie

LivePulse Studio **neobsahuje**, nevytvára ani neukladá TikTok tajomstvá. Nemá
natvrdo vložený podpisovací kľúč a neobchádza CAPTCHA ani TikTok prístupové
ochrany.

V reálnom režime je potrebný vlastný autorizovaný konektorový endpoint:

1. Spustite server alebo službu, ktorá má právo pristupovať k TikTok LIVE a
   podpisovanie spracúva na serveri.
2. V aplikácii otvorte **Nastavenia → TikTok LIVE konektor**.
3. Zadajte WebSocket URL v tvare `wss://vas-server.example/live`.
4. Voliteľný API kľúč sa šifrovane uloží cez Android Keystore. Kľúč sa neukladá
   do Git repozitára ani do manifestu APK.
5. Zadajte TikTok `@username` na hornom paneli a stlačte **Pripojiť**.

Konektor sa má pripojiť k WebSocketu `{endpoint}/ws?username=<bez-@>` alebo môže
poskytnúť priamo URL končiacu na `/ws`/`/stream`. Aplikácia podporuje JSON
pravidlo s tromi typmi správ:

- `{"type":"chat","messageId":"...","uniqueId":"...","nickname":"...","avatarUrl":"...","text":"..."}`
- `{"type":"follow","messageId":"...","uniqueId":"...","nickname":"..."}`
- `{"type":"gift","messageId":"...","uniqueId":"...","nickname":"...","giftCount":1,"diamondCount":100}`

Ak endpoint pošle `{"error":"not_live"}`, `private`, `rate_limit`,
`signature` alebo `network`, aplikácia zobrazí zrozumiteľnú slovenskú chybu.

**CI a živé overenie:** GitHub Actions nemá používateľský TikTok účet ani
reálny LIVE prenos, preto nemôže potvrdiť skutočné pripojenie. To, že zostavený
APK má stub/konfiguračný endpoint, nie je potvrdenie platnej TikTok integrácie.
Konektor je nutné otestovať na fyzickom Android zariadení s LIVE streamom.

## Funkcie

- Aktualizovaná tmavá teal-čierna mobilná obrazovka s koralovo-červeným accentom.
- Horná karta pripojenia, stavová pilulka a spodná navigácia.
- Živý chat feed so skutočnými `uniqueId`, zobrazovaným menom, textom a avatarom,
  ak ich poskytne autorizovaný konektor.
- Interný simulátor je vždy jasne označený ako testovacie dáta a neprodukuje
  falošné LIVE udalosti.
- Deduplikácia správ, ohraničená fronta, heartbeat/ping, reconnect s exponenciálnym
  backoffom a jitterom, obnova po zmene sieti a po reštarte.
- Pravidlá a akcie, TTS, zvuky, body, ciele a lokálna perzistencia.

## Zvuky darčekov

- Prednastavený schválený zoznam obsahuje bežné darčeky ako Rose, GG,
  Finger Heart, Doughnut, Perfume, Funny Cat, Galaxy, Lion, Drama Queen,
  I'm Very Rich, Fireworks a Diamond.
- Každému povolenému darčeku je priradený stabilný originálny tón generovaný
  programovo pomocou Android `ToneGenerator`; TikFinity ani cudzie zvukové assety
  sa nepoužívajú.
- V **Nastaveniach → Zvuky** sa dá každý darček povoliť alebo zakázať,
  zmeniť mu priradený tón, prehrať náhľad, nastaviť hlasitosť a cooldown.
- Neznámy alebo zakázaný darček zostane bez zvuku. Voliteľný jemný fallback tón
  sa dá zapnúť zvlášť.
- Skutočné gift udalosti zobrazia darček, skutočné `@username`, zobrazované meno,
  počet/combo a hodnotu. Opakované a combo udalosti sa deduplikujú.
- Fronta darčekových zvukov je ohraničená na 24 položiek a prehrávanie sa
  serializuje na jeden súčasný tón, aby vznikla stabilná pamäťová a zvuková záťaž.

## Verzia a artefakt

- `applicationId`: `sk.livepulse.studio`
- Verzia: `1.1.0` (`versionCode 2`)
- Artefakt: `livepulse-studio-debug-apk`
- Min SDK: 26, target SDK: 35

## Lokálne zostavenie

```sh
./gradlew testDebugUnitTest assembleDebug
```

Výstup: `app/build/outputs/apk/debug/app-debug.apk`.

## Podpisovanie a aktualizácia

GitHub Actions zostavuje **debug APK**. Debug certifikát CI sa môže pri každom
behu meniť, takže debug APK z CI nemusí nainštalovať update cez existujúcu
aplikáciu. Nepoužívaj CI debug podpis ako produkčné aktualizácie.

Pre in-place aktualizáciu pripravte jeden privátny release keystore a v GitHub
repository nastavte Secrets:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Workflow alebo lokálny release task musí dočasne dekódovať keystore mimo
repozitára a zabezpečiť `signingConfig` z týchto premenných. Keystore, heslá a
API kľúče sa nesmú commitnúť. Release APK potom musí byť podpisané stále tým
istým certifikátom a musí zachovať applicationId `sk.livepulse.studio`.
