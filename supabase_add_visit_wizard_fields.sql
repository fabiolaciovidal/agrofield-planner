-- Campos del nuevo registro de visita (tipo de visita y resultado).
-- Idempotente: se puede ejecutar más de una vez.
-- Mientras no se ejecute, la app guarda la visita sin estos dos campos.

ALTER TABLE visits ADD COLUMN IF NOT EXISTS "visitType" TEXT;
ALTER TABLE visits ADD COLUMN IF NOT EXISTS outcome TEXT;

-- Los prospectos pueden registrarse sin ubicación del predio.
ALTER TABLE clients ALTER COLUMN coords DROP NOT NULL;

-- Refresca el caché de esquema de PostgREST para que la API vea las columnas.
NOTIFY pgrst, 'reload schema';
