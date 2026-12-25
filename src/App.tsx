import React, { useEffect } from 'react';
import { Layout } from './components/Layout';
import { IslamicBankPage } from './features/bank/IslamicBankPage';
import { GameRoomPage } from './features/game/GameRoomPage';
import { HalalPrinciplesPage } from './features/halal/HalalPrinciplesPage';
import { LobbyPage } from './features/lobby/LobbyPage';
import { MayorPage } from './features/mayor/MayorPage';
import { SandboxPage } from './features/sandbox/SandboxPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TeacherPage } from './features/teacher/TeacherPage';
import { ZakatPage } from './features/zakat/ZakatPage';
import { useTranslation } from './i18n/useTranslation';
import { useAppStore } from './store/useAppStore';
import { getActiveTransport } from './transport';

export const App: React.FC = () => {
  const route = useAppStore((s) => s.route);
  const theme = useAppStore((s) => s.theme);
  const onlineMode = useAppStore((s) => s.onlineMode);
  const roomCode = useAppStore((s) => s.gameState?.settings.roomCode);
  const handleTransportSync = useAppStore((s) => s.handleTransportSync);
  const handleTransportError = useAppStore((s) => s.handleTransportError);
  const handleHostMessage = useAppStore((s) => s.handleHostMessage);
  const lastActionError = useAppStore((s) => s.lastActionError);
  const clearActionError = useAppStore((s) => s.clearActionError);
  const { t } = useTranslation();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    if (!roomCode) return;
    const transport = getActiveTransport(onlineMode);
    const unsubscribe = transport.subscribe(
      roomCode,
      handleTransportSync,
      handleHostMessage,
      handleTransportError
    );
    return () => {
      unsubscribe();
    };
  }, [roomCode, onlineMode, handleTransportSync, handleHostMessage, handleTransportError]);

  const roomKey = roomCode ?? 'no-room';

  return (
    <>
      <Layout>
        {lastActionError === 'online_action_failed' && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-danger p-3 text-sm text-danger"
          >
            <span>{t.online_action_failed}</span>
            <button type="button" onClick={clearActionError} className="shrink-0 underline">
              {t.common_close}
            </button>
          </div>
        )}
        {route === 'sandbox' && <SandboxPage />}
        {route === 'lobby' && <LobbyPage />}
        {route === 'game' && <GameRoomPage key={roomKey} />}
        {route === 'bank' && <IslamicBankPage />}
        {route === 'zakat' && <ZakatPage />}
        {route === 'teacher' && <TeacherPage key={roomKey} />}
        {route === 'halal' && <HalalPrinciplesPage />}
        {route === 'mayor' && <MayorPage />}
        {route === 'settings' && <SettingsPage />}
      </Layout>
    </>
  );
};

export default App;