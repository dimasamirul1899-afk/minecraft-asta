// Hand-in program for Gravity Isles (Node 22.18+, standard library only).
//
// The game itself is the static site in ./game: one index.html and its ES
// modules, no build step and no network request. This program copies game/ and
// screenshots/ into the output directory and writes dossier.json with the
// vendored make.fun library, which is the summary the judge reads.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// In the grader MAKEFUN_OUTPUT_DIR is unset and the output directory is /output.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');

if (!existsSync(join(gameDir, 'index.html'))) {
  console.error('main.ts: game/index.html is missing');
  process.exit(1);
}
if (statSync(join(gameDir, 'index.html')).size > 1024 * 1024) {
  console.error('main.ts: game/index.html is over the 1 MiB cap');
  process.exit(1);
}
if (!existsSync(shotsDir)) {
  console.warn('main.ts: screenshots/ is missing, so the dossier will carry no cover image');
}

mkdirSync(outDir, { recursive: true });
cpSync(gameDir, join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });
const shotCount = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name)).length
  : 0;
console.log(`main.ts: copied game/ and ${shotCount} screenshot(s) into ${outDir}`);

// Only the text cap changes the bytes; the rest make this program refuse what
// the scorer would refuse, so a local run reports it here first.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length.toLocaleString('en-US')} bytes) to ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
