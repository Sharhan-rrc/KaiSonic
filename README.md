# KaiSonic

**Your music. Your space. Your sound.**

KaiSonic is an open-source, customizable desktop music player being developed for Windows and macOS by Sharhan Kaji (Kaiser).

## Project status

Early development. KaiSonic uses a single Windows Tauri desktop application with a shared React/TypeScript interface and one native Rust audio engine. No production release is available yet.

Build with Build KaiSonic.cmd and launch with Launch KaiSonic.cmd. See [Development](DEVELOPMENT.md) and the [architecture roadmap](ARCHITECTURE.md).

## Features and roadmap

- Permanent SQLite local music library, stable recording IDs, offline source recovery, manual scans and optional Smart Sync for saved folders
- Home, Discover, Themes, My Music, and Settings
- Embedded tags and cover art, editable display details, album and artist browsing, playlist durations and pinned playlists
- Resume on Home, sleep timer and local lyrics in Now Playing, device selection, optional tone filters, volume leveling and local crossfade
- On-device library and preference snapshots with a safety copy before restoration
- Optional free Audius and Radio Browser discovery, with explicit online playback, rechecked public-access permissions, provider-labeled recordings, no paid API keys, and no offline music downloads (radio broadcasts may include their own ads; online seeking is not supported yet)
- Unified local-first search, supported Audius/Radio Browser Paste & Play, clear provider errors, and a device-only wishlist of searches
- Preserved search/navigation state, explicit saved collections, filtered/sorted library views, playlist editing with undo, and an editable playback queue
- Persistent playback controls, including play/pause, seek, volume, shuffle, repeat one/all, and queue management
- Fourteen visual themes, including Vinyl, Forest, Aurora, Black Hole, Cinema and Sunset, with playback-driven artwork and a single conventional seek bar per player surface
- Theme customization and community theme sharing
- Mini-player and a movable Floating Island shown when the main window is minimized
- Accessibility-first keyboard navigation, visible focus states, readable contrast, screen reader labels, and reduced motion support
- Optional visualizers and mini-games

## Contributing

You are welcome to fork the repository and build your own version under the MIT License. To contribute to the official project, create a branch in your fork, make and test your changes, and open a pull request against main. The official maintainer, @Sharhan-rrc, reviews contributions before merging. Please include a description of changes, tests, and accessibility considerations.

## License

MIT License — Copyright (c) 2026 Sharhan Kaji (Kaiser). See [LICENSE](LICENSE). Third-party music, visual assets, dependencies, and trademarks may have independent rights and licenses; their inclusion is not authorized by the KaiSonic software license.

## Smart Detect

In the desktop app, import songs into My Music and open Discover → Smart Detect. Choose a clip at least 1.5 seconds long. KaiSonic checks the first 12 seconds against the first 10 minutes of each available local song. A likely match shows a time in the song. Select Play match to listen. Short, quiet, repetitive or heavily edited clips can be hard to distinguish.

For live sound, select Microphone or Windows System audio and press Start 8-second recording with permission from anyone who may be heard. Stop detection cancels the request. Captured audio stays in memory. Only library fingerprints are cached on disk. The first scan can take time.

Identify a link focuses the existing search box. Paste an Audius track or Radio Browser station link and press Search for an online metadata preview. Audio identification works offline and covers only imported recordings.
