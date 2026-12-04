import type { AttendeeAgenda } from '../types';

const SESSION_DNI_KEY = 'convivencias_up_session_dni';
const AGENDA_CACHE_PREFIX = 'convivencias_up_agenda_';
const PENDING_SYNC_KEY = 'convivencias_up_pending_sync';

export interface PendingMutation {
  dni: string;
  activityId: number;
  updates: {
    necesita_tecnico?: boolean;
    cancelado?: boolean;
  };
  queuedAt: string;
}

export function getSavedSessionDni(): string | null {
  try {
    return localStorage.getItem(SESSION_DNI_KEY);
  } catch {
    return null;
  }
}

export function saveSessionDni(dni: string): void {
  try {
    localStorage.setItem(SESSION_DNI_KEY, dni);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSessionDni(): void {
  try {
    localStorage.removeItem(SESSION_DNI_KEY);
  } catch {
    // Ignore
  }
}

export function saveAgendaCache(dniKey: string, agenda: AttendeeAgenda): void {
  try {
    localStorage.setItem(
      `${AGENDA_CACHE_PREFIX}${dniKey.toUpperCase()}`,
      JSON.stringify(agenda),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAgendaCache(dniKey: string): AttendeeAgenda | null {
  try {
    const raw = localStorage.getItem(
      `${AGENDA_CACHE_PREFIX}${dniKey.toUpperCase()}`,
    );
    return raw ? (JSON.parse(raw) as AttendeeAgenda) : null;
  } catch {
    return null;
  }
}

export function queuePendingMutation(mutation: PendingMutation): void {
  try {
    const current = getPendingMutations();
    const filtered = current.filter(
      (item) =>
        !(
          item.dni === mutation.dni && item.activityId === mutation.activityId
        ),
    );
    const existing = current.find(
      (item) =>
        item.dni === mutation.dni && item.activityId === mutation.activityId,
    );
    filtered.push({
      dni: mutation.dni,
      activityId: mutation.activityId,
      updates: {
        ...(existing?.updates ?? {}),
        ...mutation.updates,
      },
      queuedAt: mutation.queuedAt,
    });
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore
  }
}

export function getPendingMutations(): PendingMutation[] {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEY);
    return raw ? (JSON.parse(raw) as PendingMutation[]) : [];
  } catch {
    return [];
  }
}

export function clearPendingMutations(): void {
  try {
    localStorage.removeItem(PENDING_SYNC_KEY);
  } catch {
    // Ignore
  }
}
