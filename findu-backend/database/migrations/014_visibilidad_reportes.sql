-- Migración 014: Tercer estado de visibilidad en public.reportes (Spec 014 v1)
-- Solo preparación autorizada para ejecución manual del usuario en la BD nueva vacía findu_pruebas_014.
-- Ejecutar con:
--   psql -X -W -v ON_ERROR_STOP=1 -d findu_pruebas_014 -f findu-backend/database/migrations/014_visibilidad_reportes.sql
-- IMPORTANTE: ejecutar SIN --single-transaction (-1), porque este archivo abre su propia transacción (BEGIN; ... COMMIT;).
-- Prerrequisitos: preflight exitoso, schema.sql y 011_notificaciones_coincidencia.sql cargados, y public.reportes vacía.
-- Aborta automáticamente si current_database() <> 'findu_pruebas_014', si public.reportes tiene filas o si activo IS NULL.

BEGIN;

DO $$
BEGIN
  IF current_database() <> 'findu_pruebas_014' THEN
    RAISE EXCEPTION 'BD incorrecta: %, se esperaba findu_pruebas_014', current_database();
  END IF;
END $$;

LOCK TABLE public.reportes IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reportes) THEN
    RAISE EXCEPTION 'La tabla public.reportes no está vacía; abortando migración 014 sin backfill, truncado ni borrado';
  END IF;

  IF EXISTS (SELECT 1 FROM public.reportes WHERE activo IS NULL) THEN
    RAISE EXCEPTION 'Se detectaron filas con reportes.activo IS NULL; abortando migración 014 sin backfill automático';
  END IF;
END $$;

ALTER TABLE public.reportes
  ADD COLUMN visibilidad character varying(20) NOT NULL DEFAULT 'activo',
  ALTER COLUMN activo SET NOT NULL,
  ADD CONSTRAINT reportes_visibilidad_check
    CHECK ((visibilidad)::text = ANY ((ARRAY['activo'::character varying, 'archivado'::character varying, 'desactivado'::character varying])::text[])),
  ADD CONSTRAINT chk_coherencia_activo_visibilidad
    CHECK (
      ((activo = true) AND ((visibilidad)::text = 'activo'::text))
      OR ((activo = false) AND ((visibilidad)::text = ANY ((ARRAY['archivado'::character varying, 'desactivado'::character varying])::text[])))
    );

COMMIT;
