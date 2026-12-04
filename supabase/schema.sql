-- ============================================================================
-- Convivencias UP - Punta Umbría (Unidad Progresista de la ONCE)
-- Esquema completo para Supabase (PostgreSQL + Realtime + RLS)
-- ============================================================================

-- 1. Tabla de asistentes
CREATE TABLE IF NOT EXISTS public.attendees (
  id BIGSERIAL PRIMARY KEY,
  dni_normalized TEXT NOT NULL UNIQUE,
  dni_base TEXT NOT NULL,
  dni_display TEXT NOT NULL,
  nombre TEXT NOT NULL,
  hotel TEXT NOT NULL DEFAULT '',
  habitacion TEXT NOT NULL DEFAULT '',
  direccion_hotel TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendees_dni_base ON public.attendees (dni_base);

-- 2. Tabla de actividades generales
CREATE TABLE IF NOT EXISTS public.activities (
  id BIGSERIAL PRIMARY KEY,
  dia TEXT NOT NULL,
  dia_orden INTEGER NOT NULL DEFAULT 1,
  fecha TEXT NOT NULL DEFAULT '',
  hora_inicio TEXT NOT NULL,
  hora_fin TEXT NOT NULL DEFAULT '',
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  punto_encuentro TEXT NOT NULL DEFAULT '',
  is_general BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_activities_dia_hora_nombre UNIQUE (dia, hora_inicio, nombre)
);

-- 3. Relación asistente <-> actividad (técnico de apoyo y cancelaciones)
CREATE TABLE IF NOT EXISTS public.attendee_activities (
  id BIGSERIAL PRIMARY KEY,
  attendee_id BIGINT NOT NULL REFERENCES public.attendees(id) ON DELETE CASCADE,
  activity_id BIGINT NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  necesita_tecnico BOOLEAN NOT NULL DEFAULT FALSE,
  cancelado BOOLEAN NOT NULL DEFAULT FALSE,
  cancelado_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_attendee_activity UNIQUE (attendee_id, activity_id)
);

CREATE INDEX IF NOT EXISTS idx_aa_attendee_id ON public.attendee_activities (attendee_id);
CREATE INDEX IF NOT EXISTS idx_aa_activity_id ON public.attendee_activities (activity_id);

-- 4. Configuración interna (contraseña de organización protegida)
CREATE TABLE IF NOT EXISTS public.app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO public.app_config (key, value)
VALUES ('admin_password', 'UP-ONCE-2026')
ON CONFLICT (key) DO NOTHING;

-- Función RPC segura para verificar contraseña sin exponer la tabla app_config
CREATE OR REPLACE FUNCTION public.verify_admin_password(p_password TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  stored_pw TEXT;
BEGIN
  SELECT value INTO stored_pw
  FROM public.app_config
  WHERE key = 'admin_password';

  RETURN stored_pw IS NOT NULL AND p_password = stored_pw;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_admin_password(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_admin_password(TEXT) TO anon, authenticated;

-- 5. Habilitar Row Level Security (RLS)
ALTER TABLE public.attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendee_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

-- Políticas para la PWA (acceso sin cuenta de correo mediante DNI + Panel Organización)
DROP POLICY IF EXISTS "attendees_all_access" ON public.attendees;
CREATE POLICY "attendees_all_access"
  ON public.attendees FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "activities_all_access" ON public.activities;
CREATE POLICY "activities_all_access"
  ON public.activities FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "attendee_activities_all_access" ON public.attendee_activities;
CREATE POLICY "attendee_activities_all_access"
  ON public.attendee_activities FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- app_config no tiene políticas públicas: solo accesible vía verify_admin_password()

-- 6. Habilitar Realtime para sincronización instantánea entre todos los dispositivos
ALTER TABLE public.attendees REPLICA IDENTITY FULL;
ALTER TABLE public.activities REPLICA IDENTITY FULL;
ALTER TABLE public.attendee_activities REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'attendees'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.attendees;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'activities'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.activities;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'attendee_activities'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.attendee_activities;
  END IF;
END $$;
