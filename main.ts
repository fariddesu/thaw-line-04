// THAW LINE 04 — Steal Heater Fuses to Break 3 Locks · 10 Clues · 1 Room
// Node 22 standard library only. Writes fresh files (writeFileSync mode 0o644)
// so read-only /bot mounts never fail or stall inside the make.fun sandbox.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyTreeFresh(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeFresh(srcPath, dstPath);
    } else if (entry.isFile()) {
      const payload = readFileSync(srcPath);
      writeFileSync(dstPath, payload, { mode: 0o644 });
    }
  }
}

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  copyTreeFresh(join(ROOT_DIR, 'game'), join(OUT_DIR, 'game'));

  const screenshotsSrc = join(ROOT_DIR, 'screenshots');
  const screenshotsDst = join(OUT_DIR, 'screenshots');
  mkdirSync(screenshotsDst, { recursive: true });
  if (existsSync(screenshotsSrc)) {
    copyTreeFresh(screenshotsSrc, screenshotsDst);
  }

  const caps: DossierCaps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };

  try {
    const dossierBytes = buildDossier(OUT_DIR, caps);
    writeFileSync(join(OUT_DIR, 'dossier.json'), dossierBytes, { mode: 0o644 });
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: buildDossier refused (${err.limit ?? 'rule'}): ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();
