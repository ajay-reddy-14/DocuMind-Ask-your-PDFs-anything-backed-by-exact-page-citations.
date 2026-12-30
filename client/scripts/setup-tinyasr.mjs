// Download assets at an immutable upstream commit; no credentials required.
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { MODELS } from '../src/voice/tinyasr-core.mjs';

const revision = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
const upstream = 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/';
const out = new URL('../public/tinyasr/', import.meta.url);
async function download(paths) {
  for (const path of paths) {
    const response = await fetch(upstream + path, { signal: AbortSignal.timeout(180_000) });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new Error('Empty asset: ' + path);
    return bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
  }
  throw new Error('Missing upstream asset: ' + paths.join(', '));
}

async function save(name, data) {
  const temp = new URL(name + '.tmp', out);
  await writeFile(temp, data);
  await rename(temp, new URL(name, out));
  console.log('Installed ' + name + ' (' + Math.round(data.length / 1024) + ' KiB)');
}

try {
  await mkdir(out, { recursive: true });
  const wasm = await download(['web/tinyasr.wasm']);
  if (!WebAssembly.validate(wasm)) throw new Error('Invalid or unsupported WASM runtime.');
  await save('tinyasr.wasm', wasm);
  for (const name of ['silero_vad.onnx', ...new Set(Object.values(MODELS))]) {
    const bytes = await download(['models/' + name + '.gz', 'models/' + name]);
    if (bytes.length < 1024 || bytes.subarray(0, 40).toString().startsWith('version https://git-lfs')) {
      throw new Error('Invalid or LFS-pointer asset: ' + name);
    }
    await save(name, bytes);
  }
  await save('LICENSE', await download(['LICENSE']));
  await save('UPSTREAM.txt', Buffer.from('TinyASR: https://github.com/dkaraush/tinyasr\nRevision: ' + revision + '\nApache-2.0; Silero VAD is MIT licensed. See upstream README for model attribution.\n'));
  console.log('Setup complete. Rebuild the client before deploying.');
} catch (error) {
  console.error('TinyASR setup failed:', error.message);
  process.exitCode = 1;
}
