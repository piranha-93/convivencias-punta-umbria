-- ============================================================================
-- Datos iniciales de ejemplo para Convivencias UP - Punta Umbría
-- Ejecuta este script después de supabase/schema.sql si quieres datos de prueba
-- ============================================================================

INSERT INTO public.attendees (dni_normalized, dni_base, dni_display, nombre, hotel, habitacion, direccion_hotel)
VALUES
  ('12345678A', '12345678', '12345678A', 'María del Carmen López', 'Hotel Barceló Punta Umbría Mar', '214', 'Av. del Océano, 89, 21100 Punta Umbría, Huelva'),
  ('87654321B', '87654321', '87654321B', 'Antonio Jesús Ramírez', 'Hotel Barceló Punta Umbría Mar', '308', 'Av. del Océano, 89, 21100 Punta Umbría, Huelva'),
  ('11223344C', '11223344', '11223344C', 'Lucía Fernández Gómez', 'Apartamentos Leo Punta Umbría', '105-B', 'Calle de la Marisma, 12, 21100 Punta Umbría, Huelva')
ON CONFLICT (dni_normalized) DO NOTHING;

INSERT INTO public.activities (dia, dia_orden, fecha, hora_inicio, hora_fin, nombre, descripcion, punto_encuentro, is_general)
VALUES
  ('Día 1', 1, '', '16:30', '18:00', 'Recepción y entrega de acreditaciones', 'Bienvenida oficial de la Unidad Progresista de la ONCE, entrega de documentación en braille/tinta y asignación de habitaciones.', 'Hall Principal del Hotel Barceló Punta Umbría Mar', TRUE),
  ('Día 1', 1, '', '19:00', '20:30', 'Paseo accesible por el Paseo Marítimo y bienvenida', 'Recorrido llano y accesible junto a la playa de La Canaleta con parada informativa.', 'Puerta principal del Hotel Barceló Punta Umbría Mar', TRUE),
  ('Día 2', 2, '', '09:30', '11:30', 'Asamblea y encuentro de convivencia UP', 'Jornada de diálogo, balance anual y propuestas participativas de los afiliados y simpatizantes.', 'Salón Atlántico (Planta Baja), Hotel Barceló Punta Umbría Mar', TRUE),
  ('Día 2', 2, '', '12:00', '14:00', 'Visita guiada al Paraje Natural Marismas del Odiel', 'Excursión en autobús adaptado con guía descriptivo y apoyo táctil sobre la fauna y salinas.', 'Parada de autobuses frente a Plaza 26 de Abril, Punta Umbría', TRUE),
  ('Día 2', 2, '', '21:00', '23:30', 'Cena de gala y música en directo', 'Cena de hermandad con menú adaptado (alergias notificadas) y actuación musical.', 'Comedor Mirador, Hotel Barceló Punta Umbría Mar', TRUE),
  ('Día 3', 3, '', '10:30', '12:30', 'Visita cultural a la Casa Museo de los Ingleses', 'Visita cultural accesible sobre la historia marinera y británica de Punta Umbría.', 'Entrada Casa Museo de los Ingleses, Calle Ancha, Punta Umbría', TRUE),
  ('Día 3', 3, '', '13:30', '15:30', 'Almuerzo de despedida y cierre de convivencias', 'Almuerzo conjunto de despedida antes de la salida de los autobuses de regreso.', 'Salón Atlántico, Hotel Barceló Punta Umbría Mar', TRUE)
ON CONFLICT (dia, hora_inicio, nombre) DO NOTHING;

INSERT INTO public.attendee_activities (attendee_id, activity_id, necesita_tecnico, cancelado)
SELECT
  att.id,
  act.id,
  (att.dni_normalized = '12345678A' AND act.dia_orden = 2 AND act.hora_inicio = '12:00'),
  FALSE
FROM public.attendees att
CROSS JOIN public.activities act
ON CONFLICT (attendee_id, activity_id) DO NOTHING;
