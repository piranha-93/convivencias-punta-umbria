import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import type {
  ActivityCatalogItem,
  AdminAttendeeRow,
  AdminOverview,
  AttendeeActivity,
  AttendeeAgenda,
  EnrollmentRow,
} from '../types';
import {
  dniMatches,
  extractDayOrder,
  extractDniBase,
  normalizeDni,
  parseSpanishBoolean,
  parseTimeRange,
} from '../utils/dni';

export interface ImportSummary {
  attendeesCreated: number;
  attendeesUpdated: number;
  activitiesCreated: number;
  activitiesUpdated: number;
  enrollmentsProcessed: number;
  errors: string[];
}

export function getBackendMode(): 'supabase' | 'local' {
  return isSupabaseConfigured() ? 'supabase' : 'local';
}

async function parseApiJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'No hay servidor local activo ni conexión configurada con Supabase. Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en las variables de entorno.',
    );
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Attendee Operations
// ---------------------------------------------------------------------------

async function findSupabaseAttendee(rawDni: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado');

  const norm = normalizeDni(rawDni);
  if (!norm) return null;

  const { data: exact, error: exactErr } = await supabase
    .from('attendees')
    .select('*')
    .eq('dni_normalized', norm)
    .maybeSingle();

  if (exactErr) throw new Error(exactErr.message);
  if (exact) return exact;

  const base = extractDniBase(norm);
  const { data: candidates, error: candErr } = await supabase
    .from('attendees')
    .select('*')
    .eq('dni_base', base);

  if (candErr) throw new Error(candErr.message);
  return (
    (candidates ?? []).find((c) =>
      dniMatches(rawDni, c.dni_normalized, c.dni_base),
    ) ?? null
  );
}

export async function fetchAttendeeAgendaByDni(
  rawDni: string,
): Promise<AttendeeAgenda> {
  if (!isSupabaseConfigured()) {
    const res = await fetch('/api/auth/dni', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dni: rawDni }),
    });
    const data = await parseApiJson<{ error?: string } & AttendeeAgenda>(res);
    if (!res.ok) {
      throw new Error(
        data.error || 'No se pudo acceder con ese número de DNI.',
      );
    }
    return data;
  }

  const supabase = getSupabaseClient()!;
  const attendee = await findSupabaseAttendee(rawDni);
  if (!attendee) {
    throw new Error(
      'No hemos encontrado ningún asistente registrado con ese DNI. Comprueba los números o consulta con la organización.',
    );
  }

  const { data: rows, error } = await supabase
    .from('attendee_activities')
    .select(
      `
      necesita_tecnico,
      cancelado,
      cancelado_at,
      updated_at,
      activities (
        id,
        dia,
        dia_orden,
        fecha,
        hora_inicio,
        hora_fin,
        nombre,
        descripcion,
        punto_encuentro
      )
    `,
    )
    .eq('attendee_id', attendee.id);

  if (error) throw new Error(error.message);

  interface JoinedRow {
    necesita_tecnico: boolean;
    cancelado: boolean;
    cancelado_at: string | null;
    updated_at: string;
    activities: {
      id: number;
      dia: string;
      dia_orden: number;
      fecha: string;
      hora_inicio: string;
      hora_fin: string;
      nombre: string;
      descripcion: string;
      punto_encuentro: string;
    } | null;
  }

  const activities: AttendeeActivity[] = ((rows ?? []) as unknown as JoinedRow[])
    .filter((r) => r.activities !== null)
    .map((r) => ({
      id: r.activities!.id,
      dia: r.activities!.dia,
      dia_orden: r.activities!.dia_orden,
      fecha: r.activities!.fecha,
      hora_inicio: r.activities!.hora_inicio,
      hora_fin: r.activities!.hora_fin,
      nombre: r.activities!.nombre,
      descripcion: r.activities!.descripcion,
      punto_encuentro: r.activities!.punto_encuentro,
      necesita_tecnico: Boolean(r.necesita_tecnico),
      cancelado: Boolean(r.cancelado),
      cancelado_at: r.cancelado_at,
      enrollment_updated_at: r.updated_at,
    }))
    .sort((a, b) => {
      if (a.dia_orden !== b.dia_orden) return a.dia_orden - b.dia_orden;
      if (a.dia !== b.dia) return a.dia.localeCompare(b.dia, 'es');
      if (a.hora_inicio !== b.hora_inicio)
        return a.hora_inicio.localeCompare(b.hora_inicio);
      return a.id - b.id;
    });

  return {
    attendee: {
      id: attendee.id,
      dni: attendee.dni_display,
      dniNormalized: attendee.dni_normalized,
      nombre: attendee.nombre,
      hotel: attendee.hotel,
      habitacion: attendee.habitacion,
      direccionHotel: attendee.direccion_hotel,
    },
    activities,
  };
}

