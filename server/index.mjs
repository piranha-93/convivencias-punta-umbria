import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createDatabase } from './db.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Creates the Express application backed by the given SQLite path.
 * @param {object} [options]
 * @param {string} [options.dbPath]
 * @param {string} [options.adminPassword]
 */
export function createApp(options = {}) {
  const dbPath =
    options.dbPath ??
    process.env.DB_PATH ??
    path.join(ROOT_DIR, 'data', 'convivencias.db');
  const adminPassword =
    options.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'UP-ONCE-2026';

  const store = createDatabase(dbPath);
  const app = express();
  const validTokens = new Set();
  const sseClients = new Set();

  app.use(express.json({ limit: '10mb' }));

  function broadcastUpdate(reason = 'update') {
    if (sseClients.size === 0) return;
    const overview = store.getAdminOverview();
    const payload = JSON.stringify({ reason, ...overview });
    for (const res of sseClients) {
      res.write(`event: overview\ndata: ${payload}\n\n`);
    }
  }

  function requireAdmin(req, res, next) {
    const headerToken = req.headers['x-admin-token'];
    const queryToken = req.query.token;
    const token =
      typeof headerToken === 'string'
        ? headerToken
        : typeof queryToken === 'string'
          ? queryToken
          : '';

    if (!token || !validTokens.has(token)) {
      return res.status(401).json({
        error: 'Sesión de organización no autorizada. Inicia sesión de nuevo.',
      });
    }
    return next();
  }

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'convivencias-up-punta-umbria' });
  });

  // Attendee Login by DNI (normalizes spaces, hyphens, case; accepts with or without letter)
  app.post('/api/auth/dni', (req, res) => {
    const rawDni = String(req.body?.dni ?? '').trim();
    if (!rawDni) {
      return res.status(400).json({
        error:
          'Por favor, introduce tu número de DNI (por ejemplo, 12345678A o 12345678).',
      });
    }

    const agenda = store.getAttendeeAgenda(rawDni);
    if (!agenda) {
      return res.status(404).json({
        error:
          'No hemos encontrado ningún asistente registrado con ese DNI. Comprueba los números o consulta con la organización.',
      });
    }

    return res.json(agenda);
  });

  // Get Attendee Agenda
  app.get('/api/attendee/:dni', (req, res) => {
    const agenda = store.getAttendeeAgenda(req.params.dni);
    if (!agenda) {
      return res.status(404).json({
        error: 'Asistente no encontrado.',
      });
    }
    return res.json(agenda);
  });

  // Toggle Support Technician or Cancel/Re-enroll Attendance
  app.patch('/api/attendee/:dni/activities/:activityId', (req, res) => {
    const activityId = Number.parseInt(req.params.activityId, 10);
    if (Number.isNaN(activityId)) {
      return res.status(400).json({ error: 'Identificador de actividad no válido.' });
    }

    const result = store.updateAttendeeActivity(req.params.dni, activityId, {
      necesita_tecnico:
        typeof req.body?.necesita_tecnico === 'boolean'
          ? req.body.necesita_tecnico
          : undefined,
      cancelado:
        typeof req.body?.cancelado === 'boolean'
          ? req.body.cancelado
          : undefined,
    });

    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    broadcastUpdate('attendee_change');
    return res.json(result);
  });

  // Admin Login
  app.post('/api/admin/login', (req, res) => {
    const password = String(req.body?.password ?? '');
    if (password !== adminPassword) {
      return res.status(401).json({
        error: 'Contraseña incorrecta. Verifica la clave de organización.',
      });
    }

    const token = crypto.randomBytes(24).toString('hex');
    validTokens.add(token);
    return res.json({ ok: true, token });
  });

  // Admin Overview
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json(store.getAdminOverview());
  });

  // Admin Real-time SSE Stream
  app.get('/api/admin/stream', requireAdmin, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const initial = JSON.stringify({
      reason: 'connected',
      ...store.getAdminOverview(),
    });
    res.write(`event: overview\ndata: ${initial}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Admin Import Excel/CSV rows
  app.post('/api/admin/import', requireAdmin, (req, res) => {
    try {
      const rows = req.body?.rows;
      const summary = store.importRows(rows);
      broadcastUpdate('import');
      return res.json({ ok: true, summary, overview: store.getAdminOverview() });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Error al importar los datos.',
      });
    }
  });

  // Admin Create Activity
  app.post('/api/admin/activities', requireAdmin, (req, res) => {
    const result = store.createActivity(req.body || {});
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    broadcastUpdate('activity_created');
    return res.status(201).json(result);
  });

  // Admin Update Activity
  app.put('/api/admin/activities/:id', requireAdmin, (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'ID de actividad no válido.' });
    }
    const result = store.updateActivity(id, req.body || {});
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    broadcastUpdate('activity_updated');
    return res.json(result);
  });

  // Admin Delete Activity
  app.delete('/api/admin/activities/:id', requireAdmin, (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'ID de actividad no válido.' });
    }
    const result = store.deleteActivity(id);
    if (result.error) {
      return res.status(result.status || 404).json({ error: result.error });
    }
    broadcastUpdate('activity_deleted');
    return res.json(result);
  });

  // Serve built frontend in production
  const distDir = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, store };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const port = Number.parseInt(process.env.PORT ?? '3001', 10);
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`Convivencias UP server listening on http://localhost:${port}`);
  });
}
