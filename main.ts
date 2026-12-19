// Entrypoint for Solstice Ridge: Vanguard (Node 22, standard library only).
// Copies game/ and screenshots/ to /output (or MAKEFUN_OUTPUT_DIR) and builds
// /output/dossier.json deterministically using the kit's vendored helper.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyDeliverables(srcRoot: string, dstRoot: string): void {
  mkdirSync(dstRoot, { recursive: true });
  cpSync(join(srcRoot, 'game'), join(dstRoot, 'game'), { recursive: true });
  mkdirSync(join(dstRoot, 'screenshots'), { recursive: true });
  const shotsPath = join(srcRoot, 'screenshots');
  if (existsSync(shotsPath)) {
    cpSync(shotsPath, join(dstRoot, 'screenshots'), { recursive: true });
  }
}

function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    problems.push('dossier: game/ is missing or not a directory');
  } else {
    let entries = 0;
    let totalBytes = 0;
    const files: { path: string; bytes: number }[] = [];
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curDir = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of readdirSync(curDir, { withFileTypes: true })) {
        const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
        if (Buffer.byteLength(relPath) > maxPath) {
          problems.push(`dossier cap: game/${relPath} exceeds ${fmt(maxPath)} bytes`);
        }
        entries += 1;
        const st = lstatSync(join(gameDir, relPath));
        if (st.isDirectory()) {
          stack.push(relPath);
        } else if (st.isFile()) {
          totalBytes += st.size;
          files.push({ path: relPath, bytes: st.size });
        } else {
          problems.push(`dossier: game/${relPath} must be a regular file or directory`);
        }
      }
    }
    if (caps.game_max_files !== undefined && entries > caps.game_max_files) {
      problems.push(`dossier cap: game/ has ${fmt(entries)} entries (max ${fmt(caps.game_max_files)})`);
    }
    if (caps.game_max_bytes !== undefined && totalBytes > caps.game_max_bytes) {
      problems.push(`dossier cap: game/ is ${fmt(totalBytes)} bytes (max ${fmt(caps.game_max_bytes)})`);
    }
    const indexEntry = files.find((f) => f.path === 'index.html');
    if (!indexEntry) {
      problems.push('dossier: game/index.html is missing');
    } else if (indexEntry.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`dossier cap: game/index.html is ${fmt(indexEntry.bytes)} bytes`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    problems.push('dossier: screenshots/ is missing');
  } else {
    const names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) problems.push('dossier: screenshots/ contains no images');
    if (names.length > maxShots) problems.push(`dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)})`);
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const p = join(shotsDir, name);
      const size = lstatSync(p).size;
      if (size > maxShotBytes) {
        problems.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngSig);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        problems.push(`dossier: screenshots/${name} is not a PNG or JPEG image`);
      }
    }
  }
  return problems;
}

copyDeliverables(repoRoot, outputDir);
try {
  const dossierBytes = buildDossier(outputDir, GATE_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const issues = collectRefusals(outputDir, GATE_CAPS);
  console.error(`main.ts: failed to write dossier.json (${err.message})`);
  for (const issue of issues) console.error(`  ${issue}`);
  process.exitCode = 1;
}
