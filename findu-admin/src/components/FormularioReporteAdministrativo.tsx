import React, { useState, useEffect, useMemo } from 'react';
import { AlertCircle, CheckCircle, Image as ImageIcon, Loader2 } from 'lucide-react';
import type {
  CategoriaCatalogo,
  UbicacionCatalogo,
  RespuestaCrearReporte,
  RespuestaEdicionReporte,
  Reporte,
} from '../types/api';
import { servicioCatalogos } from '../services/servicioCatalogos';
import { crearReporteAdministrativo, editarReporte } from '../services/reportService';
import { ErrorApi } from '../services/api';

interface FormularioReporteAdministrativoProps {
  readonly reporteParaEditar?: Reporte | null;
  readonly onExito: (respuesta: RespuestaCrearReporte | RespuestaEdicionReporte) => void;
  readonly onCancelar: () => void;
  readonly onEstadoEnvioChange?: (enviando: boolean) => void;
}

function obtenerFechaHoy(): string {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, '0');
  const dia = String(hoy.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function excedePuntosDeCodigo(texto: string, maximo: number): boolean {
  return [...texto].length > maximo;
}

const CAMPUS_OPCIONES = [
  { valor: 'principal', etiqueta: 'Campus Principal' },
];

interface ClasificacionUbicaciones {
  readonly valida: boolean;
  readonly aulasPorPiso: ReadonlyMap<number, readonly UbicacionCatalogo[]>;
  readonly directas: readonly UbicacionCatalogo[];
}

function obtenerNumeroDeAula(nombre: string): number | null {
  if (!nombre.startsWith('Aula ')) return null;

  const sufijo = nombre.slice(5);
  if (sufijo.length !== 3) return null;

  for (const caracter of sufijo) {
    if (caracter < '0' || caracter > '9') return null;
  }

  return Number(sufijo);
}

function obtenerPisoDeAula(nombre: string): number | null {
  const numero = obtenerNumeroDeAula(nombre);
  if (numero === null) return null;

  if (numero >= 100 && numero <= 199) return 1;
  if (numero >= 200 && numero <= 299) return 2;
  if (numero >= 300 && numero <= 399) return 3;
  if (numero >= 400 && numero <= 499) return 4;
  return null;
}

function clasificarUbicaciones(
  ubicaciones: readonly UbicacionCatalogo[],
): ClasificacionUbicaciones {
  const aulasPorPiso = new Map<number, UbicacionCatalogo[]>();
  const directas: UbicacionCatalogo[] = [];
  const numerosDeAula = new Set<number>();
  let valida = true;

  for (const ubicacion of ubicaciones) {
    const piso = obtenerPisoDeAula(ubicacion.nombre);
    if (piso !== null) {
      const numero = obtenerNumeroDeAula(ubicacion.nombre);
      if (numero === null || numerosDeAula.has(numero)) {
        valida = false;
        continue;
      }
      numerosDeAula.add(numero);
      const aulas = aulasPorPiso.get(piso) || [];
      aulas.push(ubicacion);
      aulasPorPiso.set(piso, aulas);
      continue;
    }

    if (ubicacion.nombre.startsWith('Aula')) {
      valida = false;
      continue;
    }

    directas.push(ubicacion);
  }

  return { valida, aulasPorPiso, directas };
}

const FormularioReporteAdministrativo: React.FC<FormularioReporteAdministrativoProps> = ({
  reporteParaEditar,
  onExito,
  onCancelar,
  onEstadoEnvioChange,
}) => {
  const esModoEdicion = Boolean(reporteParaEditar);

  const [titulo, setTitulo] = useState(() => reporteParaEditar?.titulo || '');
  const [descripcion, setDescripcion] = useState(
    () => reporteParaEditar?.descripcion || '',
  );
  const [contacto, setContacto] = useState(() => reporteParaEditar?.contacto || '');
  const [categoriaId, setCategoriaId] = useState<number | ''>(
    () => reporteParaEditar?.categoria_id ?? '',
  );
  const [fechaIncidente, setFechaIncidente] = useState(() => {
    if (reporteParaEditar?.fecha_incidente) {
      const corte = reporteParaEditar.fecha_incidente.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) return corte;
    }
    return obtenerFechaHoy();
  });
  const [campus, setCampus] = useState(
    () => reporteParaEditar?.campus || 'principal',
  );
  const [ubicacionSeleccionada, setUbicacionSeleccionada] = useState<string>(() => {
    if (reporteParaEditar?.ubicacion_id) {
      return String(reporteParaEditar.ubicacion_id);
    }
    if (reporteParaEditar?.ubicacion_otro) {
      return 'otro';
    }
    return '';
  });
  const [ubicacionOtro, setUbicacionOtro] = useState(
    () => reporteParaEditar?.ubicacion_otro || '',
  );
  const [pisoSeleccionado, setPisoSeleccionado] = useState<number | null>(null);
  const [archivoImagen, setArchivoImagen] = useState<File | null>(null);
  const [previewImagen, setPreviewImagen] = useState<string | null>(null);

  const [categorias, setCategorias] = useState<CategoriaCatalogo[]>([]);
  const [ubicaciones, setUbicaciones] = useState<UbicacionCatalogo[]>([]);
  const [cargandoCatalogos, setCargandoCatalogos] = useState(true);

  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [erroresLocales, setErroresLocales] = useState<Record<string, string>>({});
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const esFallbackLegado = Boolean(
    esModoEdicion
    && reporteParaEditar?.campus === 'principals'
    && !reporteParaEditar.ubicacion_id
    && reporteParaEditar.ubicacion_otro?.trim(),
  );
  const usaFlujoNormal = campus === 'principal';
  const clasificacionUbicaciones = useMemo(
    () => clasificarUbicaciones(ubicaciones),
    [ubicaciones],
  );
  const pisosDisponibles = useMemo(
    () => [...clasificacionUbicaciones.aulasPorPiso.keys()].sort((a, b) => a - b),
    [clasificacionUbicaciones],
  );

  const actualizarEstadoEnvio = (nuevoEstado: boolean) => {
    setEnviando(nuevoEstado);
    onEstadoEnvioChange?.(nuevoEstado);
  };

  useEffect(() => {
    let montado = true;
    async function cargarCategoriasIniciales() {
      try {
        const cats = await servicioCatalogos.obtenerCategorias();
        if (montado) {
          setCategorias(cats);
          if (!esModoEdicion && cats.length > 0) {
            setCategoriaId(cats[0].id);
          }
        }
      } catch (err) {
        if (montado) {
          setErrorGeneral(
            err instanceof Error ? err.message : 'No fue posible cargar las categorías',
          );
        }
      } finally {
        if (montado) {
          setCargandoCatalogos(false);
        }
      }
    }
    void cargarCategoriasIniciales();
    return () => {
      montado = false;
    };
  }, [esModoEdicion]);

  useEffect(() => {
    let montado = true;
    async function cargarUbicacionesPorCampus() {
      try {
        const ubis = await servicioCatalogos.obtenerUbicaciones(campus);
        if (montado) {
          setUbicaciones(ubis);
        }
      } catch {
        // Conservar las existentes si hay fallo transitorio
      }
    }
    void cargarUbicacionesPorCampus();
    return () => {
      montado = false;
    };
  }, [campus]);

  useEffect(() => {
    if (!usaFlujoNormal || !ubicacionSeleccionada || ubicacionSeleccionada === 'otro') {
      return;
    }

    const ubicacionActual = ubicaciones.find(
      (ubicacion) => String(ubicacion.id) === ubicacionSeleccionada,
    );
    if (!ubicacionActual) return;

    const piso = obtenerPisoDeAula(ubicacionActual.nombre);
    if (piso !== null) setPisoSeleccionado(piso);
  }, [ubicacionSeleccionada, ubicaciones, usaFlujoNormal]);

  const handleCambioCampus = (nuevoCampus: string) => {
    setCampus(nuevoCampus);
    setPisoSeleccionado(null);

    if (
      campus === 'principals'
      && nuevoCampus === 'principal'
      && ubicacionSeleccionada === 'otro'
      && ubicacionOtro.trim()
    ) {
      return;
    }

    if (ubicacionSeleccionada !== 'otro') {
      setUbicacionSeleccionada('');
    }
  };

  const handleSeleccionarUbicacion = (valor: string) => {
    setUbicacionSeleccionada(valor);
    if (valor !== 'otro') setUbicacionOtro('');
    if (erroresLocales.ubicacionSeleccionada || erroresLocales.ubicacionOtro) {
      setErroresLocales((prev) => ({
        ...prev,
        ubicacionSeleccionada: '',
        ubicacionOtro: '',
      }));
    }
  };

  const handleSeleccionarPiso = (piso: number) => {
    if (ubicacionSeleccionada !== 'otro') {
      const ubicacionActual = ubicaciones.find(
        (ubicacion) => String(ubicacion.id) === ubicacionSeleccionada,
      );
      const pisoActual = ubicacionActual
        ? obtenerPisoDeAula(ubicacionActual.nombre)
        : null;
      if (pisoActual !== null && pisoActual !== piso) {
        setUbicacionSeleccionada('');
      }
    }
    setPisoSeleccionado(piso);
  };

  const handleSeleccionarArchivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setArchivoImagen(null);
      setPreviewImagen(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorGeneral('La imagen no puede exceder 5 MB.');
      e.target.value = '';
      return;
    }

    const tiposPermitidos = ['image/jpeg', 'image/png'];
    if (!tiposPermitidos.includes(file.type)) {
      setErrorGeneral('Solo se admiten imágenes JPG o PNG.');
      e.target.value = '';
      return;
    }

    setErrorGeneral(null);
    setArchivoImagen(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewImagen(objectUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;

    setErrorGeneral(null);
    setErroresLocales({});
    setMensajeExito(null);

    const errores: Record<string, string> = {};
    const tit = titulo.trim();
    const desc = descripcion.trim();
    const cont = contacto.trim();

    if (!tit) {
      errores.titulo = 'El título es requerido.';
    } else if (excedePuntosDeCodigo(tit, 255)) {
      errores.titulo = 'El título admite como máximo 255 caracteres.';
    }

    if (!desc) {
      errores.descripcion = 'La descripción es requerida.';
    }

    if (!cont) {
      errores.contacto = 'El contacto es requerido.';
    } else if (excedePuntosDeCodigo(cont, 255)) {
      errores.contacto = 'El contacto admite como máximo 255 caracteres.';
    }

    if (!categoriaId) {
      errores.categoriaId = 'Debes seleccionar una categoría.';
    }

    if (!fechaIncidente) {
      errores.fechaIncidente = 'La fecha del hallazgo es requerida.';
    } else {
      const hoyStr = obtenerFechaHoy();
      if (fechaIncidente > hoyStr) {
        errores.fechaIncidente = 'La fecha del incidente no puede ser futura.';
      }
    }

    if (!ubicacionSeleccionada) {
      errores.ubicacionSeleccionada = 'Debes seleccionar una ubicación en el campus o elegir "Otra ubicación no listada".';
    } else if (ubicacionSeleccionada === 'otro') {
      const ubicacionLibre = ubicacionOtro.trim();
      if (!ubicacionLibre) {
        errores.ubicacionOtro = 'Debes especificar el detalle de la otra ubicación.';
      } else if (excedePuntosDeCodigo(ubicacionLibre, 255)) {
        errores.ubicacionOtro = 'La otra ubicación admite como máximo 255 caracteres.';
      }
    }

    if (!esModoEdicion && !archivoImagen) {
      errores.archivoImagen = 'La fotografía del objeto encontrado es requerida.';
    }

    if (Object.keys(errores).length > 0) {
      setErroresLocales(errores);
      return;
    }

    const ubicacionIdNum =
      ubicacionSeleccionada !== 'otro'
        ? Number(ubicacionSeleccionada)
        : undefined;
    const ubicacionOtroStr =
      ubicacionSeleccionada === 'otro'
        ? ubicacionOtro.trim()
        : undefined;

    if (esModoEdicion && reporteParaEditar) {
      actualizarEstadoEnvio(true);
      try {
        const res = await editarReporte(reporteParaEditar.id, {
          titulo: tit,
          descripcion: desc,
          contacto: cont,
          categoria_id: Number(categoriaId),
          fecha_incidente: fechaIncidente,
          campus,
          ubicacion_id: ubicacionIdNum,
          ubicacion_otro: ubicacionOtroStr,
        });

        const texto = res.actualizado
          ? `Reporte #${res.id} actualizado exitosamente.`
          : `Reporte #${res.id} sin cambios detectados en los metadatos.`;

        setMensajeExito(texto);
        onExito(res);
      } catch (err) {
        if (err instanceof ErrorApi) {
          if (err.esConflicto) {
            setErrorGeneral(
              'No es posible editar: el reporte está archivado o en un estado terminal (Devuelto/Donado).',
            );
          } else if (err.status === 404) {
            setErrorGeneral('No fue posible completar la edición solicitada (404). Inténtalo nuevamente.');
          } else if (err.esNoAutorizado) {
            setErrorGeneral('No tienes autorización para editar reportes.');
          } else if (err.esNoAutenticado) {
            setErrorGeneral('Tu sesión ha expirado.');
          } else {
            setErrorGeneral(err.message || 'Error al editar el reporte.');
          }
        } else if (err instanceof Error) {
          setErrorGeneral(err.message);
        } else {
          setErrorGeneral('Ocurrió un error inesperado al editar el reporte.');
        }
      } finally {
        actualizarEstadoEnvio(false);
      }
      return;
    }

    if (!archivoImagen) {
      setErroresLocales({ archivoImagen: 'La fotografía del objeto encontrado es requerida.' });
      return;
    }

    actualizarEstadoEnvio(true);
    try {
      const res = await crearReporteAdministrativo({
        titulo: tit,
        descripcion: desc,
        contacto: cont,
        categoria_id: Number(categoriaId),
        fecha_incidente: fechaIncidente,
        campus,
        ubicacion_id: ubicacionIdNum,
        ubicacion_otro: ubicacionOtroStr,
        image: archivoImagen,
      });

      setMensajeExito(
        `Reporte #${res.id} registrado exitosamente en estado "En servicios".`,
      );
      onExito(res);
    } catch (err) {
      if (err instanceof ErrorApi) {
        if (err.esNoAutorizado) {
          setErrorGeneral(
            'No tienes autorización para registrar reportes administrativos.',
          );
        } else if (err.esNoAutenticado) {
          setErrorGeneral('Tu sesión ha expirado.');
        } else {
          setErrorGeneral(err.message || 'Error al registrar el reporte.');
        }
      } else if (err instanceof Error) {
        setErrorGeneral(err.message);
      } else {
        setErrorGeneral('Ocurrió un error inesperado al enviar el reporte.');
      }
    } finally {
      actualizarEstadoEnvio(false);
    }
  };

  const claseCampo =
    'min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2.5 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 motion-reduce:transition-none';

  return (
    <form onSubmit={handleSubmit} className="space-y-5" aria-busy={enviando}>
      {errorGeneral && (
        <div
          className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>{errorGeneral}</span>
        </div>
      )}

      {mensajeExito && (
        <div
          className="flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-success"
          role="status"
        >
          <CheckCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>{mensajeExito}</span>
        </div>
      )}

      <div className="rounded-xl border-l-4 border-brand bg-brand-soft px-4 py-3 text-sm text-text-main">
        <p className="font-bold">
          {esModoEdicion
            ? 'Edición auditada de metadatos (A2)'
            : 'Reporte administrativo de objeto encontrado'}
        </p>
        <p className="mt-1 text-xs leading-5 text-text-muted">
          {esModoEdicion
            ? 'La fotografía, el estado y el tipo de reporte no se modifican desde este formulario.'
            : 'El hallazgo se registra en custodia institucional con estado «En servicios».'}
        </p>
      </div>

      <fieldset className="rounded-card border border-border-ui bg-page/60 p-4 sm:p-5">
        <legend className="px-2 text-sm font-extrabold text-text-main">
          Identificación del objeto
        </legend>
        <p className="mb-4 text-xs text-text-muted">
          Describe el hallazgo y el contacto institucional responsable.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="reporte-titulo" className="mb-1.5 block text-sm font-bold text-text-main">
              Título del objeto <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="reporte-titulo"
              type="text"
              required
              value={titulo}
              onChange={(e) => {
                setTitulo(e.target.value);
                if (erroresLocales.titulo) {
                  setErroresLocales((prev) => ({ ...prev, titulo: '' }));
                }
              }}
              placeholder="Ej. Mochila negra con útiles"
              className={claseCampo}
              disabled={enviando}
              aria-invalid={Boolean(erroresLocales.titulo)}
              aria-describedby={erroresLocales.titulo ? 'reporte-titulo-error' : undefined}
            />
            {erroresLocales.titulo && (
              <p id="reporte-titulo-error" className="mt-1 text-xs font-medium text-danger">
                {erroresLocales.titulo}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="reporte-descripcion" className="mb-1.5 block text-sm font-bold text-text-main">
              Descripción detallada <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <textarea
              id="reporte-descripcion"
              required
              rows={3}
              value={descripcion}
              onChange={(e) => {
                setDescripcion(e.target.value);
                if (erroresLocales.descripcion) {
                  setErroresLocales((prev) => ({ ...prev, descripcion: '' }));
                }
              }}
              placeholder="Detalles sobre características, marcas, color, contenido..."
              className={claseCampo}
              disabled={enviando}
              aria-invalid={Boolean(erroresLocales.descripcion)}
              aria-describedby={erroresLocales.descripcion ? 'reporte-descripcion-error' : undefined}
            />
            {erroresLocales.descripcion && (
              <p id="reporte-descripcion-error" className="mt-1 text-xs font-medium text-danger">
                {erroresLocales.descripcion}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reporte-contacto" className="mb-1.5 block text-sm font-bold text-text-main">
              Contacto del informante / custodio{' '}
              <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="reporte-contacto"
              type="text"
              required
              value={contacto}
              onChange={(e) => {
                setContacto(e.target.value);
                if (erroresLocales.contacto) {
                  setErroresLocales((prev) => ({ ...prev, contacto: '' }));
                }
              }}
              placeholder="Ej. Oficina de Servicios Estudiantiles / Int. 1234"
              className={claseCampo}
              disabled={enviando}
              aria-invalid={Boolean(erroresLocales.contacto)}
              aria-describedby={erroresLocales.contacto ? 'reporte-contacto-error' : undefined}
            />
            {erroresLocales.contacto && (
              <p id="reporte-contacto-error" className="mt-1 text-xs font-medium text-danger">
                {erroresLocales.contacto}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reporte-categoria" className="mb-1.5 block text-sm font-bold text-text-main">
              Categoría institucional <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <div className="findu-select-control">
              <select
                id="reporte-categoria"
                required
                value={categoriaId}
                onChange={(e) => {
                  setCategoriaId(e.target.value ? Number(e.target.value) : '');
                  if (erroresLocales.categoriaId) {
                    setErroresLocales((prev) => ({ ...prev, categoriaId: '' }));
                  }
                }}
                className="findu-select"
                disabled={enviando || cargandoCatalogos}
                aria-invalid={Boolean(erroresLocales.categoriaId)}
                aria-describedby={erroresLocales.categoriaId ? 'reporte-categoria-error' : undefined}
              >
                {cargandoCatalogos ? (
                  <option value="">Cargando categorías...</option>
                ) : (
                  categorias.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.nombre}
                    </option>
                  ))
                )}
              </select>
            </div>
            {erroresLocales.categoriaId && (
              <p id="reporte-categoria-error" className="mt-1 text-xs font-medium text-danger">
                {erroresLocales.categoriaId}
              </p>
            )}
          </div>
        </div>
      </fieldset>

      <fieldset className="rounded-card border border-border-ui bg-page/60 p-4 sm:p-5">
        <legend className="px-2 text-sm font-extrabold text-text-main">
          Fecha y ubicación
        </legend>
        <p className="mb-4 text-xs text-text-muted">
          Ubica el hallazgo con los catálogos institucionales existentes.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reporte-fecha" className="mb-1.5 block text-sm font-bold text-text-main">
              Fecha del hallazgo / incidente{' '}
              <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="reporte-fecha"
              type="date"
              required
              max={obtenerFechaHoy()}
              value={fechaIncidente}
              onChange={(e) => {
                setFechaIncidente(e.target.value);
                if (erroresLocales.fechaIncidente) {
                  setErroresLocales((prev) => ({ ...prev, fechaIncidente: '' }));
                }
              }}
              className={`${claseCampo} cursor-pointer`}
              disabled={enviando}
              aria-invalid={Boolean(erroresLocales.fechaIncidente)}
              aria-describedby={erroresLocales.fechaIncidente ? 'reporte-fecha-error' : undefined}
            />
            {erroresLocales.fechaIncidente && (
              <p id="reporte-fecha-error" className="mt-1 text-xs font-medium text-danger">
                {erroresLocales.fechaIncidente}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reporte-campus" className="mb-1.5 block text-sm font-bold text-text-main">
              Campus <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <div className="findu-select-control">
              <select
                id="reporte-campus"
                value={esFallbackLegado && campus === 'principals' ? '' : campus}
                onChange={(e) => handleCambioCampus(e.target.value)}
                className="findu-select"
                disabled={enviando}
                aria-describedby={
                  esFallbackLegado && campus === 'principals'
                    ? 'reporte-campus-legado'
                    : undefined
                }
              >
                {esFallbackLegado && campus === 'principals' && (
                  <option value="" disabled>
                    Elegir Campus Principal para corregir al guardar
                  </option>
                )}
                {CAMPUS_OPCIONES.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            {esFallbackLegado && campus === 'principals' && (
              <p
                id="reporte-campus-legado"
                className="mt-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-xs leading-5 text-text-main"
              >
                Campus guardado: <strong>principals</strong>. Se conservará sin cambios
                mientras no elijas voluntariamente Campus Principal.
              </p>
            )}
          </div>

          {esFallbackLegado && campus === 'principals' ? (
            <div>
              <label htmlFor="reporte-ubicacion" className="mb-1.5 block text-sm font-bold text-text-main">
                Ubicación guardada <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <div className="findu-select-control">
                <select
                  id="reporte-ubicacion"
                  required
                  value={ubicacionSeleccionada}
                  onChange={(e) => handleSeleccionarUbicacion(e.target.value)}
                  className="findu-select"
                  disabled={enviando}
                  aria-invalid={Boolean(erroresLocales.ubicacionSeleccionada)}
                  aria-describedby={
                    erroresLocales.ubicacionSeleccionada
                      ? 'reporte-ubicacion-error'
                      : 'reporte-ubicacion-legado-ayuda'
                  }
                >
                  <option value="otro">Otra ubicación no listada</option>
                </select>
              </div>
              <p id="reporte-ubicacion-legado-ayuda" className="mt-1 text-xs text-text-muted">
                El texto original se mantiene hasta que lo edites o elijas Campus Principal.
              </p>
              {erroresLocales.ubicacionSeleccionada && (
                <p id="reporte-ubicacion-error" className="mt-1 text-xs font-medium text-danger">
                  {erroresLocales.ubicacionSeleccionada}
                </p>
              )}
            </div>
          ) : usaFlujoNormal && clasificacionUbicaciones.valida ? (
            <fieldset
              className="min-w-0 sm:col-span-2"
              aria-invalid={Boolean(erroresLocales.ubicacionSeleccionada)}
              aria-describedby={
                erroresLocales.ubicacionSeleccionada ? 'reporte-ubicacion-error' : undefined
              }
            >
              <legend className="mb-2 text-sm font-bold text-text-main">
                Ubicación en campus <span className="text-danger" aria-hidden="true">*</span>
              </legend>

              {pisosDisponibles.length > 0 && (
                <div className="mb-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-text-muted">
                    Aulas por piso
                  </p>
                  <div className="flex flex-wrap gap-2" aria-label="Seleccionar piso">
                    {pisosDisponibles.map((piso) => (
                      <button
                        key={piso}
                        type="button"
                        onClick={() => handleSeleccionarPiso(piso)}
                        className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold transition-[background-color,border-color,box-shadow] duration-200 focus-visible:outline-brand motion-reduce:transition-none ${
                          pisoSeleccionado === piso
                            ? 'border-brand bg-brand text-ink shadow-sm'
                            : 'border-border-ui bg-paper text-text-main hover:border-brand hover:bg-brand-soft'
                        }`}
                        aria-pressed={pisoSeleccionado === piso}
                        disabled={enviando}
                      >
                        Piso {piso}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pisoSeleccionado !== null && (
                <div className="mb-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-text-muted">
                    Aulas del Piso {pisoSeleccionado}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {(clasificacionUbicaciones.aulasPorPiso.get(pisoSeleccionado) || []).map(
                      (ubicacion) => (
                        <label key={ubicacion.id} className="relative cursor-pointer">
                          <input
                            type="radio"
                            name="reporte-ubicacion"
                            value={ubicacion.id}
                            checked={ubicacionSeleccionada === String(ubicacion.id)}
                            onChange={(e) => handleSeleccionarUbicacion(e.target.value)}
                            className="peer sr-only"
                            required
                            disabled={enviando}
                          />
                          <span className="flex min-h-11 items-center justify-center rounded-xl border border-border-ui bg-paper px-3 py-2 text-center text-sm font-semibold text-text-main transition-[background-color,border-color,box-shadow] duration-200 hover:border-brand hover:bg-brand-soft peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 motion-reduce:transition-none">
                            {ubicacion.nombre}
                          </span>
                        </label>
                      ),
                    )}
                  </div>
                </div>
              )}

              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-text-muted">
                Ubicaciones directas
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {clasificacionUbicaciones.directas.map((ubicacion) => (
                  <label key={ubicacion.id} className="relative cursor-pointer">
                    <input
                      type="radio"
                      name="reporte-ubicacion"
                      value={ubicacion.id}
                      checked={ubicacionSeleccionada === String(ubicacion.id)}
                      onChange={(e) => handleSeleccionarUbicacion(e.target.value)}
                      className="peer sr-only"
                      required
                      disabled={enviando}
                    />
                    <span className="flex min-h-11 items-center rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm font-semibold text-text-main transition-[background-color,border-color,box-shadow] duration-200 hover:border-brand hover:bg-brand-soft peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 motion-reduce:transition-none">
                      {ubicacion.nombre}
                    </span>
                  </label>
                ))}
                <label className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="reporte-ubicacion"
                    value="otro"
                    checked={ubicacionSeleccionada === 'otro'}
                    onChange={(e) => handleSeleccionarUbicacion(e.target.value)}
                    className="peer sr-only"
                    required
                    disabled={enviando}
                  />
                  <span className="flex min-h-11 items-center rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm font-semibold text-text-main transition-[background-color,border-color,box-shadow] duration-200 hover:border-brand hover:bg-brand-soft peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 motion-reduce:transition-none">
                    Otra ubicación no listada
                  </span>
                </label>
              </div>

              {erroresLocales.ubicacionSeleccionada && (
                <p id="reporte-ubicacion-error" className="mt-2 text-xs font-medium text-danger">
                  {erroresLocales.ubicacionSeleccionada}
                </p>
              )}
            </fieldset>
          ) : (
            <div>
              <label htmlFor="reporte-ubicacion" className="mb-1.5 block text-sm font-bold text-text-main">
                Ubicación en campus <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <div className="findu-select-control">
                <select
                  id="reporte-ubicacion"
                  required
                  value={ubicacionSeleccionada}
                  onChange={(e) => handleSeleccionarUbicacion(e.target.value)}
                  className="findu-select"
                  disabled={enviando}
                  aria-invalid={Boolean(erroresLocales.ubicacionSeleccionada)}
                  aria-describedby={
                    erroresLocales.ubicacionSeleccionada ? 'reporte-ubicacion-error' : undefined
                  }
                >
                  <option value="">-- Seleccionar ubicación del campus --</option>
                  {ubicaciones.map((ubicacion) => (
                    <option key={ubicacion.id} value={ubicacion.id}>
                      {ubicacion.nombre}
                    </option>
                  ))}
                  <option value="otro">Otra ubicación no listada</option>
                </select>
              </div>
              {erroresLocales.ubicacionSeleccionada && (
                <p id="reporte-ubicacion-error" className="mt-1 text-xs font-medium text-danger">
                  {erroresLocales.ubicacionSeleccionada}
                </p>
              )}
            </div>
          )}

          {ubicacionSeleccionada === 'otro' && (
            <div>
              <label htmlFor="reporte-ubicacion-otra" className="mb-1.5 block text-sm font-bold text-text-main">
                Detalle de otra ubicación <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="reporte-ubicacion-otra"
                type="text"
                required
                value={ubicacionOtro}
                onChange={(e) => {
                  setUbicacionOtro(e.target.value);
                  if (erroresLocales.ubicacionOtro) {
                    setErroresLocales((prev) => ({ ...prev, ubicacionOtro: '' }));
                  }
                }}
                placeholder="Ej. Jardín central, cerca de cafetería"
                className={claseCampo}
                disabled={enviando}
                aria-invalid={Boolean(erroresLocales.ubicacionOtro)}
                aria-describedby={
                  erroresLocales.ubicacionOtro
                    ? 'reporte-ubicacion-otra-error reporte-ubicacion-otra-ayuda'
                    : 'reporte-ubicacion-otra-ayuda'
                }
              />
              {erroresLocales.ubicacionOtro && (
                <p id="reporte-ubicacion-otra-error" className="mt-1 text-xs font-medium text-danger">
                  {erroresLocales.ubicacionOtro}
                </p>
              )}
              <p id="reporte-ubicacion-otra-ayuda" className="mt-1 text-xs text-text-muted">
                Especifique el lugar cuando no esté en el catálogo.
              </p>
            </div>
          )}
        </div>
      </fieldset>

      {!esModoEdicion && (
        <fieldset className="rounded-card border border-border-ui bg-page/60 p-4 sm:p-5">
          <legend className="px-2 text-sm font-extrabold text-text-main">
            Evidencia visual
          </legend>
          <label htmlFor="reporte-fotografia" className="mb-2 block text-sm font-bold text-text-main">
            Fotografía del objeto <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <div className="flex flex-col items-center gap-4 rounded-card border-2 border-dashed border-border-ui bg-paper p-4 sm:flex-row">
            {previewImagen ? (
              <img
                src={previewImagen}
                alt="Vista previa"
                className="size-24 rounded-xl border border-border-ui object-cover"
              />
            ) : (
              <div className="flex size-24 items-center justify-center rounded-xl bg-page text-text-muted">
                <ImageIcon className="size-8" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <input
                id="reporte-fotografia"
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => {
                  handleSeleccionarArchivo(e);
                  if (erroresLocales.archivoImagen) {
                    setErroresLocales((prev) => ({ ...prev, archivoImagen: '' }));
                  }
                }}
                className="max-w-full text-xs text-text-muted file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-xs file:font-bold file:text-ink hover:file:bg-brand-hover disabled:opacity-60"
                disabled={enviando}
                aria-invalid={Boolean(erroresLocales.archivoImagen)}
                aria-describedby="reporte-fotografia-ayuda"
              />
              {erroresLocales.archivoImagen && (
                <p className="mt-1 text-xs font-medium text-danger">
                  {erroresLocales.archivoImagen}
                </p>
              )}
              <p id="reporte-fotografia-ayuda" className="mt-1 text-xs text-text-muted">
                Formatos permitidos: JPG, PNG (máx. 5 MB).
              </p>
            </div>
          </div>
        </fieldset>
      )}

      <div className="sticky bottom-0 -mx-1 flex flex-col-reverse gap-2 border-t border-border-ui bg-paper/95 px-1 pt-4 backdrop-blur-sm sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancelar}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-brand hover:bg-brand-soft focus-visible:outline-brand active:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          disabled={enviando}
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover focus-visible:outline-brand active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          disabled={enviando}
        >
          {enviando && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {enviando
            ? esModoEdicion
              ? 'Guardando cambios...'
              : 'Registrando hallazgo...'
            : esModoEdicion
              ? 'Guardar cambios'
              : 'Registrar reporte'}
        </button>
      </div>
    </form>
  );
};

export default FormularioReporteAdministrativo;
