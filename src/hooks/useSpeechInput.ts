import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeSpeech } from '../lib/speech/normalize';

/* Tipos mínimos de la Web Speech API (no vienen en lib.dom). */
interface SpeechAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechResult {
  isFinal: boolean;
  length: number;
  [i: number]: SpeechAlternative;
}
interface SpeechResultEvent {
  resultIndex: number;
  results: { length: number; [i: number]: SpeechResult };
}
interface SpeechErrorEvent {
  error: string;
}
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Ctor = new () => SpeechRecognitionLike;

export function getSpeechRecognition(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechErrorCode = 'not-allowed' | 'no-speech' | 'network' | 'audio-capture' | 'other';

export const SPEECH_ERRORS: Record<SpeechErrorCode, string> = {
  'not-allowed': 'No tenemos permiso para usar el micrófono. Habilitalo en los ajustes del navegador y probá de nuevo.',
  'no-speech': 'No escuchamos nada. Probá de nuevo y hablá cerca del micrófono.',
  network: 'El dictado necesita conexión a internet. Revisá tu conexión o escribí la dirección.',
  'audio-capture': 'No encontramos un micrófono que funcione. Revisá que esté conectado.',
  other: 'No pudimos entender el dictado. Probá de nuevo o escribí la dirección.',
};

function mapError(error: string): SpeechErrorCode | null {
  if (error === 'aborted') return null;
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'not-allowed';
  if (error === 'no-speech' || error === 'network' || error === 'audio-capture') return error;
  return 'other';
}

export interface UseSpeechInput {
  supported: boolean;
  listening: boolean;
  /** Texto que se va reconociendo (parcial + final). */
  transcript: string;
  error: { code: SpeechErrorCode; message: string } | null;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

/**
 * Dictado por voz con la Web Speech API (es-AR, resultados parciales).
 * `onInterim` recibe el texto en tiempo real; `onFinal`, el texto ya normalizado.
 */
export function useSpeechInput(opts: {
  lang?: string;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
}): UseSpeechInput {
  const Recognition = getSpeechRecognition();
  const supported = Recognition !== null;
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<UseSpeechInput['error']>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef('');
  const cbs = useRef(opts);
  useEffect(() => {
    cbs.current = opts;
  });

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!Recognition || recRef.current) return;
    const rec = new Recognition();
    rec.lang = cbs.current.lang ?? 'es-AR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalRef.current = '';
    setTranscript('');
    setError(null);

    rec.onresult = (e) => {
      let interim = '';
      let final = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]!;
        const text = r[0]?.transcript ?? '';
        if (r.isFinal) final += text;
        else interim += text;
      }
      finalRef.current = final;
      const live = `${final}${interim}`.trim();
      setTranscript(live);
      cbs.current.onInterim?.(live);
    };
    rec.onerror = (e) => {
      const code = mapError(e.error);
      if (code) setError({ code, message: SPEECH_ERRORS[code] });
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      const text = normalizeSpeech(finalRef.current);
      if (text) {
        setTranscript(text);
        cbs.current.onFinal?.(text);
      }
    };
    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      setError({ code: 'other', message: SPEECH_ERRORS.other });
    }
  }, [Recognition]);

  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, listening, transcript, error, start, stop, toggle };
}
