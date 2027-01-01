import React, { useEffect } from 'react';
import { Layout } from './components/Layout';
import { IslamicBankPage } from './features/bank/IslamicBankPage';
import { GameRoomPage } from './features/game/GameRoomPage';
import { ReferencePage } from './features/reference/ReferencePage';
import { LobbyPage } from './features/lobby/LobbyPage';
import { MayorPage } from './features/mayor/MayorPage';
import { SandboxPage } from './features/sandbox/SandboxPage';
import { TeacherPage } from './features/teacher/TeacherPage';
import { useTranslation } from './i18n/useTranslation';
import { useAppStore } from './store/useAppStore';
import { getActiveTransport } from './transport';
import { isSupabaseConfigured } from './transport/supabaseClient';

export const App: React.FC = () => {
  const route = useAppStore((s) => s.route);
  const baseRoute = useAppStore((s) => s.baseRoute);
  const roomOverlayOpen = useAppStore((s) => s.roomOverlayOpen);
  const theme = useAppStore((s) => s.theme);
  const onlineMode = useAppStore((s) => s.onlineMode);
  const roomCode = useAppStore((s) => s.gameState?.settings.roomCode);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const handleTransportSync = useAppStore((s) => s.handleTransportSync);
  const handleTransportError = useAppStore((s) => s.handleTransportError);
  const handleHostMessage = useAppStore((s) => s.handleHostMessage);
  const lastActionError = useAppStore((s) => s.lastActionError);
  const clearActionError = useAppStore((s) => s.clearActionError);
  const { t, lang } = useTranslation();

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

  useEffect(() => {
    if (!roomCode || !localPlayerId || !onlineMode || !isSupabaseConfigured) return;
    const transport = getActiveTransport(true);
    let disposed = false;
    const heartbeat = () => {
      void transport.heartbeatRoom(roomCode, localPlayerId).catch((error: unknown) => {
        if (!disposed) console.warn('Online room presence heartbeat failed', error);
      });
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 25_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') heartbeat();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [roomCode, localPlayerId, onlineMode]);

  const roomKey = roomCode ?? 'no-room';
  const roomContent = route === 'game'
    ? <GameRoomPage key={roomKey} />
    : route === 'bank'
      ? <IslamicBankPage />
      : route === 'mayor'
        ? <MayorPage />
        : route === 'teacher'
          ? <TeacherPage key={roomKey} />
          : null;

  return (
    <>
      <Layout roomOverlayOpen={roomOverlayOpen} roomContent={roomContent}>
        {(lastActionError === 'online_action_failed' || lastActionError === 'room_leave_unconfirmed') && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-danger p-3 text-sm text-danger"
          >
            <span>{lastActionError === 'room_leave_unconfirmed'
              ? lang === 'uz'
                ? "Siz qurilmada xonadan chiqdingiz, ammo server chiqishni tasdiqlamadi. Boshqa o'yinchilar sizni hali ko'rishi mumkin."
                : 'Вы вышли из комнаты на этом устройстве, но сервер не подтвердил выход. Другие игроки могут ещё видеть вас в комнате.'
              : t.online_action_failed}</span>
            <button type="button" onClick={clearActionError} className="shrink-0 underline">
              {t.common_close}
            </button>
          </div>
        )}
        {baseRoute === 'sandbox' && <SandboxPage />}
        {baseRoute === 'reference' && <ReferencePage />}
        {baseRoute === 'home' && <LobbyPage />}
      </Layout>
    </>
  );
};

export default App;
