-- Migración 016: tablas de procesos de donación por lotes (Spec 016 v1).
-- Preparación para aplicación manual por el usuario en una BD existente.
-- No ejecutar por el agente. No contiene UPDATE, DELETE, backfill ni cambios
-- sobre tablas, datos o fixtures existentes.
--
-- Antes de aplicar, el usuario debe validar explícitamente la BD destino
-- (validación prevista: findu_pruebas_014) y confirmar que las tablas 016 no
-- existen. Esta migración no fija ni cambia el nombre de la BD.

BEGIN;

CREATE TABLE public.procesos_donacion (
    id integer NOT NULL,
    administrador_id integer NOT NULL,
    destinatario character varying(255) NOT NULL,
    fecha_entrega date NOT NULL,
    idempotencia_clave character varying(64) NOT NULL,
    fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT procesos_donacion_pkey PRIMARY KEY (id),
    CONSTRAINT procesos_donacion_idempotencia_clave_key UNIQUE (idempotencia_clave),
    CONSTRAINT procesos_donacion_administrador_id_fkey
        FOREIGN KEY (administrador_id)
        REFERENCES public.administradores(id)
        ON DELETE RESTRICT
);

CREATE SEQUENCE public.procesos_donacion_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.procesos_donacion_id_seq
    OWNED BY public.procesos_donacion.id;

ALTER TABLE ONLY public.procesos_donacion
    ALTER COLUMN id SET DEFAULT nextval('public.procesos_donacion_id_seq'::regclass);

CREATE TABLE public.proceso_donacion_reportes (
    id integer NOT NULL,
    proceso_id integer NOT NULL,
    reporte_id integer NOT NULL,
    CONSTRAINT proceso_donacion_reportes_pkey PRIMARY KEY (id),
    CONSTRAINT proceso_donacion_reportes_reporte_id_key UNIQUE (reporte_id),
    CONSTRAINT proceso_donacion_reportes_proceso_id_fkey
        FOREIGN KEY (proceso_id)
        REFERENCES public.procesos_donacion(id)
        ON DELETE RESTRICT,
    CONSTRAINT proceso_donacion_reportes_reporte_id_fkey
        FOREIGN KEY (reporte_id)
        REFERENCES public.reportes(id)
        ON DELETE RESTRICT
);

CREATE SEQUENCE public.proceso_donacion_reportes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.proceso_donacion_reportes_id_seq
    OWNED BY public.proceso_donacion_reportes.id;

ALTER TABLE ONLY public.proceso_donacion_reportes
    ALTER COLUMN id SET DEFAULT nextval('public.proceso_donacion_reportes_id_seq'::regclass);

COMMIT;
