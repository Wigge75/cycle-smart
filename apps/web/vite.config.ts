import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Stand aus Git, steht in jeder Fahrt und im Protokoll. */
function version() {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try { return execSync('git describe --always --dirty', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'unbekannt'; }
}

export default defineConfig({
  plugins: [react()],
  // Läuft in der Mac-App unter „/“ und im Browser auch in einem Unterordner
  base: './',
  // Nichts einbetten: Die Mac-App liefert jede Datei einzeln aus
  build: { target: 'safari16.4', assetsInlineLimit: 0 },
  define: { __APP_VERSION__: JSON.stringify(version()) },
  server: { host: '127.0.0.1', port: 8713, strictPort: true },
  preview: { host: '127.0.0.1', port: 8714, strictPort: true },
});
