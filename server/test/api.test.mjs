import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../index.mjs';

describe('Convivencias UP API & SQLite Store', () => {
  let server;
  let baseUrl;

  before(async () => {
    const { app } = createApp({
      dbPath: ':memory:',
      adminPassword: 'test-password',
    });
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('normalizes DNI and matches with or without letter', async () => {
    // Spaces, hyphens, lowercase, with letter
    const res1 = await fetch(`${baseUrl}/api/auth/dni`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dni: ' 1234-5678 a ' }),
    });
    assert.equal(res1.status, 200);
    const data1 = await res1.json();
    assert.equal(data1.attendee.dniNormalized, '12345678A');

    // Without letter
    const res2 = await fetch(`${baseUrl}/api/auth/dni`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dni: '12345678' }),
    });
    assert.equal(res2.status, 200);
    const data2 = await res2.json();
    assert.equal(data2.attendee.nombre, data1.attendee.nombre);

    // Wrong letter must be rejected
    const res3 = await fetch(`${baseUrl}/api/auth/dni`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dni: '12345678Z' }),
    });
    assert.equal(res3.status, 404);
  });

  it('updates necesita_tecnico and cancelado with timestamp and re-enrolls cleanly', async () => {
    const agendaRes = await fetch(`${baseUrl}/api/attendee/87654321B`);
    assert.equal(agendaRes.status, 200);
    const agenda = await agendaRes.json();
    const firstAct = agenda.activities[0];
    assert.ok(firstAct);

    const patchTech = await fetch(
      `${baseUrl}/api/attendee/87654321/activities/${firstAct.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ necesita_tecnico: true }),
      },
    );
    assert.equal(patchTech.status, 200);
    const techData = await patchTech.json();
    assert.equal(techData.necesita_tecnico, true);

    const patchCancel = await fetch(
      `${baseUrl}/api/attendee/87654321B/activities/${firstAct.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancelado: true }),
      },
    );
    assert.equal(patchCancel.status, 200);
    const cancelData = await patchCancel.json();
    assert.equal(cancelData.cancelado, true);
    assert.ok(cancelData.cancelado_at);

    const patchRejoin = await fetch(
      `${baseUrl}/api/attendee/87654321B/activities/${firstAct.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancelado: false }),
      },
    );
    assert.equal(patchRejoin.status, 200);
    const rejoinData = await patchRejoin.json();
    assert.equal(rejoinData.cancelado, false);
    assert.equal(rejoinData.cancelado_at, null);
  });

  it('protects admin routes, imports Excel rows idempotently, and manages activities', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauth.status, 401);

    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    const sampleRows = [
      {
        DNI: '99887766D',
        Nombre: 'Carlos Martín Ruiz',
        Hotel: 'Hotel Leo Punta Umbría',
        Habitacion: '402',
        Dia: 'Día 1',
        Hora: '17:00 - 18:30',
        Actividad: 'Taller de tiflotecnología',
        Punto_Encuentro: 'Sala Poniente',
        Necesita_Tecnico: 'Sí',
      },
    ];

    const import1 = await fetch(`${baseUrl}/api/admin/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify({ rows: sampleRows }),
    });
    assert.equal(import1.status, 200);
    const imp1Data = await import1.json();
    assert.equal(imp1Data.summary.attendeesCreated, 1);
    assert.equal(imp1Data.summary.activitiesCreated, 1);

    // Second import with same data should update, not duplicate
    const import2 = await fetch(`${baseUrl}/api/admin/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify({ rows: sampleRows }),
    });
    assert.equal(import2.status, 200);
    const imp2Data = await import2.json();
    assert.equal(imp2Data.summary.attendeesCreated, 0);
    assert.equal(imp2Data.summary.attendeesUpdated, 1);
    assert.equal(imp2Data.summary.activitiesCreated, 0);
    assert.equal(imp2Data.summary.activitiesUpdated, 1);

    // Create, update, delete activity
    const createRes = await fetch(`${baseUrl}/api/admin/activities`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token,
      },
      body: JSON.stringify({
        dia: 'Día 3',
        hora_inicio: '16:00',
        hora_fin: '17:00',
        nombre: 'Clausura oficial',
        punto_encuentro: 'Hall Principal',
        assignAll: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const { activity } = await createRes.json();

    const updateRes = await fetch(
      `${baseUrl}/api/admin/activities/${activity.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          nombre: 'Clausura oficial y despedida',
        }),
      },
    );
    assert.equal(updateRes.status, 200);

    const deleteRes = await fetch(
      `${baseUrl}/api/admin/activities/${activity.id}`,
      {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      },
    );
    assert.equal(deleteRes.status, 200);
  });
});
