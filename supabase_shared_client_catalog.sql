-- Catálogo de clientes compartido.
-- Los clientes SIN vendedor asignado ("vendedorId" vacío, p. ej. el maestro
-- importado de Protheus) son visibles y editables por todos los usuarios
-- activos. Los clientes con vendedor siguen siendo solo de ese vendedor.
-- Un asesor que visita o edita un cliente compartido NO se lo apropia: sigue
-- siendo compartido. Las visitas sí quedan a nombre de quien las registra.
-- Idempotente: se puede ejecutar más de una vez.

-- 1. Asignación de vendedor: en clientes compartidos, el vendedor no se
--    apropia del cliente al editarlo.
CREATE OR REPLACE FUNCTION public.enforce_current_seller_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    resolved_seller_code TEXT;
BEGIN
    IF public.current_app_role() = 'Vendedor' THEN
        IF TG_TABLE_NAME = 'clients'
           AND TG_OP = 'UPDATE'
           AND COALESCE(OLD."vendedorId", '') = '' THEN
            NEW."vendedorId" := NULL;
            RETURN NEW;
        END IF;

        resolved_seller_code := public.current_seller_code();

        IF resolved_seller_code IS NULL OR resolved_seller_code = '' THEN
            RAISE EXCEPTION 'No se pudo determinar el vendedor autenticado'
                USING ERRCODE = '42501';
        END IF;

        NEW."vendedorId" := resolved_seller_code;
    END IF;

    RETURN NEW;
END;
$$;

-- 2. Lectura: además de los propios, los clientes compartidos.
DROP POLICY IF EXISTS clients_select ON clients;
CREATE POLICY clients_select ON clients
FOR SELECT TO authenticated
USING (
    public.is_current_app_user_active()
    AND (
        public.current_app_role() IN ('Admin', 'Gerente')
        OR "vendedorId" = public.current_seller_code()
        OR COALESCE("vendedorId", '') = ''
    )
);

-- 3. Edición: también los compartidos (siguen compartidos por el paso 1).
DROP POLICY IF EXISTS clients_update ON clients;
CREATE POLICY clients_update ON clients
FOR UPDATE TO authenticated
USING (
    public.is_current_app_user_active()
    AND (
        public.current_app_role() IN ('Admin', 'Gerente')
        OR "vendedorId" = public.current_seller_code()
        OR COALESCE("vendedorId", '') = ''
    )
)
WITH CHECK (
    public.current_app_role() IN ('Admin', 'Gerente')
    OR "vendedorId" = public.current_seller_code()
    OR COALESCE("vendedorId", '') = ''
);

-- El borrado no cambia: un vendedor no puede borrar clientes compartidos.

-- Verificación: debe listar clients_select y clients_update.
SELECT policyname, cmd FROM pg_policies
WHERE tablename = 'clients' AND policyname IN ('clients_select', 'clients_update');
