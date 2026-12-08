import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import * as ImagePicker from 'expo-image-picker';
import { showMessage } from 'react-native-flash-message';
import { useAuth } from '@/context/AuthContext';
import DatePickerField from '@/components/DatePickerField';
import {
  obtenerCategorias,
  obtenerCampus,
  obtenerUbicaciones,
  type Categoria,
  type CampusCatalogo,
  type Ubicacion,
} from '@/services/catalogService';
import {
  crearReporte,
  obtenerMensajeErrorReporte,
  type ImagenReporte,
} from '@/services/reportService';
import { fechaLocalHoy, validarFormularioReporte, type ImagenFormulario } from '@/utils/reportForm';
import { clasificarUbicaciones } from '@/utils/locationCatalog';
import { reportFlowTheme } from '@/theme/reportFlowTheme';
import PrimaryButton from '@/components/PrimaryButton';
import { registrarEstadoReporte, retirarEstadoReporte } from '@/navigation/reportExitRegistry';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface ImagenSeleccionada extends ImagenFormulario {
  uri: string;
}

type Paso = 1 | 2 | 3;

const finduTheme = {
  colors: reportFlowTheme.colors,
  states: reportFlowTheme.states,
};

interface CategorySelectorProps {
  categorias: Categoria[];
  value: number | null;
  loading: boolean;
  error?: boolean;
  onChange: (value: number | null) => void;
}

