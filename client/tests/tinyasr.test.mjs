import test from 'node:test';
import assert from 'node:assert/strict';
import { formatWords, transcribe, MODELS } from '../src/voice/tinyasr-core.mjs';

test('language packs map English, Hindi and Telugu to upstream names', () => {
  assert.deepEqual(MODELS, { en: 'en-ru-uk.tzf', hi: 'hi-mr-ur.tzf', te: 'ta-te-kn-ml.tzf' });
});

test('word assembly retains joined punctuation and spacing across chunks', () => {
  assert.equal(formatWords([{text: 'Hello'}, {text: ',', join: true}, {text: 'world'}]), 'Hello, world');
  assert.equal(formatWords([{text: 'next'}], 'Previous.'), 'Previous. next');
  assert.equal(formatWords([{text: 'నమస్కారం'}]), 'నమస్కారం');
  assert.throws(() => formatWords([{text: 3}]), /Invalid speech word/);
});

function fakeRuntime({ failLoad = false, noSpeech = false } = {}) {
  const memory = new WebAssembly.Memory({initial: 20});
  let ptr = 128, queued = [], freed = false;
  const read = p => new Uint8Array(memory.buffer, p);
  const alloc = n => { const p = ptr; ptr += n + 8; ptr = (ptr + 7) & ~7; return p; };
  const write = s => { const b = new TextEncoder().encode(s + '\0'); const p = alloc(b.length); read(p).set(b); return p; };
  const api = {
    memory,
    tinyasr_alloc: alloc, tinyasr_dealloc() {},
    tinyasr_load(_m, _ml, _v, _vl, err) {
      if (failLoad) { read(err).set(new TextEncoder().encode('Invalid model\0')); return 0; }
      return 1;
    },
    tinyasr_file_new: () => 2,
    tinyasr_file_push(_f, _p, n) { assert.ok(n <= 80000); },
    tinyasr_file_next: () => queued.shift() || 0,
    tinyasr_file_finish() { if (!noSpeech) queued.push(write(JSON.stringify([{text:'Test'}, {text:'question'}]))); },
    tinyasr_file_free() { freed = true; },
  };
  return { api, get freed() { return freed; } };
}
const pcm = new Float32Array(16000);
const data = new Uint8Array([1, 2, 3]);

test('file API assembles final transcript and frees the file', () => {
  const runtime = fakeRuntime();
  assert.equal(transcribe(runtime.api, data, data, pcm, 'en'), 'Test question');
  assert.equal(runtime.freed, true);
});
test('no speech produces an empty transcript for the UI to handle', () => {
  const runtime = fakeRuntime({ noSpeech: true });
  assert.equal(transcribe(runtime.api, data, data, pcm, 'te'), '');
  assert.equal(runtime.freed, true);
});
test('model errors and invalid input fail safely', () => {
  assert.throws(() => transcribe(fakeRuntime({ failLoad: true }).api, data, data, pcm, 'hi'), /Invalid model/);
  assert.throws(() => transcribe(fakeRuntime().api, data, data, pcm, 'zz'), /Unsupported/);
  assert.throws(() => transcribe(fakeRuntime().api, data, data, new Float32Array(480001), 'en'), /30 seconds/);
});
