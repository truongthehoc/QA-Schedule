import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const versionFile = path.resolve('version.json');

function loadAndBumpVersion(shouldBump) {
  let ver = { major: 1, minor: 0, patch: 0 };
  try {
    if (fs.existsSync(versionFile)) {
      ver = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
    }
  } catch {
    // ignore
  }
  if (shouldBump) {
    ver.patch = Number(ver.patch || 0) + 1;
    fs.writeFileSync(versionFile, JSON.stringify(ver, null, 2) + '\n', 'utf8');
  }
  return `${ver.major}.${ver.minor}.${ver.patch}`;
}

export default defineConfig(({ command }) => {
  const appVersion = loadAndBumpVersion(command === 'build');

  return {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:3004',
          changeOrigin: true,
        },
      },
    },
  };
});
