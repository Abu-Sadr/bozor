import React, { useEffect, useState } from 'react';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore, type AppRoute } from '../store/useAppStore';
import { playSfx } from '../utils/sfx';
import { SettingsPage } from '../features/settings/SettingsPage';
import { GameIntroGuide } from '../features/game/GameIntroGuide';
import {
  IconBook,
  IconChartBar,
  IconCoins,
  IconDomeBuilding,
  IconGear,
  IconScale,
  IconStorefront
} from './Icons';

interface LayoutProps {
  children: React.ReactNode;
  roomOverlayOpen?: boolean;
  roomContent?: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children, roomOverlayOpen = false, roomContent }) => {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const setRoute = useAppStore((s) => s.setRoute);
  const setRoomOverlayOpen = useAppStore((s) => s.setRoomOverlayOpen);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const guideOpen = useAppStore((s) => s.gameGuideOpen);
  const guideStep = useAppStore((s) => s.gameGuideStep);
  const closeGameGuide = useAppStore((s) => s.closeGameGuide);
  const setGameGuideStep = useAppStore((s) => s.setGameGuideStep);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || guideOpen) return;
      if (settingsOpen) setSettingsOpen(false);
      else if (roomOverlayOpen) setRoomOverlayOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, guideOpen, roomOverlayOpen, setRoomOverlayOpen]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (roomOverlayOpen || settingsOpen) document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [roomOverlayOpen, settingsOpen]);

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
    { id: 'home', label: t.nav_home, icon: <IconDomeBuilding className="w-5 h-5" /> },
    { id: 'sandbox', label: t.nav_sandbox, icon: <IconChartBar className="w-5 h-5" /> },
    { id: 'reference', label: t.nav_reference, icon: <IconBook className="w-5 h-5" /> }
  ];
  const roomNavItems = [
    { id: 'game' as AppRoute, label: t.nav_game, icon: <IconStorefront className="w-5 h-5" /> },
    { id: 'bank' as AppRoute, label: t.nav_bank, icon: <IconCoins className="w-5 h-5" /> },
    { id: 'mayor' as AppRoute, label: t.nav_mayor, icon: <IconScale className="w-5 h-5" /> },
    { id: 'teacher' as AppRoute, label: t.nav_teacher, icon: <IconBook className="w-5 h-5" />, disabled: hasRoom && !isHost }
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
              onClick={() => handleNav('home')}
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
            {gameState && route === 'game' && (
              <span className="rounded-lg border border-border bg-accentSoft px-2.5 py-1 text-xs font-bold text-accentSoftText">
                {gameState.settings.roomCode}
              </span>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center justify-end gap-1.5">
            {gameState && route !== 'game' && (
              <button
                type="button"
                onClick={() => handleNav('game')}
                className="touch-target min-h-[40px] rounded-xl border border-accent bg-accent px-2.5 text-[11px] font-bold text-accentText hover:bg-accentHover sm:px-3 sm:text-xs"
              >
                {t.lobby_return_to_game}
              </button>
            )}
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t.nav_settings} title={t.nav_settings} className="touch-target flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-border bg-surfaceAlt hover:border-accent">
              <IconGear className="h-5 w-5" />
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
                      ? 'border-accent bg-accentSoft text-accentSoftText'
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
        <div className="grid grid-cols-3 gap-0.5 px-1 py-1">
          {navItems.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => handleNav(item.id, item.disabled)}
                className={`min-h-[48px] flex flex-col items-center justify-center rounded-lg px-1 text-[10px] font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                  active ? 'text-accentSoftText bg-accentSoft' : 'text-textSecondary'
                }`}
              >
                {item.icon}
                <span className="mt-0.5 truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {roomOverlayOpen && gameState && (
        <div className="fixed inset-0 z-50 flex min-h-0 flex-col overflow-hidden bg-bg text-textPrimary">
          <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-3 sm:px-6">
            <div className="font-bold">{gameState.settings.roomCode}</div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setRoomOverlayOpen(false)} className="touch-target min-h-[44px] rounded-xl border border-border px-3 text-sm font-semibold">
                {t.common_close}
              </button>
              <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t.nav_settings} title={t.nav_settings} className="touch-target flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-border bg-surfaceAlt">
                <IconGear className="h-5 w-5" />
              </button>
            </div>
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto px-3 py-4 pb-24 sm:px-6">{roomContent}</main>
          <nav data-game-guide="navigation" className="absolute bottom-0 left-0 right-0 z-10 border-t border-border bg-surface/95 backdrop-blur">
            <div className="mx-auto grid max-w-6xl grid-cols-4 gap-1 px-1.5 py-1 md:static md:flex md:justify-center">
              {roomNavItems.map((item) => (
                <button key={item.id} type="button" onClick={() => handleNav(item.id)} className={`min-h-[48px] rounded-lg px-2 text-xs font-medium md:px-4 md:text-sm ${route === item.id ? 'bg-accentSoft text-accentSoftText' : 'text-textSecondary'}`}>
                  <span className="flex flex-col items-center justify-center gap-0.5 md:flex-row md:gap-1.5">{item.icon}{item.label}</span>
                </button>
              ))}
            </div>
          </nav>
        </div>
      )}
      {settingsOpen && (
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-bg/95 px-3 py-4 sm:px-6" role="dialog" aria-modal="true" aria-label={t.nav_settings}>
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setSettingsOpen(false)} className="touch-target min-h-[44px] rounded-xl border border-border bg-surface px-4 text-sm font-semibold">{t.common_close}</button>
            </div>
            <SettingsPage />
          </div>
        </div>
      )}
      {guideOpen && <GameIntroGuide step={guideStep} live={roomOverlayOpen && route === 'game' && Boolean(gameState)} onStepChange={setGameGuideStep} onClose={closeGameGuide} />}
    </div>
  );
};
