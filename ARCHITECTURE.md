# KaiSonic architecture and implementation roadmap

Owner: Sharhan Kaji (Kaiser). Source repository: Sharhan-rrc/KaiSonic.

## Architecture decisions

KaiSonic is a single desktop application. Rust and Tauri own native windows, dialogs, local library and background processing. React and TypeScript provide one shared frontend for the main window, mini player and Floating Island. CSS handles presentation; theme stories use bounded, visibility-aware Canvas 2D rendering or a CSS vinyl disc. Artwork accepts seeking gestures through the existing transport; each surface keeps one conventional timeline. Hardware-accelerated graphics can be introduced as measurements justify them. All windows share a single native Rust playback worker. Rodio provides the streaming audio pipeline, Symphonia provides decoding and CPAL provides audio device output; a pure-Rust Opus decoder covers Opus packets. The desktop never instantiates an HTML audio element. The browser playback harness exists for frontend tests only.

SQLite is the authoritative local music store: permanent recording IDs, indexed local sources and byte hashes, folders, favorites, ordered playlists and listening history. The intended future stack includes additional Rust DSP, Tokio for scheduling, and WebGPU/WGSL for suitable graphics. Chromaprint and FFmpeg are candidates for local recognition and media handling. These are implementation candidates, not claims of completed work.

Future themes remain an expandable first-class feature. New themes reuse the shared visual component, single timeline, native audio transport, accessibility and per-surface render budgets.

## Requirements

- Keep existing features, themes, original local files, custom themes, favorites, playlists and listening history.
- Keep source, dependencies, builds and runtime data on D:. Preserve the exFAT workaround.
- Keep development and operation at zero cost, with authorized free sources only, no advertisements or paid APIs.
- Preserve offline playback if all external sources are down.
- Benchmark resource usage and verify accessibility at every phase.

## Roadmap

1. Consolidate into one Tauri application, migrate library and saved preferences, verify all playback windows and retire the legacy desktop shell.
2. Replace WebView2 audio with one native Rust audio engine and measure performance.
3. Polish existing themes, progress-driven animations, independent surface transparency and reduced motion. One conventional playback timeline on each surface; theme artwork reacts to the shared transport and accepts alternate pointer seeking gestures.
4. Build a permanent SQLite recording identity with preserved library, favorites, playlists, history and source associations. Completed implementation uses existing IDs and exact file hashes; differently encoded copies require later recording matching.
5. Build a modular Rust provider manager. Verify permissions and free quotas before integrating Audius, Jamendo, Radio Browser, Internet Archive (authorized recordings), MusicBrainz, Cover Art Archive, LRCLIB, ListenBrainz, AcoustID, Funkwhale and eligible SoundCloud access.
6. Unified metadata search and Paste & Play. Check local library first, query permitted providers, verify recording identity and streaming permissions. Distinguish missing tracks from connectivity, temporary failures and quota exhaustion. Offer import, wishlist and another search when unavailable.
7. Smart Sync and recovery of authorized alternative sources, maintaining permanent favorites and exact recording matches. Use efficient background scheduling and provider health.
8. Smart Detect for user-provided clips, accessible link metadata and consent-based microphone/system audio. Test identification of noisy and short clips. No paid recognition.
9. Validate security, accessibility, reliability and performance for distribution.

No protected audio extraction, unauthorized APIs or access-control bypasses. Research open-source players for licensed architectural ideas only.

## December 25, 2026 — Phase 5: free provider manager
The native Discover screen integrates Audius and Radio Browser through their documented public metadata APIs. The user initiates every search or online playback; no account, key, subscription, analytics, music export, audio cache, or offline download was added. A provider-specific recording ID is persisted in SQLite schema v2, independently of local content hashes. Provider permissions are checked again on each connection. Restricted or uncertain Audius tracks are not playable. Radio is limited to direct public HTTPS MP3 streams; a broadcaster may include its own advertising, and its content is separate from the public-domain station directory.
Online decoding runs on a separate bounded producer, feeding the existing Rodio output/mixer. Network setup is cancellable from the audio worker, so selecting local audio remains responsive. URLs and redirects are validated and pinned to public DNS addresses; no plaintext, local or private hosts in normal mode. The audio is not saved to disk. Online seeking is not implemented (Audius duration can drive theme progress; live radio has no total duration). After the idle-release interval, resuming an online track reconnects from its beginning or the current radio broadcast. Online source references remain useful in favorites and history but require internet.
Verified using synthetic silent fixtures and a local mock server only for audio; public metadata endpoints were checked without fetching real external music. Next: Phase 6 — unified search, authorized Paste & Play, provider UX and resilience; consider online seek only where the provider explicitly supports it. Keep the free-only policy and one desktop transport.

