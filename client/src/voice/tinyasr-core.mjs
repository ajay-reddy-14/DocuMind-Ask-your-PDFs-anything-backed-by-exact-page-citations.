// TinyASR's public WebAssembly C ABI, based on upstream web/index.html.
// Upstream: https://github.com/dkaraush/tinyasr (Apache-2.0).
export const MODELS = Object.freeze({
  en: 'en-ru-uk.tzf',
  hi: 'hi-mr-ur.tzf',
  te: 'ta-te-kn-ml.tzf',
});
export const MAX_SECONDS = 30;
export const RATE = 16000;

export function formatWords(words, prefix = '') {
  if (!Array.isArray(words)) throw new Error('Invalid speech result.');
  return words.reduce((text, word) => {
    if (typeof word?.text !== 'string') throw new Error('Invalid speech word.');
    return text + (text && !word.join && !/\s$/.test(text) && !/^\s/.test(word.text) ? ' ' : '') + word.text;
  }, prefix);
}

// Build the C strings and typed array views after allocating: memory may grow.
export function transcribe(exports, model, vad, pcm, language, onProgress = () => {}) {
  const x = exports;
  if (!Object.hasOwn(MODELS, language)) throw new Error('Unsupported speech language.');
  if (!(pcm instanceof Float32Array) || !pcm.length || pcm.length > MAX_SECONDS * RATE) {
    throw new Error('Record up to 30 seconds of audio.');
  }
  const bytes = () => new Uint8Array(x.memory.buffer);
  const str = (p) => {
    if (!p) return '';
    const b = bytes();
    const end = b.indexOf(0, p);
    if (end < 0) throw new Error('Invalid speech result.');
    return new TextDecoder().decode(b.subarray(p, end));
  };
  const put = (data) => {
    const p = x.tinyasr_alloc(data.byteLength);
    if (!p) throw new Error('Not enough memory for speech recognition.');
    bytes().set(data, p);
    return p;
  };
  let err = 0, m = 0, f = 0, modelPtr = 0, vadPtr = 0, langPtr = 0, audioPtr = 0;
  const lang = new TextEncoder().encode(language + '\0');
  const audioBytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  try {
    err = put(new Uint8Array(512));
    modelPtr = put(model);
    vadPtr = put(vad);
    m = x.tinyasr_load(modelPtr, model.byteLength, vadPtr, vad.byteLength, err, 512);
    if (!m) throw new Error(str(err) || 'Could not load TinyASR model.');
    x.tinyasr_dealloc(modelPtr, model.byteLength); modelPtr = 0;
    x.tinyasr_dealloc(vadPtr, vad.byteLength); vadPtr = 0;
    bytes()[err] = 0;
    langPtr = put(lang);
    f = x.tinyasr_file_new(m, langPtr, 1, err, 512);
    if (!f) throw new Error(str(err) || 'Could not start speech recognition.');
    let result = '';
    const drain = () => {
      let p;
      while ((p = x.tinyasr_file_next(f))) result = formatWords(JSON.parse(str(p)), result);
    };
    // The upstream file API accepts 16 kHz mono float32 samples.
    for (let offset = 0; offset < pcm.length; offset += 80000) {
      const chunk = audioBytes.subarray(offset * 4, Math.min(offset + 80000, pcm.length) * 4);
      audioPtr = put(chunk);
      x.tinyasr_file_push(f, audioPtr, chunk.byteLength / 4);
      x.tinyasr_dealloc(audioPtr, chunk.byteLength); audioPtr = 0;
      drain();
      onProgress(Math.min(1, (offset + 80000) / pcm.length));
    }
    x.tinyasr_file_finish(f);
    drain();
    return result.trim();
  } finally {
    if (f) x.tinyasr_file_free(f);
    // The dedicated worker is terminated after each request, releasing the model
    // and any allocations left by a failed WASM call as well.
    if (langPtr) x.tinyasr_dealloc(langPtr, lang.byteLength);
    if (vadPtr) x.tinyasr_dealloc(vadPtr, vad.byteLength);
    if (modelPtr) x.tinyasr_dealloc(modelPtr, model.byteLength);
    if (err) x.tinyasr_dealloc(err, 512);
  }
}
