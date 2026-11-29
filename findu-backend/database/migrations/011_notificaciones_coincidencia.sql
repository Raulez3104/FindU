BEGIN;

ALTER TABLE public.notificaciones
  ADD COLUMN coincidencia_id integer;

ALTER TABLE ONLY public.notificaciones
  ADD CONSTRAINT notificaciones_coincidencia_id_fkey
  FOREIGN KEY (coincidencia_id)
  REFERENCES public.coincidencias(id)
  ON DELETE SET NULL;

CREATE UNIQUE INDEX ux_notificaciones_usuario_coincidencia_tipo
  ON public.notificaciones USING btree (usuario_id, coincidencia_id, tipo)
  WHERE ((tipo)::text = 'coincidencia'::text AND coincidencia_id IS NOT NULL);

COMMIT;
