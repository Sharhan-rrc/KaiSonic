# Development

KaiSonic is a local-first, ad-free desktop player. It is one Windows app built with Tauri 2, Rust, React, TypeScript, CSS and WebView2. Main, mini-player and Floating Island use one shared frontend and playback session. No Electron runtime is required.

## Build and launch on Windows

- Run npm ci to restore the locked frontend dependencies if needed.
- Run Build KaiSonic.cmd to typecheck, bundle the frontend and compile the Rust desktop app.
- Double-click Launch KaiSonic.cmd to open the app.
- The portable D: drive toolchain and offline vendored Cargo dependencies are automatically selected by the build script when present. Keep the checkout and runtime data on D:.

See RUST_DESKTOP.md for build/runtime details and ARCHITECTURE.md for the roadmap.

## Tests

- npm run typecheck
- npm test
- npm run test:a11y (install Playwright Chromium or set KAISONIC_BROWSER_CHANNEL=msedge)
- npm run test:native (build frontend and run Rust tests)
- npm run test:desktop (build desktop and run the compact-window smoke test)
- npm run test:theme-players (requires a current desktop build)
- npm run test:migration (requires a current desktop build)

Native tests use an isolated .runtime/rust-smoke profile and generated silent WAV, AAC, FLAC, M4A, MP3, Ogg Vorbis, Opus and WebM fixtures. The browser development server is for frontend development and automated testing only. The desktop uses one Rust audio worker. Run npm run test:formats for native codec coverage and npm run benchmark:playback for five playback resource samples. Compressed fixtures can be regenerated with scripts/generate-audio-fixtures.py using Python, SoundFile and PyAV; they contain silence, not copyrighted recordings. SQLite is the authoritative desktop music database.

## Data and controls

Local imports index files in place; no song is copied, moved or uploaded. Folder sync is explicit. SHA-256 identifies identical audio files. The Rust library merges the prior index once and keeps its original file for recovery. A one-time preferences import merges legacy favourites, playlists and custom themes with current data; existing scalar preferences are retained when present. Saved recording IDs and unavailable records are retained.

Fourteen built-in themes, custom themes, independent light/dark palettes, animation opt-out, keyboard controls, repeat/shuffle, favourites, playlists, a persistent library and compact players all share the same implementation.

Use a feature branch and open a pull request for review. Never commit dependencies, runtime data, user music, or private preferences.

## Phase 2 performance checkpoint (December 25, 2026)

Same machine, isolated test profile, main window playing a 90-second silent PCM WAV. Five approximately one-second samples of the desktop process and its descendants, after a short warm-up. Private memory is the sum of private allocations. Working-set totals can double-count shared pages. CPU is expressed as a percentage of one logical core, not total system CPU.

| Metric | WebView2 playback baseline | Native Rust (optimized audio crates) |
| --- | ---: | ---: |
| Private memory | 226.1 MiB | 206.4 MiB |
| Working set | 494.2 MiB | 427.4 MiB |
| CPU (one logical core) | 2.35% | 3.68% |
| Process count | 8 | 7 |

The initial native development build used 8.99% of one logical core. Targeted opt-level 2 for audio-processing crates reduced the measured CPU cost to 3.68%. Private memory is approximately 8.7% lower than the original baseline. CPU is still higher than the baseline in this short test. These measurements do not establish production-release performance or every codec's resource requirements; repeat longer, representative tests in the next optimization phase. The development profile still has the existing MinGW resource-manifest linker warning.

## Phase 3 visual implementation

The shared PlaybackTimeline is the only seek UI in each surface, including the collapsed and expanded Floating Island. ThemeArtwork is decorative and derives its progress from the actual native transport. Canvases have one stable ResizeObserver and IntersectionObserver, no perpetual animation loop, and bounded resolution and drawing complexity by surface size. Scene stepping affects only artwork while playing: the conventional timeline and native transport are exact; paused and endpoint artwork is exact. Queue and home list calculations are memoized. Built-in and custom theme selections, independent transparency and reduced-motion overrides persist locally. Run npm run test:theme-players for native checks of single sliders, keyboard seeking, visual rewind, pixel budgets, idle and hidden drawing, compact fit, and accessibility.
### Phase 3 comparison (December 25, 2026)

Same machine, test profile, 90-second silent WAV, Forest artwork visible in the main player and Mini Player, five samples after warm-up. The baseline and the final version both use native Rust audio.