function CategorySelector({
  categorias,
  value,
  loading,
  error = false,
  onChange,
}: CategorySelectorProps) {
  const [abierto, setAbierto] = useState(false);
  const seleccionada = categorias.find((categoria) => categoria.id === value);

  if (loading) {
    return (
      <View
        className="min-h-12 flex-row items-center rounded-xl border px-4"
        style={{ borderColor: finduTheme.colors.border, backgroundColor: finduTheme.colors.card }}>
        <ActivityIndicator color={finduTheme.colors.brand} />
        <Text className="ml-3 text-base" style={{ color: finduTheme.colors.muted }}>
          Cargando categorías...
        </Text>
      </View>
    );
  }

  return (
    <>
      <TouchableOpacity
        accessibilityRole="combobox"
        accessibilityLabel="Categoría"
        accessibilityState={{ expanded: abierto }}
        accessibilityHint={error ? 'Debes seleccionar una categoría válida' : undefined}
        onPress={() => setAbierto(true)}
        className="min-h-12 flex-row items-center justify-between rounded-xl border px-3.5"
        style={{
          borderColor: error
            ? finduTheme.colors.error
            : abierto
              ? finduTheme.colors.brand
              : finduTheme.colors.border,
          borderWidth: abierto ? 2 : 1,
          backgroundColor: finduTheme.colors.card,
        }}>
        <Text
          className="flex-1 text-base"
          style={{ color: seleccionada ? finduTheme.colors.text : finduTheme.colors.muted }}>
          {seleccionada?.nombre ?? 'Selecciona una categoría'}
        </Text>
        <MaterialSymbolIcon
          name={abierto ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={abierto ? finduTheme.colors.brand : finduTheme.colors.muted}
        />
      </TouchableOpacity>
      {error ? (
        <Text className="mt-1 text-xs" style={{ color: finduTheme.colors.error }}>
          Selecciona una categoría válida.
        </Text>
      ) : null}

      <Modal
        visible={abierto}
        transparent
        animationType="fade"
        onRequestClose={() => setAbierto(false)}>
        <View
          className="flex-1 justify-center px-5"
          style={{ backgroundColor: finduTheme.colors.overlay }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar selección de categoría"
            onPress={() => setAbierto(false)}
            className="absolute inset-0"
          />
          <View
            accessibilityViewIsModal
            className="overflow-hidden rounded-2xl border"
            style={{
              borderColor: finduTheme.colors.border,
              backgroundColor: finduTheme.colors.card,
            }}>
            <View className="border-b px-4 py-4" style={{ borderColor: finduTheme.colors.border }}>
              <Text className="text-lg font-bold" style={{ color: finduTheme.colors.text }}>
                Selecciona una categoría
              </Text>
            </View>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
              {categorias.map((categoria) => {
                const seleccionadaActual = categoria.id === value;
                return (
                  <TouchableOpacity
                    key={categoria.id}
                    accessibilityRole="radio"
                    accessibilityLabel={categoria.nombre}
                    accessibilityState={{ checked: seleccionadaActual }}
                    onPress={() => {
                      onChange(categoria.id);
                      setAbierto(false);
                    }}
                    className="min-h-12 flex-row items-center border-b px-4"
                    style={{
                      borderColor: finduTheme.colors.border,
                      backgroundColor: seleccionadaActual
                        ? finduTheme.colors.brandSoft
                        : finduTheme.colors.card,
                    }}>
                    <Text className="flex-1 text-base" style={{ color: finduTheme.colors.text }}>
                      {categoria.nombre}
                    </Text>
                    {seleccionadaActual ? (
                      <MaterialSymbolIcon
                        name="checkmark-circle"
                        size={22}
                        color={finduTheme.colors.brand}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

export default function ReportScreen({ navigation }: any) {
  const { user } = useAuth();
  const enfocado = useIsFocused();
  const [pasoActual, setPasoActual] = useState<Paso>(1);
  const [tipo, setTipo] = useState<'perdido' | 'encontrado'>('perdido');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [categoriaId, setCategoriaId] = useState<number | null>(null);
  const [categoriaError, setCategoriaError] = useState(false);
  const [fecha, setFecha] = useState(() => fechaLocalHoy());
  const [campus, setCampus] = useState('');
  const [campusDisponibles, setCampusDisponibles] = useState<CampusCatalogo[]>([]);
  const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([]);
  const [ubicacionId, setUbicacionId] = useState<number | null>(null);
  const [usarOtraUbicacion, setUsarOtraUbicacion] = useState(false);
  const [ubicacionOtra, setUbicacionOtra] = useState('');
  const [grupoUbicacion, setGrupoUbicacion] = useState<'piso' | 'directas' | 'otra' | null>(null);
  const [pisoSeleccionado, setPisoSeleccionado] = useState<number | null>(null);
  const movimientoReducido = useReducedMotion();
  const progresoPaso = useRef(new Animated.Value(1)).current;
  const progresoAulas = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    progresoPaso.stopAnimation();
    if (movimientoReducido === null || movimientoReducido) {
      progresoPaso.setValue(1);
      return;
    }

    progresoPaso.setValue(0);
    const animacion = Animated.timing(progresoPaso, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    });
    animacion.start();
    return () => {
      animacion.stop();
      progresoPaso.stopAnimation();
    };
  }, [movimientoReducido, pasoActual, progresoPaso]);

  useEffect(() => {
    progresoAulas.stopAnimation();
    const muestraAulas = grupoUbicacion === 'piso' && pisoSeleccionado !== null;
    if (!muestraAulas || movimientoReducido === null || movimientoReducido) {
      progresoAulas.setValue(1);
      return;
    }

    progresoAulas.setValue(0);
    const animacion = Animated.timing(progresoAulas, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    });
    animacion.start();
    return () => {
      animacion.stop();
      progresoAulas.stopAnimation();
    };
  }, [grupoUbicacion, movimientoReducido, pisoSeleccionado, progresoAulas]);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [contacto, setContacto] = useState(user?.correo ?? '');
  const [imagen, setImagen] = useState<ImagenSeleccionada | null>(null);
  const [cargandoCatalogos, setCargandoCatalogos] = useState(true);
  const [cargandoCampus, setCargandoCampus] = useState(true);
  const [errorCampus, setErrorCampus] = useState(false);
  const [reintentoCampus, setReintentoCampus] = useState(0);
  const [cargandoUbicaciones, setCargandoUbicaciones] = useState(false);
  const [errorUbicaciones, setErrorUbicaciones] = useState(false);
  const [reintentoUbicaciones, setReintentoUbicaciones] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dialogoSalidaVisible, setDialogoSalidaVisible] = useState(false);
  const [destinoPendiente, setDestinoPendiente] = useState<string | null>(null);
  const guardando = useRef(false);
  const dialogoSalidaAbierto = useRef(false);
  const accionSalidaPendiente = useRef<(() => void) | null>(null);
  const versionUbicaciones = useRef(0);
  const fechaInicial = useRef(fecha);
  const campusBaseline = useRef('');
  const campusBaselineInicializado = useRef(false);
  const campusEditado = useRef(false);

  useEffect(() => {
    let activo = true;
    obtenerCategorias()
      .then((lista) => activo && setCategorias(lista))
      .catch((error) => console.error('Error al cargar categorías:', error))
      .finally(() => activo && setCargandoCatalogos(false));
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    let activo = true;
    setCargandoCampus(true);
    setErrorCampus(false);
    obtenerCampus()
      .then((lista) => {
        if (!activo) return;
        const inicial = lista.length === 1 ? (lista[0]?.campus ?? '') : '';
        setCampusDisponibles(lista);
        if (!campusBaselineInicializado.current) {
          campusBaseline.current = inicial;
          campusBaselineInicializado.current = true;
        }
        if (!campusEditado.current) setCampus(inicial);
      })
      .catch((error) => {
        console.error('Error al cargar campus:', error);
        if (activo) {
          setCampusDisponibles([]);
          setErrorCampus(true);
        }
      })
      .finally(() => activo && setCargandoCampus(false));
    return () => {
      activo = false;
    };
  }, [reintentoCampus]);

  useEffect(() => {
    const campusLimpio = campus.trim();
    const requestVersion = ++versionUbicaciones.current;
    setUbicaciones([]);
    setUbicacionId(null);
    setUbicacionOtra('');
    setUsarOtraUbicacion(false);
    setGrupoUbicacion(null);
    setPisoSeleccionado(null);
    setErrorUbicaciones(false);
    if (!campusLimpio) {
      setCargandoUbicaciones(false);
      return;
    }
    let activo = true;
    const temporizador = setTimeout(() => {
      setCargandoUbicaciones(true);
      obtenerUbicaciones(campusLimpio)
        .then((lista) => {
          if (activo && requestVersion === versionUbicaciones.current) setUbicaciones(lista);
        })
        .catch((error) => {
          console.error('Error al cargar ubicaciones:', error);
          if (activo && requestVersion === versionUbicaciones.current) {
            setUbicaciones([]);
            setErrorUbicaciones(true);
          }
        })
        .finally(() => {
          if (activo && requestVersion === versionUbicaciones.current)
            setCargandoUbicaciones(false);
        });
    }, 400);
    return () => {
      activo = false;
      clearTimeout(temporizador);
    };
  }, [campus, reintentoUbicaciones]);

  const ubicacionesClasificadas = useMemo(() => clasificarUbicaciones(ubicaciones), [ubicaciones]);
  const catalogoValido = !cargandoCampus && !errorCampus && campusDisponibles.length > 0;
  const seleccionValida =
    catalogoValido && campusDisponibles.some((item) => item.campus === campus);
  const dirty =
    tipo !== 'perdido' ||
    campus !== campusBaseline.current ||
    fecha !== fechaInicial.current ||
    contacto !== (user?.correo ?? '') ||
    pasoActual > 1 ||
    categoriaId !== null ||
    titulo.trim() !== '' ||
    descripcion.trim() !== '' ||
    imagen !== null ||
    ubicacionId !== null ||
    ubicacionOtra.trim() !== '' ||
    usarOtraUbicacion ||
    grupoUbicacion !== null ||
    pisoSeleccionado !== null;

  const resetFormulario = useCallback(() => {
    const hoy = fechaLocalHoy();
    fechaInicial.current = hoy;
    setPasoActual(1);
    setTipo('perdido');
    setCategoriaId(null);
    setCategoriaError(false);
    setFecha(hoy);
    setCampus(campusBaseline.current);
    campusEditado.current = false;
    setUbicacionId(null);
    setUsarOtraUbicacion(false);
    setUbicacionOtra('');
    setGrupoUbicacion(null);
    setPisoSeleccionado(null);
    setTitulo('');
    setDescripcion('');
    setContacto(user?.correo ?? '');
    setImagen(null);
  }, [user?.correo]);

  const confirmarDescarte = useCallback((destino?: string, accion?: () => void) => {
    if (dialogoSalidaAbierto.current) return;
    dialogoSalidaAbierto.current = true;
    accionSalidaPendiente.current = accion ?? null;
    setDestinoPendiente(destino ?? null);
    setDialogoSalidaVisible(true);
  }, []);

  const seguirEditando = () => {
    dialogoSalidaAbierto.current = false;
    accionSalidaPendiente.current = null;
    setDestinoPendiente(null);
    setDialogoSalidaVisible(false);
  };

  const descartarYContinuar = () => {
    const accion = accionSalidaPendiente.current;
    const destino = destinoPendiente;
    accionSalidaPendiente.current = null;
    dialogoSalidaAbierto.current = false;
    setDestinoPendiente(null);
    setDialogoSalidaVisible(false);
    resetFormulario();
    if (accion) {
      accion();
    } else if (destino) {
      navigation.navigate(destino);
    }
  };

  useEffect(() => {
    const registro = {
      enfocado,
      dirty,
      pasoActual,
      onConfirmarDescarte: (destino?: string) => confirmarDescarte(destino),
    };
    registrarEstadoReporte(registro);
    return () => retirarEstadoReporte(registro);
  }, [confirmarDescarte, dirty, enfocado, pasoActual]);

  useFocusEffect(
    useCallback(() => {
      const handler = () => {
        if (pasoActual > 1) {
          setPasoActual((actual) => (actual - 1) as Paso);
          return true;
        }
        if (dirty) {
          confirmarDescarte();
          return true;
        }
        return false;
      };
      const subscription =
        Platform.OS === 'android'
          ? BackHandler.addEventListener('hardwareBackPress', handler)
          : null;
      const unsubscribe = navigation.addListener('beforeRemove', (event: any) => {
        if (!user || !dirty) return;
        event.preventDefault();
        confirmarDescarte(undefined, () => navigation.dispatch(event.data.action));
      });
      return () => {
        subscription?.remove();
        unsubscribe();
      };
    }, [confirmarDescarte, dirty, navigation, pasoActual, user])
  );

  const validarPaso = (paso: Paso): boolean => {
    if (paso === 1) {
      setCategoriaError(!categoriaId);
    }
    const mensaje =
      paso === 1
        ? !categoriaId
          ? 'Selecciona una categoría válida.'
          : !titulo.trim()
            ? 'Escribe un título para el objeto.'
            : !descripcion.trim()
              ? 'Escribe una descripción.'
              : !imagen
                ? 'Agrega una foto del objeto.'
                : null
        : paso === 2
          ? !seleccionValida
            ? 'Selecciona un campus válido.'
            : !ubicacionId && !ubicacionOtra.trim()
              ? 'Selecciona una ubicación o escribe «Otra».'
              : !fecha
                ? 'Selecciona la fecha del incidente.'
                : null
          : !contacto.trim()
            ? 'Escribe un contacto.'
            : null;
    if (mensaje) {
      showMessage({ message: 'Revisa este paso', description: mensaje, type: 'danger' });
      return false;
    }
    return true;
  };

  const siguiente = () => {
    if (validarPaso(pasoActual)) setPasoActual((actual) => (actual + 1) as Paso);
  };

  const seleccionarImagen = async (origen: 'camara' | 'galeria') => {
    try {
      const permiso =
        origen === 'camara'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permiso.granted) {
        showMessage({
          message: 'Permiso denegado',
          description: 'Necesitamos acceso para elegir una imagen.',
          type: 'warning',
        });
        return;
      }
      const resultado =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.7 })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              quality: 0.7,
            });
      if (resultado.canceled || !resultado.assets[0]) return;
      const asset = resultado.assets[0];
      const nombre = asset.fileName ?? `reporte-${Date.now()}.jpg`;
      const tipoImagen =
        asset.mimeType ?? (nombre.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
      let tamanoBytes = asset.fileSize ?? null;
      if (tamanoBytes === null) tamanoBytes = (await (await fetch(asset.uri)).blob()).size;
      setImagen({ uri: asset.uri, nombre, tipo: tipoImagen, tamanoBytes });
    } catch (error) {
      console.error('Error al seleccionar la imagen:', error);
      showMessage({
        message: 'No se pudo abrir la imagen',
        description: 'Intenta de nuevo con otra foto.',
        type: 'danger',
      });
    }
  };

  const handleSubmit = async () => {
    if (guardando.current || loading || !validarPaso(3)) return;
    const validacion = validarFormularioReporte({
      tipo_reporte: tipo,
      categoria_id: categoriaId,
      fecha_incidente: fecha,
      campus,
      ubicacion_id: usarOtraUbicacion ? null : ubicacionId,
      ubicacion_otro: usarOtraUbicacion ? ubicacionOtra : '',
      titulo,
      descripcion,
      contacto,
      imagen: imagen
        ? { nombre: imagen.nombre, tipo: imagen.tipo, tamanoBytes: imagen.tamanoBytes }
        : null,
    });
    if (!validacion.valido) {
      showMessage({
        message: 'Revisa el formulario',
        description: validacion.mensaje,
        type: 'danger',
      });
      return;
    }
    guardando.current = true;
    setLoading(true);
    try {
      const imagenParaServicio: ImagenReporte | undefined = imagen
        ? { uri: imagen.uri, nombre: imagen.nombre, tipo: imagen.tipo }
        : undefined;
      await crearReporte(validacion.datos, imagenParaServicio);
      showMessage({
        message: 'Reporte enviado',
        description: 'Tu reporte se guardó correctamente.',
        type: 'success',
      });
      resetFormulario();
      navigation.navigate('Profile');
    } catch (error) {
      console.error('Error al guardar el reporte:', error);
      showMessage({
        message: 'No se pudo enviar',
        description: obtenerMensajeErrorReporte(error),
        type: 'danger',
      });
    } finally {
      guardando.current = false;
      setLoading(false);
    }
  };

  const renderPaso1 = () => (
    <>
      <Text
        style={{
          color: finduTheme.colors.text,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: '600',
        }}>
        ¿Qué pasó?
      </Text>
      <Text className="mb-3 mt-1 text-sm" style={{ color: finduTheme.colors.muted }}>
        Elige el tipo de reporte para comenzar.
      </Text>
      <View className="flex-row gap-3">
        {(['perdido', 'encontrado'] as const).map((opcion) => {
          const activo = tipo === opcion;
          const colores = finduTheme.states[opcion];
          return (
            <TouchableOpacity
              key={opcion}
              onPress={() => setTipo(opcion)}
              accessibilityRole="radio"
              accessibilityLabel={opcion === 'perdido' ? 'Perdí un objeto' : 'Encontré un objeto'}
              accessibilityState={{ checked: activo }}
              className="min-h-24 flex-1 rounded-xl border p-3"
              style={{
                borderWidth: activo ? 2 : 1,
                borderColor: activo ? colores.color : colores.border,
                backgroundColor: colores.background,
              }}>
              <View
                className="h-9 w-9 items-center justify-center rounded-xl"
                style={{ backgroundColor: colores.iconBackground }}>
                <MaterialSymbolIcon
                  name={activo ? 'radio_button_checked' : 'radio_button_unchecked'}
                  size={20}
                  color={colores.color}
                />
              </View>
              <Text
                className="mt-3 text-base font-semibold"
                style={{ color: finduTheme.colors.text }}>
                {opcion === 'perdido' ? 'Perdí un objeto' : 'Encontré un objeto'}
              </Text>
              <Text className="mt-1 text-xs font-semibold" style={{ color: colores.color }}>
                {activo
                  ? 'Seleccionado'
                  : opcion === 'perdido'
                    ? 'Reportar pérdida'
                    : 'Reportar hallazgo'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View
        className="mt-5 rounded-xl border p-4"
        style={{ borderColor: finduTheme.colors.border, backgroundColor: finduTheme.colors.card }}>
        <Text
          className="mb-3"
          style={{
            color: finduTheme.colors.text,
            fontSize: 16,
            lineHeight: 22,
            fontWeight: '600',
          }}>
          Detalles del objeto
        </Text>
        <Text className="mb-2 text-sm font-semibold" style={{ color: finduTheme.colors.text }}>
          Categoría
        </Text>
        <CategorySelector
          categorias={categorias}
          value={categoriaId}
          loading={cargandoCatalogos}
          error={categoriaError}
          onChange={(valor) => {
            setCategoriaError(false);
            setCategoriaId(valor);
          }}
        />
        <Text className="mb-2 mt-4 text-sm font-semibold" style={{ color: finduTheme.colors.text }}>
          Título o qué pasó
        </Text>
        <TextInput
          value={titulo}
          onChangeText={setTitulo}
          placeholder="Ej. Mochila negra con laptop"
          placeholderTextColor={finduTheme.colors.muted}
          maxLength={255}
          className="rounded-xl border px-4 py-3"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
            color: finduTheme.colors.text,
            fontSize: 14,
            lineHeight: 20,
          }}
        />
        <Text className="mb-2 mt-4 text-sm font-semibold" style={{ color: finduTheme.colors.text }}>
          Descripción
        </Text>
        <TextInput
          value={descripcion}
          onChangeText={setDescripcion}
          placeholder="Describe color, marca o señas particulares..."
          placeholderTextColor={finduTheme.colors.muted}
          multiline
          textAlignVertical="top"
          className="min-h-24 rounded-xl border px-4 py-3"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
            color: finduTheme.colors.text,
            fontSize: 14,
            lineHeight: 20,
          }}
        />
      </View>
      <View
        className="mt-4 rounded-xl border p-4"
        style={{ borderColor: finduTheme.colors.border, backgroundColor: finduTheme.colors.card }}>
        <View className="flex-row items-center justify-between">
          <Text
            style={{
              color: finduTheme.colors.text,
              fontSize: 16,
              lineHeight: 22,
              fontWeight: '600',
            }}>
            Agrega una foto
          </Text>
          <Text className="text-xs" style={{ color: finduTheme.colors.muted }}>
            Obligatorio
          </Text>
        </View>
        {imagen ? (
          <View
            className="mt-3 overflow-hidden rounded-xl border"
            style={{ borderColor: finduTheme.colors.border }}>
            <Image source={{ uri: imagen.uri }} className="h-44 w-full" resizeMode="cover" />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Quitar foto"
              onPress={() => setImagen(null)}
              className="min-h-12 items-center justify-center">
              <Text className="font-semibold" style={{ color: finduTheme.colors.error }}>
                Quitar foto
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Subir imagen"
            onPress={() => void seleccionarImagen('galeria')}
            className="mt-3 min-h-28 items-center justify-center rounded-xl border p-3"
            style={{
              borderColor: finduTheme.colors.dashed,
              borderStyle: 'dashed',
              backgroundColor: finduTheme.colors.neutralSoft,
            }}>
            <View
              className="h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: finduTheme.colors.card }}>
              <MaterialSymbolIcon name="camera-outline" size={21} color={finduTheme.colors.brand} />
            </View>
            <Text className="mt-1 font-bold" style={{ color: finduTheme.colors.text }}>
              Subir imagen
            </Text>
          </TouchableOpacity>
        )}
        <Text className="mt-2 text-center text-xs" style={{ color: finduTheme.colors.muted }}>
          JPG o PNG hasta 5 MB
        </Text>
      </View>
    </>
  );

  const renderPaso2 = () => {
    const ubicacionSeleccionada =
      ubicacionOtra.trim() ||
      ubicaciones.find((ubicacion) => ubicacion.id === ubicacionId)?.nombre ||
      (pisoSeleccionado !== null ? `Piso ${pisoSeleccionado}` : '');
    const seleccionCampus = (valor: string) => {
      campusEditado.current = true;
      setCampus(valor);
    };
    const seleccionarPiso = (piso: number) => {
      setGrupoUbicacion('piso');
      setPisoSeleccionado(piso);
      setUbicacionId(null);
      setUsarOtraUbicacion(false);
      setUbicacionOtra('');
    };
    const seleccionarDirecta = (id: number) => {
      setGrupoUbicacion('directas');
      setPisoSeleccionado(null);
      setUsarOtraUbicacion(false);
      setUbicacionOtra('');
      setUbicacionId(id);
    };
    const seleccionarOtra = () => {
      setGrupoUbicacion('otra');
      setPisoSeleccionado(null);
      setUsarOtraUbicacion(true);
      setUbicacionId(null);
    };
    const tileStyle = (selected: boolean) => ({
      minHeight: 48,
      width: '48%' as const,
      borderRadius: 12,
      borderWidth: selected ? 2 : 1,
      borderColor: selected ? finduTheme.colors.brand : finduTheme.colors.border,
      backgroundColor: selected ? finduTheme.colors.brandSoft : finduTheme.colors.card,
      paddingHorizontal: 12,
      justifyContent: 'center' as const,
    });
    const tileTextStyle = (selected: boolean) => ({
      color: selected ? finduTheme.colors.brand : finduTheme.colors.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: selected ? ('600' as const) : ('400' as const),
      flexShrink: 1,
    });

    return (
      <>
        <View
          className="rounded-xl border p-4"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
          }}>
          <Text
            style={{
              color: finduTheme.colors.text,
              fontSize: 16,
              lineHeight: 22,
              fontWeight: '600',
            }}>
            Campus / Sede
          </Text>
          {cargandoCampus ? (
            <ActivityIndicator className="p-4" color={finduTheme.colors.brand} />
          ) : errorCampus ? (
            <View className="mt-3">
              <Text style={{ color: finduTheme.colors.error }}>
                No se pudieron cargar los campus.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setReintentoCampus((actual) => actual + 1)}
                className="mt-2 min-h-11 justify-center">
                <Text className="font-bold" style={{ color: finduTheme.colors.error }}>
                  Reintentar
                </Text>
              </TouchableOpacity>
            </View>
          ) : campusDisponibles.length === 0 ? (
            <Text className="mt-3" style={{ color: finduTheme.colors.muted }}>
              No hay campus disponibles.
            </Text>
          ) : (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Campus"
              className="mt-3 flex-row flex-wrap justify-between gap-2">
              {campusDisponibles.map((item) => {
                const seleccionado = campus === item.campus;
                const nombre = item.campus.charAt(0).toUpperCase() + item.campus.slice(1);
                return (
                  <TouchableOpacity
                    key={item.campus}
                    accessibilityRole="radio"
                    accessibilityLabel={nombre}
                    accessibilityState={{ checked: seleccionado }}
                    onPress={() => seleccionCampus(item.campus)}
                    style={tileStyle(seleccionado)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <MaterialSymbolIcon
                        name="location_on"
                        size={18}
                        color={seleccionado ? finduTheme.colors.brand : finduTheme.colors.text}
                      />
                      <Text style={[tileTextStyle(seleccionado), { marginLeft: 6, flexShrink: 1 }]}>
                        {nombre}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
        <View
          className="mt-4 rounded-xl border p-4"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
          }}>
          <View className="flex-row items-center justify-between">
            <Text
              style={{
                color: finduTheme.colors.text,
                fontSize: 18,
                lineHeight: 24,
                fontWeight: '600',
              }}>
              ¿Dónde ocurrió?
            </Text>
            {ubicacionSeleccionada ? (
              <View
                style={{
                  maxWidth: '55%',
                  borderRadius: 9999,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  backgroundColor: finduTheme.colors.brandSoft,
                }}>
                <Text
                  numberOfLines={1}
                  style={{
                    color: finduTheme.colors.brand,
                    fontSize: 11,
                    lineHeight: 14,
                    fontWeight: '600',
                  }}>
                  {ubicacionSeleccionada}
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="mb-3 mt-1 text-sm" style={{ color: finduTheme.colors.muted }}>
            Elige un piso, un área o una ubicación propia.
          </Text>
          {cargandoUbicaciones ? (
            <View className="flex-row items-center py-4">
              <ActivityIndicator color={finduTheme.colors.brand} />
              <Text className="ml-3" style={{ color: finduTheme.colors.muted }}>
                Cargando ubicaciones...
              </Text>
            </View>
          ) : errorUbicaciones ? (
            <View>
              <Text style={{ color: finduTheme.colors.error }}>
                No se pudieron cargar las ubicaciones.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setReintentoUbicaciones((actual) => actual + 1)}
                className="min-h-11 justify-center">
                <Text className="font-bold" style={{ color: finduTheme.colors.error }}>
                  Reintentar
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text
                style={{
                  marginTop: 4,
                  color: finduTheme.colors.muted,
                  fontSize: 14,
                  lineHeight: 20,
                  fontWeight: '600',
                }}>
                Piso
              </Text>
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="Pisos"
                className="flex-row flex-wrap justify-between gap-2">
                {Object.keys(ubicacionesClasificadas.aulasPorPiso).map((piso) => {
                  const numeroPiso = Number(piso);
                  const seleccionado = grupoUbicacion === 'piso' && pisoSeleccionado === numeroPiso;
                  return (
                    <TouchableOpacity
                      key={piso}
                      accessibilityRole="radio"
                      accessibilityLabel={`Piso ${piso}`}
                      accessibilityState={{ checked: seleccionado }}
                      onPress={() => seleccionarPiso(numeroPiso)}
                      style={tileStyle(seleccionado)}>
                      <Text style={tileTextStyle(seleccionado)}>Piso {piso}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {grupoUbicacion === 'piso' && pisoSeleccionado !== null ? (
                <Animated.View
                  style={{
                    opacity: progresoAulas,
                    transform: [
                      {
                        translateY: progresoAulas.interpolate({
                          inputRange: [0, 1],
                          outputRange: [6, 0],
                        }),
                      },
                    ],
                  }}>
                  <Text
                    style={{
                      marginTop: 16,
                      color: finduTheme.colors.muted,
                      fontSize: 14,
                      lineHeight: 20,
                      fontWeight: '600',
                    }}>
                    Aula / Espacio
                  </Text>
                  <View
                    accessibilityRole="radiogroup"
                    accessibilityLabel={`Aulas del piso ${pisoSeleccionado}`}
                    className="mt-2 flex-row flex-wrap justify-between gap-2">
                    {(ubicacionesClasificadas.aulasPorPiso[pisoSeleccionado] ?? []).map((aula) => {
                      const seleccionado = ubicacionId === aula.id;
                      return (
                        <TouchableOpacity
                          key={aula.id}
                          accessibilityRole="radio"
                          accessibilityLabel={aula.nombre}
                          accessibilityState={{ checked: seleccionado }}
                          onPress={() => setUbicacionId(aula.id)}
                          style={tileStyle(seleccionado)}>
                          <Text style={tileTextStyle(seleccionado)}>{aula.nombre}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </Animated.View>
              ) : null}
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="Otras áreas y otra ubicación"
                className="mt-4 flex-row flex-wrap justify-between gap-2">
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityLabel="Otras áreas"
                  accessibilityState={{ checked: grupoUbicacion === 'directas' }}
                  onPress={() => {
                    setGrupoUbicacion('directas');
                    setPisoSeleccionado(null);
                    setUbicacionId(null);
                    setUsarOtraUbicacion(false);
                    setUbicacionOtra('');
                  }}
                  style={tileStyle(grupoUbicacion === 'directas')}>
                  <Text style={tileTextStyle(grupoUbicacion === 'directas')}>Otras áreas</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityLabel="Otra ubicación"
                  accessibilityState={{ checked: grupoUbicacion === 'otra' }}
                  onPress={seleccionarOtra}
                  style={tileStyle(grupoUbicacion === 'otra')}>
                  <Text style={tileTextStyle(grupoUbicacion === 'otra')}>Otra ubicación</Text>
                </TouchableOpacity>
              </View>
              {grupoUbicacion === 'directas' ? (
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Otras áreas disponibles"
                  className="mt-3 flex-row flex-wrap justify-between gap-2">
                  {ubicacionesClasificadas.directas.map((ubicacion) => {
                    const seleccionado = ubicacionId === ubicacion.id;
                    return (
                      <TouchableOpacity
                        key={ubicacion.id}
                        accessibilityRole="radio"
                        accessibilityLabel={ubicacion.nombre}
                        accessibilityState={{ checked: seleccionado }}
                        onPress={() => seleccionarDirecta(ubicacion.id)}
                        style={tileStyle(seleccionado)}>
                        <Text style={tileTextStyle(seleccionado)}>{ubicacion.nombre}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
              {usarOtraUbicacion ? (
                <TextInput
                  value={ubicacionOtra}
                  onChangeText={setUbicacionOtra}
                  maxLength={255}
                  placeholder="Escribe la ubicación"
                  placeholderTextColor={finduTheme.colors.muted}
                  className="mt-3 rounded-xl border px-4 py-3"
                  style={{
                    borderColor: finduTheme.colors.border,
                    backgroundColor: finduTheme.colors.card,
                    color: finduTheme.colors.text,
                    fontSize: 14,
                    lineHeight: 20,
                  }}
                />
              ) : null}
            </>
          )}
        </View>
        <View
          className="mt-4 rounded-xl border p-4"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
          }}>
          <Text
            className="mb-2"
            style={{
              color: finduTheme.colors.text,
              fontSize: 16,
              lineHeight: 22,
              fontWeight: '600',
            }}>
            Fecha del incidente
          </Text>
          <DatePickerField
            value={fecha}
            onChange={setFecha}
            accentColor={reportFlowTheme.colors.brand}
            accentSoft={reportFlowTheme.colors.brandSoft}
            borderColor={reportFlowTheme.colors.border}
            surfaceColor={reportFlowTheme.colors.card}
            textColor={reportFlowTheme.colors.text}
            mutedColor={reportFlowTheme.colors.muted}
            overlayColor={reportFlowTheme.colors.overlay}
            disabledColor={reportFlowTheme.colors.border}
            onAccentColor={reportFlowTheme.colors.onBrand}
          />
        </View>
      </>
    );
  };

  const nombreCategoria =
    categorias.find((categoria) => categoria.id === categoriaId)?.nombre ?? 'Sin categoría';
  const nombreUbicacion =
    ubicacionOtra.trim() ||
    ubicaciones.find((ubicacion) => ubicacion.id === ubicacionId)?.nombre ||
    'Sin ubicación';
  const renderPaso3 = () => (
    <>
      <View
        className="rounded-xl border p-4"
        style={{
          borderColor: finduTheme.colors.border,
          backgroundColor: finduTheme.colors.neutralSoft,
        }}>
        <View className="flex-row items-center justify-between">
          <Text
            style={{
              color: finduTheme.colors.text,
              fontSize: 16,
              lineHeight: 22,
              fontWeight: '600',
            }}>
            Resumen rápido
          </Text>
          <Text
            style={{
              borderRadius: 9999,
              paddingHorizontal: 10,
              paddingVertical: 4,
              color: finduTheme.colors.brand,
              backgroundColor: finduTheme.colors.brandSoft,
              fontSize: 11,
              lineHeight: 14,
              fontWeight: '600',
            }}>
            Listo
          </Text>
        </View>
        {[
          ['Tipo', tipo === 'perdido' ? 'Perdí un objeto' : 'Encontré un objeto'],
          ['Objeto', titulo || 'Sin título'],
          ['Categoría', nombreCategoria],
          ['Ubicación', nombreUbicacion],
          ['Fecha', fecha],
        ].map(([etiqueta, valor]) => (
          <View key={etiqueta} className="mt-2 flex-row">
            <Text className="flex-1" style={{ color: finduTheme.colors.muted }}>
              {etiqueta}
            </Text>
            <Text
              className="flex-1 text-right font-semibold"
              style={{ color: finduTheme.colors.text }}>
              {valor}
            </Text>
          </View>
        ))}
      </View>
      <View
        className="mt-4 rounded-xl border p-4"
        style={{ borderColor: finduTheme.colors.border, backgroundColor: finduTheme.colors.card }}>
        <Text
          className="mb-3"
          style={{
            color: finduTheme.colors.text,
            fontSize: 16,
            lineHeight: 22,
            fontWeight: '600',
          }}>
          Datos de contacto
        </Text>
        <Text className="mb-2 text-sm font-semibold" style={{ color: finduTheme.colors.text }}>
          Contacto
        </Text>
        <TextInput
          value={contacto}
          onChangeText={setContacto}
          placeholder="Correo o teléfono de contacto"
          placeholderTextColor={finduTheme.colors.muted}
          autoCapitalize="none"
          maxLength={255}
          className="rounded-xl border px-4 py-3"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
            color: finduTheme.colors.text,
            fontSize: 14,
            lineHeight: 20,
          }}
        />
        <View className="mt-3 flex-row items-center" style={{ gap: 8 }}>
          <MaterialSymbolIcon name="lock" size={20} color={finduTheme.colors.muted} />
          <Text
            style={{
              flexShrink: 1,
              color: finduTheme.colors.muted,
              fontSize: 14,
              lineHeight: 20,
            }}>
            Usaremos este dato únicamente para coordinar el reporte.
          </Text>
        </View>
      </View>
    </>
  );

  const etiquetasPaso = ['Objeto', 'Ubicación', 'Contacto'];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: finduTheme.colors.page }}>
      <KeyboardAvoidingView
        className="flex-1"
        style={{ backgroundColor: finduTheme.colors.page }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="pb-28"
          keyboardShouldPersistTaps="handled">
          <View
            className="border-b"
            style={{
              borderColor: finduTheme.colors.border,
              backgroundColor: finduTheme.colors.card,
            }}>
            <View
              style={{
                width: '100%',
                maxWidth: 576,
                height: 56,
                alignSelf: 'center',
                paddingHorizontal: 16,
                paddingVertical: 12,
                justifyContent: 'center',
              }}>
              <View className="flex-row items-center justify-between">
                <Text
                  style={{
                    color: finduTheme.colors.text,
                    fontSize: 16,
                    lineHeight: 22,
                    fontWeight: '700',
                  }}>
                  Reportar objeto
                </Text>
                <Text
                  style={{
                    borderRadius: 9999,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    color: finduTheme.colors.brand,
                    backgroundColor: finduTheme.colors.brandSoft,
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: '600',
                  }}>
                  FindU
                </Text>
              </View>
            </View>
          </View>
          <View
            className="border-b"
            style={{
              borderColor: finduTheme.colors.border,
              backgroundColor: finduTheme.colors.card,
            }}>
            <View
              style={{
                width: '100%',
                maxWidth: 576,
                alignSelf: 'center',
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}>
              <View className="flex-row justify-between">
                <Text
                  style={{
                    color: finduTheme.colors.text,
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: '600',
                  }}>
                  Paso {pasoActual} de 3 · {etiquetasPaso[pasoActual - 1]}
                </Text>
                <Text
                  style={{
                    color: finduTheme.colors.brand,
                    fontSize: 11,
                    lineHeight: 14,
                    fontWeight: '600',
                  }}>
                  {pasoActual * 33 === 99 ? 100 : pasoActual * 33}%
                </Text>
              </View>
              <View
                className="mt-2 h-1.5 overflow-hidden rounded-full"
                style={{ height: 6, backgroundColor: finduTheme.colors.border }}>
                <View
                  className="h-full rounded-full"
                  style={{
                    width: `${pasoActual * 33.333}%`,
                    backgroundColor: finduTheme.colors.brand,
                  }}
                />
              </View>
              <View className="mt-2 flex-row justify-between">
                {etiquetasPaso.map((etiqueta, indice) => (
                  <Text
                    key={etiqueta}
                    style={{
                      color:
                        indice + 1 === pasoActual
                          ? finduTheme.colors.brand
                          : finduTheme.colors.muted,
                      fontSize: 11,
                      lineHeight: 14,
                      fontWeight: indice + 1 === pasoActual ? '600' : '500',
                      flex: 1,
                      textAlign: 'center',
                    }}>
                    {indice + 1}. {etiqueta}
                  </Text>
                ))}
              </View>
            </View>
          </View>
          <View
            style={{
              width: '100%',
              maxWidth: 576,
              alignSelf: 'center',
              paddingHorizontal: 16,
              paddingVertical: 20,
            }}>
            <Animated.View
              style={{
                opacity: progresoPaso,
                transform: [
                  {
                    translateY: progresoPaso.interpolate({
                      inputRange: [0, 1],
                      outputRange: [6, 0],
                    }),
                  },
                ],
              }}>
              {pasoActual === 1 ? renderPaso1() : pasoActual === 2 ? renderPaso2() : renderPaso3()}
            </Animated.View>
            <View className="mt-6">
              {pasoActual < 3 ? (
                <PrimaryButton
                  title={pasoActual === 1 ? 'Continuar a ubicación' : 'Continuar a contacto'}
                  onPress={siguiente}
                  colors={{
                    brand: reportFlowTheme.colors.brand,
                    brandHover: '#E04300',
                    onBrand: '#FFFFFF',
                    disabledBackground: reportFlowTheme.colors.border,
                    disabledText: reportFlowTheme.colors.muted,
                  }}
                  borderRadius={12}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="600"
                  rightIcon={<MaterialSymbolIcon name="arrow_forward" size={20} color="#FFFFFF" />}
                />
              ) : (
                <PrimaryButton
                  title="Publicar reporte"
                  onPress={() => void handleSubmit()}
                  loading={loading}
                  disabled={!catalogoValido || !seleccionValida}
                  colors={{
                    brand: reportFlowTheme.colors.brand,
                    brandHover: '#E04300',
                    onBrand: '#FFFFFF',
                    disabledBackground: reportFlowTheme.colors.border,
                    disabledText: reportFlowTheme.colors.muted,
                  }}
                  borderRadius={12}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="600"
                  rightIcon={
                    loading ? null : (
                      <MaterialSymbolIcon
                        name="check_circle"
                        size={20}
                        color={
                          !catalogoValido || !seleccionValida
                            ? finduTheme.colors.muted
                            : finduTheme.colors.onBrand
                        }
                      />
                    )
                  }
                />
              )}
              {pasoActual > 1 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setPasoActual((actual) => (actual - 1) as Paso)}
                  className="mt-3 min-h-12 items-center justify-center">
                  <Text className="font-semibold" style={{ color: finduTheme.colors.muted }}>
                    ← Volver
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
        <Modal
          visible={dialogoSalidaVisible}
          transparent
          animationType="fade"
          onRequestClose={seguirEditando}>
          <View
            className="flex-1 items-center justify-center px-5"
            style={{ backgroundColor: finduTheme.colors.overlay }}>
            <View
              accessibilityViewIsModal
              className="w-full max-w-md rounded-2xl border p-5"
              style={{
                borderColor: finduTheme.colors.border,
                backgroundColor: finduTheme.colors.card,
              }}>
              <Text className="text-xl font-bold" style={{ color: finduTheme.colors.text }}>
                ¿Descartar reporte?
              </Text>
              <Text className="mt-2 text-base" style={{ color: finduTheme.colors.muted }}>
                Perderás los datos que has ingresado.
              </Text>
              <View className="mt-5 flex-row justify-end gap-3">
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Seguir editando"
                  onPress={seguirEditando}
                  className="min-h-12 justify-center rounded-xl border px-4"
                  style={{ borderColor: finduTheme.colors.border }}>
                  <Text className="font-bold" style={{ color: finduTheme.colors.text }}>
                    Seguir editando
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Descartar reporte"
                  onPress={descartarYContinuar}
                  className="min-h-12 justify-center rounded-xl px-4"
                  style={{ backgroundColor: finduTheme.colors.brand }}>
                  <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
                    Descartar
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
