import { useUserData } from '../data/UserDataContext';
import { useTheme } from '../hooks/useTheme';
import { useUi } from '../state/UiContext';
import { IconAuto, IconBookmark, IconMoon, IconSun, IconUser } from './icons';

/** Logo + accesos: lugares, tema y cuenta. */
export function TopBar({ floating }: { floating: boolean }) {
  const { theme, pref, cycle } = useTheme();
  const ui = useUi();
  const { user } = useUserData();
  const themeLabel = pref === 'system' ? 'Tema: automático' : pref === 'dark' ? 'Tema: oscuro' : 'Tema: claro';
  const btn = 'grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2';
  return (
    <header
      className={`${
        floating
          ? 'fixed inset-x-3 top-[calc(env(safe-area-inset-top)+10px)] z-20 rounded-full bg-surface/92 py-1 pr-1 pl-4 shadow-lg ring-1 ring-line backdrop-blur'
          : 'h-16 shrink-0 border-b border-line pr-3 pl-5'
      } flex items-center gap-1`}
    >
      <h1 className="mr-auto">
        <img
          src={theme === 'dark' ? '/brand/logo-dark.png' : '/brand/logo-light.png'}
          alt="RydeMe"
          width={120}
          height={32}
          className={floating ? 'h-7 w-auto' : 'h-8 w-auto'}
        />
      </h1>
      <button type="button" className={btn} onClick={() => ui.open({ kind: 'library', tab: 'places' })} aria-label="Tus lugares y rutas">
        <IconBookmark />
      </button>
      <button type="button" className={btn} onClick={cycle} aria-label={`${themeLabel}. Tocá para cambiar`} title={themeLabel}>
        {pref === 'system' ? <IconAuto /> : pref === 'dark' ? <IconMoon /> : <IconSun />}
      </button>
      <button type="button" className={btn} onClick={() => ui.open({ kind: 'account' })} aria-label={user ? `Tu cuenta: ${user.displayName ?? ''}` : 'Iniciar sesión'}>
        {user?.photoURL ? (
          <img src={user.photoURL} alt="" width={30} height={30} className="size-[30px] rounded-full" referrerPolicy="no-referrer" />
        ) : (
          <IconUser />
        )}
      </button>
    </header>
  );
}
