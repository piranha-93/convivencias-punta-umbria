import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Building2,
  ExternalLink,
  LogOut,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import type { AttendeeActivity, AttendeeAgenda } from '../types';
import { ActivityCard } from './ActivityCard';
import { AccessibleModal } from './AccessibleModal';
import { speakText, stopSpeech, isSpeechSupported } from '../utils/speech';
import {
  dispatchLocalNotification,
  evaluateAndScheduleReminders,
  getNotificationPermission,
  isRemindersEnabled,
  requestAndEnableNotifications,
  type ScheduledReminderSummary,
} from '../utils/notifications';

interface AttendeeDashboardProps {
  agenda: AttendeeAgenda;
  isOffline: boolean;
  pendingSyncCount: number;
  updatingActivityId: number | null;
  onUpdateActivity: (
    activityId: number,
    updates: { necesita_tecnico?: boolean; cancelado?: boolean },
  ) => Promise<void>;
  onLogout: () => void;
  onAnnounce: (msg: string) => void;
}

export function AttendeeDashboard({
  agenda,
  isOffline,
  pendingSyncCount,
  updatingActivityId,
  onUpdateActivity,
  onLogout,
  onAnnounce,
}: AttendeeDashboardProps) {
  const { attendee, activities } = agenda;

  // Group activities by day while keeping order
  const days = useMemo(() => {
    const map = new Map<string, AttendeeActivity[]>();
    for (const act of activities) {
      const list = map.get(act.dia) ?? [];
      list.push(act);
      map.set(act.dia, list);
    }
    return Array.from(map.entries()).map(([dia, items]) => ({
      dia,
      items,
      activeCount: items.filter((i) => !i.cancelado).length,
    }));
  }, [activities]);

  const [selectedDay, setSelectedDay] = useState<string>(days[0]?.dia ?? '');
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AttendeeActivity | null>(null);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() =>
    isRemindersEnabled(),
  );
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [upcomingReminders, setUpcomingReminders] = useState<
    ScheduledReminderSummary[]
  >([]);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (days.length > 0 && !days.some((d) => d.dia === selectedDay)) {
      setSelectedDay(days[0].dia);
    }
  }, [days, selectedDay]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => stopSpeech();
  }, []);

  // Schedule 30-min and 10-min local alerts whenever notifications are enabled
  useEffect(() => {
    if (!notifEnabled) {
      setUpcomingReminders([]);
      return;
    }

    const runCheck = () => evaluateAndScheduleReminders(activities);
    let current = runCheck();
    setUpcomingReminders(current.upcoming);

    const intervalId = window.setInterval(() => {
      current.cleanup();
      current = runCheck();
      setUpcomingReminders(current.upcoming);
    }, 30000);

    return () => {
      current.cleanup();
      window.clearInterval(intervalId);
    };
  }, [notifEnabled, activities]);

  const activeDayData = days.find((d) => d.dia === selectedDay) ?? days[0];

  const hotelMapsQuery = attendee.direccionHotel
    ? `${attendee.hotel}, ${attendee.direccionHotel}`
    : `${attendee.hotel}, Punta Umbría, Huelva`;
  const hotelMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hotelMapsQuery)}`;

  function handleToggleSpeak(activity: AttendeeActivity) {
    if (!isSpeechSupported()) {
      onAnnounce(
        'La lectura en voz alta no está disponible en este navegador.',
      );
      return;
    }

    if (speakingId === activity.id) {
      stopSpeech();
      setSpeakingId(null);
      onAnnounce('Lectura en voz alta detenida.');
      return;
    }

    const timeText = activity.hora_fin
      ? `De ${activity.hora_inicio} a ${activity.hora_fin}.`
      : `A las ${activity.hora_inicio}.`;
    const techText = activity.cancelado
      ? 'Asistencia cancelada.'
      : activity.necesita_tecnico
        ? 'Tienes solicitado técnico de apoyo.'
        : 'No tienes solicitado técnico de apoyo.';
    const fullText = `${activity.dia}. ${timeText} ${activity.nombre}. ${activity.descripcion}. Punto de encuentro: ${activity.punto_encuentro || 'Por confirmar'}. ${techText}`;

    speakText(fullText, {
      onStart: () => setSpeakingId(activity.id),
      onEnd: () => setSpeakingId(null),
      onError: () => {
        setSpeakingId(null);
        onAnnounce('No se pudo reproducir la lectura en voz alta.');
      },
    });
  }

  async function handleEnableNotifications() {
    const res = await requestAndEnableNotifications();
    setNotifEnabled(res.granted);
    setNotifStatusMsg(res.message);
    onAnnounce(res.message);
  }

  async function handleTestNotification() {
    const nextAct = activities.find((a) => !a.cancelado);
    const title = nextAct
      ? `Recordatorio de prueba: ${nextAct.nombre}`
      : 'Aviso de prueba - Convivencias UP';
    const body = nextAct
      ? `Hora: ${nextAct.hora_inicio}. Punto de encuentro: ${nextAct.punto_encuentro || 'Por confirmar'}.`
      : 'Las notificaciones están funcionando correctamente en este dispositivo.';
    const ok = await dispatchLocalNotification(title, body, `test-${Date.now()}`);
    const msg = ok
      ? 'Aviso de prueba enviado a tu dispositivo.'
      : 'No se pudo enviar el aviso. Revisa los permisos de notificaciones.';
    setNotifStatusMsg(msg);
    onAnnounce(msg);
  }

  function handleTabKeyDown(e: React.KeyboardEvent, index: number) {
    if (days.length === 0) return;
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % days.length;
    else if (e.key === 'ArrowLeft')
      nextIndex = (index - 1 + days.length) % days.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = days.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      setSelectedDay(days[nextIndex].dia);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  const permState = getNotificationPermission();

  return (
    <div className="space-y-6 py-4">
      {/* Offline banner */}
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-2xl border-3 border-[#8b0000] bg-[#fff5f5] p-4 text-[#8b0000]"
        >
          <WifiOff className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-extrabold">
              Modo sin conexión: mostrando tu última agenda guardada.
            </p>
            {pendingSyncCount > 0 && (
              <p className="text-sm font-semibold">
                Tienes {pendingSyncCount} cambio(s) pendientes que se enviarán
                automáticamente al recuperar cobertura.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Greeting + Logout */}
      <section
        aria-labelledby="saludo-titulo"
        className="rounded-3xl border-4 border-[#006837] bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-extrabold uppercase tracking-wide text-[#004d28]">
              Mi Planing Personal
            </p>
            <h1
              id="saludo-titulo"
              className="text-2xl font-black text-[#111827] sm:text-3xl"
            >
              Hola, {attendee.nombre}
            </h1>
            <p className="mt-1 text-sm font-semibold text-[#1f2937]">
              DNI identificado: {attendee.dni}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#374151] bg-white px-5 py-3 text-base font-extrabold text-[#111827] hover:bg-gray-100"
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Cambiar de DNI / Salir</span>
          </button>
        </div>
      </section>

      {/* Top Notifications Card */}
      <section
        aria-labelledby="avisos-titulo"
        className="rounded-3xl border-4 border-[#006837] bg-[#f4f8f5] p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            {notifEnabled ? (
              <BellRing
                className="mt-1 h-7 w-7 shrink-0 text-[#004d28]"
                aria-hidden="true"
              />
            ) : (
              <Bell
                className="mt-1 h-7 w-7 shrink-0 text-[#004d28]"
                aria-hidden="true"
              />
            )}
            <div>
              <h2
                id="avisos-titulo"
                className="text-xl font-black text-[#004d28]"
              >
                Avisos y recordatorios
              </h2>
              <p className="text-base font-medium text-[#1f2937]">
                Recibe alertas 30 minutos y 10 minutos antes de cada actividad
                con la hora y el punto de encuentro.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleEnableNotifications}
              aria-pressed={notifEnabled}
              className={`touch-target inline-flex flex-1 items-center justify-center gap-2.5 rounded-2xl border-2 px-5 py-3.5 text-base font-extrabold shadow-sm transition sm:flex-initial ${
                notifEnabled
                  ? 'border-[#004d28] bg-[#004d28] text-white'
                  : 'border-[#004d28] bg-[#006837] text-white hover:bg-[#004d28]'
              }`}
            >
              <BellRing className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                {notifEnabled
                  ? 'Avisos activados en este móvil'
                  : 'Activar avisos y recordatorios en este móvil'}
              </span>
            </button>

            {notifEnabled && (
              <button
                type="button"
                onClick={handleTestNotification}
                className="touch-target inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#004d28] bg-white px-5 py-3.5 text-base font-extrabold text-[#004d28] hover:bg-gray-50"
              >
                <span>Probar aviso ahora</span>
              </button>
            )}
          </div>

          {(notifStatusMsg || permState === 'denied') && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-xl border-2 border-[#006837] bg-white px-4 py-3 text-sm font-bold text-[#111827]"
            >
              {notifStatusMsg ||
                'Los avisos están bloqueados en los ajustes de tu navegador.'}
            </p>
          )}

          {notifEnabled && upcomingReminders.length > 0 && (
            <p className="text-sm font-semibold text-[#004d28]">
              Recordatorios activos programados para las próximas 24 horas:{' '}
              {upcomingReminders.length}.
            </p>
          )}
        </div>
      </section>

      {/* Prominent Hotel Card */}
      {attendee.hotel && (
        <section
          aria-labelledby="alojamiento-titulo"
          className="rounded-3xl border-4 border-[#006837] bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#006837] text-white"
              >
                <Building2 className="h-7 w-7" />
              </div>
              <div>
                <h2
                  id="alojamiento-titulo"
                  className="text-sm font-extrabold uppercase tracking-wide text-[#004d28]"
                >
                  Tu Alojamiento Asignado
                </h2>
                <p className="text-xl font-black text-[#111827] sm:text-2xl">
                  {attendee.hotel}
                </p>
                {attendee.habitacion && (
                  <p className="mt-1 inline-block rounded-xl border-2 border-[#006837] bg-[#f4f8f5] px-3 py-1 text-base font-extrabold text-[#004d28]">
                    Habitación: {attendee.habitacion}
                  </p>
                )}
                {attendee.direccionHotel && (
                  <p className="mt-2 text-base font-medium text-[#1f2937]">
                    {attendee.direccionHotel}
                  </p>
                )}
              </div>
            </div>

            <a
              href={hotelMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Cómo llegar al ${attendee.hotel} en Google Maps (se abre en una pestaña nueva)`}
              className="touch-target inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#004d28] bg-[#f4f8f5] px-5 py-3 text-base font-extrabold text-[#004d28] underline decoration-2 underline-offset-4 hover:bg-[#006837] hover:text-white"
            >
              <span>Cómo llegar al hotel</span>
              <ExternalLink className="h-5 w-5 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {/* Itinerary by Days */}
      <section aria-labelledby="itinerario-titulo" className="space-y-4">
        <h2
          id="itinerario-titulo"
          className="text-2xl font-black text-[#004d28]"
        >
          Itinerario de Actividades
        </h2>

        {days.length === 0 ? (
          <div className="rounded-3xl border-4 border-[#006837] bg-white p-6 text-center">
            <p className="text-lg font-bold text-[#1f2937]">
              Todavía no tienes actividades asignadas en tu agenda.
            </p>
          </div>
        ) : (
          <>
            <nav aria-label="Seleccionar día de las convivencias">
              <div
                role="tablist"
                aria-label="Días de las convivencias"
                className="flex flex-wrap gap-2.5"
              >
                {days.map((day, idx) => {
                  const isSelected = day.dia === activeDayData?.dia;
                  const tabId = `tab-dia-${idx}`;
                  const panelId = `panel-dia-${idx}`;
                  return (
                    <button
                      key={day.dia}
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      id={tabId}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-controls={panelId}
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() => setSelectedDay(day.dia)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`touch-target flex-1 rounded-2xl border-3 px-5 py-3 text-lg font-black transition sm:flex-initial ${
                        isSelected
                          ? 'border-[#004d28] bg-[#006837] text-white shadow-md'
                          : 'border-[#006837] bg-white text-[#004d28] hover:bg-[#f4f8f5]'
                      }`}
                    >
                      <span>{day.dia}</span>
                      <span className="ml-2 text-sm font-bold">
                        ({day.activeCount})
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>

            {activeDayData && (
              <div
                id={`panel-dia-${days.findIndex((d) => d.dia === activeDayData.dia)}`}
                role="tabpanel"
                aria-labelledby={`tab-dia-${days.findIndex((d) => d.dia === activeDayData.dia)}`}
                className="space-y-5 pt-2"
              >
                {activeDayData.items.map((act) => (
                  <ActivityCard
                    key={act.id}
                    activity={act}
                    isSpeaking={speakingId === act.id}
                    isUpdating={updatingActivityId === act.id}
                    onToggleSpeak={handleToggleSpeak}
                    onToggleTechnician={(item) =>
                      onUpdateActivity(item.id, {
                        necesita_tecnico: !item.necesita_tecnico,
                      })
                    }
                    onRequestCancel={(item) => setCancelTarget(item)}
                    onReenroll={(item) =>
                      onUpdateActivity(item.id, { cancelado: false })
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Required iPhone / iOS note at the bottom of the main screen */}
      <aside
        aria-label="Instrucciones para notificaciones en iPhone"
        className="flex items-start gap-3 rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-4 text-sm font-semibold text-[#111827]"
      >
        <Smartphone
          className="mt-0.5 h-5 w-5 shrink-0 text-[#004d28]"
          aria-hidden="true"
        />
        <p>
          Si usas iPhone, pulsa el botón Compartir de Safari y selecciona
          &apos;Añadir a pantalla de inicio&apos; para recibir los avisos sonoros
        </p>
      </aside>

      {/* Accessible Confirmation Dialog for Cancellation */}
      <AccessibleModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Confirmar cancelación de asistencia"
        titleId="cancelar-modal-titulo"
        descriptionId="cancelar-modal-desc"
        description={
          cancelTarget
            ? `¿Seguro que deseas cancelar tu asistencia a "${cancelTarget.nombre}" (${cancelTarget.dia} a las ${cancelTarget.hora_inicio})? Podrás volver a apuntarte en cualquier momento si cambias de opinión.`
            : undefined
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setCancelTarget(null)}
            className="touch-target rounded-2xl border-2 border-[#374151] bg-white px-5 py-3 text-base font-extrabold text-[#111827] hover:bg-gray-100"
          >
            No, mantener mi plaza
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!cancelTarget) return;
              const targetId = cancelTarget.id;
              setCancelTarget(null);
              await onUpdateActivity(targetId, { cancelado: true });
            }}
            className="touch-target rounded-2xl border-2 border-[#8b0000] bg-[#8b0000] px-5 py-3 text-base font-extrabold text-white hover:opacity-90"
          >
            Sí, cancelar mi asistencia
          </button>
        </div>
      </AccessibleModal>
    </div>
  );
}