| Metric | Before phase 3 | Final phase 3 |
| --- | ---: | ---: |
| Private memory | 291.6 MiB | 267.7 MiB |
| Working set | 560.4 MiB | 537.4 MiB |
| CPU (one logical core) | 14.49% | 8.65% |
| Processes | 8 | 8 |

The intermediate version, before coalescing artwork progress, measured 272.9 MiB private memory and 14.33% of a logical CPU core. The final run measured about 8.2% lower private memory and 40.3% lower CPU in this specific scenario. These are short development-build observations, not whole-system or production performance guarantees. Re-run with node scripts/benchmark-playback.cjs phase3-repeat Forest (omit Forest for the main Home scenario).
## Phase 4 — permanent local music database (December 25, 2026)

The desktop owns a single bundled SQLite database at .runtime/kaisonic.sqlite3, with schema version 1. It uses foreign keys, explicit transactions, an ordinary rollback journal and FULL synchronization on the portable D: exFAT drive. No service, account or additional server is needed. Tables: recordings, recording_hashes, sources, folders, favorites, playlists, playlist_tracks, listening_history and meta. Recording IDs remain permanent even when no source is available. Source paths are indexed and exact byte hashes can link multiple local copies to one stable recording. Future audio fingerprint or provider verification may associate different encodings; the current byte hash does not recognize the same recording across different encodings. The size/modified-time cache avoids rehashing unchanged files.

First start reads rust-library.json and library.json in one transaction, with a database marker, prioritizing the current index for conflicts. Then, before React starts, existing music preferences are migrated once into SQLite. A failed migration is not marked complete. Original JSON files and old WebView preference values are retained, not used for subsequent desktop music writes. Unavailable referenced recording IDs get placeholder rows. Theme/UI appearance preferences stay in localStorage; the browser test harness continues using localStorage and is not a second desktop application. Desktop audio IPC carries recording IDs; webview file URLs are no longer needed.

Folder sync hashes outside the database mutex, commits batches of up to 32 new or changed source associations and never deletes recordings just because a source goes offline or its files are replaced. A replacement gets its own byte hash; restoring an identical file reattaches it to the earlier recording. The existing recently-played list migrates in order and grows without the former 24-record cap; it is a recency-ordered unique-recording history, not a per-play event log. Normal listening updates only move/add a single history row to the front. Favorites and playlists use transactional saves; failed saves present a retry action. Close the application before copying or backing up its database. Never commit runtime databases, private paths or user music.

Run npm run test:migration for integration verification of migration, ordered favorites/playlists/history, unknown IDs, renamed and replaced sources, SQLite restart and original index preservation. npm run test:native checks missing sources, duplicate matching, identical-file recovery, foreign keys and integrity. The browser and desktop test suites validate the unchanged playback and theme experience.
### Phase 4 resource check

The same 90-second silent WAV, Forest theme, main + Mini, five samples on this development machine: phase 3 final 267.7 MiB private memory / 8.65% one logical core / 537.4 MiB working-set sum; phase 4 261.5 MiB / 7.31% / 522.8 MiB, eight processes in both. The short sample establishes no obvious added overhead from SQLite in this scenario; it is not a production or large-library benchmark.
## Phase 5.1 follow-up - artwork gestures and composed corners

All fourteen theme artworks accept pointer seeking when the active source supports it. Vinyl, Aurora and Black Hole use relative clockwise/anticlockwise rotation with angular seam unwrapping. Other worlds use horizontal dragging. Pointer capture keeps drags on the artwork; artwork dragging does not restore Main or open Mini. Simple artwork clicks retain the existing window navigation. Track/theme changes reset the gesture. Native seek requests during dragging are bounded to ten per second, with an exact final seek on release. One conventional keyboard-accessible playback timeline remains on each surface; no duplicate progress ring or slider is added. Non-seekable streams retain disabled artwork gestures. Animation opt-out and reduced-motion behavior are preserved.

Whole-window Acrylic can extend outside the rounded window region. The compact players now use a rounded Windows Composition host-backdrop visual beneath WebView2, sized in physical pixels on resize and DPI changes. The original CSS tint, shine and independent transparency settings remain. At 100% transparency or with Clear selected, the backdrop visual is released. Unsupported systems keep the tinted CSS surface. Composition objects stay on the window thread and are released on destruction. The existing vendored Windows bindings are now direct dependencies; no new registry package is required.

Run `npm run test:theme-players` for real pointer gestures on Main, Mini and collapsed/expanded Island, alongside single-timeline, accessibility, rendering-budget and reduced-motion regressions. Run `npm run test:corners` for a real desktop-composition check: compare outer corner pixels with the same area while the compact window is hidden, using an isolated silent test profile. Preview PNGs are written under `test-results/compact-corners`. This requires an unobstructed Windows desktop. Test-only visibility IPC is gated by `KAISONIC_RUST_TEST`; normal capabilities are unchanged.

