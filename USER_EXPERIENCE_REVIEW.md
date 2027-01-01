# KaiSonic user experience review and feature backlog

Reviewed after the Phase 6 build (version 0.2.0). This is an expert walkthrough of the running Windows app, not a study with multiple users. The findings below are proposals; the audit did not implement them.

## Main recommendation

Do a focused usability and collection-management pass before adding more providers or starting Smart Sync. The main gaps are preserving a listener's place, making playlists straightforward, and making the difference between a library, history and a playback queue clear.

## Implementation progress after approval

The user approved working through this backlog before Phase 7. The first usability batch now implements:

- UX-01: retained Discover query, results and source filters during navigation; cached filter changes and explicit Clear search.
- UX-02: independent page scroll restoration and predictable main-content focus.
- UX-03: correct view/playlist counts, named playlist headings, clear empty states and Add songs. Totals use known durations and indicate incomplete timing.
- UX-04: a genuinely empty initial queue; Play next, Add to queue, reorder, remove, Clear upcoming and Play queue. Ordinary song playback does not implicitly mix in live stations.
- UX-05: direct Save, Favorite, playlist and queue actions from results without audio fetching. Existing indexed recordings can be organized offline; stream permissions are still rechecked for playback.
- UX-06: explicit saved membership plus local, saved-song, saved-station, favorite, history, missing and all-indexed views. Existing sources and permanent IDs remain intact.
- Playlist rename, duplicate, bulk add, ordering, delete confirmation and undo.
- Title/source sorting, multi-select and bounded list rendering. Artist, album, insertion order and duration are available.
- Action menus close after use, support Escape and do not stack over each other. The sidebar now describes offline local playback accurately.

## Daily listening update

The original review below describes the earlier app. My Music now reads tags and art, edits display details, browses artists and albums, filters saved online music and supports bulk playlist removal. Newest added follows recording insertion order. Locate file uses the existing exact-content import process. Reconnect drives and choose Sync folders to recover matching files. Stop indexing keeps completed imports.

Home offers resume and playlist pins. Discover remembers recent text searches and supports song and station filters. Select Radio Browser for country, language or genre searches. Now Playing shows station titles when supplied through ICY, accepts personal text or LRC files and offers sleep controls. Settings has audio outputs, automatic gain control, bass and treble cuts, local crossfade, compact position reset and backup recovery. Themes has a preview and gesture help.

Device and media key support depends on the Windows host. Leveling is dynamic and tone controls are fixed filters. Sample-perfect gapless playback, a full graphic equalizer, synchronized lyric highlighting and background folder monitoring are outside the verified behavior. See DEVELOPMENT.md for limits and test coverage.

## What I walked through

- Home: favorites, an empty playlist, recommendations and the bottom player.
- My Music: the existing 41-record library, source labels, the playlist selector and an empty playlist.
- Now Playing before selecting a track: theme presentation and the queue.
- Discover: a normal `jazz` metadata search, returned results, source filters, and navigating away and back.
- Themes: navigation from a scrolled Settings page, theme choices and Theme Studio. The saved Night theme was retained.
- Settings: appearance, transparency, compact-window behavior and About.
- Local playback: briefly played an existing local recording, then paused it at about 11 seconds.
- Mini Player and Floating Island: native minimize transitions, readability, controls, and restoring Main.

No online result was played. The online search fetched metadata only. No favorites, playlists, wishlist entries, theme or transparency preferences were edited. The library filter was restored to All tracks, and the app was left on Home with local playback paused. Normal recent-history behavior can reflect the local playback.

## Fix first: observed friction

