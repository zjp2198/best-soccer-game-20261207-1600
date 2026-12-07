// Harbor Cup's hand-in program (Node 22, standard library only). The game is
// this directory's game/ folder — plain static files a desktop browser loads
// offline — plus screenshots/ with 3 or 4 pictures of it. The program hands
// both in: it copies them beside this file into /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library (vendor/makefun-game.ts, the kit's copy, unchanged).
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The grader runs this program twice and the two runs must write the same
// bytes: nothing here reads the clock, the network or the environment beyond
// MAKEFUN_OUTPUT_DIR, so they do.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier, DossierError, type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// /output is a mount point the program may fill but not remove, so the
// program only creates and fills it; a stale local out/ is cleared by hand.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's own caps, as the kit's RULES.txt lists them: only text_max_bytes
// shapes the dossier's bytes; the rest refuse an entry the gate would refuse
// (more than 4 screenshots or one over 256 KiB; more than 993 entries in
// game/ or 48 MiB of game files in all; a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const bytes = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), bytes);
  console.log(`dossier.json written (${bytes.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    // buildDossier stops at its first refusal; the message names the cap or
    // the file, which is what a local run is for — the grader keeps a run's
    // output from you, so read it here before you submit.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