Vite excludes native source/build artifacts, runtime data and test output from file watching so compiling Rust does not stall the frontend development server.

Phase 5.1 validation on this Windows 11 desktop: 48 frontend unit tests, 6 Rust tests, 21 browser accessibility/navigation checks, fourteen-world Main/Mini/expanded-Island/collapsed-Island gesture and accessibility regressions, native minimize/single/double-click navigation, composited corner pixels and synthetic provider playback/cancellation all passed. Pointer release commits its own exact coordinates to tolerate a coalesced final move event.

Short resource sample (`node scripts/benchmark-playback.cjs phase51 Forest`): main + Mini, 90-second silent WAV, five samples, 261.8 MiB private memory, 524.4 MiB summed working set, 10.81% of one logical CPU core, eight processes. This is a development-build snapshot, not a controlled before/after comparison or a production performance guarantee. The saved result is `.runtime/benchmark-phase51.json`.

## Phase 6 - discovery implementation and validation

Use Discover to search all sources or filter My Music, Audius or Radio Browser. Enter a title/artist/station query and press Search. A supported Audius song or Radio Browser station HTTPS link can be previewed with Search or explicitly played with Play link. No clipboard is read automatically. Unsupported pages/direct media links are not fetched; use a title search or Add your own music. Online seeking remains unavailable.

Wishlist searches are saved in SQLite under the `discovery-wishlist-v1` meta key; this is not an additional recording identity or automatic search queue. The browser harness uses `kaisonic.wishlist.v1` in localStorage. Save failures keep the existing wishlist. The main window alone may read/write the native wishlist or perform discovery. No schema version change or original-music operation is needed.

Run `npm run test:discovery` after building the desktop executable. The isolated test uses a local metadata server and synthetic silent audio to exercise local-first ordering, exact provider deduplication, same-title identity separation, partial results, Stop search/stale-response handling, HTTP 429/503 states, cooldowns, wishlist reload/removal, safe-link rejection, metadata-only preview, permission changes between preview and Play, and Audius/radio Paste & Play through the shared native output. It also checks dynamic-results accessibility. `npm run test:providers` retains the earlier single-provider and slow-connection regressions. The browser accessibility suite covers offline discovery and wishlist persistence.

Live verification used only JSON metadata: Audius search plus exact permalink resolution returned the same ID; Radio Browser returned a station identity. No external audio was requested. See the API references in ARCHITECTURE.md. This does not establish continuous provider availability or all catalogue coverage.

Phase 6 validation passed: production frontend/native builds, 52 frontend tests, 9 Rust tests, 22 browser accessibility/navigation checks, dynamic-result accessibility, new synthetic discovery integration, earlier provider integration, SQLite migration and all fourteen theme/compact regressions. No external audio was fetched. The existing MinGW resource-manifest warning is unchanged.

Five-sample development resource snapshots: `phase6-forest` (Forest Main + Mini) 264.1 MiB private / 525.3 MiB summed working set / 13.95% of one logical core / eight processes; `phase6-discovery` (Discover local results while playing, Main only) 210.1 MiB / 433.8 MiB / 8.20% / seven processes. Results are under `.runtime/benchmark-phase6-*.json`. They are not controlled comparisons or production guarantees. Repeat with `node scripts/benchmark-playback.cjs phase6-discovery Discover` (local results only; no provider requests).

## Usability batch 1 - navigation, collections, playlists and queue

Discover stays mounted while hidden, so navigating preserves its query/results/filter without another API request. Each page keeps its own main-pane scroll position; newly visited pages start at the top with main-content focus. Clear search explicitly drops the current results. Cached provider filters reuse existing responses.

All tracks now means the collection: local files plus online recordings explicitly saved, favorited or used in playlists. Recently played and All indexed sources retain tried recordings; nothing removes their permanent IDs or source associations. Explicit saved membership is the optional `saved` field of MusicState, stored in the existing SQLite `saved-collection-v1` meta key. No schema migration or reindex is needed. Unknown saved IDs retain placeholder recordings. Browser tests use `kaisonic.saved` alongside their other session-only music data.

Search results support direct Save, Favorite, playlist, Play next and Add to queue actions. A new online identity is registered using provider metadata; no audio is requested. Existing indexed identities can be organized without another network lookup. Actual playback continues to revalidate access in the existing native transport. Removing explicit saved membership keeps files, favorites, playlists, history and current playback intact.

