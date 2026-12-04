import { useCallback, useEffect, useState } from 'react';
import { AccessibilityBar } from './components/AccessibilityBar';
import { LoginScreen } from './components/LoginScreen';
import { AttendeeDashboard } from './components/AttendeeDashboard';
import { AdminPanel } from './components/AdminPanel';
import type { AttendeeAgenda, FontSizeOption } from './types';
import {
  clearPendingMutations,
  clearSessionDni,
  getPendingMutations,
  getSavedSessionDni,
  loadAgendaCache,
  queuePendingMutation,
  saveAgendaCache,
  saveSessionDni,
} from './utils/offlineCache';
import {
  fetchAttendeeAgendaByDni,
  subscribeToAttendeeRealtime,
  updateAttendeeActivityState,
} from './services/dataService';

const FONT_SIZE_KEY = 'convivencias_up_font_size';
const HIGH_CONTRAST_KEY = 'convivencias_up_high_contrast';

export function App() {
  const [fontSize, setFontSize] = useState<FontSizeOption>(() => {
    try {
      const saved = localStorage.getItem(FONT_SIZE_KEY);
      if (saved === 'normal' || saved === 'large' || saved === 'xlarge') {
        return saved;
      }
    } catch {
      // Ignore
    }
    return 'normal';
  });

  const [highContrast, setHighContrast] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HIGH_CONTRAST_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<'attendee' | 'admin'>('attendee');
  const [agenda, setAgenda] = useState<AttendeeAgenda | null>(null);
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() =>
    getPendingMutations().length,
  );
  const [updatingActivityId, setUpdatingActivityId] = useState<number | null>(
    null,
  );
  const [announcement, setAnnouncement] = useState<string>('');

  const announce = useCallback((msg: string) => {
    setAnnouncement('');
    window.setTimeout(() => setAnnouncement(msg), 50);
  }, []);

  // Sync font size & high contrast to <html> and localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-font-size', fontSize);
    try {
      localStorage.setItem(FONT_SIZE_KEY, fontSize);
    } catch {
      // Ignore
    }
  }, [fontSize]);

  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    try {
      localStorage.setItem(HIGH_CONTRAST_KEY, highContrast ? 'true' : 'false');
    } catch {
      // Ignore
    }
  }, [highContrast]);

  // Flush any offline pending mutations when online
  const syncPendingMutations = useCallback(async () => {
    const pending = getPendingMutations();
    if (pending.length === 0) return;

    let allSucceeded = true;
    for (const item of pending) {
      try {
        await updateAttendeeActivityState(
          item.dni,
          item.activityId,
          item.updates,
        );
      } catch {
        allSucceeded = false;
      }
    }

    if (allSucceeded) {
      clearPendingMutations();
      setPendingSyncCount(0);
      const savedDni = getSavedSessionDni();
      if (savedDni) {
        try {
          const fresh = await fetchAttendeeAgendaByDni(savedDni);
          setAgenda(fresh);
          saveAgendaCache(fresh.attendee.dniNormalized, fresh);
        } catch {
          // Ignore
        }
      }
      announce('Cambios sincronizados correctamente en la nube.');
    }
  }, [announce]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      void syncPendingMutations();
    };
    const handleOffline = () => {
      setIsOffline(true);
      announce(
        'Has perdido la conexión. Puedes seguir consultando tu agenda guardada.',
      );
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncPendingMutations, announce]);

  // Restore saved DNI session on mount
  useEffect(() => {
    const savedDni = getSavedSessionDni();
    if (!savedDni) return;

    const cached = loadAgendaCache(savedDni);
    if (cached) {
      setAgenda(cached);
    }

    (async () => {
      try {
        await syncPendingMutations();
        const data = await fetchAttendeeAgendaByDni(savedDni);
        setAgenda(data);
        saveAgendaCache(data.attendee.dniNormalized, data);
        saveAgendaCache(savedDni, data);
        setIsOffline(false);
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes('No hemos encontrado') &&
          !cached
        ) {
          clearSessionDni();
        } else {
          setIsOffline(true);
        }
      }
    })();
  }, [syncPendingMutations]);

  // Real-time cloud sync for the logged-in attendee (Supabase Realtime)
  useEffect(() => {
    if (!agenda || view !== 'attendee') return;
    return subscribeToAttendeeRealtime(
      agenda.attendee.id,
      agenda.attendee.dniNormalized,
      (updatedAgenda) => {
        setAgenda(updatedAgenda);
        saveAgendaCache(updatedAgenda.attendee.dniNormalized, updatedAgenda);
      },
    );
  }, [agenda?.attendee.id, agenda?.attendee.dniNormalized, view]);

  async function handleLogin(rawDni: string) {
    setLoadingLogin(true);
    setLoginError(null);

    try {
      const loadedAgenda = await fetchAttendeeAgendaByDni(rawDni);
      saveSessionDni(loadedAgenda.attendee.dniNormalized);
      saveAgendaCache(loadedAgenda.attendee.dniNormalized, loadedAgenda);
      setAgenda(loadedAgenda);
      setIsOffline(false);
      announce(`Bienvenido o bienvenida, ${loadedAgenda.attendee.nombre}.`);
    } catch (err) {
      const cached = loadAgendaCache(rawDni.replace(/[\s.\-_]/g, ''));
      if (cached && !navigator.onLine) {
        setAgenda(cached);
        saveSessionDni(cached.attendee.dniNormalized);
        setIsOffline(true);
        announce('Mostrando tu agenda guardada sin conexión.');
      } else {
        setLoginError(
          err instanceof Error
            ? err.message
            : 'No se pudo acceder con ese número de DNI.',
        );
      }
    } finally {
      setLoadingLogin(false);
    }
  }

  function handleLogout() {
    clearSessionDni();
    setAgenda(null);
    setLoginError(null);
    announce('Sesión cerrada.');
  }

  async function handleUpdateActivity(
    activityId: number,
    updates: { necesita_tecnico?: boolean; cancelado?: boolean },
  ) {
    if (!agenda) return;
    setUpdatingActivityId(activityId);

    // Optimistic update + offline cache update
    const nowIso = new Date().toISOString();
    const updatedAgenda: AttendeeAgenda = {
      ...agenda,
      activities: agenda.activities.map((act) => {
        if (act.id !== activityId) return act;
        return {
          ...act,
          necesita_tecnico:
            typeof updates.necesita_tecnico === 'boolean'
              ? updates.necesita_tecnico
              : act.necesita_tecnico,
          cancelado:
            typeof updates.cancelado === 'boolean'
              ? updates.cancelado
              : act.cancelado,
          cancelado_at:
            typeof updates.cancelado === 'boolean'
              ? updates.cancelado
                ? act.cancelado_at || nowIso
                : null
              : act.cancelado_at,
        };
      }),
    };

    setAgenda(updatedAgenda);
    saveAgendaCache(agenda.attendee.dniNormalized, updatedAgenda);

    const targetName =
      agenda.activities.find((a) => a.id === activityId)?.nombre ?? 'actividad';

    try {
      const serverData = await updateAttendeeActivityState(
        agenda.attendee.dniNormalized,
        activityId,
        updates,
      );

      // Sync exact server timestamp back to local state
      const confirmedAgenda: AttendeeAgenda = {
        ...updatedAgenda,
        activities: updatedAgenda.activities.map((act) =>
          act.id === activityId
            ? {
                ...act,
                necesita_tecnico: serverData.necesita_tecnico,
                cancelado: serverData.cancelado,
                cancelado_at: serverData.cancelado_at,
              }
            : act,
        ),
      };
      setAgenda(confirmedAgenda);
      saveAgendaCache(agenda.attendee.dniNormalized, confirmedAgenda);
      setIsOffline(false);
    } catch {
      queuePendingMutation({
        dni: agenda.attendee.dniNormalized,
        activityId,
        updates,
        queuedAt: nowIso,
      });
      setPendingSyncCount(getPendingMutations().length);
      setIsOffline(true);
    } finally {
      setUpdatingActivityId(null);
      if (typeof updates.necesita_tecnico === 'boolean') {
        announce(
          updates.necesita_tecnico
            ? `Técnico de apoyo solicitado para ${targetName}.`
            : `Solicitud de técnico de apoyo retirada para ${targetName}.`,
        );
      } else if (typeof updates.cancelado === 'boolean') {
        announce(
          updates.cancelado
            ? `Has cancelado tu asistencia a ${targetName}.`
            : `Te has vuelto a apuntar a ${targetName}.`,
        );
      }
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f8f5] text-[#111827]">
      <a href="#contenido-principal" className="skip-link">
        Saltar al contenido principal
      </a>

      {/* Global polite live region for screen readers */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>

      <AccessibilityBar
        fontSize={fontSize}
        onFontSizeChange={(size) => {
          setFontSize(size);
          const labels: Record<FontSizeOption, string> = {
            normal: 'Normal',
            large: 'Grande',
            xlarge: 'Muy Grande',
          };
          announce(`Tamaño de texto cambiado a ${labels[size]}.`);
        }}
        highContrast={highContrast}
        onToggleHighContrast={() => {
          const next = !highContrast;
          setHighContrast(next);
          announce(
            next
              ? 'Modo alto contraste activado.'
              : 'Modo alto contraste desactivado.',
          );
        }}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 sm:px-6"
      >
        {view === 'admin' ? (
          <AdminPanel
            onBackToAttendee={() => setView('attendee')}
            onAnnounce={announce}
          />
        ) : agenda ? (
          <AttendeeDashboard
            agenda={agenda}
            isOffline={isOffline}
            pendingSyncCount={pendingSyncCount}
            updatingActivityId={updatingActivityId}
            onUpdateActivity={handleUpdateActivity}
            onLogout={handleLogout}
            onAnnounce={announce}
          />
        ) : (
          <LoginScreen
            onLogin={handleLogin}
            error={loginError}
            loading={loadingLogin}
          />
        )}
      </main>

      <footer className="mt-8 border-t-4 border-[#006837] bg-white px-4 py-6 text-center">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm font-bold text-[#1f2937]">
            Convivencias UP - Punta Umbría · Unidad Progresista de la ONCE
          </p>
          {view === 'attendee' && (
            <button
              type="button"
              onClick={() => setView('admin')}
              className="touch-target rounded-xl border-2 border-[#374151] bg-white px-4 py-2 text-sm font-bold text-[#111827] underline decoration-2 underline-offset-4 hover:bg-gray-100"
            >
              Acceso Organización
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

export default App;
