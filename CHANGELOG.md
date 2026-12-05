# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

### Added

- Interrupt JARVIS by voice (barge-in): say «Джарвис, …» or «стоп» / «стой» over him and he stops mid-sentence to listen; «стоп» alone just silences him. Other talk in the room doesn't interrupt him and never leaves the phone (checked on-device). Android
- Hands-free mode: wake word «Джарвис» / "Jarvis", automatic end-of-speech detection, replies only to phrases that start with the wake word, tap-to-interrupt
- On-device voice activity detection over the raw microphone stream (adaptive noise floor, pre-roll)
- OpenAI Responses API with function calling and built-in web search, replacing text-command parsing
- Neural JARVIS voice: on-device Piper voices (Ruslan for Russian, Alan for English) with sentence-by-sentence playback; falls back to the device voice while a model is downloading and on iOS
- Arc-reactor HUD with conversation transcript; voice and mic settings persist between launches
- `open_url` action; reminders are read aloud by JARVIS when they fire
- `list_reminders` and `cancel_reminder` tools: ask JARVIS which reminders are set, cancel one or move it to another time
- Vision: `analyze_image` tool — JARVIS opens an in-app scanner (`expo-camera`) that shoots by itself after focusing — back or selfie camera — or picks from the gallery, sends the photo to a vision model and reports what it sees, reads or translates text (`EXPO_PUBLIC_OPENAI_VISION_MODEL` overrides the model)
- Telegram as the user's own account on Android (local module `modules/jarvis-telegram`, TDLib, `EXPO_PUBLIC_TG_API_ID`/`EXPO_PUBLIC_TG_API_HASH`): log in from the ✈️ Telegram window (phone, code, two-step password), with the session database encrypted by an Android Keystore key. By voice: list unread chats, read and summarize a chat, mark it read, search messages by word and sender, send and reply, compose a reply on request, delete your own last messages for everyone, and have new messages from watched chats, mentions and (optionally) private chats read out as they arrive. Messages are sent as soon as the user asks; deleting is read back and runs only when the user's next phrase confirms, enforced in code
- Background listening on Android: a microphone foreground service (local module `modules/jarvis-background`) keeps the wake word working with the app in the background or the screen off, with a "Turn off" action in its notification
- Uzum Tezkor food delivery (`src/services/tezkor.js`, unofficial API of uzumtezkor.uz): by voice, search restaurants and shops for a dish, cuisine, product or place near a saved delivery address (`tezkor_search_food`); list what is open now, optionally by kitchen (`tezkor_restaurants`); read a restaurant's menu (`tezkor_menu`); set and remember the delivery address (`tezkor_set_address`); and open the Uzum Tezkor website on a chosen restaurant to place the order (`open_tezkor`). Open places are listed first with rating, delivery time and price in sum. Login and payment stay on the real website (Uzum's login is gated to their own apps and the card is the user's to enter), so JARVIS searches and guides while the user finishes and pays on the site

