import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  normalizeDni,
  extractDniBase,
  dniMatches,
  extractDayOrder,
  parseTimeRange,
  parseSpanishBoolean,
} from './utils.mjs';

/**
 * Creates and initializes the SQLite database.
 * @param {string} dbPath
 */
export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS attendees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dni_normalized TEXT NOT NULL UNIQUE,
      dni_base TEXT NOT NULL,
      dni_display TEXT NOT NULL,
      nombre TEXT NOT NULL,
      hotel TEXT NOT NULL DEFAULT '',
      habitacion TEXT NOT NULL DEFAULT '',
      direccion_hotel TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_attendees_dni_base ON attendees(dni_base);

    CREATE TABLE IF NOT EXISTS activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dia TEXT NOT NULL,
      dia_orden INTEGER NOT NULL DEFAULT 1,
      fecha TEXT NOT NULL DEFAULT '',
      hora_inicio TEXT NOT NULL,
      hora_fin TEXT NOT NULL DEFAULT '',
      nombre TEXT NOT NULL,
      descripcion TEXT NOT NULL DEFAULT '',
      punto_encuentro TEXT NOT NULL DEFAULT '',
      is_general INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(dia, hora_inicio, nombre)
    );

    CREATE TABLE IF NOT EXISTS attendee_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attendee_id INTEGER NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
      activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      necesita_tecnico INTEGER NOT NULL DEFAULT 0,
      cancelado INTEGER NOT NULL DEFAULT 0,
      cancelado_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(attendee_id, activity_id)
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM attendees').get();
  if (countRow.count === 0) {
    seedInitialData(db);
  }

  return {
    db,
    findAttendeeByDni: (rawDni) => findAttendeeByDni(db, rawDni),
    getAttendeeAgenda: (rawDni) => getAttendeeAgenda(db, rawDni),
    updateAttendeeActivity: (rawDni, activityId, updates) =>
      updateAttendeeActivity(db, rawDni, activityId, updates),
    getAdminOverview: () => getAdminOverview(db),
    importRows: (rows) => importRows(db, rows),
    createActivity: (payload) => createActivity(db, payload),
    updateActivity: (id, payload) => updateActivity(db, id, payload),
    deleteActivity: (id) => deleteActivity(db, id),
  };
}

function nowIso() {
  return new Date().toISOString();
}

