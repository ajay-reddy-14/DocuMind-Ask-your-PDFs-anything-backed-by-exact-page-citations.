# Local voice questions (TinyASR)

DocuMind supports optional English, Hindi and Telugu microphone dictation in the chat composer. Typed chat remains available. This is **record-then-transcribe**, not a live streaming UI.

## Setup (Windows, macOS or Linux)

With Node.js 22 and internet access, run from the repository root:

```sh
node client/scripts/setup-tinyasr.mjs
npm run dev:client
```

The setup script downloads the single-thread WebAssembly runtime, three language packs, Silero VAD and upstream license information from a pinned TinyASR Git commit. The local assets (roughly 100+ MB, depending on encoding) are ignored by Git. For production, run setup before `npm run build:client`, then serve the resulting client assets on the same origin over HTTPS. A browser needs access to those static assets; the runtime makes no third-party API requests. If assets are absent, voice input reports a setup error without breaking typed chat. Use localhost or HTTPS for microphone permission.

## Usage

1. Open a processed PDF's chat.
2. Pick English, Hindi or Telugu and select the microphone.
3. Allow microphone access, speak, and press Stop (maximum 30 seconds).
4. Review or edit the appended transcript, then send the question normally.

Microphone audio is decoded locally to mono 16 kHz PCM, transferred to a dedicated worker, and processed by TinyASR's C ABI through WASM. The worker is terminated when done, cancelled or unmounted. The microphone tracks are stopped at the end of recording or on cancellation. No audio is uploaded, stored in PostgreSQL or sent to Gemini. Only the text you choose to submit follows the existing Gemini-backed RAG path, which is not offline.

## Validation

```sh
node --test client/tests/tinyasr.test.mjs
npm run build:client
```

The tests use a mock WASM ABI to exercise transcript formatting, chunk processing, silence and failure handling. An actual model and microphone are needed to verify recognition accuracy and browser compatibility; the mock tests are not an ASR quality benchmark. Test permission denial, cancellation, a silent recording, and a real question in each language in Chrome or Edge. Ensure the text appears in the composer without automatically submitting.

Upstream: [TinyASR](https://github.com/dkaraush/tinyasr), Apache-2.0; Silero VAD is MIT licensed. See upstream model/data attribution and licenses. The integration is independent of the RAG retrieval and citation logic.