export async function updateAttendeeActivityState(
  dni: string,
  activityId: number,
  updates: { necesita_tecnico?: boolean; cancelado?: boolean },
): Promise<{
  necesita_tecnico: boolean;
  cancelado: boolean;
  cancelado_at: string | null;
}> {
  if (!isSupabaseConfigured()) {
    const res = await fetch(
      `/api/attendee/${encodeURIComponent(dni)}/activities/${activityId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      },
    );
    if (!res.ok) throw new Error('Error al guardar el cambio en el servidor.');
    return (await res.json()) as {
      necesita_tecnico: boolean;
      cancelado: boolean;
      cancelado_at: string | null;
    };
  }

  const supabase = getSupabaseClient()!;
  const attendee = await findSupabaseAttendee(dni);
  if (!attendee) throw new Error('Asistente no encontrado.');

  const { data: existing, error: fetchErr } = await supabase
    .from('attendee_activities')
    .select('*')
    .eq('attendee_id', attendee.id)
    .eq('activity_id', activityId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error('Actividad no asignada a este asistente.');
  }

  const nowIso = new Date().toISOString();
  const nextNecesitaTecnico =
    typeof updates.necesita_tecnico === 'boolean'
      ? updates.necesita_tecnico
      : Boolean(existing.necesita_tecnico);

  let nextCancelado = Boolean(existing.cancelado);
  let nextCanceladoAt: string | null = existing.cancelado_at;

  if (typeof updates.cancelado === 'boolean') {
    nextCancelado = updates.cancelado;
    nextCanceladoAt = updates.cancelado
      ? existing.cancelado
        ? existing.cancelado_at || nowIso
        : nowIso
      : null;
  }

  const { data: updated, error: updateErr } = await supabase
    .from('attendee_activities')
    .update({
      necesita_tecnico: nextNecesitaTecnico,
      cancelado: nextCancelado,
      cancelado_at: nextCanceladoAt,
      updated_at: nowIso,
    })
    .eq('attendee_id', attendee.id)
    .eq('activity_id', activityId)
    .select('*')
    .single();

  if (updateErr) throw new Error(updateErr.message);

  return {
    necesita_tecnico: Boolean(updated.necesita_tecnico),
    cancelado: Boolean(updated.cancelado),
    cancelado_at: updated.cancelado_at,
  };
}

/**
 * Subscribes an attendee's agenda to live cloud updates (Supabase Realtime).
 */
export function subscribeToAttendeeRealtime(
  attendeeId: number,
  dni: string,
  onAgendaUpdate: (agenda: AttendeeAgenda) => void,
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const refresh = () => {
    void fetchAttendeeAgendaByDni(dni)
      .then(onAgendaUpdate)
      .catch(() => {
        // Ignore transient offline errors
      });
  };

  const channel = supabase
    .channel(`attendee-sync-${attendeeId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'attendee_activities',
        filter: `attendee_id=eq.${attendeeId}`,
      },
      refresh,
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'activities',
      },
      refresh,
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'attendees',
        filter: `id=eq.${attendeeId}`,
      },
      refresh,
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Admin Operations
// ---------------------------------------------------------------------------

export async function loginAdmin(password: string): Promise<string> {
  if (!isSupabaseConfigured()) {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await parseApiJson<{ error?: string; token?: string }>(res);
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Contraseña incorrecta.');
    }
    return data.token;
  }

  const supabase = getSupabaseClient()!;
  const { data, error } = await supabase.rpc('verify_admin_password', {
    p_password: password,
  });

  if (error) {
    throw new Error(
      `No se pudo verificar la contraseña en Supabase (${error.message}). Asegúrate de haber ejecutado supabase/schema.sql.`,
    );
  }

  if (!data) {
    throw new Error('Contraseña incorrecta. Verifica la clave de organización.');
  }

  return 'supabase-admin-session';
}

