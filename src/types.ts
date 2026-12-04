export type FontSizeOption = 'normal' | 'large' | 'xlarge';

export interface Attendee {
  id: number;
  dni: string;
  dniNormalized: string;
  nombre: string;
  hotel: string;
  habitacion: string;
  direccionHotel: string;
}

export interface AttendeeActivity {
  id: number;
  dia: string;
  dia_orden: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  nombre: string;
  descripcion: string;
  punto_encuentro: string;
  necesita_tecnico: boolean;
  cancelado: boolean;
  cancelado_at: string | null;
  enrollment_updated_at?: string;
}

export interface AttendeeAgenda {
  attendee: Attendee;
  activities: AttendeeActivity[];
}

export interface ActivityCatalogItem {
  id: number;
  dia: string;
  dia_orden: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  nombre: string;
  descripcion: string;
  punto_encuentro: string;
  is_general: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminAttendeeRow {
  id: number;
  dni_normalized: string;
  dni_base: string;
  dni_display: string;
  nombre: string;
  hotel: string;
  habitacion: string;
  direccion_hotel: string;
  updated_at: string;
}

export interface EnrollmentRow {
  id: number;
  attendee_id: number;
  activity_id: number;
  necesita_tecnico: boolean;
  cancelado: boolean;
  cancelado_at: string | null;
  updated_at: string;
  dni: string;
  dni_normalized: string;
  attendee_nombre: string;
  hotel: string;
  habitacion: string;
  dia: string;
  dia_orden: number;
  hora_inicio: string;
  hora_fin: string;
  activity_nombre: string;
  punto_encuentro: string;
}

export interface AdminOverview {
  attendees: AdminAttendeeRow[];
  activities: ActivityCatalogItem[];
  enrollments: EnrollmentRow[];
  serverTime: string;
}
