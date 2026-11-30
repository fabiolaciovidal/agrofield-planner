<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# AgroField Planner

CRM de campo móvil con React, Supabase, PWA y operación offline.

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env.local` and configure the required `VITE_` variables.
3. Run the app:
   `npm run dev`

## Verificación

Antes de publicar:

    npm test
    npm run build

## Firebase Hosting

Publicada en https://agrofield-crm.web.app (proyecto Firebase `agrofield-crm`).
Firebase solo sirve la app; los datos siguen en Supabase.

    npm run deploy:firebase

El build toma `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y
`VITE_ADMIN_API_URL` de `.env.local`. La creación de usuarios usa la función
de Vercel (`api/admin-users.ts`), que acepta llamadas desde `*.web.app`.

Antes de usar el registro de visitas nuevo, ejecutar
`supabase_add_visit_wizard_fields.sql` (agrega tipo y resultado de visita).
Sin esa migración la visita se guarda igual, sin esos dos campos.

Para probar la interfaz sin backend: `npx vite --mode uitest` con un
`.env.uitest.local` que deje vacías las variables de Supabase.

## Android

AgroField también puede compilarse como aplicación Android con Capacitor. El
proyecto nativo usa el identificador `bo.com.agrocentro.agrofield`.

    npm run android:sync
    npm run android:apk:debug

El APK interno queda en
`android/app/build/outputs/apk/debug/app-debug.apk`. Consultar
`docs/android_release_checklist.md` antes de distribuirlo.

## Supabase

Para una base nueva, ejecutar `supabase_schema.sql`. Para una base existente,
ejecutar `supabase_migration_existing.sql`. Después ejecutar
`supabase_production_security.sql` para crear las políticas RLS.

Para un proyecto existente que ya tenga las políticas instaladas, ejecutar
`supabase_fix_seller_assignment.sql` para asegurar que clientes y visitas
queden vinculados al vendedor autenticado. El script es idempotente y muestra
los triggers instalados al finalizar.

Probar primero en staging y generar un respaldo antes de aplicar migraciones
sobre producción.

La lista de aceptación previa a una demostración Android está en
`docs/android_release_checklist.md`.

## Variables de Vercel

Frontend:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_ENABLE_AI_ASSISTANT`
- `VITE_API_KEY` cuando se habilite el asistente

Solo servidor:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

`SUPABASE_SERVICE_ROLE_KEY` nunca debe usar el prefijo `VITE_`.
