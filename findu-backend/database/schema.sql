--
-- PostgreSQL database dump
--

\restrict 0CAkEbBwrAV3twlccOVY6Qzc64tPVP52BLmog6jIm98VzVEEGbXvmgQeDG6VlH4

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


--
-- Name: actualizar_fecha_actualizacion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.actualizar_fecha_actualizacion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.fecha_actualizacion = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


--
-- Name: asignar_estado_inicial_reporte(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.asignar_estado_inicial_reporte() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.administrador_id IS NOT NULL THEN
        NEW.estado := 'en_servicios';
    ELSE
        NEW.estado := NEW.tipo_reporte;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: impedir_borrado_personas(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.impedir_borrado_personas() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'No se permite borrar %; usar activo = FALSE', TG_TABLE_NAME;
END;
$$;


--
-- Name: prohibir_cambio_tipo_reporte(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prohibir_cambio_tipo_reporte() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.tipo_reporte IS DISTINCT FROM OLD.tipo_reporte THEN
        RAISE EXCEPTION 'tipo_reporte es inmutable (reporte %)', OLD.id;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: solo_insercion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.solo_insercion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'La tabla % es de solo inserción', TG_TABLE_NAME;
END;
$$;


--
-- Name: validar_coincidencia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_coincidencia() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    tipo_perdido VARCHAR(20);
    tipo_encontrado VARCHAR(20);
    activo_perdido BOOLEAN;
    activo_encontrado BOOLEAN;
BEGIN
    SELECT tipo_reporte, activo INTO tipo_perdido, activo_perdido
    FROM reportes WHERE id = NEW.reporte_perdido_id;

    SELECT tipo_reporte, activo INTO tipo_encontrado, activo_encontrado
    FROM reportes WHERE id = NEW.reporte_encontrado_id;

    IF tipo_perdido IS DISTINCT FROM 'perdido'
       OR tipo_encontrado IS DISTINCT FROM 'encontrado' THEN
        RAISE EXCEPTION 'Coincidencia inválida: % / %',
            tipo_perdido, tipo_encontrado;
    END IF;

    IF NOT activo_perdido OR NOT activo_encontrado THEN
        RAISE EXCEPTION 'No se pueden crear coincidencias con reportes inactivos';
    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: validar_reclamo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_reclamo() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    r reportes%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.estado IN ('rechazado', 'cancelado') THEN
        RETURN NEW;
    END IF;

    SELECT * INTO r FROM reportes WHERE id = NEW.reporte_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El reporte % no existe', NEW.reporte_id;
    END IF;

    IF r.tipo_reporte <> 'encontrado' THEN
        RAISE EXCEPTION 'Solo se puede reclamar un reporte encontrado';
    END IF;

    IF r.estado NOT IN ('encontrado', 'en_servicios') THEN
        RAISE EXCEPTION 'El reporte está en estado % y no admite reclamos', r.estado;
    END IF;

    IF NOT r.activo THEN
        RAISE EXCEPTION 'El reporte está archivado';
    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: validar_transicion_estado(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validar_transicion_estado() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.estado = OLD.estado THEN
        RETURN NEW;
    END IF;

    IF OLD.tipo_reporte = 'perdido' THEN
        IF OLD.estado = 'perdido' AND NEW.estado = 'devuelto' THEN
            RETURN NEW;
        END IF;
    ELSE
        IF OLD.estado = 'encontrado' AND NEW.estado = 'en_servicios' THEN
            RETURN NEW;
        END IF;
        IF OLD.estado = 'en_servicios'
           AND NEW.estado IN ('devuelto', 'donado') THEN
            RETURN NEW;
        END IF;
    END IF;

    RAISE EXCEPTION 'Transición de estado inválida: % -> % (reporte %)',
        OLD.estado, NEW.estado, OLD.id;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: actividad_usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.actividad_usuarios (
    id integer NOT NULL,
    usuario_id integer NOT NULL,
    tipo_accion character varying(50) NOT NULL,
    detalles jsonb,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: actividad_usuarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.actividad_usuarios_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: actividad_usuarios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.actividad_usuarios_id_seq OWNED BY public.actividad_usuarios.id;


--
-- Name: administradores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.administradores (
    id integer NOT NULL,
    nombre character varying(255) NOT NULL,
    correo character varying(255) NOT NULL,
    contrasena character varying(255) NOT NULL,
    rol character varying(20) DEFAULT 'personal_servicios'::character varying NOT NULL,
    activo boolean DEFAULT true,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT administradores_rol_check CHECK (((rol)::text = ANY ((ARRAY['superadmin'::character varying, 'admin'::character varying, 'personal_servicios'::character varying])::text[])))
);


--
-- Name: administradores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.administradores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: administradores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.administradores_id_seq OWNED BY public.administradores.id;


--
-- Name: categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categorias (
    id integer NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text,
    icono character varying(50),
    activo boolean DEFAULT true
);


--
-- Name: categorias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.categorias_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: categorias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.categorias_id_seq OWNED BY public.categorias.id;


--
-- Name: coincidencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coincidencias (
    id integer NOT NULL,
    reporte_perdido_id integer NOT NULL,
    reporte_encontrado_id integer NOT NULL,
    puntuacion_similitud numeric(5,4),
    tipo_similitud character varying(20),
    estado character varying(20) DEFAULT 'pendiente'::character varying,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT coincidencias_check CHECK ((reporte_perdido_id <> reporte_encontrado_id)),
    CONSTRAINT coincidencias_estado_check CHECK (((estado)::text = ANY ((ARRAY['pendiente'::character varying, 'confirmada'::character varying, 'rechazada'::character varying, 'expirada'::character varying])::text[]))),
    CONSTRAINT coincidencias_puntuacion_similitud_check CHECK (((puntuacion_similitud IS NULL) OR ((puntuacion_similitud >= ('-1'::integer)::numeric) AND (puntuacion_similitud <= (1)::numeric)))),
    CONSTRAINT coincidencias_tipo_similitud_check CHECK (((tipo_similitud)::text = ANY ((ARRAY['texto'::character varying, 'imagen'::character varying, 'combinado'::character varying])::text[])))
);


--
-- Name: coincidencias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.coincidencias_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: coincidencias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.coincidencias_id_seq OWNED BY public.coincidencias.id;


--
-- Name: configuracion_gamificacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configuracion_gamificacion (
    id integer NOT NULL,
    nombre_accion character varying(100) NOT NULL,
    puntos integer DEFAULT 0 NOT NULL,
    incremento_nivel integer DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true,
    CONSTRAINT configuracion_gamificacion_incremento_nivel_check CHECK ((incremento_nivel >= 0)),
    CONSTRAINT configuracion_gamificacion_nombre_accion_check CHECK (((nombre_accion)::text = ANY ((ARRAY['objeto_entregado'::character varying, 'objeto_devuelto'::character varying])::text[]))),
    CONSTRAINT configuracion_gamificacion_puntos_check CHECK ((puntos >= 0))
);


--
-- Name: configuracion_gamificacion_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.configuracion_gamificacion_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: configuracion_gamificacion_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.configuracion_gamificacion_id_seq OWNED BY public.configuracion_gamificacion.id;


--
-- Name: historial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.historial (
    id integer NOT NULL,
    reporte_id integer NOT NULL,
    accion character varying(100) NOT NULL,
    valor_anterior text,
    valor_nuevo text,
    realizado_por integer,
    tipo_realizado_por character varying(20),
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT historial_tipo_realizado_por_check CHECK (((tipo_realizado_por)::text = ANY ((ARRAY['usuario'::character varying, 'admin'::character varying, 'sistema'::character varying])::text[])))
);


--
-- Name: historial_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.historial_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: historial_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.historial_id_seq OWNED BY public.historial.id;


--
-- Name: insignias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insignias (
    id integer NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text,
    icono character varying(50),
    criterio character varying(50) NOT NULL,
    cantidad_objetivo integer DEFAULT 1 NOT NULL,
    activo boolean DEFAULT true,
    CONSTRAINT insignias_cantidad_objetivo_check CHECK ((cantidad_objetivo > 0)),
    CONSTRAINT insignias_criterio_check CHECK (((criterio)::text = ANY ((ARRAY['reportes_creados'::character varying, 'reportes_encontrados'::character varying, 'devoluciones'::character varying])::text[])))
);


--
-- Name: insignias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.insignias_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: insignias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.insignias_id_seq OWNED BY public.insignias.id;


--
-- Name: notificaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notificaciones (
    id integer NOT NULL,
    usuario_id integer NOT NULL,
    titulo character varying(255) NOT NULL,
    mensaje text NOT NULL,
    tipo character varying(20) DEFAULT 'sistema'::character varying,
    reporte_relacionado_id integer,
    coincidencia_id integer,
    leido boolean DEFAULT false,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT notificaciones_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['coincidencia'::character varying, 'cambio_estado'::character varying, 'entrega'::character varying, 'sistema'::character varying, 'reclamo'::character varying, 'puntos'::character varying])::text[])))
);


--
-- Name: notificaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notificaciones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notificaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notificaciones_id_seq OWNED BY public.notificaciones.id;


--
-- Name: puntos_otorgados; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.puntos_otorgados (
    id integer NOT NULL,
    usuario_id integer NOT NULL,
    reporte_id integer NOT NULL,
    accion character varying(50) NOT NULL,
    puntos integer NOT NULL,
    nivel_incremento integer DEFAULT 0 NOT NULL,
    otorgado_por integer NOT NULL,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT puntos_otorgados_accion_check CHECK (((accion)::text = ANY ((ARRAY['objeto_entregado'::character varying, 'objeto_devuelto'::character varying])::text[]))),
    CONSTRAINT puntos_otorgados_nivel_incremento_check CHECK ((nivel_incremento >= 0)),
    CONSTRAINT puntos_otorgados_puntos_check CHECK ((puntos > 0))
);


--
-- Name: puntos_otorgados_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.puntos_otorgados_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: puntos_otorgados_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.puntos_otorgados_id_seq OWNED BY public.puntos_otorgados.id;


--
-- Name: reclamos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reclamos (
    id integer NOT NULL,
    reporte_id integer NOT NULL,
    usuario_id integer NOT NULL,
    estado character varying(20) DEFAULT 'pendiente'::character varying,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT reclamos_estado_check CHECK (((estado)::text = ANY ((ARRAY['pendiente'::character varying, 'aprobado'::character varying, 'rechazado'::character varying, 'cancelado'::character varying])::text[])))
);


--
-- Name: reclamos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reclamos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reclamos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reclamos_id_seq OWNED BY public.reclamos.id;


--
-- Name: recompensas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recompensas (
    id integer NOT NULL,
    usuario_id integer NOT NULL,
    puntos integer DEFAULT 0 NOT NULL,
    nivel integer DEFAULT 1 NOT NULL,
    activo boolean DEFAULT true,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT recompensas_nivel_check CHECK ((nivel >= 1)),
    CONSTRAINT recompensas_puntos_check CHECK ((puntos >= 0))
);


--
-- Name: recompensas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.recompensas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: recompensas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.recompensas_id_seq OWNED BY public.recompensas.id;


--
-- Name: registro_administradores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.registro_administradores (
    id integer NOT NULL,
    administrador_id integer NOT NULL,
    accion character varying(255) NOT NULL,
    tabla_destino character varying(100),
    id_destino integer,
    detalles jsonb,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: registro_administradores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.registro_administradores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: registro_administradores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.registro_administradores_id_seq OWNED BY public.registro_administradores.id;


--
-- Name: procesos_donacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.procesos_donacion (
    id integer NOT NULL,
    administrador_id integer NOT NULL,
    destinatario character varying(255) NOT NULL,
    fecha_entrega date NOT NULL,
    idempotencia_clave character varying(64) NOT NULL,
    fecha_creacion timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: procesos_donacion_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.procesos_donacion_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: procesos_donacion_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.procesos_donacion_id_seq OWNED BY public.procesos_donacion.id;


--
-- Name: proceso_donacion_reportes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proceso_donacion_reportes (
    id integer NOT NULL,
    proceso_id integer NOT NULL,
    reporte_id integer NOT NULL
);


--
-- Name: proceso_donacion_reportes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.proceso_donacion_reportes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: proceso_donacion_reportes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.proceso_donacion_reportes_id_seq OWNED BY public.proceso_donacion_reportes.id;


--
-- Name: reporte_embeddings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reporte_embeddings (
    id integer NOT NULL,
    reporte_id integer NOT NULL,
    incrustacion_texto public.vector(1536),
    incrustacion_imagen public.vector(512),
    modelo_utilizado character varying(100),
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: reporte_embeddings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reporte_embeddings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reporte_embeddings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reporte_embeddings_id_seq OWNED BY public.reporte_embeddings.id;


--
-- Name: reportes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reportes (
    id integer NOT NULL,
    usuario_id integer,
    administrador_id integer,
    categoria_id integer NOT NULL,
    ubicacion_id integer,
    campus character varying(50) NOT NULL,
    ubicacion_otro character varying(255),
    titulo character varying(255) NOT NULL,
    descripcion text NOT NULL,
    contacto character varying(255) NOT NULL,
    imagen character varying(255),
    fecha_incidente date NOT NULL,
    tipo_reporte character varying(20) NOT NULL,
    estado character varying(20) NOT NULL,
    activo boolean NOT NULL DEFAULT true,
    visibilidad character varying(20) NOT NULL DEFAULT 'activo'::character varying,
    visibilidad_previa_archivo character varying(20),
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_admin_solo_encontrado CHECK (((administrador_id IS NULL) OR ((tipo_reporte)::text = 'encontrado'::text))),
    CONSTRAINT chk_autor_reporte CHECK ((num_nonnulls(usuario_id, administrador_id) = 1)),
    CONSTRAINT chk_coherencia_tipo_estado CHECK (((((tipo_reporte)::text = 'perdido'::text) AND ((estado)::text = ANY ((ARRAY['perdido'::character varying, 'devuelto'::character varying])::text[]))) OR (((tipo_reporte)::text = 'encontrado'::text) AND ((estado)::text = ANY ((ARRAY['encontrado'::character varying, 'en_servicios'::character varying, 'devuelto'::character varying, 'donado'::character varying])::text[]))))),
    CONSTRAINT reportes_visibilidad_check CHECK (((visibilidad)::text = ANY ((ARRAY['activo'::character varying, 'archivado'::character varying, 'desactivado'::character varying])::text[]))),
    CONSTRAINT chk_coherencia_activo_visibilidad CHECK ((((activo = true) AND ((visibilidad)::text = 'activo'::text)) OR ((activo = false) AND ((visibilidad)::text = ANY ((ARRAY['archivado'::character varying, 'desactivado'::character varying])::text[]))))),
    CONSTRAINT reportes_visibilidad_previa_archivo_check CHECK (((visibilidad_previa_archivo IS NULL) OR (((visibilidad)::text = 'archivado'::text) AND ((visibilidad_previa_archivo)::text = ANY ((ARRAY['activo'::character varying, 'desactivado'::character varying])::text[]))))),
    CONSTRAINT chk_ubicacion_reporte CHECK ((((ubicacion_id IS NOT NULL) AND (ubicacion_otro IS NULL)) OR ((ubicacion_id IS NULL) AND (ubicacion_otro IS NOT NULL) AND (btrim((ubicacion_otro)::text) <> ''::text)))),
    CONSTRAINT reportes_estado_check CHECK (((estado)::text = ANY ((ARRAY['perdido'::character varying, 'encontrado'::character varying, 'en_servicios'::character varying, 'devuelto'::character varying, 'donado'::character varying])::text[]))),
    CONSTRAINT reportes_fecha_incidente_check CHECK ((fecha_incidente <= CURRENT_DATE)),
    CONSTRAINT reportes_tipo_reporte_check CHECK (((tipo_reporte)::text = ANY ((ARRAY['perdido'::character varying, 'encontrado'::character varying])::text[])))
);


--
-- Name: reportes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reportes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reportes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reportes_id_seq OWNED BY public.reportes.id;


--
-- Name: ubicaciones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ubicaciones (
    id integer NOT NULL,
    campus character varying(50) DEFAULT 'principal'::character varying NOT NULL,
    nombre character varying(100) NOT NULL,
    piso integer,
    descripcion text,
    activo boolean DEFAULT true
);


--
-- Name: ubicaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ubicaciones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ubicaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ubicaciones_id_seq OWNED BY public.ubicaciones.id;


--
-- Name: usuario_insignias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuario_insignias (
    id integer NOT NULL,
    usuario_id integer NOT NULL,
    insignia_id integer NOT NULL,
    fecha_obtenido timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: usuario_insignias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.usuario_insignias_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: usuario_insignias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.usuario_insignias_id_seq OWNED BY public.usuario_insignias.id;


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios (
    id integer NOT NULL,
    nombre character varying(255) NOT NULL,
    correo character varying(255) NOT NULL,
    foto character varying(255),
    activo boolean DEFAULT true,
    fecha_creacion timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: usuarios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.usuarios_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: usuarios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.usuarios_id_seq OWNED BY public.usuarios.id;


--
-- Name: v_coincidencias_pendientes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_coincidencias_pendientes AS
 SELECT c.id,
    c.puntuacion_similitud,
    c.tipo_similitud,
    c.fecha_creacion,
    rp.titulo AS reporte_perdido_titulo,
    rp.descripcion AS reporte_perdido_descripcion,
    rp.imagen AS reporte_perdido_imagen,
    up.nombre AS ubicacion_perdida,
    re.titulo AS reporte_encontrado_titulo,
    re.descripcion AS reporte_encontrado_descripcion,
    re.imagen AS reporte_encontrado_imagen,
    ue.nombre AS ubicacion_encontrada
   FROM ((((public.coincidencias c
     JOIN public.reportes rp ON ((c.reporte_perdido_id = rp.id)))
     JOIN public.reportes re ON ((c.reporte_encontrado_id = re.id)))
     LEFT JOIN public.ubicaciones up ON ((rp.ubicacion_id = up.id)))
     LEFT JOIN public.ubicaciones ue ON ((re.ubicacion_id = ue.id)))
  WHERE (((c.estado)::text = 'pendiente'::text) AND (rp.activo = true) AND (re.activo = true) AND ((rp.tipo_reporte)::text = 'perdido'::text) AND ((re.tipo_reporte)::text = 'encontrado'::text));


--
-- Name: v_estadisticas_usuario; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_estadisticas_usuario AS
 SELECT u.id,
    u.nombre,
    u.correo,
    count(r.id) AS total_reportes,
    count(
        CASE
            WHEN ((r.tipo_reporte)::text = 'perdido'::text) THEN 1
            ELSE NULL::integer
        END) AS perdidos,
    count(
        CASE
            WHEN ((r.tipo_reporte)::text = 'encontrado'::text) THEN 1
            ELSE NULL::integer
        END) AS encontrados,
    count(
        CASE
            WHEN ((r.estado)::text = 'en_servicios'::text) THEN 1
            ELSE NULL::integer
        END) AS en_servicios,
    count(
        CASE
            WHEN (((r.tipo_reporte)::text = 'encontrado'::text) AND ((r.estado)::text = 'devuelto'::text)) THEN 1
            ELSE NULL::integer
        END) AS devuelto_fuente,
    COALESCE(rec.puntos, 0) AS puntos,
    COALESCE(rec.nivel, 1) AS nivel
   FROM ((public.usuarios u
     LEFT JOIN public.reportes r ON (((u.id = r.usuario_id) AND (r.activo = true))))
     LEFT JOIN public.recompensas rec ON (((u.id = rec.usuario_id) AND (rec.activo = true))))
  GROUP BY u.id, u.nombre, u.correo, rec.puntos, rec.nivel;


--
-- Name: v_reportes_completos; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_reportes_completos AS
 SELECT r.id,
    r.titulo,
    r.descripcion,
    r.tipo_reporte,
    r.estado,
    r.contacto,
    r.imagen,
    r.fecha_incidente,
    r.activo,
    r.campus,
    r.ubicacion_otro,
    r.fecha_creacion,
    r.fecha_actualizacion,
    COALESCE(u.nombre, a.nombre) AS autor_nombre,
    COALESCE(u.correo, a.correo) AS autor_correo,
        CASE
            WHEN (r.usuario_id IS NOT NULL) THEN 'usuario'::text
            ELSE 'administrador'::text
        END AS tipo_autor,
    c.nombre AS categoria_nombre,
    COALESCE(b.nombre, r.ubicacion_otro) AS ubicacion_nombre,
    b.piso
   FROM ((((public.reportes r
     LEFT JOIN public.usuarios u ON ((r.usuario_id = u.id)))
     LEFT JOIN public.administradores a ON ((r.administrador_id = a.id)))
     LEFT JOIN public.categorias c ON ((r.categoria_id = c.id)))
     LEFT JOIN public.ubicaciones b ON ((r.ubicacion_id = b.id)));


--
-- Name: actividad_usuarios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_usuarios ALTER COLUMN id SET DEFAULT nextval('public.actividad_usuarios_id_seq'::regclass);


--
-- Name: administradores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.administradores ALTER COLUMN id SET DEFAULT nextval('public.administradores_id_seq'::regclass);


--
-- Name: categorias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias ALTER COLUMN id SET DEFAULT nextval('public.categorias_id_seq'::regclass);


--
-- Name: coincidencias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coincidencias ALTER COLUMN id SET DEFAULT nextval('public.coincidencias_id_seq'::regclass);


--
-- Name: configuracion_gamificacion id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_gamificacion ALTER COLUMN id SET DEFAULT nextval('public.configuracion_gamificacion_id_seq'::regclass);


--
-- Name: historial id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial ALTER COLUMN id SET DEFAULT nextval('public.historial_id_seq'::regclass);


--
-- Name: insignias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insignias ALTER COLUMN id SET DEFAULT nextval('public.insignias_id_seq'::regclass);


--
-- Name: notificaciones id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones ALTER COLUMN id SET DEFAULT nextval('public.notificaciones_id_seq'::regclass);


--
-- Name: puntos_otorgados id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados ALTER COLUMN id SET DEFAULT nextval('public.puntos_otorgados_id_seq'::regclass);


--
-- Name: procesos_donacion id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.procesos_donacion ALTER COLUMN id SET DEFAULT nextval('public.procesos_donacion_id_seq'::regclass);


--
-- Name: proceso_donacion_reportes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proceso_donacion_reportes ALTER COLUMN id SET DEFAULT nextval('public.proceso_donacion_reportes_id_seq'::regclass);


--
-- Name: reclamos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reclamos ALTER COLUMN id SET DEFAULT nextval('public.reclamos_id_seq'::regclass);


--
-- Name: recompensas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recompensas ALTER COLUMN id SET DEFAULT nextval('public.recompensas_id_seq'::regclass);


--
-- Name: registro_administradores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_administradores ALTER COLUMN id SET DEFAULT nextval('public.registro_administradores_id_seq'::regclass);


--
-- Name: reporte_embeddings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reporte_embeddings ALTER COLUMN id SET DEFAULT nextval('public.reporte_embeddings_id_seq'::regclass);


--
-- Name: reportes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes ALTER COLUMN id SET DEFAULT nextval('public.reportes_id_seq'::regclass);


--
-- Name: ubicaciones id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones ALTER COLUMN id SET DEFAULT nextval('public.ubicaciones_id_seq'::regclass);


--
-- Name: usuario_insignias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_insignias ALTER COLUMN id SET DEFAULT nextval('public.usuario_insignias_id_seq'::regclass);


--
-- Name: usuarios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios ALTER COLUMN id SET DEFAULT nextval('public.usuarios_id_seq'::regclass);


--
-- Name: actividad_usuarios actividad_usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_usuarios
    ADD CONSTRAINT actividad_usuarios_pkey PRIMARY KEY (id);


--
-- Name: administradores administradores_correo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.administradores
    ADD CONSTRAINT administradores_correo_key UNIQUE (correo);


--
-- Name: administradores administradores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.administradores
    ADD CONSTRAINT administradores_pkey PRIMARY KEY (id);


--
-- Name: categorias categorias_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_nombre_key UNIQUE (nombre);


--
-- Name: categorias categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_pkey PRIMARY KEY (id);


--
-- Name: coincidencias coincidencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coincidencias
    ADD CONSTRAINT coincidencias_pkey PRIMARY KEY (id);


--
-- Name: coincidencias coincidencias_reporte_perdido_id_reporte_encontrado_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coincidencias
    ADD CONSTRAINT coincidencias_reporte_perdido_id_reporte_encontrado_id_key UNIQUE (reporte_perdido_id, reporte_encontrado_id);


--
-- Name: configuracion_gamificacion configuracion_gamificacion_nombre_accion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_gamificacion
    ADD CONSTRAINT configuracion_gamificacion_nombre_accion_key UNIQUE (nombre_accion);


--
-- Name: configuracion_gamificacion configuracion_gamificacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_gamificacion
    ADD CONSTRAINT configuracion_gamificacion_pkey PRIMARY KEY (id);


--
-- Name: historial historial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial
    ADD CONSTRAINT historial_pkey PRIMARY KEY (id);


--
-- Name: insignias insignias_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insignias
    ADD CONSTRAINT insignias_nombre_key UNIQUE (nombre);


--
-- Name: insignias insignias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insignias
    ADD CONSTRAINT insignias_pkey PRIMARY KEY (id);


--
-- Name: notificaciones notificaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_pkey PRIMARY KEY (id);


--
-- Name: puntos_otorgados puntos_otorgados_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados
    ADD CONSTRAINT puntos_otorgados_pkey PRIMARY KEY (id);


--
-- Name: puntos_otorgados puntos_otorgados_reporte_id_accion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados
    ADD CONSTRAINT puntos_otorgados_reporte_id_accion_key UNIQUE (reporte_id, accion);


--
-- Name: procesos_donacion procesos_donacion_idempotencia_clave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.procesos_donacion
    ADD CONSTRAINT procesos_donacion_idempotencia_clave_key UNIQUE (idempotencia_clave);


--
-- Name: procesos_donacion procesos_donacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.procesos_donacion
    ADD CONSTRAINT procesos_donacion_pkey PRIMARY KEY (id);


--
-- Name: proceso_donacion_reportes proceso_donacion_reportes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proceso_donacion_reportes
    ADD CONSTRAINT proceso_donacion_reportes_pkey PRIMARY KEY (id);


--
-- Name: proceso_donacion_reportes proceso_donacion_reportes_reporte_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proceso_donacion_reportes
    ADD CONSTRAINT proceso_donacion_reportes_reporte_id_key UNIQUE (reporte_id);


--
-- Name: reclamos reclamos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reclamos
    ADD CONSTRAINT reclamos_pkey PRIMARY KEY (id);


--
-- Name: reclamos reclamos_reporte_id_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reclamos
    ADD CONSTRAINT reclamos_reporte_id_usuario_id_key UNIQUE (reporte_id, usuario_id);


--
-- Name: recompensas recompensas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recompensas
    ADD CONSTRAINT recompensas_pkey PRIMARY KEY (id);


--
-- Name: recompensas recompensas_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recompensas
    ADD CONSTRAINT recompensas_usuario_id_key UNIQUE (usuario_id);


--
-- Name: registro_administradores registro_administradores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_administradores
    ADD CONSTRAINT registro_administradores_pkey PRIMARY KEY (id);


--
-- Name: reporte_embeddings reporte_embeddings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reporte_embeddings
    ADD CONSTRAINT reporte_embeddings_pkey PRIMARY KEY (id);


--
-- Name: reporte_embeddings reporte_embeddings_reporte_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reporte_embeddings
    ADD CONSTRAINT reporte_embeddings_reporte_id_key UNIQUE (reporte_id);


--
-- Name: reportes reportes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes
    ADD CONSTRAINT reportes_pkey PRIMARY KEY (id);


--
-- Name: ubicaciones ubicaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones
    ADD CONSTRAINT ubicaciones_pkey PRIMARY KEY (id);


--
-- Name: ubicaciones uq_ubicaciones_id_campus; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ubicaciones
    ADD CONSTRAINT uq_ubicaciones_id_campus UNIQUE (id, campus);


--
-- Name: usuario_insignias usuario_insignias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_insignias
    ADD CONSTRAINT usuario_insignias_pkey PRIMARY KEY (id);


--
-- Name: usuario_insignias usuario_insignias_usuario_id_insignia_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_insignias
    ADD CONSTRAINT usuario_insignias_usuario_id_insignia_id_key UNIQUE (usuario_id, insignia_id);


--
-- Name: usuarios usuarios_correo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_correo_key UNIQUE (correo);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: idx_actividad_tipo_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_actividad_tipo_fecha ON public.actividad_usuarios USING btree (tipo_accion, fecha_creacion DESC);


--
-- Name: idx_actividad_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_actividad_usuario ON public.actividad_usuarios USING btree (usuario_id);


--
-- Name: idx_coincidencias_encontrado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coincidencias_encontrado ON public.coincidencias USING btree (reporte_encontrado_id);


--
-- Name: idx_coincidencias_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coincidencias_estado ON public.coincidencias USING btree (estado);


--
-- Name: idx_coincidencias_perdido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coincidencias_perdido ON public.coincidencias USING btree (reporte_perdido_id);


--
-- Name: idx_embeddings_imagen; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_embeddings_imagen ON public.reporte_embeddings USING hnsw (incrustacion_imagen public.vector_cosine_ops);


--
-- Name: idx_embeddings_texto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_embeddings_texto ON public.reporte_embeddings USING hnsw (incrustacion_texto public.vector_cosine_ops);


--
-- Name: idx_historial_reporte; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_historial_reporte ON public.historial USING btree (reporte_id);


--
-- Name: idx_notificaciones_no_leidas; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notificaciones_no_leidas ON public.notificaciones USING btree (usuario_id, leido) WHERE (leido = false);


--
-- Name: idx_notificaciones_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notificaciones_usuario ON public.notificaciones USING btree (usuario_id);


--
-- Name: ux_notificaciones_usuario_coincidencia_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_notificaciones_usuario_coincidencia_tipo ON public.notificaciones USING btree (usuario_id, coincidencia_id, tipo) WHERE (((tipo)::text = 'coincidencia'::text) AND (coincidencia_id IS NOT NULL));


--
-- Name: idx_puntos_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_puntos_fecha ON public.puntos_otorgados USING btree (fecha_creacion DESC);


--
-- Name: idx_puntos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_puntos_usuario ON public.puntos_otorgados USING btree (usuario_id);


--
-- Name: idx_reclamos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reclamos_estado ON public.reclamos USING btree (estado);


--
-- Name: idx_reclamos_reporte; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reclamos_reporte ON public.reclamos USING btree (reporte_id);


--
-- Name: idx_reclamos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reclamos_usuario ON public.reclamos USING btree (usuario_id);


--
-- Name: idx_registro_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_registro_admin ON public.registro_administradores USING btree (administrador_id);


--
-- Name: idx_registro_admin_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_registro_admin_fecha ON public.registro_administradores USING btree (fecha_creacion DESC);


--
-- Name: idx_reportes_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_admin ON public.reportes USING btree (administrador_id);


--
-- Name: idx_reportes_campus; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_campus ON public.reportes USING btree (campus);


--
-- Name: idx_reportes_categoria; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_categoria ON public.reportes USING btree (categoria_id);


--
-- Name: idx_reportes_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_estado ON public.reportes USING btree (estado);


--
-- Name: idx_reportes_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_fecha ON public.reportes USING btree (fecha_creacion DESC);


--
-- Name: idx_reportes_tipo_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_tipo_estado ON public.reportes USING btree (tipo_reporte, estado) WHERE (activo = true);


--
-- Name: idx_reportes_ubicacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_ubicacion ON public.reportes USING btree (ubicacion_id);


--
-- Name: idx_reportes_ubicacion_campus; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_ubicacion_campus ON public.reportes USING btree (ubicacion_id, campus);


--
-- Name: idx_reportes_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reportes_usuario ON public.reportes USING btree (usuario_id);


--
-- Name: idx_unico_ubicacion; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_unico_ubicacion ON public.ubicaciones USING btree (lower((nombre)::text), campus);


--
-- Name: ux_reclamo_aprobado_por_reporte; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_reclamo_aprobado_por_reporte ON public.reclamos USING btree (reporte_id) WHERE ((estado)::text = 'aprobado'::text);


--
-- Name: coincidencias actualizar_coincidencias_fecha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER actualizar_coincidencias_fecha BEFORE UPDATE ON public.coincidencias FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_actualizacion();


--
-- Name: reporte_embeddings actualizar_embeddings_fecha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER actualizar_embeddings_fecha BEFORE UPDATE ON public.reporte_embeddings FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_actualizacion();


--
-- Name: reclamos actualizar_reclamos_fecha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER actualizar_reclamos_fecha BEFORE UPDATE ON public.reclamos FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_actualizacion();


--
-- Name: recompensas actualizar_recompensas_fecha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER actualizar_recompensas_fecha BEFORE UPDATE ON public.recompensas FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_actualizacion();


--
-- Name: reportes actualizar_reportes_fecha; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER actualizar_reportes_fecha BEFORE UPDATE ON public.reportes FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_actualizacion();


--
-- Name: actividad_usuarios trg_actividad_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_actividad_no_truncate BEFORE TRUNCATE ON public.actividad_usuarios FOR EACH STATEMENT EXECUTE FUNCTION public.solo_insercion();


--
-- Name: actividad_usuarios trg_actividad_solo_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_actividad_solo_insert BEFORE DELETE OR UPDATE ON public.actividad_usuarios FOR EACH ROW EXECUTE FUNCTION public.solo_insercion();


--
-- Name: reportes trg_estado_inicial_reporte; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_estado_inicial_reporte BEFORE INSERT ON public.reportes FOR EACH ROW EXECUTE FUNCTION public.asignar_estado_inicial_reporte();


--
-- Name: historial trg_historial_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_historial_no_truncate BEFORE TRUNCATE ON public.historial FOR EACH STATEMENT EXECUTE FUNCTION public.solo_insercion();


--
-- Name: historial trg_historial_solo_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_historial_solo_insert BEFORE DELETE OR UPDATE ON public.historial FOR EACH ROW EXECUTE FUNCTION public.solo_insercion();


--
-- Name: administradores trg_no_borrar_administradores; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_no_borrar_administradores BEFORE DELETE ON public.administradores FOR EACH ROW EXECUTE FUNCTION public.impedir_borrado_personas();


--
-- Name: usuarios trg_no_borrar_usuarios; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_no_borrar_usuarios BEFORE DELETE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.impedir_borrado_personas();


--
-- Name: administradores trg_no_truncate_administradores; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_no_truncate_administradores BEFORE TRUNCATE ON public.administradores FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_borrado_personas();


--
-- Name: usuarios trg_no_truncate_usuarios; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_no_truncate_usuarios BEFORE TRUNCATE ON public.usuarios FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_borrado_personas();


--
-- Name: puntos_otorgados trg_puntos_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_puntos_no_truncate BEFORE TRUNCATE ON public.puntos_otorgados FOR EACH STATEMENT EXECUTE FUNCTION public.solo_insercion();


--
-- Name: puntos_otorgados trg_puntos_solo_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_puntos_solo_insert BEFORE DELETE OR UPDATE ON public.puntos_otorgados FOR EACH ROW EXECUTE FUNCTION public.solo_insercion();


--
-- Name: registro_administradores trg_registro_admin_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_registro_admin_no_truncate BEFORE TRUNCATE ON public.registro_administradores FOR EACH STATEMENT EXECUTE FUNCTION public.solo_insercion();


--
-- Name: registro_administradores trg_registro_admin_solo_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_registro_admin_solo_insert BEFORE DELETE OR UPDATE ON public.registro_administradores FOR EACH ROW EXECUTE FUNCTION public.solo_insercion();


--
-- Name: reportes trg_tipo_reporte_inmutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tipo_reporte_inmutable BEFORE UPDATE ON public.reportes FOR EACH ROW EXECUTE FUNCTION public.prohibir_cambio_tipo_reporte();


--
-- Name: reportes trg_transicion_estado; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_transicion_estado BEFORE UPDATE OF estado ON public.reportes FOR EACH ROW EXECUTE FUNCTION public.validar_transicion_estado();


--
-- Name: coincidencias trg_validar_coincidencia; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_coincidencia BEFORE INSERT OR UPDATE OF reporte_perdido_id, reporte_encontrado_id ON public.coincidencias FOR EACH ROW EXECUTE FUNCTION public.validar_coincidencia();


--
-- Name: reclamos trg_validar_reclamo_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_reclamo_insert BEFORE INSERT ON public.reclamos FOR EACH ROW EXECUTE FUNCTION public.validar_reclamo();


--
-- Name: reclamos trg_validar_reclamo_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_reclamo_update BEFORE UPDATE OF reporte_id, estado ON public.reclamos FOR EACH ROW EXECUTE FUNCTION public.validar_reclamo();


--
-- Name: actividad_usuarios actividad_usuarios_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_usuarios
    ADD CONSTRAINT actividad_usuarios_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: coincidencias coincidencias_reporte_encontrado_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coincidencias
    ADD CONSTRAINT coincidencias_reporte_encontrado_id_fkey FOREIGN KEY (reporte_encontrado_id) REFERENCES public.reportes(id) ON DELETE CASCADE;


--
-- Name: coincidencias coincidencias_reporte_perdido_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coincidencias
    ADD CONSTRAINT coincidencias_reporte_perdido_id_fkey FOREIGN KEY (reporte_perdido_id) REFERENCES public.reportes(id) ON DELETE CASCADE;


--
-- Name: reportes fk_reporte_admin; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes
    ADD CONSTRAINT fk_reporte_admin FOREIGN KEY (administrador_id) REFERENCES public.administradores(id) ON DELETE RESTRICT;


--
-- Name: reportes fk_reporte_categoria; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes
    ADD CONSTRAINT fk_reporte_categoria FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE RESTRICT;


--
-- Name: reportes fk_reporte_ubicacion_campus; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes
    ADD CONSTRAINT fk_reporte_ubicacion_campus FOREIGN KEY (ubicacion_id, campus) REFERENCES public.ubicaciones(id, campus) ON DELETE RESTRICT;


--
-- Name: reportes fk_reporte_usuario; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reportes
    ADD CONSTRAINT fk_reporte_usuario FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: historial historial_reporte_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historial
    ADD CONSTRAINT historial_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES public.reportes(id) ON DELETE RESTRICT;


--
-- Name: notificaciones notificaciones_reporte_relacionado_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_reporte_relacionado_id_fkey FOREIGN KEY (reporte_relacionado_id) REFERENCES public.reportes(id) ON DELETE SET NULL;


--
-- Name: notificaciones notificaciones_coincidencia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_coincidencia_id_fkey FOREIGN KEY (coincidencia_id) REFERENCES public.coincidencias(id) ON DELETE SET NULL;


--
-- Name: notificaciones notificaciones_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificaciones
    ADD CONSTRAINT notificaciones_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: puntos_otorgados puntos_otorgados_otorgado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados
    ADD CONSTRAINT puntos_otorgados_otorgado_por_fkey FOREIGN KEY (otorgado_por) REFERENCES public.administradores(id) ON DELETE RESTRICT;


--
-- Name: puntos_otorgados puntos_otorgados_reporte_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados
    ADD CONSTRAINT puntos_otorgados_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES public.reportes(id) ON DELETE RESTRICT;


--
-- Name: puntos_otorgados puntos_otorgados_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.puntos_otorgados
    ADD CONSTRAINT puntos_otorgados_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: procesos_donacion procesos_donacion_administrador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.procesos_donacion
    ADD CONSTRAINT procesos_donacion_administrador_id_fkey FOREIGN KEY (administrador_id) REFERENCES public.administradores(id) ON DELETE RESTRICT;


--
-- Name: proceso_donacion_reportes proceso_donacion_reportes_proceso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proceso_donacion_reportes
    ADD CONSTRAINT proceso_donacion_reportes_proceso_id_fkey FOREIGN KEY (proceso_id) REFERENCES public.procesos_donacion(id) ON DELETE RESTRICT;


--
-- Name: proceso_donacion_reportes proceso_donacion_reportes_reporte_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proceso_donacion_reportes
    ADD CONSTRAINT proceso_donacion_reportes_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES public.reportes(id) ON DELETE RESTRICT;


--
-- Name: reclamos reclamos_reporte_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reclamos
    ADD CONSTRAINT reclamos_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES public.reportes(id) ON DELETE CASCADE;


--
-- Name: reclamos reclamos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reclamos
    ADD CONSTRAINT reclamos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: recompensas recompensas_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recompensas
    ADD CONSTRAINT recompensas_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Name: registro_administradores registro_administradores_administrador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_administradores
    ADD CONSTRAINT registro_administradores_administrador_id_fkey FOREIGN KEY (administrador_id) REFERENCES public.administradores(id) ON DELETE RESTRICT;


--
-- Name: reporte_embeddings reporte_embeddings_reporte_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reporte_embeddings
    ADD CONSTRAINT reporte_embeddings_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES public.reportes(id) ON DELETE CASCADE;


--
-- Name: usuario_insignias usuario_insignias_insignia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_insignias
    ADD CONSTRAINT usuario_insignias_insignia_id_fkey FOREIGN KEY (insignia_id) REFERENCES public.insignias(id) ON DELETE RESTRICT;


--
-- Name: usuario_insignias usuario_insignias_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_insignias
    ADD CONSTRAINT usuario_insignias_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE RESTRICT;


--
-- Datos de catálogo: categorias
--

INSERT INTO public.categorias (id, nombre, descripcion, icono, activo) VALUES
    (1, 'Mochila', 'Mochilas, morrales, bolsos', 'backpack', TRUE),
    (2, 'Electrónica', 'Laptops, celulares, audífonos, cargadores', 'laptop', TRUE),
    (3, 'Documentos', 'Cédulas, carnets, títulos, papeles', 'document', TRUE),
    (4, 'Llaves', 'Llaves de casas, armarios, vehículos', 'key', TRUE),
    (5, 'Ropa', 'Chaquetas, gorras, uniformes', 'shirt', TRUE),
    (6, 'Útiles', 'Cuadernos, lápices, calculadoras', 'pencil', TRUE),
    (7, 'Otros', 'Objetos que no encajan en otras categorías', 'box', TRUE);


--
-- Datos de catálogo: ubicaciones
--

INSERT INTO public.ubicaciones (id, campus, nombre, piso, descripcion, activo) VALUES
    (1, 'principal', 'Biblioteca', 1, 'Zona de estudio y préstamo de libros', TRUE),
    (2, 'principal', 'Cafetería', 0, 'Área de alimentación', TRUE),
    (3, 'principal', 'Laboratorio', 2, 'Laboratorio de computación', TRUE),
    (4, 'principal', 'Anfiteatro', 0, 'Salón de eventos y conferencias', TRUE),
    (5, 'principal', 'Aula 101', 1, 'Aula de clases', TRUE),
    (6, 'principal', 'Aula 102', 1, 'Aula de clases', TRUE),
    (7, 'principal', 'Aula 103', 1, 'Aula de clases', TRUE),
    (8, 'principal', 'Aula 104', 1, 'Aula de clases', TRUE),
    (9, 'principal', 'Aula 105', 1, 'Aula de clases', TRUE),
    (10, 'principal', 'Aula 106', 1, 'Aula de clases', TRUE),
    (11, 'principal', 'Aula 107', 1, 'Aula de clases', TRUE),
    (12, 'principal', 'Aula 108', 1, 'Aula de clases', TRUE),
    (13, 'principal', 'Aula 109', 1, 'Aula de clases', TRUE),
    (14, 'principal', 'Aula 110', 1, 'Aula de clases', TRUE),
    (15, 'principal', 'Aula 111', 1, 'Aula de clases', TRUE),
    (16, 'principal', 'Aula 112', 1, 'Aula de clases', TRUE),
    (17, 'principal', 'Aula 201', 2, 'Aula de clases', TRUE),
    (18, 'principal', 'Aula 202', 2, 'Aula de clases', TRUE),
    (19, 'principal', 'Aula 203', 2, 'Aula de clases', TRUE),
    (20, 'principal', 'Aula 204', 2, 'Aula de clases', TRUE),
    (21, 'principal', 'Aula 205', 2, 'Aula de clases', TRUE),
    (22, 'principal', 'Aula 206', 2, 'Aula de clases', TRUE),
    (23, 'principal', 'Aula 207', 2, 'Aula de clases', TRUE),
    (24, 'principal', 'Aula 208', 2, 'Aula de clases', TRUE),
    (25, 'principal', 'Aula 209', 2, 'Aula de clases', TRUE),
    (26, 'principal', 'Aula 210', 2, 'Aula de clases', TRUE),
    (27, 'principal', 'Aula 211', 2, 'Aula de clases', TRUE),
    (28, 'principal', 'Aula 301', 3, 'Aula de clases', TRUE),
    (29, 'principal', 'Aula 302', 3, 'Aula de clases', TRUE),
    (30, 'principal', 'Aula 303', 3, 'Aula de clases', TRUE),
    (31, 'principal', 'Aula 304', 3, 'Aula de clases', TRUE),
    (32, 'principal', 'Aula 305', 3, 'Aula de clases', TRUE),
    (33, 'principal', 'Aula 306', 3, 'Aula de clases', TRUE),
    (34, 'principal', 'Aula 307', 3, 'Aula de clases', TRUE),
    (35, 'principal', 'Aula 308', 3, 'Aula de clases', TRUE),
    (36, 'principal', 'Aula 309', 3, 'Aula de clases', TRUE),
    (37, 'principal', 'Aula 310', 3, 'Aula de clases', TRUE),
    (38, 'principal', 'Aula 401', 4, 'Aula de clases', TRUE),
    (39, 'principal', 'Aula 403', 4, 'Aula de clases', TRUE),
    (40, 'principal', 'Aula 404', 4, 'Aula de clases', TRUE),
    (41, 'principal', 'Aula 406', 4, 'Aula de clases', TRUE),
    (42, 'principal', 'Aula 407', 4, 'Aula de clases', TRUE),
    (43, 'principal', 'Aula 411', 4, 'Aula de clases', TRUE);


SELECT pg_catalog.setval('public.categorias_id_seq', 7, TRUE);
SELECT pg_catalog.setval('public.ubicaciones_id_seq', 43, TRUE);


--
-- PostgreSQL database dump complete
--

\unrestrict 0CAkEbBwrAV3twlccOVY6Qzc64tPVP52BLmog6jIm98VzVEEGbXvmgQeDG6VlH4
