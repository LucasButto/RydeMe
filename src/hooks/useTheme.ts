import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { readJson, writeJson } from '../lib/storage';

export type ThemePref = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'rydeme:theme';
const mq = () => window.matchMedia('(prefers-color-scheme: dark)');

let pref: ThemePref = typeof window === 'undefined' ? 'system' : readJson<ThemePref>(KEY, 'system');
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  const m = mq();
  m.addEventListener('change', cb);
  return () => {
    listeners.delete(cb);
    m.removeEventListener('change', cb);
  };
}

function resolved(): Theme {
  if (pref === 'system') return mq().matches ? 'dark' : 'light';
  return pref;
}

/** Tema según el sistema, con interruptor manual (claro → oscuro → sistema). */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, resolved, () => 'light' as Theme);
  const current = useSyncExternalStore(subscribe, () => pref, () => 'system' as ThemePref);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0F0D24' : '#1E1B4B');
  }, [theme]);

  const setPref = useCallback((p: ThemePref) => {
    pref = p;
    writeJson(KEY, p);
    emit();
  }, []);

  const cycle = useCallback(() => {
    setPref(pref === 'system' ? (resolved() === 'dark' ? 'light' : 'dark') : pref === 'dark' ? 'light' : 'system');
  }, [setPref]);

  return { theme, pref: current, setPref, cycle };
}