| ID | Observation | What a listener needs | Acceptance check | Effort |
| --- | --- | --- | --- | --- |
| UX-01 | Leaving Discover and returning clears the query and results. I searched for jazz, visited Settings/Themes, then returned to a blank search. | Preserve the current search, source filter and results during navigation. Let the user explicitly refresh or clear them. | Search, open another page and return: the query/results remain, without another provider request. | Small-medium |
| UX-02 | Scrolling Settings down and selecting Themes opens Themes partway down, with its heading and first choices offscreen. | Page-specific scroll positions and predictable focus. A newly opened page should start at its heading. | Scroll Settings to its bottom, open Themes: its heading is visible. Returning to a previously visited page restores that page's own position. | Small |
| UX-03 | Selecting a zero-track playlist still shows `Tracks (41)`, `No matching tracks`, and `Try another search`. The obvious playlist action is Delete playlist. | A dedicated playlist heading, the actual playlist count and duration, and an Add songs action. | An empty playlist says `0 songs` and explains how to add songs. All tracks/favorites/playlist counts reflect the visible collection. | Small-medium |
| UX-04 | Before any song is selected, Now Playing says Nothing playing while the entire library is labelled Queued. The visible queue has no reorder, remove, Play next or Clear controls. | A truthful Up next queue, separate from the library, with deliberate queue actions. | At first launch the queue is empty unless an explicit session is restored. Add/reorder/remove operations affect the queue, not library records. | Medium |
| UX-05 | Discovery results provide Play, but no direct Save, Favorite, Add to playlist or Add to queue action. | Build a collection without starting playback. | Save a search result or add it to a playlist while another local track keeps playing; no audio is fetched for the save action. | Medium |
| UX-06 | My Music is a single flat list mixing local recordings, provider songs and live stations. The UI does not distinguish deliberately collected items from previously tried sources. | Clear collection semantics: Saved music, Local files, Stations and History. Keep permanent identities internally even when an item is not in the user's collection. | A user can browse local files or saved stations directly, and trying a source does not imply saving it to a collection. Existing favorites/history/IDs survive the change. | Medium-large |

These are usability priorities, not claims of crashes or lost files.

## Daily-use features worth adding next

| Priority | Feature | User value and suggested scope |
| --- | --- | --- |
| High | Artist, album and artwork information | Library rows currently show a title and source, with a generic note icon. Read available embedded tags/artwork and retain useful provider metadata. Add artist/album views and duration; use honest fallbacks when metadata is absent. Keep display overrides in the database by default. |
| High | Sorting, filtering and selection | Sort by title, artist, album, date added and duration. Filter local/online/live/missing. Add multi-select for adding songs to playlists or a queue. |
| High | Complete playlist editing | Rename, reorder, multi-add/remove, duplicate and show total duration. Provide clear confirmation/undo for destructive edits; removing from a playlist must not delete original files. |
| High | Explicit song, station and version labels | Keep live radio distinct from songs. Make original/remix/live/cover distinctions visible when metadata supports them, without claiming title similarity proves the same recording. |
| High | Search results that support decisions | Keep the query/filter controls and Save search action easy to reach on long lists. Offer Songs/Stations content filters, useful artist/duration details, and recent searches. Avoid requiring users to understand provider names to find a type of content. |
| High | Resume the previous listening session | Remember the selected track, position, queue, volume, shuffle/repeat and compact-window position. Offer Resume rather than automatically starting an online stream at launch. |
| High | Backup and restore | A simple device-local backup of favorites, playlists, wishlist, theme preferences and source references. Restore without moving or duplicating original music. |
| High | Missing-file recovery | Clear Locate file / Reconnect drive / Sync folder actions and a readable explanation of what is missing. Preserve favorites and playlists throughout recovery. This fits the planned Smart Sync work. |
| Medium | Sleep timer | Stop after 15/30/60 minutes or at the end of the current track. Particularly useful for live radio and bedtime listening. |
| Medium | Media keys and shortcut help | Support standard headset/keyboard media controls and Windows media integration. Document keyboard controls in the app and avoid stealing shortcuts while typing in search. |
| Medium | Output-device control | Speaker/headphone selection and graceful device disconnection. Respect system mute/volume settings and show a useful device error rather than appearing to play silently. |
| Medium | Import/sync feedback | A clear summary of added, duplicate, skipped and missing files; progress and cancellation where practical. Keep folder watching optional and efficient. |

## Later enhancements, after the core workflow feels right

