import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFile(path.join(root, file), 'utf8');
const config = JSON.parse(await read('capacitor.config.json'));
assert.equal(config.appId, 'com.dentalx.demo');
assert.equal(config.webDir, 'web');
assert.equal(config.server?.url, undefined, 'Mobile must load bundled local files.');
assert.equal(config.android.allowMixedContent, false);

const manifest = await read('android/app/src/main/AndroidManifest.xml');
const permissions = [...manifest.matchAll(/<uses-permission[^>]+android:name="([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual(permissions, ['android.permission.INTERNET']);
assert.match(manifest, /android:allowBackup="false"/);
assert.match(manifest, /android:usesCleartextTraffic="false"/);
assert.doesNotMatch(await read('android/app/src/main/res/xml/file_paths.xml'), /external-path/);
assert.match(await read('android/variables.gradle'), /targetSdkVersion = 36/);
assert.match(await read('android/gradle/wrapper/gradle-wrapper.properties'), /distributionSha256Sum=[a-f0-9]{64}/);

const packageJson = JSON.parse(await read('package.json'));
for (const name of ['core', 'android', 'ios']) assert.equal(packageJson.dependencies[`@capacitor/${name}`], '8.6.0');
assert.equal(packageJson.dependencies['@capacitor/share'], '8.0.3');
assert.match(await read('android/app/src/main/assets/capacitor.plugins.json'), /SharePlugin/);
assert.match(await read('ios/App/CapApp-SPM/Package.swift'), /CapacitorShare/);
// WKWebView's image picker may offer the camera or photo library on iOS.
const iosInfo = await read('ios/App/App/Info.plist');
assert.match(iosInfo, /NSCameraUsageDescription/);
assert.match(iosInfo, /NSPhotoLibraryUsageDescription/);

const index = await read('web/index.html');
assert.match(index, /<script src="\.\/capacitor-runtime\.js"><\/script>/);
assert.doesNotMatch(index, /temporary scaffold/i);
const sourceIndex = await readFile(path.resolve(root, '../demo/index.html'), 'utf8');
assert.equal(index, sourceIndex.replace(/<\/head>/i, '  <script src="./capacitor-runtime.js"></script>\n</head>'));
for (const file of ['app.css', 'profile.css', 'directory.css', 'billing.css', 'navigation.css', 'navigation.js', 'legal.js', 'legal-config.js', 'legal.css', 'journey.js', 'journey.css', 'app.js', 'store.js', 'avatar.js', 'directory.js', 'billing.js']) {
  assert.equal(await read(`web/${file}`), await readFile(path.resolve(root, '../demo', file), 'utf8'), `${file} must match the current demo.`);
}
for (const nativePath of ['android/app/src/main/assets/public', 'ios/App/App/public']) {
  for (const file of ['index.html', 'app.css', 'profile.css', 'directory.css', 'billing.css', 'navigation.css', 'navigation.js', 'legal.js', 'legal-config.js', 'legal.css', 'journey.js', 'journey.css', 'app.js', 'store.js', 'avatar.js', 'directory.js', 'billing.js', 'capacitor-runtime.js']) {
    assert.equal(await read(`${nativePath}/${file}`), await read(`web/${file}`), `${nativePath}/${file} is stale; run npm run sync.`);
  }
}

// Verify the native Share proxy uses the injected bridge through official core.
const calls = [];
const sandbox = {
  console,
  androidBridge: {},
  Capacitor: {
    PluginHeaders: [{ name: 'Share', methods: [{ name: 'share', rtype: 'promise' }] }],
    nativePromise: async (...arguments_) => { calls.push(arguments_); return {}; },
  },
};
vm.runInNewContext(await read('web/capacitor-runtime.js'), sandbox);
assert.equal(sandbox.Capacitor.isNativePlatform(), true);
assert.equal(typeof sandbox.Capacitor.registerPlugin, 'function');
await sandbox.Capacitor.registerPlugin('Share').share({ title: 'Dental-X Demo', text: 'Fictional visit plan', dialogTitle: 'Share' });
assert.equal(calls[0][0], 'Share');
assert.equal(calls[0][1], 'share');
assert.equal(calls[0][2].text, 'Fictional visit plan');
console.log('Mobile checks passed: bundled assets, API 36 configuration, safe permission set, Share bridge contract.');
