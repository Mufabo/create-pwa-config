# create-pwa-config

An interactive command-line script that generates the files needed to turn a
static GitHub Pages or Codeberg Pages site into an installable, offline-capable
Progressive Web App.

It is a single file with no dependencies and needs Node.js 18 or newer.

## Usage

Run it from the root folder of your site:

```sh
node path/to/create-pwa-config.js
```

It asks for the hosting platform, repository, app name, colors, display mode,
icon and the files to cache. Press Enter to accept the default shown in
parentheses.

## Output

| File | Purpose |
| --- | --- |
| `manifest.webmanifest` | Name, icon, colors and display mode, which make the site installable |
| `sw.js` | Service worker that caches the listed files for offline use |
| `pwa-snippet.html` | Tags and registration script for your `index.html` |
| `PWA-README.md` | Next steps for your specific site |

Existing files with these names in the output directory are overwritten without
asking. If the directory contains an `index.html`, the script offers to insert
the snippet for you. Do this only once, since a second run inserts it again.

## Afterwards

- Add an icon at the path you entered. The script does not create one.
- Make sure every file listed under `URLS` in `sw.js` exists. If one is
  missing, the service worker fails to install.
- Bump `VERSION` in `sw.js` whenever a cached file changes. Otherwise
  returning visitors keep getting the old version.

## Known limitations

- **Sites at the domain root:** for a `<username>.github.io` repository, the
  suggested base path is wrong. Enter `/` instead.
- **Codeberg Pages:** the script assumes `https://<repo>.codeberg.page/`. For a
  site at `https://<username>.codeberg.page/<repo>/`, enter `/<repo>` as the
  base path and correct the `canonical` URL in the generated HTML by hand.

## Credits

Based on Christian Heilmann's
[github-page-pwa](https://github.com/codepo8/github-page-pwa) template and his
post [Turning a GitHub page into a Progressive Web App](https://christianheilmann.com/2022/01/13/turning-a-github-page-into-a-progressive-web-app/).
