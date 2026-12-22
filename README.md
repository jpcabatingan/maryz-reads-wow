# maryz-reads-wow

A personal reading app that works offline: PDFs and EPUBs, highlights and a notebook beside the page.

It is at phase 1, a test app with seven checks that show whether the risky parts work on a real laptop and tablet.

## Run it

```sh
npm install
npm run dev      # the app, without offline support
npm test
npm run build && npm run preview   # the app as it will be published, with offline support
```

Pushing to `main` publishes to https://jpcabatingan.github.io/maryz-reads-wow/.

## Where things are

| Folder | Job |
| --- | --- |
| `src/checks` | The seven checks and how they are judged |
| `src/import` | File fingerprints, opening and cleaning EPUBs |
| `src/reader-pdf` | Drawing PDF pages and their selectable text |
| `src/reader-epub` | Showing EPUB chapters |
| `src/store` | The on-device database |

This repository is public. Never commit books, notes, backups or keys.