## Phase 6 - unified discovery and supported Paste & Play

Discover defaults to All sources, rendering available local matches first while Audius and Radio Browser return independently. Unavailable local/provider results remain below the playable results in a collapsed section. Search does not change playback or fetch audio. Each provider has independent pending, empty and failure states; typed errors distinguish missing recordings, restricted access, connectivity, timeout, temporary outage, malformed responses, rate limits and bounded-worker saturation. Stopped and superseded requests cannot replace newer results. Outstanding metadata requests finish within the existing network timeouts; Stop search is a logical cancellation rather than an immediate socket abort.

Paste & Play accepts supported HTTPS Audius track/permalink links and Radio Browser station links. The pasted host is never fetched: validated identities are translated into fixed documented metadata API calls. Canonical links must resolve to exactly one matching provider identity; playlist, private/access-token, arbitrary audio and unsupported website links are rejected. Search previews metadata, while Play link explicitly requests playback through the existing native transport, with permissions rechecked before registration and connection. Same-title matches across providers remain separate IDs; no acoustic or cross-provider recording equivalence is inferred.

The wishlist stores at most 100 user-initiated searches in the existing SQLite meta table, without a schema migration or changes to saved recording IDs, favorites, playlists or history. Wishlist writes and subsequent reads are serialized in the frontend. No polling, online recommendation service, automatic retries, credential registration or paid API is added. Native discovery uses at most four outstanding workers, a per-provider one-second request interval, and provider Retry-After cooldowns. Discovery lists do not rebuild on playback ticks.

API references: [Audius track/permalink metadata](https://docs.audius.co/sdk/tracks/), [Radio Browser station metadata](https://docs.radio-browser.info/). Next feature phase: Phase 7, Smart Sync and recovery of authorized alternative sources.

## Discover song suggestions

Submitting a text query under All sources with songs enabled also requests up to 15 metadata matches from Deezer. The native command uses the same bounded requests, validated HTTPS and provider throttling as discovery. It returns numeric IDs, artist, album, title and rank. Preview and audio URLs are discarded. Local-only searches, station-only searches and link resolution skip this catalog. Stop, clear and replacement queries invalidate pending suggestions.

Discover normalizes punctuation and possessives, tolerates one edit or neighboring letter swap on words of at least four characters, and ranks exact titles before looser matches. Popularity breaks score ties. Up to three distinct artist and title suggestions appear. A matching label can surface a separate local or eligible Audius playback action without merging IDs. Open on Deezer launches a fixed track page in the system browser. Save search stores the artist and title together. The existing native transport remains responsible for all in-app playback.

## Phase 7 recovery

Smart Sync is opt-in. The main window schedules local work through the existing native scan worker. Recording hashes establish local identity, and the database retains unavailable source references. Locate verifies the selected file before any association changes. Provider health is checked manually with bounded metadata calls for the stored provider ID. Playback separately verifies access. Other versions are discovery candidates only. See DEVELOPMENT.md for scan timing and test coverage.

## Phase 8 Smart Detect

Discover owns the consent and result UI. The main window can run one identification worker at a time. Closing the panel, leaving Discover, minimizing or pressing Stop requests cancellation. Live capture uses the default CPAL input or Windows WASAPI output loopback, capped at eight seconds. File selection is native. Neither query fingerprints nor capture samples are stored by the detector. Link metadata uses the existing provider resolver separately.

The worker decodes unchanged library sources using the playback decoder without altering the playback queue. It averages channels and downsamples to 4096 Hz. Each Hann-windowed 256-point FFT contributes up to five spectral peaks in a 64-bit mask every 128 samples. Sliding overlap uses the Dice coefficient. Scores below 0.58 or within 0.07 of the runner-up produce no unique match. Thresholds are heuristics tested with synthetic signals. This is a linear scan, with the initial decoding cost amortized through a disposable SQLite cache keyed by stable recording ID.

## Phase 9 Windows validation

- Development runs keep the existing .runtime profile. Optimized builds use KaiSonic Data beside the executable and require a writable folder. Moving the folder moves settings, indexes and backups. Original recordings remain at their saved paths. Never package a profile with a build.
- Only bundled player entry pages can navigate inside the three WebViews. Popups, embedded objects, child frames, form submissions and base URL overrides are disabled. Debug harness switches have no effect in release mode. Opening a catalog through the existing explicit system-browser command remains separate.
- A newer database is refused before journal configuration. Restore checks backup version, integrity and references. Invalid saved searches abort the restore transaction. Current data stays in place.
- Smart Detect limits progress events to the first and last track and at most one intermediate update per second. The primary action retains focus during detection. Escape inside the panel cancels an active operation or closes the idle panel and returns focus.
