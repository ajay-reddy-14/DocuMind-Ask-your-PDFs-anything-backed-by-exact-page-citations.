import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square, X } from 'lucide-react';

type Language = 'en' | 'hi' | 'te';
type State = 'idle' | 'permission' | 'recording' | 'processing';
const LIMIT_MS = 30_000;

async function decodeRecording(blob: Blob): Promise<Float32Array> {
  const audio = new AudioContext();
  try {
    const decoded = await audio.decodeAudioData(await blob.arrayBuffer());
    const length = Math.min(480_000, Math.max(1, Math.floor(decoded.duration * 16000)));
    const offline = new OfflineAudioContext(1, length, 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0).slice();
  } finally {
    await audio.close();
  }
}

export function VoiceInput({ disabled, onTranscript, onBusy }: {
  disabled: boolean;
  onTranscript: (text: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [language, setLanguage] = useState<Language>('en');
  const [state, setState] = useState<State>('idle');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const active = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onTranscript, onBusy });
  callbacks.current = { onTranscript, onBusy };

  function release() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    if (recorder.current) {
      recorder.current.onstop = null;
      if (recorder.current.state !== 'inactive') recorder.current.stop();
    }
    recorder.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    worker.current?.terminate();
    worker.current = null;
  }

  useEffect(() => () => {
    active.current++;
    release();
    callbacks.current.onBusy(false);
  }, []);

  function finish(message = '', failed = false) {
    active.current++;
    release();
    setState('idle');
    setStatus(failed ? '' : message);
    setError(failed ? message : '');
    callbacks.current.onBusy(false);
  }

  async function start() {
    if (state !== 'idle' || disabled) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.WebAssembly) {
      finish('Voice input requires a supported browser on HTTPS or localhost.', true);
      return;
    }
    const id = ++active.current;
    const alive = () => active.current === id;
    callbacks.current.onBusy(true);
    setError('');
    setState('permission');
    setStatus('Allow microphone access…');
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive()) { mic.getTracks().forEach(track => track.stop()); return; }
      stream.current = mic;
      const r = new MediaRecorder(mic);
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      r.onerror = () => { if (alive()) finish('Microphone recording failed. Try again.', true); };
      r.onstop = async () => {
        if (!alive()) return;
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
        mic.getTracks().forEach(track => track.stop());
        stream.current = null;
        recorder.current = null;
        setState('processing');
        setStatus('Preparing recording…');
        try {
          const pcm = await decodeRecording(new Blob(chunks, { type: r.mimeType }));
          if (!alive()) return;
          const w = new Worker(new URL('../voice/tinyasr.worker.js', import.meta.url), { type: 'module' });
          worker.current = w;
          timer.current = setTimeout(() => { if (alive()) finish('Speech recognition timed out. Try a shorter question.', true); }, 120_000);
          w.onmessage = ({ data }) => {
            if (!alive()) return;
            if (data.type === 'status') setStatus(String(data.text));
            else if (data.type === 'error') finish(String(data.text), true);
            else if (data.type === 'result') {
              const text = String(data.text).trim();
              if (!text) { finish('No speech recognized. Try again.', true); return; }
              callbacks.current.onTranscript(text);
              finish('Review the transcribed question before sending.');
            }
          };
          w.onerror = () => { if (alive()) finish('Local speech engine could not start.', true); };
          w.postMessage({ pcm, language, base: new URL(import.meta.env.BASE_URL + 'tinyasr/', window.location.origin).href }, [pcm.buffer]);
        } catch {
          if (alive()) finish('Could not decode the recording. Try Chrome or Edge.', true);
        }
      };
      r.start();
      setState('recording');
      setStatus('Listening… up to 30 seconds');
      timer.current = setTimeout(() => { if (alive() && r.state === 'recording') r.stop(); }, LIMIT_MS);
    } catch (e) {
      if (alive()) finish(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Microphone permission denied. You can still type your question.'
        : 'Could not access the microphone. Check your browser and microphone settings.', true);
    }
  }

  return <div className="mx-auto mb-2 max-w-[800px] space-y-1">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className={'icon-button h-9 w-9 ' + (state === 'recording' ? 'text-red-600 dark:text-red-400' : '')}
        aria-label={state === 'recording' ? 'Stop recording' : 'Record voice question'}
        title={state === 'recording' ? 'Stop recording' : 'Record voice question'}
        disabled={disabled || state === 'permission' || state === 'processing'}
        onClick={() => { if (state === 'recording') { if (recorder.current?.state === 'recording') { setState('processing'); recorder.current.stop(); } } else void start(); }}>
        {state === 'recording' ? <Square size={17}/> : state === 'permission' || state === 'processing' ? <Loader2 size={17} className="animate-spin"/> : <Mic size={18}/>}
      </button>
      <select aria-label="Voice language" value={language} onChange={e => setLanguage(e.target.value as Language)}
        disabled={disabled || state !== 'idle'}
        className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 dark:border-gray-700 dark:bg-[#181c27]">
        <option value="en">English</option><option value="hi">Hindi</option><option value="te">Telugu</option>
      </select>
      {state !== 'idle' && <button type="button" className="icon-button" onClick={() => finish('Recording cancelled.')} aria-label="Cancel voice input"><X size={15}/></button>}
      <span className="text-gray-500 dark:text-gray-400">Voice is processed on your device</span>
    </div>
    {status && <p role="status" className="text-xs text-gray-600 dark:text-gray-300">{status}</p>}
    {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
  </div>;
}
