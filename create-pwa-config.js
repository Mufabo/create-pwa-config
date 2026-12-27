#!/usr/bin/env node
/**
 * create-pwa-config.js
 *
 * Interactively generates the files needed to turn a static GitHub Pages
 * (or Codeberg Pages) site into an installable, offline-capable Progressive
 * Web App, following the approach described by Christian Heilmann:
 * https://christianheilmann.com/2022/01/13/turning-a-github-page-into-a-progressive-web-app/
 * (based on his template: https://github.com/codepo8/github-page-pwa)
 *
 * It creates:
 *   - manifest.webmanifest   (installability: name, icons, colors, display)
 *   - sw.js                  (service worker: caches files for offline use)
 *   - pwa-snippet.html       (the <head> links + registration script to
 *                             paste into your existing index.html)
 *   - PWA-README.md          (what changed and how to test it)
 *
 * If an index.html file is found in the target directory, it also offers
 * to insert the snippet automatically (before </head> and before </body>).
 *
 * Usage:
 *   node create-pwa-config.js
 *
 * Requires Node.js 18+ (uses the built-in readline/promises module).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');
const { stdin: input, stdout: output } = require('process');

const rl = readline.createInterface({ input, output });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function ask(question, defaultValue) {
  const suffix = defaultValue !== undefined && defaultValue !== ''
    ? ` (${defaultValue})`
    : '';
  const answer = (await rl.question(`${question}${suffix}: `)).trim();
  return answer === '' ? defaultValue : answer;
}

async function askChoice(question, choices, defaultValue) {
  const list = choices.join('/');
  while (true) {
    const answer = await ask(`${question} [${list}]`, defaultValue);
    if (choices.includes(answer)) return answer;
    console.log(`  Please enter one of: ${list}`);
  }
}

async function askYesNo(question, defaultValue) {
  const def = defaultValue ? 'Y/n' : 'y/N';
  const answer = (await ask(`${question} (${def})`, '')).toLowerCase();
  if (answer === '') return defaultValue;
  return answer.startsWith('y');
}

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'app';
}

function ensureLeadingSlash(p) {
  if (p === '' || p === '/') return '/';
  return p.startsWith('/') ? p : `/${p}`;
}

function ensureTrailingSlash(p) {
  return p.endsWith('/') ? p : `${p}/`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('\nPWA config generator for GitHub Pages / Codeberg Pages');
  console.log('--------------------------------------------------------');
  console.log('Press Enter to accept the suggested default at each step.\n');

  // --- Hosting platform -----------------------------------------------
  const platform = await askChoice(
    'Where is this hosted?',
    ['github', 'codeberg'],
    'github'
  );

  const usernameLabel = platform === 'github' ? 'GitHub username/org' : 'Codeberg username/org';
  const username = await ask(usernameLabel, 'yourusername');
  const repo = slugify(await ask('Repository name', 'my-app'));

  // --- Base path ---------------------------------------------------------
  // GitHub project pages are served under /<repo>/, but a user/org page
  // repo named <username>.github.io is served at the domain root.
  // Codeberg Pages serves each repo at its own "<repo>.codeberg.page"
  // subdomain (root path), except for the special "pages" repo which is
  // served at "<username>.codeberg.page".
  let suggestedBasePath;
  if (platform === 'github') {
    suggestedBasePath = repo === `${username}.github.io` ? '' : `/${repo}`;
  } else {
    suggestedBasePath = '';
  }

  console.log(
    platform === 'github'
      ? '\nGitHub project pages are normally served at /<repo>/, so the base path\nusually matches your repo name. A repo named "<username>.github.io" is\nserved at the domain root instead.'
      : '\nCodeberg Pages serves each repository at its own "<repo>.codeberg.page"\nsubdomain, so the base path is normally empty (root).'
  );
  let basePath = await ask('Base path (blank for root)', suggestedBasePath);
  basePath = basePath === '/' ? '' : basePath.replace(/\/$/, '');
  basePath = basePath === '' ? '' : ensureLeadingSlash(basePath);

  const siteRoot = ensureTrailingSlash(basePath || '/');
  const siteUrl =
    platform === 'github'
      ? `https://${username}.github.io${siteRoot}`
      : `https://${repo}.codeberg.page${siteRoot}`;

  // --- App identity --------------------------------------------------
  const appName = await ask('App name', repo.replace(/-/g, ' '));
  const shortName = await ask('Short name (max ~12 chars, shown under icon)',
    appName.length > 12 ? appName.slice(0, 12) : appName);
  const description = await ask('Short description', `${appName} — a Progressive Web App`);

  // --- Appearance ------------------------------------------------------
  const backgroundColor = await ask('Background color (splash screen)', '#ffffff');
  const themeColor = await ask('Theme color (browser UI / status bar)', '#ffffff');
  const display = await askChoice(
    'Display mode',
    ['standalone', 'fullscreen', 'minimal-ui', 'browser'],
    'standalone'
  );

  // --- Icon -------------------------------------------------------------
  const iconPath = await ask('Icon path (relative to base path)', 'img/icon.png');
  const iconSize = await ask('Icon size (square, e.g. 512x512)', '512x512');

  // --- Service worker / caching ------------------------------------------
  const cachePrefix = await ask(
    'Cache name prefix (change when you rename the app)',
    `${slugify(shortName || appName)}_`
  );
  const cacheVersion = await ask('Initial cache version', 'version_01');
  const filesToCacheRaw = await ask(
    'Files to cache for offline use (comma-separated, relative paths)',
    'index.html,css/styles.css,js/app.js'
  );
  const filesToCache = filesToCacheRaw
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);

  // --- Output directory ---------------------------------------------------
  const outDir = await ask('Output directory', '.');
  await fs.promises.mkdir(outDir, { recursive: true });

  // -------------------------------------------------------------------
  // Build file contents
  // -------------------------------------------------------------------

  const manifestPath = `${basePath}/manifest.webmanifest`;
  const swPath = `${basePath}/sw.js`;
  const iconFullPath = `${basePath}/${iconPath.replace(/^\//, '')}`;

  const manifest = {
    name: appName,
    short_name: shortName,
    description: description,
    scope: siteRoot,
    start_url: siteRoot,
    background_color: backgroundColor,
    theme_color: themeColor,
    display: display,
    icons: [
      {
        src: iconFullPath,
        type: iconPath.endsWith('.svg') ? 'image/svg+xml' : 'image/png',
        sizes: iconSize,
      },
    ],
  };

  const swContent = `// Service worker generated by create-pwa-config.js
// Based on https://github.com/codepo8/github-page-pwa

// Change this if you move the app to a different base path.
var GHPATH = '${basePath}';

// Cache name prefix — change this if you rename the app.
var APP_PREFIX = '${cachePrefix}';

// The cache version. Bump this (version_02, version_03…) every time you
// change any of the cached files, or users will keep getting old files!
var VERSION = '${cacheVersion}';

// The files to make available offline. Add more paths as your app grows.
var URLS = [
${[`\`\${GHPATH}/\``, ...filesToCache.map((f) => `\`\${GHPATH}/${f}\``)]
  .map((line) => `  ${line}`)
  .join(',\n')}
];

var CACHE_NAME = APP_PREFIX + VERSION;

self.addEventListener('install', function (evt) {
  evt.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(URLS);
    })
  );
});

self.addEventListener('activate', function (evt) {
  evt.waitUntil(
    caches.keys().then(function (keyList) {
      return Promise.all(
        keyList.map(function (key) {
          if (key.indexOf(APP_PREFIX) === 0 && key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
});

self.addEventListener('fetch', function (evt) {
  evt.respondWith(
    caches.match(evt.request).then(function (cachedResponse) {
      return cachedResponse || fetch(evt.request);
    })
  );
});
`;

  const headSnippet = `<!-- Add inside <head>, alongside your existing tags -->
<link rel="canonical" href="${siteUrl}" />
<link rel="manifest" href="${manifestPath}">
<meta name="theme-color" content="${themeColor}">`;

  const bodySnippet = `<!-- Add near the end of <body>, after your other scripts -->
<script>
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(
      '${swPath}',
      { scope: '${siteRoot}' }
    );
  }
</script>`;

  const snippetFile = `${headSnippet}\n\n${bodySnippet}\n`;

  const readme = `# PWA setup for ${appName}

Generated by \`create-pwa-config.js\`, based on Christian Heilmann's
[github-page-pwa](https://github.com/codepo8/github-page-pwa) template and
[blog post](https://christianheilmann.com/2022/01/13/turning-a-github-page-into-a-progressive-web-app/).

## Hosting details

- Platform: **${platform === 'github' ? 'GitHub Pages' : 'Codeberg Pages'}**
- Repository: \`${repo}\` (owner: \`${username}\`)
- Site URL: ${siteUrl}
- Base path: \`${basePath || '/'}\`

## Files generated

- \`manifest.webmanifest\` — installability metadata (name, icons, colors).
- \`sw.js\` — service worker that caches the files listed below for offline use.
- \`pwa-snippet.html\` — HTML to paste into your \`index.html\`.

## What to do next

1. Copy \`manifest.webmanifest\` and \`sw.js\` to the root of your published
   site${basePath ? ` (i.e. into your \`${repo}\` repo's published folder)` : ''}.
2. Make sure an icon exists at \`${iconFullPath}\` (size ${iconSize}).
3. Open your \`index.html\` and paste the contents of \`pwa-snippet.html\`:
   the \`<link>\`/\`<meta>\` tags into \`<head>\`, and the \`<script>\` block near
   the end of \`<body>\`.
4. Make sure every file listed in \`URLS\` inside \`sw.js\` actually exists:
   ${filesToCache.map((f) => `\`${f}\``).join(', ')}.
5. Commit and push${platform === 'github' ? ' (this triggers the Pages build)' : ''}.
6. Visit ${siteUrl} in Chrome/Edge — you should see an install icon in the
   address bar, and the page should keep working with the network off.

## Updating the app later

Whenever you change any cached file, bump \`VERSION\` in \`sw.js\`
(e.g. \`version_02\`) — otherwise returning visitors keep getting the old
cached files.
`;

  // -------------------------------------------------------------------
  // Write files
  // -------------------------------------------------------------------

  const write = async (name, content) => {
    const dest = path.join(outDir, name);
    await fs.promises.writeFile(dest, content, 'utf8');
    console.log(`  wrote ${dest}`);
  };

  console.log('\nWriting files...');
  await write('manifest.webmanifest', JSON.stringify(manifest, null, 2) + '\n');
  await write('sw.js', swContent);
  await write('pwa-snippet.html', snippetFile);
  await write('PWA-README.md', readme);

  // -------------------------------------------------------------------
  // Offer to patch an existing index.html
  // -------------------------------------------------------------------

  const indexPath = path.join(outDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    const patch = await askYesNo(
      `\nFound ${indexPath} — insert the manifest link and service worker script automatically?`,
      true
    );
    if (patch) {
      let html = await fs.promises.readFile(indexPath, 'utf8');
      if (html.includes('</head>')) {
        html = html.replace('</head>', `${headSnippet}\n</head>`);
      } else {
        console.log('  No </head> tag found — please add the head snippet manually.');
      }
      if (html.includes('</body>')) {
        html = html.replace('</body>', `${bodySnippet}\n</body>`);
      } else {
        console.log('  No </body> tag found — please add the body snippet manually.');
      }
      await fs.promises.writeFile(indexPath, html, 'utf8');
      console.log(`  patched ${indexPath}`);
    }
  } else {
    console.log(`\nNo index.html found in ${outDir} — use pwa-snippet.html as a guide.`);
  }

  console.log('\nDone! See PWA-README.md for next steps.\n');
  rl.close();
}

main().catch((err) => {
  console.error('Something went wrong:', err);
  rl.close();
  process.exit(1);
});
