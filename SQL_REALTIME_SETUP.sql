-- ============================================================================
-- SQL_REALTIME_SETUP.sql
-- Habilita tablas en la publicación supabase_realtime para Rodilla
-- Ejecutar en Supabase Dashboard → SQL Editor
-- ============================================================================

-- Verificar estado actual de la publicación
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime';

-- Agregar tablas necesarias para sincronización en tiempo real
-- PEDIDO: pedidos de mozo/cajero/cliente
-- DETALLE_PEDIDO: líneas de pedido
-- VENTA: facturación (cajero)
-- DETALLE_VENTA: líneas de venta
-- MESA: estado de mesas (salon)
ALTER PUBLICATION supabase_realtime ADD TABLE
    "PEDIDO",
    "DETALLE_PEDIDO",
    "VENTA",
    "DETALLE_VENTA",
    "MESA";

-- Verificar que se agregaron correctamente
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename;

-- ============================================================================
-- NOTAS:
-- 1. Las políticas RLS existentes ya controlan qué filas ve cada rol.
--    Los eventos realtime respetan RLS automáticamente.
-- 2. No es necesario desactivar RLS ni ampliar permisos.
-- 3. Si alguna tabla ya está en la publicación, el comando falla silenciosamente
--    (IF NOT EXISTS no existe para ALTER PUBLICATION). Ejecutar de nuevo es seguro.
-- 4. Para quitar una tabla: ALTER PUBLICATION supabase_realtime DROP TABLE "TABLA";
-- ============================================================================