- Album transitions: test uninterrupted album playback across supported local formats; offer optional crossfade. Decoder trimming support alone does not establish seamless transitions between separate tracks.
- Optional equalizer and loudness normalization, measured against the low CPU/RAM goal. Avoid mandatory full-library analysis at startup.
- A clearer Home empty state: explain when local recommendation data is insufficient, and offer a useful next action. Pin favorite playlists without filling Home with sources merely tried.
- Radio browsing by country, language and genre; broadcaster-provided current-program/track information when available. Directory eligibility should not be presented as a guarantee that a station is currently reachable.
- Theme journey previews and a small first-use explanation of artwork gestures. Preserve the conventional accessible timeline and the animation toggle.
- Remember compact-window positions, provide Reset position, and consider adjustable text size without expanding the Island by default.
- Optional lyrics from user-provided files or sources with appropriate permission. This needs a suitable source before promising catalogue coverage.
- Rename Profile & Settings to Settings unless a useful local profile feature is added. Clarify the sidebar wording so Offline describes local playback rather than online discovery.

## What is already useful and should stay

- One shared transport across Main, Mini and Island, with pause state and timeline visible in the compact surfaces.
- Local playback independent of discovery and an explicit online search/play action.
- Favorites and playlist cards on Home, separate from listening history.
- Available results above collapsed unavailable results.
- Theme variety, independent transparency settings, keyboard-accessible controls and reduced-motion support.
- Permanent recording IDs and source labels rather than pretending that matching titles establish recording equivalence.

## Suggested implementation order

1. Navigation state, scroll/focus behavior, playlist counts and empty states (UX-01 to UX-03).
2. Real queue editing and direct Save/Add to playlist actions (UX-04 and UX-05).
3. Library metadata, content filters and explicit collection/history semantics (UX-06 plus the highest-value library features).
4. Session resume, backup/recovery, media controls and sleep timer.
5. Then expand Smart Sync and optional audio/visual extras, guided by actual listening feedback.

Keep each group reviewable and verify it with short user journeys, not only component tests. For example: find a song, save it without playing, add it next, switch pages, return to the same results, minimize, and resume later.

## Limits of this review

The walkthrough used the current Windows window size and the saved Night theme. It did not perform destructive edits, a restore drill, device unplugging, a full screen-reader assessment, cross-platform testing, or online-audio quality comparison. Earlier Phase 6 automated checks cover all fourteen theme surfaces and accessibility regressions; that is separate from this manual walkthrough. Suggestions here are not validated demand from a user study.

## Reference patterns

These are examples of familiar playback workflows, not proposals to integrate paid services:

- [Spotify Play Queue](https://support.spotify.com/us/article/play-queue/) documents adding, reordering, removing and clearing queued items.
- [Apple Music Playing Next on Windows](https://support.apple.com/en-gw/guide/music-windows/musb1e6d1c76/windows) documents choosing what plays next and reordering the list.
- [Apple Music Playback settings on Windows](https://support.apple.com/en-ca/guide/music-windows/musdf855a1b/windows) provides reference examples for optional crossfade and consistent playback volume.

## Listener walkthrough after Phase 9

Reviewed Home, My Music, Discover and playback on Windows with an isolated test library. This was a single reviewer walkthrough with synthetic fixtures. It does not measure music catalog coverage or recognition accuracy on commercial recordings.

### What works

- The compact controls and permanent bottom player keep listening available while navigating. The gold accent and dark surfaces are consistent in the default theme.
- Local playback and organization work independently of online services. Metadata previews and explicit playback are useful when several recordings have similar names.
- Playlist names and favorites are visible on Home. Pinned playlists rise to the top without adding another line of text.

### Changes from this review

- When there are unplayed recommendations and no favorites or playlists, Home shows playable cards first. Artist names appear when present. Long playlist names have a tooltip.
- Track actions use a three-dot button with an accessible song-specific name. The menu chooses the side with more room when needed and scrolls inside the available space. Escape returns focus and clicking elsewhere closes it.
- My Music has one saved-folder count and shorter Smart Sync guidance.
- Discover puts the query before the filters. Switching sources resets incompatible result filters. Changing to an unsearched provider prompts a search. Offline local requests do not use the online cooldown, and clearing the search returns focus to the field.

### Remaining tradeoffs

The initial view of a large library still devotes substantial space to folder and playlist controls. A collapsible management area is worth testing with frequent listeners before hiding any controls by default. Recommendations currently use title words and listening history. Artist and album context could improve them once libraries have reliable tags. Smart Detect only recognizes imported recordings, and a catalog suggestion alone does not establish playback availability.
