-- Migración 015: visibilidad previa al archivo en public.reportes (Spec 014 v2).
-- Preparación para ejecución manual del usuario en findu_pruebas_014.
-- No ejecutar por el agente. No contiene UPDATE, DELETE, backfill ni rebuild.
-- Ejecutar sin --single-transaction (-1), porque este archivo abre su propia transacción.

BEGIN;

DO $$
BEGIN
  IF current_database() <> 'findu_pruebas_014' THEN
    RAISE EXCEPTION 'BD incorrecta: %, se esperaba findu_pruebas_014', current_database();
  END IF;
END $$;

LOCK TABLE public.reportes IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.reportes
  ADD COLUMN visibilidad_previa_archivo character varying(20) NULL,
  ADD CONSTRAINT reportes_visibilidad_previa_archivo_check
    CHECK (
      visibilidad_previa_archivo IS NULL
      OR (
        (visibilidad)::text = 'archivado'::text
        AND (visibilidad_previa_archivo)::text = ANY (
          (ARRAY['activo'::character varying, 'desactivado'::character varying])::text[]
        )
      )
    );

COMMIT;