- Telegram photos, videos and voice messages (`tg_media`): JARVIS looks at a photo or a video (a few frames go to the vision model) and answers about it, shows a photo or video full-screen over the HUD (`expo-video`; «закрой» or ✕ closes it), plays voice messages and audio aloud, and writes down what is said in a voice or video message. `message_id` 0 picks the newest fitting message in the chat
- Phone access on Android (local module `modules/jarvis-phone`): read SMS (inbox, sent, by sender or text, unread only), send SMS, read the call log, look up contacts, place calls (on the speaker by default), hang up and answer — `sms_read`, `sms_send`, `call_log`, `contacts_find`, `phone_call`, `phone_end_call`, `phone_answer_call`. Permissions are asked once at start-up
- SOS mode (`src/services/sos.js`): «Джарвис, SOS» (handled in code, works without the model) or a plea for help starts a five-second countdown that «отмена» or a tap stops; then every SOS contact gets an SMS and a Telegram message with a map link to the current position, a Telegram live location that keeps updating for an hour, and a voice message with 15 s of what the microphone hears (OGG/Opus encoded on the device). «Джарвис, отбой SOS» stops it and tells the contacts all is well. Contacts are managed by voice (`sos_contacts`: «добавь папу в SOS-контакты»); the number comes from the phone book and the Telegram chat from the number. The microphone service also holds the `location` foreground type so a position is available with the screen off
- Saved places (`src/services/places.js`, tool `places`): the user names addresses once — home, work or any name («дача», «мама») — from a spoken address (Tezkor's geocoder) or the phone's current location, with an optional note for the courier or driver (подъезд, этаж, ориентир); list and remove them by voice. «домой», «на работу», «uyga», «office» all find the right place. Food delivery uses them (`tezkor_set_address` takes `place`; with no delivery address JARVIS falls back to home), and they are kept by coordinates so taxis use them too. «Где я?» (`where_am_i`) says the current address from GPS and the nearest saved place («Вы дома, сэр»)
- Taxi (`src/services/taxi.js`, tool `order_taxi`): «вызови такси домой», «закажи Яндекс на работу», «такси до аэропорта через WB» opens Yandex Go or WB Taxi with the route filled in — to a saved place or a spoken address, from where the phone is or a named pickup — and the prices for each class shown; the user taps «Заказать» / «Request Ride», since that charges their card. Uses Yandex's documented `yandextaxi://route` link and WB Taxi's `wb-taxi://ride?from=lat,lon&to=lat,lon` (read from the app, which is a Citymobil build); remembers the last app used, falls back to the Play Store when the app is missing
- Taxi prices and ordering (`modules/jarvis-screen`, `src/services/taxiScreen.js`, tools `taxi_class`, `taxi_confirm`, `taxi_screen_setup`): an accessibility service, «JARVIS: taxi», that only reads and taps in Yandex Go and WB Taxi. `order_taxi` now waits for the app's prices and reads every class (swiping the class row for the ones off-screen), the selected one, when the car comes, pickup and destination as the app understood them, trip time and payment. The user can switch class by voice; the order button is pressed only by `taxi_confirm`, which takes an action_id from the previous turn, expires after 2 minutes, re-reads the screen and refuses if the class or price changed. Without the service JARVIS falls back to opening the app. Parsers are tested on real screen dumps (`tests/fixtures/taxi`)
- Taxi work happens out of sight: while JARVIS reads prices, switches class or orders, it covers the screen with a JARVIS HUD (animated arc reactor, brand and clock, the status line and app, a live task log of each step — route locked, classes scanned, class selected, price verified, order placed — in the HUD's Orbitron/Jura fonts; an accessibility overlay drawn natively, so it keeps animating while JS works, and lets taps through to the app underneath), brings the taxi app back as it was left when needed, and returns to JARVIS afterwards. The HUD is opaque except a 2 px clear line at the bottom: with the app fully hidden, Yandex Go stays on its splash and WB Taxi never builds the route. After the order button is pressed the taxi app stays up so the user sees the car; if no prices appear, it stays up so the user can see why. The class row is read from its start (it may have been left scrolled), Yandex's «Fastest» (several classes, «from» price) is never offered for ordering, and class switching and ordering wait for the app to actually move the selection / show the ride
- Dev reloads no longer stall background JS timers: the engine re-registers the background keep-alive task for each JS instance; taxi waits use a native `sleep`
- Development: `EXPO_PUBLIC_TG_TEST_DC=1` connects to Telegram's test servers with a separate session; debug-bridge hooks `?td=`, `?media=`, `?announce=`, `?voicenote=`

### Fixed

- An English reply that quotes a Russian word («там») is read by the English voice; the voice now follows the alphabet most of the sentence is in, not any single Cyrillic letter

- JARVIS no longer goes back to listening or standby without an answer: a request to the model is cut off after 45 s and retried once on a dropped connection, 5xx or rate limit; an empty reply is asked for again; a hanging tool fails after 45 s; and every failure is spoken with its reason (no connection, timeout, rejected key, no credit, rate limit, server trouble). The debug `?ask=` path speaks errors too
- Coming back to the app mid-turn could leave JARVIS stuck in "Processing" (the microphone restart restored a stale status)
- When the device heard the wake word but the cloud transcript came back empty, the command was dropped; the on-device transcript is used instead
- After announcing a new Telegram message JARVIS returns to standby instead of opening the microphone for a command; answer with the wake word
- Uzum Tezkor: «закажи» opens the website straight on the chosen dish with its add-to-cart button (`open_tezkor` takes `product_id`) instead of the top of the restaurant page; when the site shows the restaurant as unavailable because its own delivery address differs from the one saved in JARVIS, JARVIS now explains that and offers to switch address
- Uzum Tezkor: «что сейчас открыто?» no longer reports 200 restaurants when several hundred deliver (Tezkor returns at most 200 per request and ignores paging; the total now comes from their count and a kitchen is filtered on their side); `tezkor_menu` works for shops (it returned no products; a shop is now searched by product or section); an address outside the delivery zone is refused instead of saved, and an ambiguous one reports the other matches; delivery is no longer announced as free when the zero price is a promotion (`delivery_regular_price_sum`)
- Fallback replies (task too complex, missing OpenAI key, connection problem) were always in Russian; they now follow the language the user spoke
- The wake word did nothing on iOS: the on-device recognizer only exists on Android, so standby phrases were silently dropped. iOS now looks for the wake word in the OpenAI transcript; on Android the standby hint says to tap the core until the on-device model has downloaded
- Returning to the app in the middle of a turn (e.g. from the camera) reset JARVIS to standby while it was still thinking
- Repository names with dashes were mangled (markdown stripping removed `-`)
- Selected voice was overwritten on every reply

### Changed

- Faster answers: the chat model now thinks at low effort (`CHAT_REASONING_EFFORT`, was the model's default medium), the system prompt stays identical between requests so OpenAI serves it from its prompt cache, and read-only lookups asked for together (Telegram, calls, SMS, contacts, places, Tezkor) run at the same time. A simple question went from ~2.9 s to ~1.7 s of model time and a three-step request from 20 s to 9 s. The prompt cache is kept for 24 h, so the first command after a quiet spell is fast too

- Uzum Tezkor: dish matching works on whole words (`src/services/tezkorFormat.js`), so «osh» no longer finds «Oshin» or «lavash» Lavazza coffee; a place named in the query is recognised (`name_matches_query`); places are spoken by brand, with the branch kept separately; a menu overview takes dishes from every category and a menu query also matches category names («напитки»); dishes with paid options are marked (`has_options`); closed places say whether they open today or tomorrow. Unit tests for the helpers run with `npm test` (Node's built-in runner)
- The interface is now English only: status lines, buttons, the log, the voice picker, the Telegram login window, error messages and notifications were partly in Russian. JARVIS still understands and answers in Russian or English
- Privacy: in standby the wake word is checked on the device, and only phrases that start with it are sent to OpenAI — background speech (TV, calls, conversations) stays on the phone; a bare «Джарвис» is acknowledged without a cloud round-trip
- Speech recognition now uses OpenAI `gpt-transcribe` (`EXPO_PUBLIC_OPENAI_TRANSCRIBE_MODEL` overrides it) for better accuracy; the on-device recognizer is the offline fallback when OpenAI is unreachable or takes longer than 8 s
- Conversation mode: after an answer JARVIS keeps listening for 10 s (15 s if it asked a question) without the wake word; speaking keeps the conversation going, silence, a sign-off («отбой», «спасибо, всё») or opening another app returns it to standby
- Upgraded Expo SDK 54 → 58 (React Native 0.88, React 19.3) and all Expo modules
- Splash screen is now configured via the `expo-splash-screen` config plugin
- Switched to Continuous Native Generation: `android/` and `ios/` are generated by `expo prebuild` and no longer committed
- Updated deprecated APIs (`expo-image-picker` media types, `expo-audio` permissions)
- Fixed React Compiler lint errors (refs read during render)

### Removed

- `open_camera` tool: it opened the system camera app and overlapped with the vision scanner, so «открой камеру» could launch the camera app instead of `analyze_image`
- Biometric lock screen on launch (`expo-local-authentication`): it only ran on a cold start and didn't cover the wake word, which works with the screen off
- GitHub voice commands (create or delete a repository, read recent commits) and the `EXPO_PUBLIC_GITHUB_TOKEN_KEY` setting; no GitHub token is bundled into the app anymore
- Unused dependencies: `openai`, `axios`, `expo-av`, `expo-camera`, `expo-file-system`, `expo-status-bar`, `react-native-tts`, `@react-native-voice/voice`, `react-native-background-actions`, `react-native-markdown-display`, `@react-native-community/cli`, `expo-blur`, `expo-local-authentication`
- Obsolete config: `newArchEnabled`, `edgeToEdgeEnabled` (now always on), manual `appComponentFactory` manifest override

## [1.0.0] - 2025-07-16

### Added

- 🗣️ Voice Input (STT: Speech to Text)  
  Users can now speak directly with J.A.R.V.I.S.

- 🤖 GPT-4 Powered Responses  
  Smart conversational replies generated by OpenAI

- 🧠 Contextual Memory (AsyncStorage)  
  J.A.R.V.I.S. remembers key actions and recent input during a session

- 🚀 App Launching via Voice  
  Opens apps like Telegram, YouTube, etc., based on spoken commands

- 🧠 Smart Commands via OpenAI (Search & Generation)
  - "Find a guitar lesson on YouTube" → opens relevant YouTube search
  - "Create a login page in React" → generates React login page code
