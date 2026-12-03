-- ============================================================================
-- 023_clientes_operativo.sql
-- Permite que CAJERO/MOZO registren clientes desde pedidos/ventas.
--
-- En 014 solo ADMIN podía insertar en PERSONA/CLIENTE/EMPRESA y leer
-- TIPO_IDENTIDAD, así que «Agregar cliente» fallaba aunque la UI lo ofreciera.
-- El alta rápida necesita:
--   * leer TIPO_IDENTIDAD (para el DNI),
--   * insertar PERSONA o EMPRESA,
--   * insertar CLIENTE (natural o jurídico).
-- Migración idempotente: solo crea/reemplaza las políticas de escritura.
-- ============================================================================

-- Lectura necesaria para la búsqueda y el alta (por si el despliegue no
-- tiene aplicadas las políticas de 014).
drop policy if exists "p_persona_select_operativo" on public."PERSONA";
create policy "p_persona_select_operativo"
    on public."PERSONA" for select
    using (public.is_admin() or public.is_operativo());

drop policy if exists "p_empresa_select_operativo" on public."EMPRESA";
create policy "p_empresa_select_operativo"
    on public."EMPRESA" for select
    using (public.is_admin() or public.is_operativo());

drop policy if exists "p_cliente_select_operativo" on public."CLIENTE";
create policy "p_cliente_select_operativo"
    on public."CLIENTE" for select
    using (public.is_admin() or public.is_operativo());

-- TIPO_IDENTIDAD: lectura para operativos (el alta resuelve el ID del DNI).
drop policy if exists "p_tipoidentidad_select_operativo" on public."TIPO_IDENTIDAD";
create policy "p_tipoidentidad_select_operativo"
    on public."TIPO_IDENTIDAD" for select
    using (public.is_admin() or public.is_operativo());

-- PERSONA: alta rápida de cliente natural.
drop policy if exists "p_persona_insert_operativo" on public."PERSONA";
create policy "p_persona_insert_operativo"
    on public."PERSONA" for insert
    with check (public.is_admin() or public.is_operativo());

-- EMPRESA: alta rápida de cliente jurídico (RUC).
drop policy if exists "p_empresa_insert_operativo" on public."EMPRESA";
create policy "p_empresa_insert_operativo"
    on public."EMPRESA" for insert
    with check (public.is_admin() or public.is_operativo());

-- CLIENTE: vincular la persona/empresa recién creada (o una existente).
drop policy if exists "p_cliente_insert_operativo" on public."CLIENTE";
create policy "p_cliente_insert_operativo"
    on public."CLIENTE" for insert
    with check (public.is_admin() or public.is_operativo());
