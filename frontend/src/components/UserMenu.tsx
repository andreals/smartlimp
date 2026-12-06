import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTheme } from '@/contexts/ThemeContext';

function initials(nome: string | undefined) {
  if (!nome?.trim()) return '?';
  const parts = nome.trim().split(/\s+/);
  const a = parts[0]?.[0] ?? '';
  const b = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (a + b).toUpperCase();
}

type Props = {
  nome?: string;
  login?: string;
  onLogout: () => void;
};

/** Avatar do usuário no cabeçalho; ao clicar abre um menu com troca de tema e saída do sistema. */
export default function UserMenu({ nome, login, onLogout }: Props) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const itemClass =
    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-300';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Menu do usuário"
        className={`flex items-center gap-3 rounded-xl p-1 pr-1 text-left transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 sm:pr-2 ${
          open ? 'bg-slate-100' : ''
        }`}
      >
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600 ring-1 ring-slate-200/80"
          aria-hidden
        >
          {initials(nome)}
        </span>
        <span className="hidden text-right sm:block">
          <span className="block max-w-[10rem] truncate text-sm font-semibold text-slate-800">{nome}</span>
          <span className="block text-xs text-slate-500">@{login}</span>
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`hidden h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 sm:block ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 origin-top-right rounded-2xl border border-slate-200/90 bg-surface p-1.5 shadow-xl shadow-ink/10 ring-1 ring-ink/5"
        >
          <div className="border-b border-slate-100 px-3 pb-2.5 pt-2">
            <div className="truncate text-sm font-semibold text-slate-900">{nome}</div>
            <div className="truncate text-xs text-slate-500">@{login}</div>
          </div>

          <div className="pt-1.5">
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={isDark}
              onClick={toggleTheme}
              className={`${itemClass} text-slate-700 hover:bg-slate-100 hover:text-slate-900`}
            >
              <span className="text-slate-400">
                {isDark ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                )}
              </span>
              <span className="flex-1">Tema escuro</span>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  isDark ? 'bg-brand-500' : 'bg-slate-200'
                }`}
                aria-hidden
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                    isDark ? 'translate-x-[1.125rem]' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className={`${itemClass} text-rose-600 hover:bg-rose-50`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Sair do sistema
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
