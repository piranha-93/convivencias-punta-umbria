import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Download,
  FileSpreadsheet,
  HardDrive,
  Lock,
  Pencil,
  PlusCircle,
  Radio,
  RefreshCw,
  Trash2,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { ActivityCatalogItem, AdminOverview } from '../types';
import { AccessibleModal } from './AccessibleModal';
import {
  downloadExampleTemplate,
  exportOverviewToExcel,
  parseSpreadsheetFile,
} from '../utils/excel';
import {
  createAdminActivity,
  deleteAdminActivity,
  fetchAdminOverviewData,
  getBackendMode,
  importExcelRows,
  loginAdmin,
  subscribeToAdminRealtime,
  updateAdminActivity,
} from '../services/dataService';

interface AdminPanelProps {
  onBackToAttendee: () => void;
  onAnnounce: (msg: string) => void;
}

type AdminTab = 'monitor' | 'import' | 'catalog';

const ADMIN_TOKEN_KEY = 'convivencias_up_admin_token';

export function AdminPanel({ onBackToAttendee, onAnnounce }: AdminPanelProps) {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('monitor');

  // Monitor filters
  const [filterDay, setFilterDay] = useState<string>('ALL');
  const [filterActivityId, setFilterActivityId] = useState<string>('ALL');

  // Import state
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);

  // Catalog form state
  const [newDia, setNewDia] = useState('Día 1');
  const [newHoraInicio, setNewHoraInicio] = useState('10:00');
  const [newHoraFin, setNewHoraFin] = useState('12:00');
  const [newNombre, setNewNombre] = useState('');
  const [newDescripcion, setNewDescripcion] = useState('');
  const [newPunto, setNewPunto] = useState('');
  const [newAssignAll, setNewAssignAll] = useState(true);
  const [catalogMsg, setCatalogMsg] = useState<string | null>(null);

  // Edit / Delete modals
  const [editingActivity, setEditingActivity] =
    useState<ActivityCatalogItem | null>(null);
  const [deletingActivity, setDeletingActivity] =
    useState<ActivityCatalogItem | null>(null);

  const backendMode = getBackendMode();

  const fetchOverview = useCallback(async (authToken: string) => {
    try {
      const data = await fetchAdminOverviewData(authToken);
      setOverview(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        try {
          sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        } catch {
          // Ignore
        }
        setToken(null);
      }
    }
  }, []);

  // Connect to Realtime stream (Supabase Realtime or local SSE)
  useEffect(() => {
    if (!token) return;
    void fetchOverview(token);

    return subscribeToAdminRealtime(
      token,
      (data) => setOverview(data),
      (connected) => setStreamConnected(connected),
      () => {
        try {
          sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        } catch {
          // Ignore
        }
        setToken(null);
      },
    );
  }, [token, fetchOverview]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setLoginError('Introduce la contraseña de organización.');
      return;
    }
    setLoginLoading(true);
    setLoginError(null);
    try {
      const adminToken = await loginAdmin(password);
      try {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, adminToken);
      } catch {
        // Ignore
      }
      setToken(adminToken);
      setPassword('');
      onAnnounce('Sesión de organización iniciada.');
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el servidor.',
      );
    } finally {
      setLoginLoading(false);
    }
  }

  function handleAdminLogout() {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // Ignore
    }
    setToken(null);
    setOverview(null);
    onBackToAttendee();
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !token) return;

    setImporting(true);
    setImportMessage(null);
    setImportErrors([]);

    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) {
        setImportErrors(['El archivo está vacío o no tiene filas de datos.']);
        return;
      }

      const { summary: s, overview: nextOverview } = await importExcelRows(
        token,
        rows,
      );
      setOverview(nextOverview);
      const msg = `Importación completada: ${s.attendeesCreated} asistentes nuevos, ${s.attendeesUpdated} actualizados, ${s.activitiesCreated} actividades nuevas, ${s.activitiesUpdated} actualizadas y ${s.enrollmentsProcessed} asignaciones procesadas sin duplicados.`;
      setImportMessage(msg);
      setImportErrors(s.errors || []);
      onAnnounce(msg);
    } catch (err) {
      setImportErrors([
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo Excel o CSV.',
      ]);
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  async function handleCreateActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setCatalogMsg(null);

    try {
      const created = await createAdminActivity(token, {
        dia: newDia,
        hora_inicio: newHoraInicio,
        hora_fin: newHoraFin,
        nombre: newNombre,
        descripcion: newDescripcion,
        punto_encuentro: newPunto,
        assignAll: newAssignAll,
      });

      setNewNombre('');
      setNewDescripcion('');
      setNewPunto('');
      setCatalogMsg(`Actividad "${created.nombre}" creada correctamente.`);
      onAnnounce(`Actividad ${created.nombre} creada.`);
      await fetchOverview(token);
    } catch (err) {
      setCatalogMsg(
        err instanceof Error ? err.message : 'No se pudo crear la actividad.',
      );
    }
  }

  async function handleSaveEditActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !editingActivity) return;

    try {
      await updateAdminActivity(token, editingActivity.id, {
        dia: editingActivity.dia,
        hora_inicio: editingActivity.hora_inicio,
        hora_fin: editingActivity.hora_fin,
        nombre: editingActivity.nombre,
        descripcion: editingActivity.descripcion,
        punto_encuentro: editingActivity.punto_encuentro,
      });
      setCatalogMsg(`Actividad "${editingActivity.nombre}" actualizada.`);
      onAnnounce('Actividad actualizada correctamente.');
      setEditingActivity(null);
      await fetchOverview(token);
    } catch (err) {
      setCatalogMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar la actividad.',
      );
    }
  }

  async function handleConfirmDeleteActivity() {
    if (!token || !deletingActivity) return;
    try {
      await deleteAdminActivity(token, deletingActivity.id);
      setCatalogMsg(`Actividad "${deletingActivity.nombre}" eliminada.`);
      onAnnounce('Actividad eliminada.');
      setDeletingActivity(null);
      await fetchOverview(token);
    } catch (err) {
      setCatalogMsg(
        err instanceof Error ? err.message : 'No se pudo eliminar la actividad.',
      );
    }
  }

  const availableDays = useMemo(() => {
    if (!overview) return [];
    return Array.from(new Set(overview.activities.map((a) => a.dia)));
  }, [overview]);

  const filteredActivities = useMemo(() => {
    if (!overview) return [];
    return overview.activities.filter((act) => {
      if (filterDay !== 'ALL' && act.dia !== filterDay) return false;
      if (
        filterActivityId !== 'ALL' &&
        String(act.id) !== filterActivityId
      ) {
        return false;
      }
      return true;
    });
  }, [overview, filterDay, filterActivityId]);

  const filteredEnrollments = useMemo(() => {
    if (!overview) return [];
    return overview.enrollments.filter((enr) => {
      if (filterDay !== 'ALL' && enr.dia !== filterDay) return false;
      if (
        filterActivityId !== 'ALL' &&
        String(enr.activity_id) !== filterActivityId
      ) {
        return false;
      }
      return true;
    });
  }, [overview, filterDay, filterActivityId]);

  const techRequests = useMemo(
    () =>
      filteredEnrollments.filter((e) => !e.cancelado && e.necesita_tecnico),
    [filteredEnrollments],
  );

  const cancellations = useMemo(
    () => filteredEnrollments.filter((e) => e.cancelado),
    [filteredEnrollments],
  );

  // Admin Login View
  if (!token) {
    return (
      <section
        aria-labelledby="admin-login-titulo"
        className="mx-auto my-6 max-w-xl rounded-3xl border-4 border-[#006837] bg-white p-6 shadow-lg sm:p-8"
      >
        <div className="mb-4">
          <button
            type="button"
            onClick={onBackToAttendee}
            className="touch-target inline-flex items-center gap-2 rounded-xl border-2 border-[#374151] bg-white px-4 py-2 text-base font-extrabold text-[#111827] hover:bg-gray-100"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            <span>Volver a la agenda del asistente</span>
          </button>
        </div>

        <div className="mb-6 flex items-center gap-3">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#006837] text-white"
          >
            <Lock className="h-7 w-7" />
          </div>
          <div>
            <h1
              id="admin-login-titulo"
              className="text-2xl font-black text-[#004d28]"
            >
              Acceso Organización
            </h1>
            <p className="text-base font-medium text-[#1f2937]">
              Panel de gestión, importación Excel y monitor en tiempo real.
            </p>
          </div>
        </div>

        <form onSubmit={handleAdminLogin} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="admin-password"
              className="mb-2 block text-lg font-extrabold text-[#111827]"
            >
              Contraseña de Organización
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (loginError) setLoginError(null);
              }}
              aria-required="true"
              aria-invalid={Boolean(loginError)}
              aria-describedby={loginError ? 'admin-login-error' : undefined}
              className="touch-target w-full rounded-2xl border-3 border-[#006837] bg-white px-4 py-3 text-lg font-bold text-[#111827]"
            />
          </div>

          {loginError && (
            <div
              id="admin-login-error"
              role="alert"
              className="flex items-start gap-3 rounded-2xl border-2 border-[#8b0000] bg-[#fff5f5] p-4 text-[#8b0000]"
            >
              <AlertCircle
                className="mt-0.5 h-6 w-6 shrink-0"
                aria-hidden="true"
              />
              <p className="font-bold">{loginError}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loginLoading}
            className="touch-target w-full rounded-2xl border-2 border-[#004d28] bg-[#006837] px-6 py-4 text-lg font-extrabold text-white hover:bg-[#004d28]"
          >
            {loginLoading ? 'Verificando...' : 'Entrar al Panel de Organización'}
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-6 py-4">
      {/* Admin Top Header */}
      <section
        aria-labelledby="panel-org-titulo"
        className="rounded-3xl border-4 border-[#006837] bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#004d28] bg-[#f4f8f5] px-3 py-1 text-sm font-extrabold text-[#004d28]">
                {backendMode === 'supabase' ? (
                  <Cloud className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {backendMode === 'supabase'
                    ? 'Base de datos en la nube: Supabase'
                    : 'Modo local (configura .env para Supabase)'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#004d28] bg-[#f4f8f5] px-3 py-1 text-sm font-extrabold text-[#004d28]">
                <Radio className="h-4 w-4" aria-hidden="true" />
                <span>
                  {streamConnected
                    ? 'Tiempo real conectado'
                    : 'Reconectando tiempo real...'}
                </span>
              </span>
            </div>
            <h1
              id="panel-org-titulo"
              className="mt-2 text-2xl font-black text-[#004d28] sm:text-3xl"
            >
              Panel de Administración - Organización UP
            </h1>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => token && void fetchOverview(token)}
              className="touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-[#006837] bg-white px-4 py-2.5 text-base font-extrabold text-[#004d28] hover:bg-[#f4f8f5]"
            >
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
              <span>Actualizar</span>
            </button>
            <button
              type="button"
              onClick={onBackToAttendee}
              className="touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-[#374151] bg-white px-4 py-2.5 text-base font-extrabold text-[#111827] hover:bg-gray-100"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              <span>Vista Asistente</span>
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-[#8b0000] bg-white px-4 py-2.5 text-base font-extrabold text-[#8b0000] hover:bg-[#fff5f5]"
            >
              <span>Cerrar Organización</span>
            </button>
          </div>
        </div>

        {/* Admin Section Tabs */}
        <nav aria-label="Secciones de administración" className="mt-5">
          <div role="tablist" className="flex flex-wrap gap-2.5">
            {(
              [
                { id: 'monitor', label: 'Monitor en Tiempo Real y Exportar' },
                { id: 'import', label: 'Importador Excel / CSV' },
                { id: 'catalog', label: 'Gestión de Actividades y Planning' },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`touch-target rounded-2xl border-2 px-5 py-3 text-base font-extrabold transition ${
                    selected
                      ? 'border-[#004d28] bg-[#006837] text-white'
                      : 'border-[#006837] bg-white text-[#004d28] hover:bg-[#f4f8f5]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </section>

      {/* TAB 1: REAL-TIME MONITOR & EXPORT */}
      {activeTab === 'monitor' && overview && (
        <div role="tabpanel" className="space-y-6">
          {/* KPIs + Export */}
          <section
            aria-label="Resumen general y exportación"
            className="rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
          >
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-4">
                  <p className="text-sm font-extrabold text-[#004d28]">
                    Asistentes registrados
                  </p>
                  <p className="text-3xl font-black text-[#111827]">
                    {overview.attendees.length}
                  </p>
                </div>
                <div className="rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-4">
                  <p className="text-sm font-extrabold text-[#004d28]">
                    Solicitan Técnico de Apoyo
                  </p>
                  <p className="text-3xl font-black text-[#111827]">
                    {techRequests.length}
                  </p>
                </div>
                <div className="rounded-2xl border-2 border-[#8b0000] bg-[#fff5f5] p-4">
                  <p className="text-sm font-extrabold text-[#8b0000]">
                    Cancelaciones registradas
                  </p>
                  <p className="text-3xl font-black text-[#8b0000]">
                    {cancellations.length}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => exportOverviewToExcel(overview)}
                className="touch-target inline-flex items-center justify-center gap-2.5 rounded-2xl border-2 border-[#004d28] bg-[#006837] px-6 py-4 text-lg font-extrabold text-white shadow-sm hover:bg-[#004d28]"
              >
                <Download className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span>Exportar a Excel (.xlsx)</span>
              </button>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 gap-4 rounded-2xl border-2 border-[#374151] bg-[#f4f8f5] p-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="filtro-dia"
                  className="mb-1.5 block text-sm font-extrabold text-[#111827]"
                >
                  Filtrar por Día
                </label>
                <select
                  id="filtro-dia"
                  value={filterDay}
                  onChange={(e) => setFilterDay(e.target.value)}
                  className="touch-target w-full rounded-xl border-2 border-[#006837] bg-white px-3 py-2.5 text-base font-bold text-[#111827]"
                >
                  <option value="ALL">Todos los días</option>
                  {availableDays.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filtro-actividad"
                  className="mb-1.5 block text-sm font-extrabold text-[#111827]"
                >
                  Filtrar por Actividad
                </label>
                <select
                  id="filtro-actividad"
                  value={filterActivityId}
                  onChange={(e) => setFilterActivityId(e.target.value)}
                  className="touch-target w-full rounded-xl border-2 border-[#006837] bg-white px-3 py-2.5 text-base font-bold text-[#111827]"
                >
                  <option value="ALL">Todas las actividades</option>
                  {overview.activities
                    .filter((a) => filterDay === 'ALL' || a.dia === filterDay)
                    .map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.dia} ({a.hora_inicio}) - {a.nombre}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </section>

          {/* Activity Summary Table */}
          <section
            aria-labelledby="tabla-resumen-titulo"
            className="rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
          >
            <h2
              id="tabla-resumen-titulo"
              className="mb-4 text-xl font-black text-[#004d28]"
            >
              Resumen por Actividad
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-4 border-[#006837] bg-[#f4f8f5]">
                    <th className="p-3 text-sm font-black">Día y Hora</th>
                    <th className="p-3 text-sm font-black">Actividad</th>
                    <th className="p-3 text-sm font-black">Total inscritos</th>
                    <th className="p-3 text-sm font-black">Confirmados</th>
                    <th className="p-3 text-sm font-black">Técnico de Apoyo</th>
                    <th className="p-3 text-sm font-black">Cancelados</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.map((act) => {
                    const rows = overview.enrollments.filter(
                      (e) => e.activity_id === act.id,
                    );
                    const active = rows.filter((r) => !r.cancelado);
                    const tech = active.filter((r) => r.necesita_tecnico);
                    const canc = rows.filter((r) => r.cancelado);
                    return (
                      <tr
                        key={act.id}
                        className="border-b-2 border-gray-300 text-base"
                      >
                        <td className="p-3 font-bold">
                          {act.dia} · {act.hora_inicio}
                        </td>
                        <td className="p-3 font-extrabold">{act.nombre}</td>
                        <td className="p-3 font-bold">{rows.length}</td>
                        <td className="p-3 font-bold text-[#004d28]">
                          {active.length}
                        </td>
                        <td className="p-3 font-black text-[#004d28]">
                          {tech.length}
                        </td>
                        <td className="p-3 font-black text-[#8b0000]">
                          {canc.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* List: Support Technician Requests */}
          <section
            aria-labelledby="lista-tecnicos-titulo"
            className="rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <UserCheck
                className="h-7 w-7 text-[#004d28]"
                aria-hidden="true"
              />
              <h2
                id="lista-tecnicos-titulo"
                className="text-xl font-black text-[#004d28]"
              >
                Personas que han solicitado Técnico de Apoyo ({techRequests.length})
              </h2>
            </div>

            {techRequests.length === 0 ? (
              <p className="text-base font-semibold text-[#1f2937]">
                No hay solicitudes de técnico de apoyo para los filtros
                seleccionados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b-4 border-[#006837] bg-[#f4f8f5]">
                      <th className="p-3 text-sm font-black">Asistente</th>
                      <th className="p-3 text-sm font-black">DNI</th>
                      <th className="p-3 text-sm font-black">Hotel / Hab.</th>
                      <th className="p-3 text-sm font-black">Día y Hora</th>
                      <th className="p-3 text-sm font-black">Actividad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {techRequests.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b-2 border-gray-300 text-base"
                      >
                        <td className="p-3 font-extrabold">
                          {item.attendee_nombre}
                        </td>
                        <td className="p-3 font-bold">{item.dni}</td>
                        <td className="p-3 font-semibold">
                          {item.hotel}
                          {item.habitacion ? ` (Hab. ${item.habitacion})` : ''}
                        </td>
                        <td className="p-3 font-bold">
                          {item.dia} · {item.hora_inicio}
                        </td>
                        <td className="p-3 font-bold">{item.activity_nombre}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* List: Cancellations with Date and Time */}
          <section
            aria-labelledby="lista-cancelaciones-titulo"
            className="rounded-3xl border-4 border-[#8b0000] bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <XCircle className="h-7 w-7 text-[#8b0000]" aria-hidden="true" />
              <h2
                id="lista-cancelaciones-titulo"
                className="text-xl font-black text-[#8b0000]"
              >
                Personas que han cancelado su visita ({cancellations.length})
              </h2>
            </div>

            {cancellations.length === 0 ? (
              <p className="text-base font-semibold text-[#1f2937]">
                No hay cancelaciones registradas para los filtros seleccionados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b-4 border-[#8b0000] bg-[#fff5f5]">
                      <th className="p-3 text-sm font-black">Asistente</th>
                      <th className="p-3 text-sm font-black">DNI</th>
                      <th className="p-3 text-sm font-black">Día y Hora</th>
                      <th className="p-3 text-sm font-black">Actividad</th>
                      <th className="p-3 text-sm font-black">
                        Fecha y hora de cancelación
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {cancellations.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b-2 border-gray-300 text-base"
                      >
                        <td className="p-3 font-extrabold">
                          {item.attendee_nombre}
                        </td>
                        <td className="p-3 font-bold">{item.dni}</td>
                        <td className="p-3 font-bold">
                          {item.dia} · {item.hora_inicio}
                        </td>
                        <td className="p-3 font-bold">{item.activity_nombre}</td>
                        <td className="p-3 font-extrabold text-[#8b0000]">
                          {item.cancelado_at
                            ? new Date(item.cancelado_at).toLocaleString('es-ES')
                            : 'Sin registro'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: EXCEL / CSV IMPORTER */}
      {activeTab === 'import' && (
        <section
          role="tabpanel"
          aria-labelledby="importador-titulo"
          className="space-y-6 rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
        >
          <div>
            <h2
              id="importador-titulo"
              className="text-2xl font-black text-[#004d28]"
            >
              Importar Asistentes y Actividades desde Excel o CSV
            </h2>
            <p className="mt-1 text-base font-medium text-[#1f2937]">
              Al subir un archivo .xlsx o .csv, la aplicación carga o actualiza
              los usuarios y sus actividades sin duplicarlos.
            </p>
          </div>

          <div className="rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-5">
            <h3 className="mb-2 text-lg font-black text-[#004d28]">
              1. Descargar plantilla con las columnas exactas
            </h3>
            <p className="mb-4 text-sm font-semibold text-[#1f2937]">
              Columnas incluidas:{' '}
              <code className="font-bold">
                DNI, Nombre, Hotel, Habitacion, Dia, Hora, Actividad,
                Punto_Encuentro, Necesita_Tecnico (Sí/No)
              </code>
            </p>
            <button
              type="button"
              onClick={() => {
                downloadExampleTemplate();
                onAnnounce('Descargando plantilla Excel de ejemplo.');
              }}
              className="touch-target inline-flex items-center gap-2.5 rounded-2xl border-2 border-[#004d28] bg-white px-5 py-3 text-base font-extrabold text-[#004d28] hover:bg-[#006837] hover:text-white"
            >
              <FileSpreadsheet className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Descargar plantilla Excel de ejemplo</span>
            </button>
          </div>

          <div className="rounded-2xl border-2 border-[#006837] bg-white p-5">
            <h3 className="mb-2 text-lg font-black text-[#004d28]">
              2. Subir archivo Excel (.xlsx) o CSV (.csv)
            </h3>
            <label
              htmlFor="excel-upload"
              className="touch-target mt-2 inline-flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-[#004d28] bg-[#006837] px-6 py-4 text-lg font-extrabold text-white hover:bg-[#004d28]"
            >
              <Upload className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>
                {importing
                  ? 'Procesando archivo...'
                  : 'Seleccionar archivo .xlsx o .csv'}
              </span>
            </label>
            <input
              id="excel-upload"
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={importing}
              onChange={handleFileUpload}
              className="sr-only"
            />
          </div>

          {importMessage && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-3 rounded-2xl border-2 border-[#004d28] bg-[#f4f8f5] p-4 text-[#004d28]"
            >
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0"
                aria-hidden="true"
              />
              <p className="font-extrabold">{importMessage}</p>
            </div>
          )}

          {importErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-[#8b0000] bg-[#fff5f5] p-4 text-[#8b0000]"
            >
              <p className="mb-2 font-extrabold">Avisos durante la carga:</p>
              <ul className="list-disc space-y-1 pl-5 text-sm font-bold">
                {importErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: ACTIVITY CATALOG MANAGEMENT */}
      {activeTab === 'catalog' && overview && (
        <div role="tabpanel" className="space-y-6">
          {/* Create new activity */}
          <section
            aria-labelledby="nueva-actividad-titulo"
            className="rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
          >
            <h2
              id="nueva-actividad-titulo"
              className="mb-4 flex items-center gap-2 text-2xl font-black text-[#004d28]"
            >
              <PlusCircle className="h-7 w-7" aria-hidden="true" />
              <span>Crear nueva actividad general</span>
            </h2>

            <form
              onSubmit={handleCreateActivity}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="new-dia"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Día
                </label>
                <input
                  id="new-dia"
                  type="text"
                  required
                  value={newDia}
                  onChange={(e) => setNewDia(e.target.value)}
                  placeholder="Ej. Día 2"
                  className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-hora-inicio"
                    className="mb-1 block text-sm font-extrabold"
                  >
                    Hora inicio
                  </label>
                  <input
                    id="new-hora-inicio"
                    type="text"
                    required
                    value={newHoraInicio}
                    onChange={(e) => setNewHoraInicio(e.target.value)}
                    placeholder="10:00"
                    className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-bold"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-hora-fin"
                    className="mb-1 block text-sm font-extrabold"
                  >
                    Hora fin
                  </label>
                  <input
                    id="new-hora-fin"
                    type="text"
                    value={newHoraFin}
                    onChange={(e) => setNewHoraFin(e.target.value)}
                    placeholder="12:00"
                    className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-bold"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="new-nombre"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Nombre de la actividad
                </label>
                <input
                  id="new-nombre"
                  type="text"
                  required
                  value={newNombre}
                  onChange={(e) => setNewNombre(e.target.value)}
                  placeholder="Ej. Visita guiada al Muelle de las Carabelas"
                  className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="new-punto"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Punto de encuentro
                </label>
                <input
                  id="new-punto"
                  type="text"
                  value={newPunto}
                  onChange={(e) => setNewPunto(e.target.value)}
                  placeholder="Ej. Recepción del Hotel Barceló Punta Umbría Mar"
                  className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="new-desc"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Descripción breve
                </label>
                <textarea
                  id="new-desc"
                  rows={2}
                  value={newDescripcion}
                  onChange={(e) => setNewDescripcion(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#006837] px-3 py-2.5 font-medium"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="touch-target inline-flex cursor-pointer items-center gap-3 font-extrabold">
                  <input
                    type="checkbox"
                    checked={newAssignAll}
                    onChange={(e) => setNewAssignAll(e.target.checked)}
                    className="h-6 w-6 accent-[#006837]"
                  />
                  <span>
                    Asignar automáticamente a todos los asistentes registrados
                  </span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-[#004d28] bg-[#006837] px-6 py-3 text-lg font-extrabold text-white hover:bg-[#004d28]"
                >
                  <PlusCircle className="h-5 w-5" aria-hidden="true" />
                  <span>Guardar actividad</span>
                </button>
              </div>
            </form>

            {catalogMsg && (
              <p
                role="status"
                aria-live="polite"
                className="mt-4 rounded-xl border-2 border-[#004d28] bg-[#f4f8f5] p-3 font-extrabold text-[#004d28]"
              >
                {catalogMsg}
              </p>
            )}
          </section>

          {/* Complete Planning List */}
          <section
            aria-labelledby="planning-completo-titulo"
            className="rounded-3xl border-4 border-[#006837] bg-white p-5 sm:p-6"
          >
            <h2
              id="planning-completo-titulo"
              className="mb-4 text-2xl font-black text-[#004d28]"
            >
              Planning Completo ({overview.activities.length} actividades)
            </h2>

            <div className="space-y-4">
              {overview.activities.map((act) => (
                <article
                  key={act.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-black text-[#004d28]">
                      {act.dia} · {act.hora_inicio}
                      {act.hora_fin ? ` - ${act.hora_fin}` : ''}
                    </p>
                    <h3 className="text-lg font-black text-[#111827]">
                      {act.nombre}
                    </h3>
                    {act.descripcion && (
                      <p className="text-sm font-medium text-[#1f2937]">
                        {act.descripcion}
                      </p>
                    )}
                    {act.punto_encuentro && (
                      <p className="mt-1 text-sm font-bold text-[#111827]">
                        Punto de encuentro: {act.punto_encuentro}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingActivity({ ...act })}
                      aria-label={`Editar ${act.nombre}`}
                      className="touch-target inline-flex items-center gap-2 rounded-xl border-2 border-[#004d28] bg-white px-4 py-2 font-extrabold text-[#004d28] hover:bg-[#006837] hover:text-white"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingActivity(act)}
                      aria-label={`Eliminar ${act.nombre}`}
                      className="touch-target inline-flex items-center gap-2 rounded-xl border-2 border-[#8b0000] bg-white px-4 py-2 font-extrabold text-[#8b0000] hover:bg-[#fff5f5]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Edit Activity Modal */}
      <AccessibleModal
        isOpen={Boolean(editingActivity)}
        onClose={() => setEditingActivity(null)}
        title="Editar actividad"
        titleId="editar-act-titulo"
      >
        {editingActivity && (
          <form onSubmit={handleSaveEditActivity} className="space-y-4">
            <div>
              <label
                htmlFor="edit-dia"
                className="mb-1 block text-sm font-extrabold"
              >
                Día
              </label>
              <input
                id="edit-dia"
                type="text"
                required
                value={editingActivity.dia}
                onChange={(e) =>
                  setEditingActivity({ ...editingActivity, dia: e.target.value })
                }
                className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-inicio"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Hora inicio
                </label>
                <input
                  id="edit-inicio"
                  type="text"
                  required
                  value={editingActivity.hora_inicio}
                  onChange={(e) =>
                    setEditingActivity({
                      ...editingActivity,
                      hora_inicio: e.target.value,
                    })
                  }
                  className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-fin"
                  className="mb-1 block text-sm font-extrabold"
                >
                  Hora fin
                </label>
                <input
                  id="edit-fin"
                  type="text"
                  value={editingActivity.hora_fin}
                  onChange={(e) =>
                    setEditingActivity({
                      ...editingActivity,
                      hora_fin: e.target.value,
                    })
                  }
                  className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-bold"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-nombre"
                className="mb-1 block text-sm font-extrabold"
              >
                Nombre
              </label>
              <input
                id="edit-nombre"
                type="text"
                required
                value={editingActivity.nombre}
                onChange={(e) =>
                  setEditingActivity({
                    ...editingActivity,
                    nombre: e.target.value,
                  })
                }
                className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-bold"
              />
            </div>

            <div>
              <label
                htmlFor="edit-punto"
                className="mb-1 block text-sm font-extrabold"
              >
                Punto de encuentro
              </label>
              <input
                id="edit-punto"
                type="text"
                value={editingActivity.punto_encuentro}
                onChange={(e) =>
                  setEditingActivity({
                    ...editingActivity,
                    punto_encuentro: e.target.value,
                  })
                }
                className="touch-target w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-bold"
              />
            </div>

            <div>
              <label
                htmlFor="edit-desc"
                className="mb-1 block text-sm font-extrabold"
              >
                Descripción
              </label>
              <textarea
                id="edit-desc"
                rows={3}
                value={editingActivity.descripcion}
                onChange={(e) =>
                  setEditingActivity({
                    ...editingActivity,
                    descripcion: e.target.value,
                  })
                }
                className="w-full rounded-xl border-2 border-[#006837] px-3 py-2 font-medium"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingActivity(null)}
                className="touch-target rounded-xl border-2 border-[#374151] bg-white px-4 py-2 font-extrabold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="touch-target rounded-xl border-2 border-[#004d28] bg-[#006837] px-5 py-2 font-extrabold text-white"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        )}
      </AccessibleModal>

      {/* Delete Activity Modal */}
      <AccessibleModal
        isOpen={Boolean(deletingActivity)}
        onClose={() => setDeletingActivity(null)}
        title="Eliminar actividad"
        titleId="eliminar-act-titulo"
        descriptionId="eliminar-act-desc"
        description={
          deletingActivity
            ? `¿Seguro que deseas eliminar "${deletingActivity.nombre}" del planning? Esta acción eliminará también las inscripciones asociadas.`
            : undefined
        }
      >
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setDeletingActivity(null)}
            className="touch-target rounded-xl border-2 border-[#374151] bg-white px-4 py-2 font-extrabold"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmDeleteActivity}
            className="touch-target rounded-xl border-2 border-[#8b0000] bg-[#8b0000] px-5 py-2 font-extrabold text-white"
          >
            Sí, eliminar actividad
          </button>
        </div>
      </AccessibleModal>
    </div>
  );
}