Library counts refer to the selected view and search. Empty playlists have Add songs; playlists support rename/duplicate, bulk add, ordering, delete confirmation and undo. Ordering controls are available in unfiltered playlist order, avoiding ambiguous moves in sorted/searched subsets. Rendering starts at 100 rows with Show more. Library/search result lists are memoized against playback ticks.

The queue no longer defaults to the entire library when empty. It distinguishes the current selection from Up next and supports explicit add/next/reorder/remove/clear. Clear upcoming keeps current playback and prior queue context. Auto-built song queues exclude live stations; explicitly selected radio uses its own station queue. Actions never delete original music or saved recording IDs.

Run `npm run test:usability` for the isolated native workflow: save/favorite/playlist/queue while local silence plays, zero online audio requests, cached navigation/filter behavior, explicit collection/indexed separation, menu accessibility, queue editing and SQLite restart. Browser journeys in `tests/usability.spec.ts` cover scroll restoration, search preservation, playlist bulk editing/rename/duplicate/delete undo and queue/library independence.

This batch does not yet add embedded artist/album/artwork extraction, playlist durations, restart session resume, backup/restore UI, output devices, media keys, a sleep timer or optional DSP. These remain the accepted backlog before Phase 7.

Usability batch 1 validation: 56 frontend unit tests, 10 Rust tests and all 25 browser accessibility/navigation/user-journey checks passed. The keyboard entry check also passed three consecutive runs after waiting for Home readiness and foregrounding the test page. Production frontend and native builds passed. Native usability, discovery/provider, migration, compact-window and all fourteen theme-player regressions passed; the final native usability rerun checks the last saved-provider association guard. Synthetic fixtures were used for audio, with zero external audio requests. The existing MinGW resource-manifest warning remains.

Short development resource samples: Forest Main + Mini, 265.0 MiB private memory / 559.9 MiB summed working set / 12.63% of one logical core / eight processes; Discover local results while playing, Main only, 203.6 MiB / 451.5 MiB / 8.50% / seven processes. Each used five samples. Results are in .runtime/benchmark-usability1-final-forest.json and .runtime/benchmark-usability1-final-discover.json. Other tests overlapped part of measurement, so these are snapshots, not controlled comparisons or performance guarantees.

## Daily listening and recovery

Use My Music and select Artist or Album under Sort to browse groups. Album sorting uses disc and track numbers when present. Newest added reverses SQLite insertion order. Choose More and Edit details to set a local display title, artist, album or version. Reset details returns to source metadata. The SQLite meta table holds labels and cached tags by permanent ID. The initial probe can take time on large libraries. Visible covers load separately and support embedded JPEG or PNG up to 3 MB. Locate file opens the normal importer. Exact bytes can reconnect a known ID, while a different encoding remains a separate recording.

Home offers explicit Resume. The native session records queue, position at roughly two-second intervals, mute, volume, shuffle and repeat. Online items reconnect from the start or live edge. In Now Playing, choose 15, 30 or 60 minutes or the end of a finite track. Personal TXT or LRC files up to 128 KB display as plain text and use WebView storage. Windows media commands use WebView Media Session and keyboard events. Device selection uses the CPAL device name. Devices with identical names cannot be distinguished. Reset compact positions applies on the next window creation.

The single Rodio output can overlap two local sinks for up to three seconds during sequential playback of songs longer than six seconds. Shuffle, repeat one and end-of-track sleep bypass automatic overlap. Volume leveling uses dynamic gain control. The two tone switches apply fixed high-pass and low-pass filters. These features are off by default. Radio requests ICY metadata and displays available stream titles. Station search supports country, language and tag filters.

Settings creates local snapshots in .runtime/backups via SQLite VACUUM INTO. Each includes WebView preferences. A restore checks SQLite integrity and restores lists, history, wishlist, saved membership and labels in a transaction while retaining additional source identities. Preference restoration and page reload follow separately. A pre-restore safety copy is retained. Backup files contain personal paths and listening data and share the storage device with the library. They do not contain audio or protect against loss of that device.

Run npm run test:listening for an isolated native restart and restore drill with silent fixtures. It exercises duration, editing, artist browsing, queue recovery, a crossfade transition, timer selection and backup recovery. The tests do not measure acoustic quality, prove gapless playback, wait out a real sleep interval, or test physical unplugging and headset controls.

## Phase 7 Smart Sync

