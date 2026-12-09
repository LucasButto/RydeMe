import { createContext, useContext, useState, type ReactNode } from 'react';
import type { LatLng } from '../lib/types';
import type { SavedPlace } from '../lib/userData';

export interface PlaceDraft extends LatLng {
  address: string;
  label?: string;
}

type DialogState =
  | { kind: 'none' }
  | { kind: 'library'; tab: 'places' | 'routes' }
  | { kind: 'placeForm'; draft?: PlaceDraft; place?: SavedPlace }
  | { kind: 'saveRoute' }
  | { kind: 'account' };

interface Ctx {
  dialog: DialogState;
  open(d: DialogState): void;
  close(): void;
}

const UiCtx = createContext<Ctx | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' });
  return (
    <UiCtx.Provider value={{ dialog, open: setDialog, close: () => setDialog({ kind: 'none' }) }}>
      {children}
    </UiCtx.Provider>
  );
}

export function useUi(): Ctx {
  const c = useContext(UiCtx);
  if (!c) throw new Error('useUi fuera de UiProvider');
  return c;
}
