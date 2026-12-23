import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const generated = path.join(root, '.tools/daybook-icons');
const source = path.join(root, 'src-tauri/icons/daybook.svg');
const result = spawnSync(process.execPath, [path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'), 'icon', source, '--output', generated], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
for (const name of ['icon.ico', 'icon.png']) copyFileSync(path.join(generated, name), path.join(root, 'src-tauri/icons', name));
const resources = path.join(root, 'src-tauri/gen/android/app/src/main/res');
for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const folder = `mipmap-${density}`;
  mkdirSync(path.join(resources, folder), { recursive: true });
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    copyFileSync(path.join(generated, 'android', folder, name), path.join(resources, folder, name));
  }
}
const svg = readFileSync(source, 'utf8');
const paths = [...svg.matchAll(/<path d="([^"]+)"/g)].map(match => match[1]);
if (paths.length !== 2) throw new Error('Expected the two sidebar BookOpen paths.');
const background = svg.match(/<rect[^>]*fill="([^"]+)"/)?.[1];
const foreground = svg.match(/stroke="([^"]+)"/)?.[1];
if (!background || !foreground) throw new Error('Missing icon colors.');
writeFileSync(path.join(resources, 'values/daybook_colors.xml'), `<resources><color name="daybook_icon_background">${background}</color></resources>\n`);
writeFileSync(path.join(resources, 'drawable/daybook_foreground.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:translateX="30" android:translateY="30" android:scaleX="2" android:scaleY="2">
${paths.map(d => `    <path android:fillColor="@android:color/transparent" android:strokeColor="${foreground}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${d}"/>`).join('\n')}
  </group>
</vector>\n`);
console.log('Updated Windows and Android icons from the sidebar book artwork.');