export async function fetchAdminOverviewData(
  token: string,
): Promise<AdminOverview> {
  if (!isSupabaseConfigured()) {
    const res = await fetch('/api/admin/overview', {
      headers: { 'x-admin-token': token },
    });
    if (res.status === 401) {
      throw new Error('UNAUTHORIZED');
    }
    if (!res.ok) {
      throw new Error('No se pudo cargar el panel de administración.');
    }
    return (await res.json()) as AdminOverview;
  }

  const supabase = getSupabaseClient()!;
  const [attRes, actRes, enrRes] = await Promise.all([
    supabase
      .from('attendees')
      .select('*')
      .order('nombre', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('activities')
      .select('*')
      .order('dia_orden', { ascending: true })
      .order('dia', { ascending: true })
      .order('hora_inicio', { ascending: true })
      .order('id', { ascending: true }),
    supabase.from('attendee_activities').select('*'),
  ]);

  if (attRes.error) throw new Error(attRes.error.message);
  if (actRes.error) throw new Error(actRes.error.message);
  if (enrRes.error) throw new Error(enrRes.error.message);

  const attendees = (attRes.data ?? []) as AdminAttendeeRow[];
  const activities = ((actRes.data ?? []) as ActivityCatalogItem[]).map(
    (a) => ({
      ...a,
      is_general: Boolean(a.is_general),
    }),
  );

  const attendeeMap = new Map(attendees.map((a) => [a.id, a]));
  const activityMap = new Map(activities.map((a) => [a.id, a]));

  const enrollments: EnrollmentRow[] = (enrRes.data ?? [])
    .map((row) => {
      const att = attendeeMap.get(row.attendee_id);
      const act = activityMap.get(row.activity_id);
      if (!att || !act) return null;
      return {
        id: row.id,
        attendee_id: row.attendee_id,
        activity_id: row.activity_id,
        necesita_tecnico: Boolean(row.necesita_tecnico),
        cancelado: Boolean(row.cancelado),
        cancelado_at: row.cancelado_at,
        updated_at: row.updated_at,
        dni: att.dni_display,
        dni_normalized: att.dni_normalized,
        attendee_nombre: att.nombre,
        hotel: att.hotel,
        habitacion: att.habitacion,
        dia: act.dia,
        dia_orden: act.dia_orden,
        hora_inicio: act.hora_inicio,
        hora_fin: act.hora_fin,
        activity_nombre: act.nombre,
        punto_encuentro: act.punto_encuentro,
      };
    })
    .filter((r): r is EnrollmentRow => r !== null)
    .sort((a, b) => {
      if (a.dia_orden !== b.dia_orden) return a.dia_orden - b.dia_orden;
      if (a.hora_inicio !== b.hora_inicio)
        return a.hora_inicio.localeCompare(b.hora_inicio);
      return a.attendee_nombre.localeCompare(b.attendee_nombre, 'es');
    });

  return {
    attendees,
    activities,
    enrollments,
    serverTime: new Date().toISOString(),
  };
}

export function subscribeToAdminRealtime(
  token: string,
  onOverview: (overview: AdminOverview) => void,
  onConnectionChange: (connected: boolean) => void,
  onUnauthorized: () => void,
): () => void {
  if (!isSupabaseConfigured()) {
    const es = new EventSource(
      `/api/admin/stream?token=${encodeURIComponent(token)}`,
    );
    es.addEventListener('overview', (event) => {
      try {
        const parsed = JSON.parse(event.data) as AdminOverview;
        onOverview(parsed);
        onConnectionChange(true);
      } catch {
        // Ignore
      }
    });
    es.onopen = () => onConnectionChange(true);
    es.onerror = () => onConnectionChange(false);

    return () => {
      es.close();
      onConnectionChange(false);
    };
  }

  const supabase = getSupabaseClient()!;
  let debounceTimer: number | null = null;

  const refresh = () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      void fetchAdminOverviewData(token)
        .then(onOverview)
        .catch((err) => {
          if (err instanceof Error && err.message === 'UNAUTHORIZED') {
            onUnauthorized();
          }
        });
    }, 150);
  };

  const channel = supabase
    .channel('admin-realtime-monitor')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attendees' },
      refresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'activities' },
      refresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attendee_activities' },
      refresh,
    )
    .subscribe((status) => {
      onConnectionChange(status === 'SUBSCRIBED');
    });

  return () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    onConnectionChange(false);
    void supabase.removeChannel(channel);
  };
}

