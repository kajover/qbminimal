<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
    <img src="docs/logo-light.png" alt="qBittorrent" height="48">
  </picture>
</p>

# qbminimal

A minimal, phone-friendly Web UI for [qBittorrent](https://www.qbittorrent.org/), replacing its built-in browser interface. Built with React, TypeScript, Vite and Tailwind CSS.

> [!TIP]
> #### [▶ Try the live demo](https://kajover.github.io/qbminimal/?signedin)
> It runs in your browser on sample torrents.

## Screenshots

<p>
  <img src="docs/screenshots/desktop-table-filters.png" alt="The torrent table on a desktop with the filter sidebar beside it and the selected torrent's details below it" width="49%">
  <img src="docs/screenshots/desktop-table-filters-dark.png" alt="The same torrent table with the filter sidebar and details in dark mode" width="49%">
</p>

<p>
  <img src="docs/screenshots/desktop-cards.png" alt="The torrent list as cards on a desktop" width="49%">
</p>

<p>
  <img src="docs/screenshots/mobile-cards.png" alt="The torrent list as cards on a phone" width="200">
  <img src="docs/screenshots/mobile-table.png" alt="The torrent list as a table on a phone" width="200">
  <img src="docs/screenshots/mobile-cards-dark.png" alt="The torrent cards in dark mode on a phone" width="200">
</p>

## Features

- **Torrent list** as a table or cards, with columns you can move, resize, sort and filter. Quick even with thousands of torrents.
- **Filter sidebar** for statuses, categories, tags, trackers and saved views, and a **quick search** with wildcards.
- **Torrent details**: pieces, speed graph, files, trackers, peers and every per-torrent setting.
- **Bulk actions** from the selection bar or a right-click, and **Delete later** once a torrent has seeded enough.
- **Add torrents** from links or files, choosing which files to download first, and **create** them from files on the server.
- **RSS** feeds and download rules, **search** with qBittorrent's plugins, **logs** and **statistics**.
- **Every qBittorrent setting** your version has.
- **Made for phones and desktops**, with light and dark themes, keyboard shortcuts (press `?`) and notifications.
- **Accessible**: color-blind-safe colors, four text sizes and screen reader support.
- **Incognito mode** hides torrent names for screenshots.
- **Updates itself** with one click.

## Languages

English, [العربية](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/ar.json), [Български](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/bg.json), [中文（简体）](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/zh-Hans.json), [中文（繁體）](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/zh-Hant.json), [Čeština](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/cs.json), [Nederlands](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/nl.json), [Français](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/fr.json), [Deutsch](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/de.json), [Ελληνικά](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/el.json), [עברית](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/he.json), [हिन्दी](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/hi.json), [Magyar](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/hu.json), [Bahasa Indonesia](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/id.json), [Italiano](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/it.json), [日本語](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/ja.json), [한국어](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/ko.json), [فارسی](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/fa.json), [Polski](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/pl.json), [Português (Brasil)](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/pt-BR.json), [Português (Portugal)](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/pt.json), [Română](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/ro.json), [Русский](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/ru.json), [Español](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/es.json), [Svenska](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/sv.json), [ไทย](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/th.json), [Türkçe](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/tr.json), [Українська](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/uk.json), [Tiếng Việt](https://github.com/kajover/qbminimal/edit/main/src/i18n/locales/vi.json).

The app follows your browser's language, or pick one under **Settings > App > Appearance**. Most translations were made by machine: click a language above to correct it on GitHub, no programming needed. [CONTRIBUTING.md](CONTRIBUTING.md#translations) has the few rules and how to add a language.

## Requirements

qBittorrent 5.0 or newer. A few features need 5.1 to 5.3 and stay hidden or say so on older versions.

## Installing

1. Download `qbminimal-release.zip` from the [latest release](https://github.com/kajover/qbminimal/releases/latest).
2. Unzip it. You get a folder named `qbminimal` with a `public` folder inside it.
3. Copy the `qbminimal` folder to the computer that runs qBittorrent.
4. In qBittorrent, open **Tools > Options > Web UI**, turn on **Use alternative Web UI**, and set **Files location** to the `qbminimal` folder. Choose the folder that contains `public`, not `public` itself.
5. Open the Web UI address in your browser and sign in with your qBittorrent username and password.

### Updating

Click **Install update** under **Settings > App > About**, then reload the page. qBittorrent downloads the new version from GitHub and removes the old one.

Or by hand: replace the contents of the `qbminimal` folder with the new release, restart qBittorrent, and reload the page.

## Development

Needs Node.js 26 or newer.

```bash
npm install
npm run demo   # on sample data: open http://localhost:5173/?signedin
npm run dev    # against your qBittorrent at localhost:8080
npm run check  # all checks
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the rest: where things are, translations, and building a release.

## Credits

qbminimal is influenced by [qbitWebber](https://github.com/ksuaning-au/qbitWebber), the project it started from, and by [qui](https://github.com/autobrr/qui), whose UI/UX inspired qbminimal's.

Third-party components and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

qbminimal is free software under the [GNU General Public License v3.0](LICENSE).
