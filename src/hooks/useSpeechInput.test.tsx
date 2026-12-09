// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPEECH_ERRORS, useSpeechInput, type SpeechRecognitionLike } from './useSpeechInput';

class FakeRecognition implements SpeechRecognitionLike {
  static last: FakeRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onerror: SpeechRecognitionLike['onerror'] = null;
  onend: SpeechRecognitionLike['onend'] = null;
  onstart: SpeechRecognitionLike['onstart'] = null;
  started = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.onend?.();
  }
  abort() {}
  emit(chunks: { text: string; final: boolean }[]) {
    const results = chunks.map((c) => Object.assign([{ transcript: c.text, confidence: 0.9 }], { isFinal: c.final }));
    this.onresult?.({ resultIndex: 0, results: Object.assign(results, { length: results.length }) } as never);
  }
}

function install() {
  (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeRecognition;
}
afterEach(() => {
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  FakeRecognition.last = null;
});

describe('useSpeechInput', () => {
  it('escucha, muestra el texto parcial y entrega el resultado final normalizado', () => {
    install();
    const onInterim = vi.fn();
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechInput({ onInterim, onFinal }));
    expect(result.current.supported).toBe(true);

    act(() => result.current.toggle());
    const rec = FakeRecognition.last!;
    expect(rec.started).toBe(true);
    expect(rec.lang).toBe('es-AR');
    expect(rec.interimResults).toBe(true);
    expect(result.current.listening).toBe(true);

    act(() => rec.emit([{ text: 'La Prida ochocientos', final: false }]));
    expect(onInterim).toHaveBeenLastCalledWith('La Prida ochocientos');
    expect(result.current.transcript).toBe('La Prida ochocientos');

    act(() => rec.emit([{ text: 'La Prida ochocientos cuarenta y seis Rosario.', final: true }]));
    act(() => rec.onend?.());
    expect(result.current.listening).toBe(false);
    expect(onFinal).toHaveBeenCalledWith('La Prida 846 Rosario');
  });

  it('tocar de nuevo detiene la escucha', () => {
    install();
    const { result } = renderHook(() => useSpeechInput({}));
    act(() => result.current.toggle());
    expect(result.current.listening).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.listening).toBe(false);
  });

  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['no-speech', 'no-speech'],
    ['network', 'network'],
    ['audio-capture', 'audio-capture'],
  ] as const)('error %s → mensaje claro', (raw, code) => {
    install();
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechInput({ onFinal }));
    act(() => result.current.start());
    act(() => {
      FakeRecognition.last!.onerror?.({ error: raw });
      FakeRecognition.last!.onend?.();
    });
    expect(result.current.error).toEqual({ code, message: SPEECH_ERRORS[code] });
    expect(result.current.listening).toBe(false);
    expect(onFinal).not.toHaveBeenCalled();
  });

  it('"aborted" no se muestra como error', () => {
    install();
    const { result } = renderHook(() => useSpeechInput({}));
    act(() => result.current.start());
    act(() => FakeRecognition.last!.onerror?.({ error: 'aborted' }));
    expect(result.current.error).toBeNull();
  });

  it('sin soporte, el botón de micrófono no aparece', () => {
    function MicButton() {
      const s = useSpeechInput({});
      return s.supported ? <button>Dictar</button> : <span>sin mic</span>;
    }
    render(<MicButton />);
    expect(screen.queryByRole('button', { name: 'Dictar' })).toBeNull();
    install();
    render(<MicButton />);
    expect(screen.getByRole('button', { name: 'Dictar' })).toBeTruthy();
  });
});
