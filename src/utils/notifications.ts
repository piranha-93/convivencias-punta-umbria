import type { AttendeeActivity } from '../types';

const NOTIF_ENABLED_KEY = 'convivencias_up_notif_enabled';
const FIRED_NOTIFS_KEY = 'convivencias_up_fired_notifs';

export function isNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export function isRemindersEnabled(): boolean {
  try {
    return (
      localStorage.getItem(NOTIF_ENABLED_KEY) === 'true' &&
      getNotificationPermission() === 'granted'
    );
  } catch {
    return false;
  }
}

export function setRemindersEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export async function dispatchLocalNotification(
  title: string,
  body: string,
  tag: string,
): Promise<boolean> {
  if (!isNotificationsSupported() || Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.active) {
        reg.active.postMessage({
          type: 'SHOW_NOTIFICATION',
          title,
          body,
          tag,
          url: '/',
        });
        return true;
      }
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          tag,
          requireInteraction: true,
        });
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor
  }

  try {
    new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}

export async function requestAndEnableNotifications(): Promise<{
  granted: boolean;
  message: string;
}> {
  if (!isNotificationsSupported()) {
    return {
      granted: false,
      message:
        'Este navegador no es compatible con notificaciones locales. En iPhone debes añadir la app a la pantalla de inicio desde Safari.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    setRemindersEnabled(false);
    return {
      granted: false,
      message:
        'Permiso de notificaciones denegado. Puedes activarlo en los ajustes de tu navegador o móvil.',
    };
  }

  setRemindersEnabled(true);
  await dispatchLocalNotification(
    'Avisos activados - Convivencias UP',
    'Recibirás recordatorios 30 minutos y 10 minutos antes de cada actividad con la hora y el punto de encuentro.',
    'convivencias-up-welcome',
  );

  return {
    granted: true,
    message:
      'Avisos activados correctamente. Se han programado alertas 30 y 10 minutos antes de tus actividades.',
  };
}

function getActivityDateTime(
  activity: AttendeeActivity,
  minDayOrder: number,
): Date | null {
  const [hoursStr, minsStr] = (activity.hora_inicio || '').split(':');
  const hours = Number.parseInt(hoursStr, 10);
  const mins = Number.parseInt(minsStr, 10);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return null;

  if (activity.fecha && /^\d{4}-\d{2}-\d{2}$/.test(activity.fecha)) {
    const [y, m, d] = activity.fecha.split('-').map((n) => Number.parseInt(n, 10));
    return new Date(y, m - 1, d, hours, mins, 0, 0);
  }

  // Without explicit calendar dates in Excel, map day_order relative to today
  const base = new Date();
  const offsetDays = Math.max(0, (activity.dia_orden || 1) - minDayOrder);
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + offsetDays,
    hours,
    mins,
    0,
    0,
  );
}

function getFiredSet(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_NOTIFS_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function markFired(key: string): void {
  try {
    const set = getFiredSet();
    set.add(key);
    localStorage.setItem(FIRED_NOTIFS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore
  }
}

export interface ScheduledReminderSummary {
  activityId: number;
  activityName: string;
  dia: string;
  hora: string;
  puntoEncuentro: string;
  triggerLabel: string;
}

/**
 * Checks and fires any 30-min or 10-min reminders due now, and returns upcoming scheduled reminders.
 */
export function evaluateAndScheduleReminders(
  activities: AttendeeActivity[],
): {
  upcoming: ScheduledReminderSummary[];
  cleanup: () => void;
} {
  const activeActivities = activities.filter((a) => !a.cancelado);
  if (activeActivities.length === 0) {
    return { upcoming: [], cleanup: () => {} };
  }

  const minDayOrder = Math.min(...activeActivities.map((a) => a.dia_orden || 1));
  const now = Date.now();
  const timeouts: number[] = [];
  const upcoming: ScheduledReminderSummary[] = [];

  for (const act of activeActivities) {
    const startDt = getActivityDateTime(act, minDayOrder);
    if (!startDt) continue;

    for (const minutesBefore of [30, 10]) {
      const triggerMs = startDt.getTime() - minutesBefore * 60 * 1000;
      const key = `${act.id}-${minutesBefore}-${startDt.toISOString().slice(0, 10)}`;
      const firedSet = getFiredSet();

      if (triggerMs > now - 60 * 1000 && triggerMs <= now + 24 * 60 * 60 * 1000) {
        upcoming.push({
          activityId: act.id,
          activityName: act.nombre,
          dia: act.dia,
          hora: act.hora_inicio,
          puntoEncuentro: act.punto_encuentro || 'Consultar con organización',
          triggerLabel: `${minutesBefore} min antes`,
        });
      }

      if (firedSet.has(key)) continue;

      const delay = triggerMs - now;
      // Fire if within the 2-minute window around trigger time, or schedule future timeout (up to 24h)
      if (delay <= 0 && delay >= -120 * 1000) {
        markFired(key);
        void dispatchLocalNotification(
          `En ${minutesBefore} min: ${act.nombre}`,
          `Hora: ${act.hora_inicio}. Punto de encuentro: ${act.punto_encuentro || 'Por confirmar'}.`,
          key,
        );
      } else if (delay > 0 && delay <= 24 * 60 * 60 * 1000) {
        const timerId = window.setTimeout(() => {
          markFired(key);
          void dispatchLocalNotification(
            `En ${minutesBefore} min: ${act.nombre}`,
            `Hora: ${act.hora_inicio}. Punto de encuentro: ${act.punto_encuentro || 'Por confirmar'}.`,
            key,
          );
        }, delay);
        timeouts.push(timerId);
      }
    }
  }

  return {
    upcoming,
    cleanup: () => {
      for (const id of timeouts) {
        window.clearTimeout(id);
      }
    },
  };
}
