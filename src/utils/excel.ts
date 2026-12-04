import * as XLSX from 'xlsx';
import type { AdminOverview } from '../types';

/**
 * Generates and downloads an example Excel template with the exact required columns:
 * DNI, Nombre, Hotel, Habitacion, Dia, Hora, Actividad, Punto_Encuentro, Necesita_Tecnico
 */
export function downloadExampleTemplate(): void {
  const sampleRows = [
    {
      DNI: '12345678A',
      Nombre: 'María del Carmen López',
      Hotel: 'Hotel Barceló Punta Umbría Mar',
      Habitacion: '214',
      Dia: 'Día 1',
      Hora: '16:30 - 18:00',
      Actividad: 'Recepción y entrega de acreditaciones',
      Punto_Encuentro: 'Hall Principal del Hotel Barceló Punta Umbría Mar',
      Necesita_Tecnico: 'No',
    },
    {
      DNI: '12345678A',
      Nombre: 'María del Carmen López',
      Hotel: 'Hotel Barceló Punta Umbría Mar',
      Habitacion: '214',
      Dia: 'Día 2',
      Hora: '12:00 - 14:00',
      Actividad: 'Visita guiada al Paraje Natural Marismas del Odiel',
      Punto_Encuentro: 'Parada de autobuses frente a Plaza 26 de Abril, Punta Umbría',
      Necesita_Tecnico: 'Sí',
    },
    {
      DNI: '87654321B',
      Nombre: 'Antonio Jesús Ramírez',
      Hotel: 'Hotel Barceló Punta Umbría Mar',
      Habitacion: '308',
      Dia: 'Día 2',
      Hora: '12:00 - 14:00',
      Actividad: 'Visita guiada al Paraje Natural Marismas del Odiel',
      Punto_Encuentro: 'Parada de autobuses frente a Plaza 26 de Abril, Punta Umbría',
      Necesita_Tecnico: 'No',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows, {
    header: [
      'DNI',
      'Nombre',
      'Hotel',
      'Habitacion',
      'Dia',
      'Hora',
      'Actividad',
      'Punto_Encuentro',
      'Necesita_Tecnico',
    ],
  });

  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 32 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 42 },
    { wch: 44 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Plantilla_Convivencias');
  XLSX.writeFile(workbook, 'plantilla_convivencias_up_punta_umbria.xlsx');
}

/**
 * Parses an uploaded .xlsx, .xls, or .csv file into JSON rows using SheetJS.
 */
export async function parseSpreadsheetFile(
  file: File,
): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('El archivo no contiene ninguna hoja de cálculo.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });
  return rows;
}

/**
 * Exports the full updated dataset (including support technician requests and cancellations) to .xlsx.
 */
export function exportOverviewToExcel(overview: AdminOverview): void {
  const detailRows = overview.enrollments.map((e) => ({
    DNI: e.dni,
    Nombre: e.attendee_nombre,
    Hotel: e.hotel,
    Habitacion: e.habitacion,
    Dia: e.dia,
    Hora: e.hora_fin ? `${e.hora_inicio} - ${e.hora_fin}` : e.hora_inicio,
    Actividad: e.activity_nombre,
    Punto_Encuentro: e.punto_encuentro,
    Necesita_Tecnico: e.necesita_tecnico ? 'Sí' : 'No',
    Estado_Asistencia: e.cancelado ? 'Cancelada' : 'Confirmada',
    Fecha_Hora_Cancelacion: e.cancelado_at
      ? new Date(e.cancelado_at).toLocaleString('es-ES')
      : '',
  }));

  const summaryRows = overview.activities.map((act) => {
    const actEnrollments = overview.enrollments.filter(
      (e) => e.activity_id === act.id,
    );
    const activos = actEnrollments.filter((e) => !e.cancelado);
    const tecnicos = activos.filter((e) => e.necesita_tecnico);
    const cancelados = actEnrollments.filter((e) => e.cancelado);
    return {
      Dia: act.dia,
      Hora: act.hora_fin ? `${act.hora_inicio} - ${act.hora_fin}` : act.hora_inicio,
      Actividad: act.nombre,
      Punto_Encuentro: act.punto_encuentro,
      Total_Inscritos: actEnrollments.length,
      Asistencia_Confirmada: activos.length,
      Solicitudes_Tecnico_Apoyo: tecnicos.length,
      Cancelaciones: cancelados.length,
    };
  });

  const wb = XLSX.utils.book_new();
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 30 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 38 },
    { wch: 40 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Listado_Actualizado');

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 38 },
    { wch: 38 },
    { wch: 16 },
    { wch: 22 },
    { wch: 26 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Actividades');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `convivencias_up_actualizado_${stamp}.xlsx`);
}
