import {
  Clock,
  MapPin,
  Volume2,
  VolumeX,
  UserCheck,
  XCircle,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import type { AttendeeActivity } from '../types';

interface ActivityCardProps {
  activity: AttendeeActivity;
  isSpeaking: boolean;
  isUpdating: boolean;
  onToggleSpeak: (activity: AttendeeActivity) => void;
  onToggleTechnician: (activity: AttendeeActivity) => void;
  onRequestCancel: (activity: AttendeeActivity) => void;
  onReenroll: (activity: AttendeeActivity) => void;
}

export function ActivityCard({
  activity,
  isSpeaking,
  isUpdating,
  onToggleSpeak,
  onToggleTechnician,
  onRequestCancel,
  onReenroll,
}: ActivityCardProps) {
  const timeRange = activity.hora_fin
    ? `${activity.hora_inicio} a ${activity.hora_fin}`
    : activity.hora_inicio;

  const mapsQuery = activity.punto_encuentro
    ? `${activity.punto_encuentro}, Punta Umbría, Huelva`
    : 'Punta Umbría, Huelva';
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  const cardTitleId = `actividad-titulo-${activity.id}`;
  const techDescId = `tecnico-desc-${activity.id}`;

  return (
    <article
      aria-labelledby={cardTitleId}
      className={`rounded-3xl border-4 p-5 shadow-sm transition sm:p-6 ${
        activity.cancelado
          ? 'border-[#8b0000] bg-[#fff5f5]'
          : 'border-[#006837] bg-white'
      }`}
    >
      {/* Top row: Time + Speech button */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-xl border-2 border-[#004d28] bg-[#f4f8f5] px-4 py-2 font-extrabold text-[#004d28]">
          <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{timeRange}</span>
        </div>

        <button
          type="button"
          aria-pressed={isSpeaking}
          aria-label={
            isSpeaking
              ? `Detener lectura en voz alta de ${activity.nombre}`
              : `Leer en voz alta los detalles de ${activity.nombre}`
          }
          onClick={() => onToggleSpeak(activity)}
          className={`touch-target inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-base font-extrabold transition ${
            isSpeaking
              ? 'border-[#004d28] bg-[#004d28] text-white'
              : 'border-[#006837] bg-white text-[#004d28] hover:bg-[#f4f8f5]'
          }`}
        >
          {isSpeaking ? (
            <>
              <VolumeX className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Detener lectura</span>
            </>
          ) : (
            <>
              <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Leer en voz alta</span>
            </>
          )}
        </button>
      </div>

      {/* Status banner if cancelled */}
      {activity.cancelado && (
        <div
          role="status"
          className="mb-4 rounded-2xl border-2 border-[#8b0000] bg-white px-4 py-3 text-[#8b0000]"
        >
          <p className="text-base font-extrabold">
            Has cancelado tu asistencia a esta actividad.
          </p>
          {activity.cancelado_at && (
            <p className="text-sm font-semibold">
              Cancelada el{' '}
              {new Date(activity.cancelado_at).toLocaleString('es-ES')}
            </p>
          )}
        </div>
      )}

      {/* Activity Title & Description */}
      <h3
        id={cardTitleId}
        className="mb-2 text-xl font-black text-[#111827] sm:text-2xl"
      >
        {activity.nombre}
      </h3>

      {activity.descripcion && (
        <p className="mb-4 text-base font-medium text-[#1f2937]">
          {activity.descripcion}
        </p>
      )}

      {/* Meeting Point + Google Maps link */}
      {activity.punto_encuentro && (
        <div className="mb-5 rounded-2xl border-2 border-[#374151] bg-[#f4f8f5] p-4">
          <div className="flex items-start gap-2.5">
            <MapPin
              className="mt-0.5 h-6 w-6 shrink-0 text-[#004d28]"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-extrabold uppercase tracking-wide text-[#004d28]">
                Punto de encuentro
              </p>
              <p className="mb-3 text-base font-bold text-[#111827]">
                {activity.punto_encuentro}
              </p>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Cómo llegar en Google Maps a ${activity.punto_encuentro} (se abre en una pestaña nueva)`}
                className="touch-target inline-flex items-center gap-2 rounded-xl border-2 border-[#004d28] bg-white px-4 py-2.5 text-base font-extrabold text-[#004d28] underline decoration-2 underline-offset-4 hover:bg-[#006837] hover:text-white"
              >
                <span>Cómo llegar en Google Maps</span>
                <ExternalLink className="h-5 w-5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Controls: Support Technician + Attendance */}
      <div className="flex flex-col gap-3 border-t-2 border-gray-300 pt-4">
        {!activity.cancelado && (
          <div className="rounded-2xl border-2 border-[#006837] bg-[#f4f8f5] p-3">
            <button
              type="button"
              role="switch"
              aria-checked={activity.necesita_tecnico}
              aria-describedby={techDescId}
              disabled={isUpdating}
              onClick={() => onToggleTechnician(activity)}
              className={`touch-target flex w-full items-center justify-between gap-4 rounded-xl border-2 px-4 py-3 text-left font-extrabold transition ${
                activity.necesita_tecnico
                  ? 'border-[#004d28] bg-[#006837] text-white'
                  : 'border-[#374151] bg-white text-[#111827] hover:bg-gray-50'
              }`}
            >
              <span className="flex items-center gap-3">
                <UserCheck className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span>Necesito técnico de apoyo para esta actividad</span>
              </span>
              <span
                aria-hidden="true"
                className={`shrink-0 rounded-lg border-2 px-3 py-1 text-sm font-black ${
                  activity.necesita_tecnico
                    ? 'border-white bg-white text-[#004d28]'
                    : 'border-[#374151] bg-gray-100 text-[#111827]'
                }`}
              >
                {activity.necesita_tecnico ? 'SÍ' : 'NO'}
              </span>
            </button>
            <p
              id={techDescId}
              className="mt-2 px-1 text-sm font-semibold text-[#1f2937]"
            >
              {activity.necesita_tecnico
                ? 'Solicitud guardada: la organización sabe que necesitas técnico de apoyo.'
                : 'Pulsa el interruptor si necesitas apoyo de un técnico en esta actividad.'}
            </p>
          </div>
        )}

        {!activity.cancelado ? (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onRequestCancel(activity)}
            className="touch-target flex w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-[#8b0000] bg-white px-5 py-3 text-base font-extrabold text-[#8b0000] transition hover:bg-[#fff5f5] disabled:opacity-60"
          >
            <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Cancelar mi asistencia a esta visita</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onReenroll(activity)}
            className="touch-target flex w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-[#004d28] bg-[#006837] px-5 py-3 text-base font-extrabold text-white transition hover:bg-[#004d28] disabled:opacity-60"
          >
            <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Volver a apuntarme a esta visita</span>
          </button>
        )}
      </div>
    </article>
  );
}
