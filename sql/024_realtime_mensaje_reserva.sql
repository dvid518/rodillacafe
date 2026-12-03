-- ============================================================================
-- 024_realtime_mensaje_reserva.sql
-- Habilita MENSAJE y RESERVA en la publicación supabase_realtime
-- Ejecutar en Supabase Dashboard → SQL Editor
-- ============================================================================

-- Verificar estado actual
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename;

-- Agregar tablas para sincronización en tiempo real
ALTER PUBLICATION supabase_realtime ADD TABLE "MENSAJE", "RESERVA";

-- Verificar que se agregaron correctamente
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename;

-- ============================================================================
-- NOTAS:
-- 1. Las políticas RLS existentes ya controlan qué filas ve cada rol.
--    Los eventos realtime respetan RLS automáticamente.
-- 2. Si alguna tabla ya está en la publicación, el comando falla silenciosamente
--    (IF NOT EXISTS no existe para ALTER PUBLICATION). Ejecutar de nuevo es seguro.
-- 3. Para quitar una tabla: ALTER PUBLICATION supabase_realtime DROP TABLE "TABLA";
-- ============================================================================