import { MODELS, transcribe } from './tinyasr-core.mjs';

async function asset(base, name) {
  const response = await fetch(new URL(name, base), { credentials: 'same-origin' });
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('Voice assets are missing. Run node client/scripts/setup-tinyasr.mjs and rebuild DocuMind.');
  }
  return new Uint8Array(await response.arrayBuffer());
}

self.onmessage = async ({ data: { pcm, language, base } }) => {
  try {
    if (!Object.hasOwn(MODELS, language)) throw new Error('Unsupported speech language.');
    self.postMessage({ type: 'status', text: 'Loading local speech model…' });
    const [wasm, model, vad] = await Promise.all([
      asset(base, 'tinyasr.wasm'), asset(base, MODELS[language]), asset(base, 'silero_vad.onnx'),
    ]);
    const { instance } = await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } });
    self.postMessage({ type: 'status', text: 'Transcribing on this device…' });
    const text = transcribe(instance.exports, model, vad, pcm, language);
    self.postMessage({ type: 'result', text });
  } catch (error) {
    self.postMessage({ type: 'error', text: error instanceof Error ? error.message : 'Speech recognition failed.' });
  }
};
