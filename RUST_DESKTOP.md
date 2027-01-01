# KaiSonic for Windows — unified desktop

The Tauri app is the sole desktop version. Rust owns windows, file and folder dialogs, local media indexing and folder sync. React/TypeScript render the main, mini and Floating Island interfaces while Rust owns streaming audio decoding, native output, seeking and playback state. Compact windows relay commands to the main playback session, which controls one native worker. Audio position updates are sent only while playback is active or transport changes. An inactive output device is released after an eight-second pause and reopened on resume.

## Local build

1. Use an installed Windows Rust toolchain, native linker and WebView2, or the existing portable D: toolchain in .runtime.
2. Restore the locked frontend dependencies with npm ci.
3. Run Build KaiSonic.cmd. Build again after frontend edits.
4. Launch with Launch KaiSonic.cmd. This is a development build, not a portable distribution.

The D: exFAT workaround uses the local Cargo source directory populated from locked archive checksums and .runtime/tmp for compiler temporary files. Toolchains, generated files and personal data must stay outside Git.

## Data migration

On first use of the SQLite version, legacy library.json and existing rust-library.json are imported by recording ID, retaining source paths and unavailable records. Transactional SQLite migration markers prevent repeated import. Both old indexes remain intact. The exported legacy preference data at .runtime/legacy-migration/preferences.json is imported before React mounts, merging favorites, playlists, recent history and custom themes with current values. Existing scalar preferences are retained; the original legacy profile and export remain available for recovery. The retired source shell is archived locally, outside tracked source, for rollback.

SQLite stores music identity, sources, folders, favorites, playlists and ordered unique listening history in .runtime/kaisonic.sqlite3. Appearance preferences remain in the WebView profile. The local audio asset protocol is disabled; the native transport accepts recording IDs only. All music stays in the original folders. Both compact surfaces have independent glass and transparency options, including fully clear backgrounds. Reduced motion and conventional seek controls remain available.

## Verification

See DEVELOPMENT.md for unit, accessibility, native desktop, migration and fourteen-theme playback regression commands.

## Windows portable validation

Use npm run desktop:release for an optimized Windows build. This leaves the development launcher and .runtime library unchanged. For an internal test, copy only src-tauri/target/release/kaisonic.exe and the adjacent WebView2Loader.dll when present into an empty writable folder. The GNU build needs the DLL. WebView2 Runtime must be installed. Run npm run test:portable to check a disposable copy with its own database, restart it from another folder, and verify wishlist persistence and disabled test controls.

A portable build creates KaiSonic Data alongside its executable. Keep this folder private. It holds the library, backups, WebView settings, and caches. Music files remain in their original locations. Close the app before moving it, and keep KaiSonic Data when updating the executable. Never distribute the whole build directory. Local builds are unsigned and for testing.

## Private beta 0.3.0

The first Home visit offers file selection, Discover and Themes when there are no tracks, saved folders or playlists. Dismissing the invitation is remembered. Settings can reopen it for an empty library. Home displays embedded artwork when present. Opening an existing library reports progress during slower metadata checks.

The ZIP and MSI are separate unsigned Windows x64 test packages. Keep each data folder private. The app uses the KaiSonic Data folder next to its executable. The per-user MSI targets LocalAppData under Programs/KaiSonic Beta and creates a Start menu shortcut. It does not import the portable edition's data automatically. Original music files remain at their existing paths.

The local MinGW build now keeps the GCC endfile rule except for its optional default-manifest.o injection, so Tauri owns the manifest. The change applies to this project only. Python scripts/check-manifest.py reads both built executables as data and checks the Common Controls 6 dependency.