function seedInitialData(db) {
  const now = nowIso();

  const attendees = [
    {
      dni: '12345678A',
      nombre: 'María del Carmen López',
      hotel: 'Hotel Barceló Punta Umbría Mar',
      habitacion: '214',
      direccion_hotel: 'Av. del Océano, 89, 21100 Punta Umbría, Huelva',
    },
    {
      dni: '87654321B',
      nombre: 'Antonio Jesús Ramírez',
      hotel: 'Hotel Barceló Punta Umbría Mar',
      habitacion: '308',
      direccion_hotel: 'Av. del Océano, 89, 21100 Punta Umbría, Huelva',
    },
    {
      dni: '11223344C',
      nombre: 'Lucía Fernández Gómez',
      hotel: 'Apartamentos Leo Punta Umbría',
      habitacion: '105-B',
      direccion_hotel: 'Calle de la Marisma, 12, 21100 Punta Umbría, Huelva',
    },
  ];

  const insertAttendee = db.prepare(`
    INSERT INTO attendees (dni_normalized, dni_base, dni_display, nombre, hotel, habitacion, direccion_hotel, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const a of attendees) {
    const norm = normalizeDni(a.dni);
    insertAttendee.run(
      norm,
      extractDniBase(norm),
      norm,
      a.nombre,
      a.hotel,
      a.habitacion,
      a.direccion_hotel,
      now,
    );
  }

  const activities = [
    {
      dia: 'Día 1',
      dia_orden: 1,
      fecha: '',
      hora_inicio: '16:30',
      hora_fin: '18:00',
      nombre: 'Recepción y entrega de acreditaciones',
      descripcion:
        'Bienvenida oficial de la Unidad Progresista de la ONCE, entrega de documentación en braille/tinta y asignación de habitaciones.',
      punto_encuentro: 'Hall Principal del Hotel Barceló Punta Umbría Mar',
    },
    {
      dia: 'Día 1',
      dia_orden: 1,
      fecha: '',
      hora_inicio: '19:00',
      hora_fin: '20:30',
      nombre: 'Paseo accesible por el Paseo Marítimo y bienvenida',
      descripcion:
        'Recorrido llano y accesible junto a la playa de La Canaleta con parada informativa.',
      punto_encuentro: 'Puerta principal del Hotel Barceló Punta Umbría Mar',
    },
    {
      dia: 'Día 2',
      dia_orden: 2,
      fecha: '',
      hora_inicio: '09:30',
      hora_fin: '11:30',
      nombre: 'Asamblea y encuentro de convivencia UP',
      descripcion:
        'Jornada de diálogo, balance anual y propuestas participativas de los afiliados y simpatizantes.',
      punto_encuentro: 'Salón Atlántico (Planta Baja), Hotel Barceló Punta Umbría Mar',
    },
    {
      dia: 'Día 2',
      dia_orden: 2,
      fecha: '',
      hora_inicio: '12:00',
      hora_fin: '14:00',
      nombre: 'Visita guiada al Paraje Natural Marismas del Odiel',
      descripcion:
        'Excursión en autobús adaptado con guía descriptivo y apoyo táctil sobre la fauna y salinas.',
      punto_encuentro: 'Parada de autobuses frente a Plaza 26 de Abril, Punta Umbría',
    },
    {
      dia: 'Día 2',
      dia_orden: 2,
      fecha: '',
      hora_inicio: '21:00',
      hora_fin: '23:30',
      nombre: 'Cena de gala y música en directo',
      descripcion:
        'Cena de hermandad con menú adaptado (alergias notificadas) y actuación musical.',
      punto_encuentro: 'Comedor Mirador, Hotel Barceló Punta Umbría Mar',
    },
    {
      dia: 'Día 3',
      dia_orden: 3,
      fecha: '',
      hora_inicio: '10:30',
      hora_fin: '12:30',
      nombre: 'Visita cultural a la Casa Museo de los Ingleses',
      descripcion:
        'Visita cultural accesible sobre la historia marinera y británica de Punta Umbría.',
      punto_encuentro: 'Entrada Casa Museo de los Ingleses, Calle Ancha, Punta Umbría',
    },
    {
      dia: 'Día 3',
      dia_orden: 3,
      fecha: '',
      hora_inicio: '13:30',
      hora_fin: '15:30',
      nombre: 'Almuerzo de despedida y cierre de convivencias',
      descripcion:
        'Almuerzo conjunto de despedida antes de la salida de los autobuses de regreso.',
      punto_encuentro: 'Salón Atlántico, Hotel Barceló Punta Umbría Mar',
    },
  ];

  const insertActivity = db.prepare(`
    INSERT INTO activities (dia, dia_orden, fecha, hora_inicio, hora_fin, nombre, descripcion, punto_encuentro, is_general, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const act of activities) {
    insertActivity.run(
      act.dia,
      act.dia_orden,
      act.fecha,
      act.hora_inicio,
      act.hora_fin,
      act.nombre,
      act.descripcion,
      act.punto_encuentro,
      now,
      now,
    );
  }

  const attendeeRows = db.prepare('SELECT id, dni_normalized FROM attendees').all();
  const activityRows = db.prepare('SELECT id, dia_orden, hora_inicio FROM activities').all();
  const insertEnrollment = db.prepare(`
    INSERT INTO attendee_activities (attendee_id, activity_id, necesita_tecnico, cancelado, cancelado_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const att of attendeeRows) {
    for (const act of activityRows) {
      const needsTech = att.dni_normalized === '12345678A' && act.dia_orden === 2 && act.hora_inicio === '12:00' ? 1 : 0;
      insertEnrollment.run(att.id, act.id, needsTech, 0, null, now);
    }
  }
}

function findAttendeeByDni(db, rawDni) {
  const norm = normalizeDni(rawDni);
  if (!norm) return null;

  const exact = db
    .prepare('SELECT * FROM attendees WHERE dni_normalized = ?')
    .get(norm);
  if (exact) return exact;

  const base = extractDniBase(norm);
  const candidates = db
    .prepare('SELECT * FROM attendees WHERE dni_base = ?')
    .all(base);

  return (
    candidates.find((c) => dniMatches(rawDni, c.dni_normalized, c.dni_base)) ??
    null
  );
}

function getAttendeeAgenda(db, rawDni) {
  const attendee = findAttendeeByDni(db, rawDni);
  if (!attendee) return null;

  const activities = db
    .prepare(
      `
      SELECT
        a.id,
        a.dia,
        a.dia_orden,
        a.fecha,
        a.hora_inicio,
        a.hora_fin,
        a.nombre,
        a.descripcion,
        a.punto_encuentro,
        aa.necesita_tecnico,
        aa.cancelado,
        aa.cancelado_at,
        aa.updated_at AS enrollment_updated_at
      FROM attendee_activities aa
      JOIN activities a ON a.id = aa.activity_id
      WHERE aa.attendee_id = ?
      ORDER BY a.dia_orden ASC, a.dia ASC, a.hora_inicio ASC, a.id ASC
    `,
    )
    .all(attendee.id)
    .map((row) => ({
      ...row,
      necesita_tecnico: Boolean(row.necesita_tecnico),
      cancelado: Boolean(row.cancelado),
    }));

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

function updateAttendeeActivity(db, rawDni, activityId, updates) {
  const attendee = findAttendeeByDni(db, rawDni);
  if (!attendee) return { error: 'Asistente no encontrado', status: 404 };

  const existing = db
    .prepare(
      'SELECT * FROM attendee_activities WHERE attendee_id = ? AND activity_id = ?',
    )
    .get(attendee.id, activityId);

  if (!existing) {
    return { error: 'Actividad no asignada a este asistente', status: 404 };
  }

  const now = nowIso();
  const nextNecesitaTecnico =
    typeof updates.necesita_tecnico === 'boolean'
      ? updates.necesita_tecnico
        ? 1
        : 0
      : existing.necesita_tecnico;

  let nextCancelado = existing.cancelado;
  let nextCanceladoAt = existing.cancelado_at;

  if (typeof updates.cancelado === 'boolean') {
    nextCancelado = updates.cancelado ? 1 : 0;
    if (updates.cancelado) {
      nextCanceladoAt = existing.cancelado ? existing.cancelado_at || now : now;
    } else {
      nextCanceladoAt = null;
    }
  }

  db.prepare(
    `
    UPDATE attendee_activities
    SET necesita_tecnico = ?, cancelado = ?, cancelado_at = ?, updated_at = ?
    WHERE attendee_id = ? AND activity_id = ?
  `,
  ).run(
    nextNecesitaTecnico,
    nextCancelado,
    nextCanceladoAt,
    now,
    attendee.id,
    activityId,
  );

  return {
    ok: true,
    attendeeId: attendee.id,
    activityId,
    necesita_tecnico: Boolean(nextNecesitaTecnico),
    cancelado: Boolean(nextCancelado),
    cancelado_at: nextCanceladoAt,
    updated_at: now,
  };
}

function getAdminOverview(db) {
  const attendees = db
    .prepare('SELECT * FROM attendees ORDER BY nombre ASC, id ASC')
    .all();

  const activities = db
    .prepare(
      'SELECT * FROM activities ORDER BY dia_orden ASC, dia ASC, hora_inicio ASC, id ASC',
    )
    .all();

  const enrollments = db
    .prepare(
      `
      SELECT
        aa.id,
        aa.attendee_id,
        aa.activity_id,
        aa.necesita_tecnico,
        aa.cancelado,
        aa.cancelado_at,
        aa.updated_at,
        att.dni_display AS dni,
        att.dni_normalized,
        att.nombre AS attendee_nombre,
        att.hotel,
        att.habitacion,
        act.dia,
        act.dia_orden,
        act.hora_inicio,
        act.hora_fin,
        act.nombre AS activity_nombre,
        act.punto_encuentro
      FROM attendee_activities aa
      JOIN attendees att ON att.id = aa.attendee_id
      JOIN activities act ON act.id = aa.activity_id
      ORDER BY act.dia_orden ASC, act.hora_inicio ASC, att.nombre ASC
    `,
    )
    .all()
    .map((r) => ({
      ...r,
      necesita_tecnico: Boolean(r.necesita_tecnico),
      cancelado: Boolean(r.cancelado),
    }));

  return {
    attendees,
    activities: activities.map((a) => ({
      ...a,
      is_general: Boolean(a.is_general),
    })),
    enrollments,
    serverTime: nowIso(),
  };
}

function importRows(db, rows) {
  if (!Array.isArray(rows)) {
    throw new Error('Se esperaba una lista de filas');
  }

  const now = nowIso();
  let attendeesCreated = 0;
  let attendeesUpdated = 0;
  let activitiesCreated = 0;
  let activitiesUpdated = 0;
  let enrollmentsProcessed = 0;
  const errors = [];

  const getAttendeeByNorm = db.prepare(
    'SELECT * FROM attendees WHERE dni_normalized = ?',
  );
  const insertAttendee = db.prepare(`
    INSERT INTO attendees (dni_normalized, dni_base, dni_display, nombre, hotel, habitacion, direccion_hotel, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateAttendee = db.prepare(`
    UPDATE attendees
    SET nombre = ?, hotel = ?, habitacion = ?, direccion_hotel = ?, updated_at = ?
    WHERE id = ?
  `);

  const getActivityByKey = db.prepare(
    'SELECT * FROM activities WHERE dia = ? AND hora_inicio = ? AND nombre = ?',
  );
  const insertActivity = db.prepare(`
    INSERT INTO activities (dia, dia_orden, fecha, hora_inicio, hora_fin, nombre, descripcion, punto_encuentro, is_general, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const updateActivity = db.prepare(`
    UPDATE activities
    SET dia_orden = ?, fecha = ?, hora_fin = ?, descripcion = ?, punto_encuentro = ?, updated_at = ?
    WHERE id = ?
  `);

  const getEnrollment = db.prepare(
    'SELECT * FROM attendee_activities WHERE attendee_id = ? AND activity_id = ?',
  );
  const insertEnrollment = db.prepare(`
    INSERT INTO attendee_activities (attendee_id, activity_id, necesita_tecnico, cancelado, cancelado_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const updateEnrollment = db.prepare(`
    UPDATE attendee_activities
    SET necesita_tecnico = ?, updated_at = ?
    WHERE id = ?
  `);

  db.exec('BEGIN;');
  try {
    rows.forEach((rawRow, index) => {
      // Case-insensitive flexible column lookup
      const row = {};
      for (const [k, v] of Object.entries(rawRow || {})) {
        const cleanKey = String(k)
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[\s]+/g, '_');
        row[cleanKey] = v;
      }

      const rawDni = row.dni ?? '';
      const normDni = normalizeDni(rawDni);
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
        return;
      }

      const { horaInicio, horaFin } = parseTimeRange(row.hora, row.hora_fin);
      const necesitaTecnico = parseSpanishBoolean(row.necesita_tecnico) ? 1 : 0;

      // 1. Upsert attendee (also check base match if same DNI without/with letter)
      let attendee = getAttendeeByNorm.get(normDni);
      if (!attendee) {
        const base = extractDniBase(normDni);
        const candidates = db
          .prepare('SELECT * FROM attendees WHERE dni_base = ?')
          .all(base);
        attendee = candidates.find((c) =>
          dniMatches(normDni, c.dni_normalized, c.dni_base),
        );
      }

      let attendeeId;
      if (attendee) {
        attendeeId = attendee.id;
        updateAttendee.run(
          nombre || attendee.nombre,
          hotel || attendee.hotel,
          habitacion || attendee.habitacion,
          direccionHotel || attendee.direccion_hotel,
          now,
          attendeeId,
        );
        attendeesUpdated += 1;
      } else {
        const res = insertAttendee.run(
          normDni,
          extractDniBase(normDni),
          normDni,
          nombre,
          hotel,
          habitacion,
          direccionHotel,
          now,
        );
        attendeeId = Number(res.lastInsertRowid);
        attendeesCreated += 1;
      }

      // 2. Upsert activity without duplicating
      let activity = getActivityByKey.get(dia, horaInicio, actividadNombre);
      const diaOrden = extractDayOrder(dia);
      let activityId;
      if (activity) {
        activityId = activity.id;
        updateActivity.run(
          diaOrden,
          fecha || activity.fecha,
          horaFin || activity.hora_fin,
          descripcion || activity.descripcion,
          puntoEncuentro || activity.punto_encuentro,
          now,
          activityId,
        );
        activitiesUpdated += 1;
      } else {
        const res = insertActivity.run(
          dia,
          diaOrden,
          fecha,
          horaInicio,
          horaFin,
          actividadNombre,
          descripcion,
          puntoEncuentro,
          now,
          now,
        );
        activityId = Number(res.lastInsertRowid);
        activitiesCreated += 1;
      }

      // 3. Upsert enrollment without duplicating
      const enrollment = getEnrollment.get(attendeeId, activityId);
      if (enrollment) {
        updateEnrollment.run(necesitaTecnico, now, enrollment.id);
      } else {
        insertEnrollment.run(attendeeId, activityId, necesitaTecnico, 0, null, now);
      }
      enrollmentsProcessed += 1;
    });

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return {
    attendeesCreated,
    attendeesUpdated,
    activitiesCreated,
    activitiesUpdated,
    enrollmentsProcessed,
    errors,
  };
}

function createActivity(db, payload) {
  const now = nowIso();
  const dia = String(payload.dia ?? 'Día 1').trim() || 'Día 1';
  const diaOrden = extractDayOrder(dia);
  const horaInicio = String(payload.hora_inicio ?? '09:00').trim() || '09:00';
  const horaFin = String(payload.hora_fin ?? '').trim();
  const nombre = String(payload.nombre ?? '').trim();
  const descripcion = String(payload.descripcion ?? '').trim();
  const puntoEncuentro = String(payload.punto_encuentro ?? '').trim();
  const fecha = String(payload.fecha ?? '').trim();
  const assignAll = Boolean(payload.assignAll ?? true);

  if (!nombre) {
    return { error: 'El nombre de la actividad es obligatorio', status: 400 };
  }

  const existing = db
    .prepare(
      'SELECT * FROM activities WHERE dia = ? AND hora_inicio = ? AND nombre = ?',
    )
    .get(dia, horaInicio, nombre);
  if (existing) {
    return {
      error: 'Ya existe una actividad con ese día, hora de inicio y nombre',
      status: 409,
    };
  }

  const res = db
    .prepare(
      `
    INSERT INTO activities (dia, dia_orden, fecha, hora_inicio, hora_fin, nombre, descripcion, punto_encuentro, is_general, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `,
    )
    .run(
      dia,
      diaOrden,
      fecha,
      horaInicio,
      horaFin,
      nombre,
      descripcion,
      puntoEncuentro,
      now,
      now,
    );

  const activityId = Number(res.lastInsertRowid);

  if (assignAll) {
    const attendees = db.prepare('SELECT id FROM attendees').all();
    const insertEnrollment = db.prepare(`
      INSERT OR IGNORE INTO attendee_activities (attendee_id, activity_id, necesita_tecnico, cancelado, cancelado_at, updated_at)
      VALUES (?, ?, 0, 0, NULL, ?)
    `);
    for (const att of attendees) {
      insertEnrollment.run(att.id, activityId, now);
    }
  }

  const created = db.prepare('SELECT * FROM activities WHERE id = ?').get(activityId);
  return { ok: true, activity: { ...created, is_general: Boolean(created.is_general) } };
}

function updateActivity(db, id, payload) {
  const existing = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  if (!existing) {
    return { error: 'Actividad no encontrada', status: 404 };
  }

  const now = nowIso();
  const dia = String(payload.dia ?? existing.dia).trim() || existing.dia;
  const diaOrden = extractDayOrder(dia);
  const horaInicio =
    String(payload.hora_inicio ?? existing.hora_inicio).trim() ||
    existing.hora_inicio;
  const horaFin =
    payload.hora_fin !== undefined
      ? String(payload.hora_fin).trim()
      : existing.hora_fin;
  const nombre = String(payload.nombre ?? existing.nombre).trim();
  const descripcion =
    payload.descripcion !== undefined
      ? String(payload.descripcion).trim()
      : existing.descripcion;
  const puntoEncuentro =
    payload.punto_encuentro !== undefined
      ? String(payload.punto_encuentro).trim()
      : existing.punto_encuentro;
  const fecha =
    payload.fecha !== undefined ? String(payload.fecha).trim() : existing.fecha;

  if (!nombre) {
    return { error: 'El nombre de la actividad es obligatorio', status: 400 };
  }

  db.prepare(
    `
    UPDATE activities
    SET dia = ?, dia_orden = ?, fecha = ?, hora_inicio = ?, hora_fin = ?, nombre = ?, descripcion = ?, punto_encuentro = ?, updated_at = ?
    WHERE id = ?
  `,
  ).run(
    dia,
    diaOrden,
    fecha,
    horaInicio,
    horaFin,
    nombre,
    descripcion,
    puntoEncuentro,
    now,
    id,
  );

  const updated = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  return { ok: true, activity: { ...updated, is_general: Boolean(updated.is_general) } };
}

function deleteActivity(db, id) {
  const existing = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  if (!existing) {
    return { error: 'Actividad no encontrada', status: 404 };
  }
  db.prepare('DELETE FROM activities WHERE id = ?').run(id);
  return { ok: true };
}