In My Music, enable Smart Sync for saved folders. The default is off. With at least one saved folder, a check runs about three seconds after launch or enabling, then 15 minutes after each completed check while the main application is running. The timer shares the existing import lock and skips a turn when another scan is busy. Stop indexing interrupts a scan while keeping committed files. Disable the checkbox to stop scheduling. No online metadata checks are scheduled.

The native scan uses size and modification time to skip unchanged paths. New and changed files are hashed and indexed in batches of 32. Only exact hash associations restore a saved recording. During review, Locate file verifies the chosen file even when its timestamp and size match a known path. Different encodings and unknown legacy IDs without hashes cannot be verified this way. A replacement with unchanged size and modification time can escape an automatic scan. The recovery count uses the previous in-memory missing state, so moves detected and repaired within one scan can show as duplicates. Missing rows stay in the library and queue. Next and Previous bypass missing entries.

Check source on an indexed online row requests metadata for the saved provider ID and observes provider cooldowns. A successful check establishes directory eligibility only. Actual playback still rechecks permissions. Find other versions prepares a Discover query for review without sending it. Results retain separate identities.

Use npm run test:sync for the isolated filesystem and desktop journey, npm run test:providers for metadata and access changes, and npm run test:migration for recording identity regression coverage.

## Testing Phase 8

Run npm run test:native for silence, short input, unrelated audio, noisy offset and sample-rate conversion. Run npm run desktop:build followed by npm run test:detect for an isolated WebView2 test. The test profile substitutes detect-test.wav for the file dialog and disables live capture. The test checks consent controls, accessibility, a two-second noisy synthetic clip, cache reuse, no autoplay, corrupt input and link focus. The test:discovery harness covers supported link resolution.

With the app closed, detect-v1.sqlite3 in the active profile can be removed to rebuild the library fingerprint cache. Entries can persist after a source disappears. Only available library IDs are searched. The scan compares the complete query with same-length windows, so trim leading silence and avoid clips longer than the reference. Validate microphone permissions, output loopback, device loss and cancellation manually with authorized audio before release.

## Phase 9 checks on Windows

Run npm run check:desktop for a sequential local check of the debug and release builds, automated browser tests, isolated native harnesses, and Smart Detect benchmark. It uses Edge by default and expects a functioning Windows desktop, WebView2 and audio output. Run from a clean session with the development app closed. Avoid parallel Vite builds while testing the generated dist folder. The full check can take a while on an external drive.

- npm run benchmark:detect generates 99 synthetic 30-second noise files and a 90-second calibration fixture in an isolated profile, cancels one scan via Escape, then times a cold and a warm two-second lookup. Times include WebView actions, source checks and indexing. No live recording is involved.
- node scripts/benchmark-playback.cjs phase9 Forest measures five snapshots of the main and compact playback process tree. Repeat without concurrent compilation for comparisons.
- npm run desktop:release and npm run test:portable check the optimized executable separately. See RUST_DESKTOP.md for the portable data layout. The Windows CI job also builds and tests the portable profile. It publishes nothing.

Before public distribution, verify on a clean machine, validate microphone and loopback with consent, check permissions and device loss, review dependency notices, check installer and signing requirements, and do a manual screen reader pass. Windows validation does not establish macOS compatibility.

## Private Windows beta packaging

Keep the D: portable toolchain environment used in Build KaiSonic.cmd. Build debug and release first. Use the x64 Windows Python 3.12 interpreter for msilib. The installer scripts require that version and do not install dependencies. The packaging scripts refuse to replace an existing artifact.

1. Run npm run test:scale and npm run test:home-art. The scale harness generates 10,000 disposable short WAV files and timed SQLite migration, local search and favorites checks. It may consume over 1 GiB temporarily on exFAT even though each file contains only 844 bytes. It does not simulate fingerprinting full albums.
2. Run python scripts/check-manifest.py and python scripts/package-beta.py. The packaging script reads license files from the local vendor tree and emits a ZIP from six allowed entries. Check version labels before a future release.
3. Run node scripts/test-portable.cjs --zip. The test extracts a private copy, verifies welcome dismissal, test switch isolation, startup and wishlist persistence across relocation, then removes that test folder.
4. Run python scripts/build-beta-msi.py followed by python scripts/check-beta-msi.py. The latter verifies MSI metadata and compares all six payload files after administrative extraction. It does not install or uninstall the product. Keep these artifacts out of Git.
5. Follow Beta 0.3 - Tester Guide.md on a clean machine before distributing the installer. Review signing, dependency notices and the Windows WebView2 prerequisite separately before public release.
