import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.resolve(root, '../demo');
const destination = path.join(root, 'web');
await import('../../scripts/build-legal.mjs');
const files = ['index.html', 'app.css', 'profile.css', 'directory.css', 'billing.css', 'navigation.css', 'navigation.js', 'legal.js', 'legal-config.js', 'legal.css', 'journey.js', 'journey.css', 'app.js', 'store.js', 'avatar.js', 'directory.js', 'billing.js'];
for (const file of files) {
  await readFile(path.join(source, file));
}
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });
// The native bridge provides transport, while the official core runtime adds
// registerPlugin(). Load the pinned runtime locally before application code.
await cp(path.join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), path.join(destination, 'capacitor-runtime.js'));
const notices = await Promise.all(['core', 'android', 'ios', 'share'].map(async (name) => {
  const license = await readFile(path.join(root, `node_modules/@capacitor/${name}/LICENSE`), 'utf8');
  return `@capacitor/${name}\n${license}`;
}));
await writeFile(path.join(destination, 'third-party-notices.txt'), notices.join('\n\n'));
const indexPath = path.join(destination, 'index.html');
const html = await readFile(indexPath, 'utf8');
if (!/<\/head>/i.test(html)) throw new Error('Demo index.html must contain a closing head tag.');
await writeFile(indexPath, html.replace(/<\/head>/i, '  <script src="./capacitor-runtime.js"></script>\n</head>'));
console.log('Copied local demo web assets and the pinned Capacitor runtime.');
