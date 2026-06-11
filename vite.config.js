import { defineConfig } from 'vite';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Emits a service worker (sw.js) after the build that precaches the app
 * shell + every built asset. The SW is registered with a relative path so
 * its scope is exactly the directory the app is deployed under (e.g.
 * https://user.github.io/repo-name/) and never collides with other PWAs
 * hosted on the same origin.
 */
function swPrecachePlugin() {
  let outDir = 'dist';
  return {
    name: 'sw-precache',
    apply: 'build',
    configResolved(cfg) {
      outDir = path.resolve(cfg.root, cfg.build.outDir);
    },
    async closeBundle() {
      const files = [];
      async function walk(dir) {
        for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) await walk(full);
          else files.push(path.relative(outDir, full).split(path.sep).join('/'));
        }
      }
      await walk(outDir);
      const precache = files.filter((f) => f !== 'sw.js');
      const hash = crypto.createHash('sha256');
      for (const f of precache.slice().sort()) {
        hash.update(f);
        hash.update(await fs.readFile(path.join(outDir, f)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const urls = ['./', ...precache.map((f) => './' + f)];
      const sw = `/* generated at build time */
const CACHE = 'aqua-park-fable-${version}';
const PRECACHE = ${JSON.stringify(urls)};

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('aqua-park-fable-') && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Only handle requests inside this app's scope.
  const scopePath = new URL('./', self.location.href).pathname;
  if (!url.pathname.startsWith(scopePath)) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (req.mode === 'navigate') {
        return caches.match('./').then((shell) => shell || fetch(req));
      }
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
`;
      await fs.writeFile(path.join(outDir, 'sw.js'), sw);
      this.warn ? null : null;
      console.log(`[sw-precache] wrote sw.js (${precache.length} assets, v=${version})`);
    },
  };
}

export default defineConfig({
  // Relative base: works under any subpath (GitHub Pages project sites)
  // without hardcoding the repository name.
  base: './',
  build: {
    target: 'es2019',
    sourcemap: false,
  },
  plugins: [swPrecachePlugin()],
});