export async function importExcelRows(
  token: string,
  rows: Record<string, unknown>[],
): Promise<{ summary: ImportSummary; overview: AdminOverview }> {
  if (!isSupabaseConfigured()) {
    const res = await fetch('/api/admin/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify({ rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al importar el archivo.');
    }
    return { summary: data.summary, overview: data.overview };
  }

  const supabase = getSupabaseClient()!;
  const nowIso = new Date().toISOString();
  let attendeesCreated = 0;
  let attendeesUpdated = 0;
  let activitiesCreated = 0;
  let activitiesUpdated = 0;
  let enrollmentsProcessed = 0;
  const errors: string[] = [];

  // Load current attendees and activities to perform clean idempotent upserts
  const [attRes, actRes] = await Promise.all([
    supabase.from('attendees').select('*'),
    supabase.from('activities').select('*'),
  ]);
  if (attRes.error) throw new Error(attRes.error.message);
  if (actRes.error) throw new Error(actRes.error.message);

  const existingAttendees = [...(attRes.data ?? [])];
  const existingActivities = [...(actRes.data ?? [])];

  for (let index = 0; index < rows.length; index++) {
    const rawRow = rows[index] || {};
    const row: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      const cleanKey = String(k)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\s]+/g, '_');
      row[cleanKey] = v;
    }

    const normDni = normalizeDni(row.dni ?? '');
    const nombre = String(row.nombre ?? '').trim();
    const hotel = String(row.hotel ?? '').trim();
    const habitacion = String(row.habitacion ?? '').trim();
    const direccionHotel = String(row.direccion_hotel ?? '').trim();
    const dia = String(row.dia ?? 'Día 1').trim() || 'Día 1';
    const actividadNombre = String(row.actividad ?? '').trim();
    const puntoEncuentro = String(row.punto_encuentro ?? '').trim();
    const descripcion = String(row.descripcion ?? '').trim();
    const fecha = String(row.fecha ?? '').trim();

    if (!normDni || !nombre || !actividadNombre) {
      errors.push(
        `Fila ${index + 2}: faltan campos obligatorios (DNI, Nombre o Actividad).`,
      );
      continue;
    }

    const { horaInicio, horaFin } = parseTimeRange(row.hora, row.hora_fin);
    const necesitaTecnico = parseSpanishBoolean(row.necesita_tecnico);

    // 1. Upsert attendee without duplicating
    const dniBase = extractDniBase(normDni);
    let attendee = existingAttendees.find(
      (a) =>
        a.dni_normalized === normDni ||
        (a.dni_base === dniBase &&
          dniMatches(normDni, a.dni_normalized, a.dni_base)),
    );

    if (attendee) {
      const { data: updAtt, error: updErr } = await supabase
        .from('attendees')
        .update({
          nombre: nombre || attendee.nombre,
          hotel: hotel || attendee.hotel,
          habitacion: habitacion || attendee.habitacion,
          direccion_hotel: direccionHotel || attendee.direccion_hotel,
          updated_at: nowIso,
        })
        .eq('id', attendee.id)
        .select('*')
        .single();
      if (updErr) throw new Error(updErr.message);
      attendee = updAtt;
      attendeesUpdated += 1;
    } else {
      const { data: insAtt, error: insErr } = await supabase
        .from('attendees')
        .insert({
          dni_normalized: normDni,
          dni_base: dniBase,
          dni_display: normDni,
          nombre,
          hotel,
          habitacion,
          direccion_hotel: direccionHotel,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (insErr) throw new Error(insErr.message);
      attendee = insAtt;
      existingAttendees.push(insAtt);
      attendeesCreated += 1;
    }

    // 2. Upsert activity without duplicating
    const diaOrden = extractDayOrder(dia);
    let activity = existingActivities.find(
      (a) =>
        a.dia === dia &&
        a.hora_inicio === horaInicio &&
        a.nombre === actividadNombre,
    );

    if (activity) {
      const { data: updAct, error: updActErr } = await supabase
        .from('activities')
        .update({
          dia_orden: diaOrden,
          fecha: fecha || activity.fecha,
          hora_fin: horaFin || activity.hora_fin,
          descripcion: descripcion || activity.descripcion,
          punto_encuentro: puntoEncuentro || activity.punto_encuentro,
          updated_at: nowIso,
        })
        .eq('id', activity.id)
        .select('*')
        .single();
      if (updActErr) throw new Error(updActErr.message);
      activity = updAct;
      activitiesUpdated += 1;
    } else {
      const { data: insAct, error: insActErr } = await supabase
        .from('activities')
        .insert({
          dia,
          dia_orden: diaOrden,
          fecha,
          hora_inicio: horaInicio,
          hora_fin: horaFin,
          nombre: actividadNombre,
          descripcion,
          punto_encuentro: puntoEncuentro,
          is_general: true,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (insActErr) throw new Error(insActErr.message);
      activity = insAct;
      existingActivities.push(insAct);
      activitiesCreated += 1;
    }

    // 3. Upsert enrollment without duplicating
    const { error: enrErr } = await supabase
      .from('attendee_activities')
      .upsert(
        {
          attendee_id: attendee.id,
          activity_id: activity.id,
          necesita_tecnico: necesitaTecnico,
          updated_at: nowIso,
        },
        { onConflict: 'attendee_id,activity_id' },
      );

    if (enrErr) throw new Error(enrErr.message);
    enrollmentsProcessed += 1;
  }

  const overview = await fetchAdminOverviewData(token);
  return {
    summary: {
      attendeesCreated,
      attendeesUpdated,
      activitiesCreated,
      activitiesUpdated,
      enrollmentsProcessed,
      errors,
    },
    overview,
  };
}

export async function createAdminActivity(
  token: string,
  payload: {
    dia: string;
    hora_inicio: string;
    hora_fin: string;
    nombre: string;
    descripcion: string;
    punto_encuentro: string;
    assignAll: boolean;
  },
): Promise<ActivityCatalogItem> {
  if (!isSupabaseConfigured()) {
    const res = await fetch('/api/admin/activities', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo crear la actividad.');
    }
    return data.activity as ActivityCatalogItem;
  }

  const supabase = getSupabaseClient()!;
  const nowIso = new Date().toISOString();
  const dia = payload.dia.trim() || 'Día 1';
  const horaInicio = payload.hora_inicio.trim() || '09:00';
  const nombre = payload.nombre.trim();

  if (!nombre) {
    throw new Error('El nombre de la actividad es obligatorio.');
  }

  const { data: created, error } = await supabase
    .from('activities')
    .insert({
      dia,
      dia_orden: extractDayOrder(dia),
      fecha: '',
      hora_inicio: horaInicio,
      hora_fin: payload.hora_fin.trim(),
      nombre,
      descripcion: payload.descripcion.trim(),
      punto_encuentro: payload.punto_encuentro.trim(),
      is_general: true,
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        'Ya existe una actividad con ese día, hora de inicio y nombre.',
      );
    }
    throw new Error(error.message);
  }

  if (payload.assignAll) {
    const { data: attendees } = await supabase.from('attendees').select('id');
    if (attendees && attendees.length > 0) {
      const inserts = attendees.map((a) => ({
        attendee_id: a.id,
        activity_id: created.id,
        necesita_tecnico: false,
        cancelado: false,
        cancelado_at: null,
        updated_at: nowIso,
      }));
      await supabase
        .from('attendee_activities')
        .upsert(inserts, {
          onConflict: 'attendee_id,activity_id',
          ignoreDuplicates: true,
        });
    }
  }

  return created as ActivityCatalogItem;
}

export async function updateAdminActivity(
  token: string,
  activityId: number,
  payload: {
    dia: string;
    hora_inicio: string;
    hora_fin: string;
    nombre: string;
    descripcion: string;
    punto_encuentro: string;
  },
): Promise<ActivityCatalogItem> {
  if (!isSupabaseConfigured()) {
    const res = await fetch(`/api/admin/activities/${activityId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo actualizar la actividad.');
    }
    return data.activity as ActivityCatalogItem;
  }

  const supabase = getSupabaseClient()!;
  const dia = payload.dia.trim() || 'Día 1';
  const { data: updated, error } = await supabase
    .from('activities')
    .update({
      dia,
      dia_orden: extractDayOrder(dia),
      hora_inicio: payload.hora_inicio.trim(),
      hora_fin: payload.hora_fin.trim(),
      nombre: payload.nombre.trim(),
      descripcion: payload.descripcion.trim(),
      punto_encuentro: payload.punto_encuentro.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', activityId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return updated as ActivityCatalogItem;
}

export async function deleteAdminActivity(
  token: string,
  activityId: number,
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const res = await fetch(`/api/admin/activities/${activityId}`, {
      method: 'DELETE',
      headers: { 'x-admin-token': token },
    });
    if (!res.ok) {
      throw new Error('No se pudo eliminar la actividad.');
    }
    return;
  }

  const supabase = getSupabaseClient()!;
  const { error } = await supabase
    .from('activities')
    .delete()
    .eq('id', activityId);
  if (error) throw new Error(error.message);
}
