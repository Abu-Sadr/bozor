import React from 'react';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore, type AppRoute } from '../store/useAppStore';
import { playSfx } from '../utils/sfx';
import {
  IconBook,
  IconChartBar,
  IconCoins,
  IconDomeBuilding,
  IconGear,
  IconScale,
  IconShieldCheck,
  IconSpeaker,
  IconSpeakerOff,
  IconStorefront
} from './Icons';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const setRoute = useAppStore((s) => s.setRoute);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const setSfxEnabled = useAppStore((s) => s.setSfxEnabled);
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);

  const hasRoom = Boolean(gameState);
  const isHost = Boolean(
    gameState?.players.find((player) => player.id === localPlayerId)?.isHost
  );

  const navItems: Array<{
    id: AppRoute;
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
  }> = [
    { id: 'sandbox', label: t.nav_sandbox, icon: <IconChartBar className="w-5 h-5" /> },
    {
      id: 'lobby',
      label: t.nav_lobby,
      icon: <IconDomeBuilding className="w-5 h-5" />,
      disabled: hasRoom
    },
    { id: 'game', label: t.nav_game, icon: <IconStorefront className="w-5 h-5" /> },
    { id: 'bank', label: t.nav_bank, icon: <IconCoins className="w-5 h-5" /> },
    { id: 'zakat', label: t.nav_zakat, icon: <IconShieldCheck className="w-5 h-5" /> },
    { id: 'mayor', label: t.nav_mayor, icon: <IconScale className="w-5 h-5" /> },
    {
      id: 'teacher',
      label: t.nav_teacher,
      icon: <IconBook className="w-5 h-5" />,
      disabled: hasRoom && !isHost
    },
    { id: 'halal', label: t.nav_halal, icon: <IconShieldCheck className="w-5 h-5" /> },
    { id: 'settings', label: t.nav_settings, icon: <IconGear className="w-5 h-5" /> }
  ];

  const handleNav = (id: AppRoute, disabled?: boolean) => {
    if (disabled) return;
    playSfx('click', sfxEnabled);
    setRoute(id);
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg text-textPrimary">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => handleNav('sandbox')}
              className="flex items-center gap-2.5 text-left touch-target min-w-0"
            >
              <div className="w-9 h-9 rounded-xl bg-accent text-accentText flex items-center justify-center font-bold text-lg shadow-sm shrink-0">
                B
              </div>
              <div className="min-w-0">
                <div className="font-bold text-base leading-tight truncate">{t.appTitle}</div>
                <div className="text-xs text-textSecondary hidden sm:block truncate">{t.appSubtitle}</div>
              </div>
            </button>
            {gameState && (
              <button
                type="button"
                onClick={() => handleNav('game')}
                className="touch-target px-2.5 py-1 rounded-lg bg-surfaceAlt text-accent border border-border hover:border-accent text-xs font-bold shrink-0"
                title={t.lobby_return_to_game}
              >
                {gameState.settings.roomCode}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {gameState && route !== 'game' && (
              <button
                type="button"
                onClick={() => handleNav('game')}
                className="touch-target px-3 py-1.5 rounded-xl bg-accent text-accentText text-xs font-semibold"
              >
                {t.lobby_return_to_game}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSfxEnabled(!sfxEnabled)}
              className="touch-target hidden sm:flex items-center justify-center rounded-lg border border-border bg-surfaceAlt hover:border-accent"
              aria-label={sfxEnabled ? t.sfx_on : t.sfx_off}
            >
              {sfxEnabled ? <IconSpeaker className="w-4 h-4 text-accent" /> : <IconSpeakerOff className="w-4 h-4 text-textSecondary" />}
            </button>
          </div>
        </div>

        <nav className="hidden md:block border-t border-border bg-surface">
          <div className="max-w-6xl mx-auto px-6 flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => handleNav(item.id, item.disabled)}
                  className={`touch-target px-3 py-2.5 text-sm font-medium flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'border-accent text-accent'
                      : 'border-transparent text-textSecondary hover:text-textPrimary'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 pb-32 md:pb-8">
        {children}
      </main>

      <footer className="hidden md:block border-t border-border bg-surface py-3 px-6 text-center text-xs text-textSecondary">
        {t.footer_disclaimer}
      </footer>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur">
        <div className="grid grid-cols-5 gap-0.5 px-1 py-1">
          {navItems.slice(0, 5).map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => handleNav(item.id, item.disabled)}
                className={`min-h-[48px] flex flex-col items-center justify-center rounded-lg px-1 text-[10px] font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                  active ? 'text-accent bg-surfaceAlt' : 'text-textSecondary'
                }`}
              >
                {item.icon}
                <span className="mt-0.5 truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-4 gap-1 px-1.5 py-1 border-t border-border/60 bg-surfaceAlt text-[10px]">
          {navItems.slice(5).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => handleNav(item.id, item.disabled)}
              className={`min-h-[44px] px-1 rounded font-medium flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed ${
                route === item.id ? 'text-accent bg-surface' : 'text-textSecondary'
              }`}
            >
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};