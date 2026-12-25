![PatchDeck — Oncilla Digital Archive, illustrative cover](docs/brand/cover.jpg)

<p align="center"><img src="docs/cover.svg" alt="PatchDeck: a local-first code review desk" width="100%"></p>

**[Open the app online →](https://oncillaa.github.io/apps/patchdeck/)** · [Downloads](https://github.com/Oncillaa/patchdeck/releases) · [All 15 portable tools](https://github.com/Oncillaa/oncilla-offline-studio/releases/tag/v1.1.0)

# PatchDeck

**Review a change without opening the whole repository.** Drop into a unified diff, read one hunk at a time, mark files reviewed and leave a portable report. No account, packages, remote API, or build step.

[Русский →](README.ru.md) · [Sample patch](examples/reading-list.diff) · [Actual desktop screenshot](docs/desktop.png) · [Mobile screenshot](docs/mobile.png)

## Try it in a minute

With **Node.js 20+**:

```sh
npm start
```

Open **http://127.0.0.1:4173/**. The included reading-list patch is already open; no install or sample repository needed. For a real change, run this inside your own Git repository:

```sh
git diff --no-color --no-ext-diff --output=changes.diff
```

This captures **unstaged changes to tracked files**. For staged changes, add `--cached`. A clean working tree produces an empty file. In PatchDeck, choose **Import patch**, pick the file, and press **Review patch**. You can paste a unified diff instead.

![PatchDeck desktop, synthetic reading-list change.](docs/desktop.png)

## One review, from start to finish

1. **Find a file.** Search the path or filter added, modified, deleted, renamed, reviewed or open files. The summary counts the entire patch; the reader follows your current filter.
2. **Walk its hunks.** Switch between the full diff and changed rows, with original and new line numbers. Long lines scroll sideways. Large hunks are paged in batches of 100 displayed rows.
3. **Record the decision.** Add a note to the whole file or a particular hunk. Mark individual files reviewed.
4. **Take it with you.** Markdown is easy to share. JSON can reopen the review: import the original patch, expand **Restore notes from a previous JSON export** and select its report. The exact decoded patch text must match, including line endings. On HTTPS or localhost the standard Web Crypto digest identifies the patch. It is not a signature.
5. **Use your language.** English and Russian are built in. The initial language follows the browser; the header switch never changes your notes. Add `?lang=ru` or `?lang=en` to choose a language on entry.

## What stays private

Patch text never goes to a server, and is never executed, applied or resolved to a local path. File names, code and notes are treated as text. Your review lives **only in memory**: export before refreshing or closing. Exported reports contain file names, locations, decisions, notes and the patch fingerprint; they omit source lines. **Notes and file names can still contain secrets.** Inspect the report before sharing. PatchDeck is not a secret scanner or an approval system.

The host serves the app's static files and can observe ordinary page visits. To keep even the page visit local, use the loopback server above; the app works without an Internet connection. The app does not cache private inputs or sync across devices. Offline storage is **off by default**. For repeat offline use on HTTPS or localhost, open **? → Enable offline**. The scoped service worker caches only the public app shell, icons and synthetic fixture. No patch, note, report, URL query, or repository is stored. To remove it, choose **? → Remove offline files**, then close the tab. Browser or OS menus may also offer installation or removal of the app icon; these controls vary by platform.

## Format and limits

| Reads | Outside scope |
|---|---|
| Two-way Git unified diffs; ordinary `---` / `+++` text diffs | Combined merge diffs, copy records, word/color diffs, and patch application |
| Context, new/deleted files, two-side line numbers, no-newline markers | Full-repository browsing, syntax trees, semantic review, remote pull requests |
| Rename and permission metadata; binary change indication | Binary content decoding, arbitrary encodings; files must be UTF-8 |

Input: up to **2 MiB**, **25,000 lines**, **300 files**, **4,000 hunks**, at most **12,000 UTF-16 code units** per line. Notes: 4,000 code units each, 160,000 total. A JSON review import is limited to 4 MiB. This is a deliberately bounded review tool, not a fully general implementation of Git's parser.

## Run and verify

- `npm test`: Node's built-in runner covers parsing, size limits, review exports, exact-patch restoration, translation and a real disposable Git fixture when Git is installed. No dependency installation required.
- `python tests/browser_smoke.py`: optional Chromium acceptance test; requires separately installed Python Playwright and its Chromium, or a Chromium executable via `PATCHDECK_CHROMIUM`. Set `PATCHDECK_SCREENSHOTS=1` to regenerate the two screenshots. The test starts its own loopback server at a nested path and checks Chromium installability, cache contents, offline navigation and removal.
- Deploy to static hosting with relative paths. For a lean upload use `index.html`, `src/`, `docs/mark.svg`, `icons/`, `manifest.webmanifest` and `sw.js`. Increment the shell version in `sw.js` when shipping updated runtime files. The shipped local server exposes only its public runtime allowlist (and the synthetic .diff). No API credentials, write access or application server required.
- The mobile screenshot comes from Chromium with a **390 × 844** touch viewport. Physical Android, iOS/Safari and assistive-technology hardware were not tested.

[MIT license](LICENSE). All demo changes and graphics in this repository are synthetic and original.
