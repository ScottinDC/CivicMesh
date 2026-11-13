import { mkdirSync, chmodSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
if (process.platform !== 'darwin') throw new Error('Keychain helper build requires macOS');
const dir = fileURLToPath(new URL('data/bin/', root));
mkdirSync(dir, { recursive: true, mode: 0o700 }); chmodSync(dir, 0o700);
const target = `${dir}/civicmesh-keychain`, temporary = `${target}.build`;
try {
  execFileSync('/usr/bin/clang', ['-O2', '-Wall', '-Wextra', '-Wno-deprecated-declarations', '-framework', 'Security', '-framework', 'CoreFoundation', fileURLToPath(new URL('native/keychain-reader.c', root)), '-o', temporary], { stdio: 'inherit' });
  chmodSync(temporary, 0o700);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--identifier', 'org.civicmesh.keychain-reader', temporary], { stdio: 'inherit' });
  renameSync(temporary, target);
  console.log('Built local Keychain helper. Runtime reads cannot display authentication UI.');
} finally { rmSync(temporary, { force: true }); }
