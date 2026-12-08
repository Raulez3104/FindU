import React, { useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { fechaLocalHoy } from '@/utils/reportForm';
import {
  DIAS_SEMANA,
  MESES,
  celdasDelMes,
  fechaISO,
  formatearFechaVisible,
  partesFecha,
} from '@/utils/calendar';

interface DatePickerFieldProps {
  value: string;
  onChange: (fecha: string) => void;
  accentColor?: string;
  accentSoft?: string;
  borderColor?: string;
  surfaceColor?: string;
  textColor?: string;
  mutedColor?: string;
  overlayColor?: string;
  disabledColor?: string;
  onAccentColor?: string;
}

export default function DatePickerField({
  value,
  onChange,
  accentColor = '#fb8500',
  accentSoft = '#ffedd5',
  borderColor = '#d1d5db',
  surfaceColor = '#ffffff',
  textColor = '#111827',
  mutedColor = '#4b5563',
  overlayColor = 'rgba(0,0,0,0.5)',
  disabledColor = '#d1d5db',
  onAccentColor = '#ffffff',
}: DatePickerFieldProps) {
  const maximo = fechaLocalHoy();
  const partesValor = partesFecha(value) ?? partesFecha(maximo);
  const inicial = partesValor ?? { anio: new Date().getFullYear(), mes: 1, dia: 1 };
  const [abierto, setAbierto] = useState(false);
  const [visible, setVisible] = useState({ anio: inicial.anio, mes: inicial.mes });

  const abrir = () => {
    const partes = partesFecha(value) ?? partesFecha(maximo);
    if (partes) {
      setVisible({ anio: partes.anio, mes: partes.mes });
    }
    setAbierto(true);
  };

  const cambiarMes = (delta: number) => {
    setVisible((actual) => {
      let mes = actual.mes + delta;
      let anio = actual.anio;
      if (mes < 1) {
        mes = 12;
        anio -= 1;
      } else if (mes > 12) {
        mes = 1;
        anio += 1;
      }
      return { anio, mes };
    });
  };

  const partesMaximo = partesFecha(maximo);
  const puedeAvanzar =
    Boolean(partesMaximo) &&
    (visible.anio < partesMaximo!.anio ||
      (visible.anio === partesMaximo!.anio && visible.mes < partesMaximo!.mes));

  const seleccionar = (dia: number) => {
    const fecha = fechaISO(visible.anio, visible.mes, dia);
    if (fecha > maximo) {
      return;
    }
    onChange(fecha);
    setAbierto(false);
  };

  const seleccionarHoy = () => {
    onChange(maximo);
    setAbierto(false);
  };

  return (
    <>
      <TouchableOpacity
        onPress={abrir}
        accessibilityRole="button"
        accessibilityLabel={`Fecha del incidente: ${formatearFechaVisible(value)}`}
        className="flex-row items-center justify-between rounded-xl border px-4 py-3"
        style={{ borderColor, backgroundColor: surfaceColor }}>
        <Text className="text-base" style={{ color: textColor }}>
          {formatearFechaVisible(value)}
        </Text>
        <MaterialSymbolIcon name="calendar_today" size={20} color={accentColor} />
      </TouchableOpacity>

      <Modal
        visible={abierto}
        transparent
        animationType="fade"
        onRequestClose={() => setAbierto(false)}>
        <View
          className="flex-1 items-center justify-center px-4"
          style={{ backgroundColor: overlayColor }}>
          <View
            className="w-full max-w-md rounded-2xl p-4"
            style={{ backgroundColor: surfaceColor }}>
            <View className="mb-4 flex-row items-center justify-between">
              <TouchableOpacity
                onPress={() => cambiarMes(-1)}
                accessibilityRole="button"
                accessibilityLabel="Mes anterior"
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: accentSoft }}>
                <MaterialSymbolIcon name="chevron-back" size={22} color={mutedColor} />
              </TouchableOpacity>

              <Text className="text-lg font-bold capitalize" style={{ color: textColor }}>
                {MESES[visible.mes - 1]} {visible.anio}
              </Text>

              <TouchableOpacity
                onPress={() => cambiarMes(1)}
                disabled={!puedeAvanzar}
                accessibilityRole="button"
                accessibilityLabel="Mes siguiente"
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: puedeAvanzar ? accentSoft : borderColor }}>
                <MaterialSymbolIcon
                  name="chevron-forward"
                  size={22}
                  color={puedeAvanzar ? mutedColor : disabledColor}
                />
              </TouchableOpacity>
            </View>

            <View className="flex-row">
              {DIAS_SEMANA.map((dia) => (
                <Text
                  key={dia}
                  className="text-center text-xs font-semibold"
                  style={{ width: '14.2857%', color: mutedColor }}>
                  {dia}
                </Text>
              ))}
            </View>

            <View className="mt-2 flex-row flex-wrap">
              {celdasDelMes(visible.anio, visible.mes).map((dia, indice) => {
                if (dia === null) {
                  return <View key={`vacio-${indice}`} style={{ width: '14.2857%' }} />;
                }

                const fecha = fechaISO(visible.anio, visible.mes, dia);
                const esFutura = fecha > maximo;
                const esSeleccionada = fecha === value;
                const esHoy = fecha === maximo;

                return (
                  <View key={fecha} style={{ width: '14.2857%' }} className="items-center py-1">
                    <TouchableOpacity
                      onPress={() => seleccionar(dia)}
                      disabled={esFutura}
                      accessibilityRole="button"
                      accessibilityLabel={`${dia} de ${MESES[visible.mes - 1]} de ${visible.anio}`}
                      className="h-9 w-9 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: esSeleccionada ? accentColor : undefined,
                        borderColor: esHoy && !esSeleccionada ? accentColor : undefined,
                        borderWidth: esHoy && !esSeleccionada ? 1 : undefined,
                      }}>
                      <Text
                        className="text-sm"
                        style={{
                          color: esSeleccionada
                            ? onAccentColor
                            : esFutura
                              ? disabledColor
                              : textColor,
                          fontWeight: esSeleccionada ? '700' : undefined,
                        }}>
                        {dia}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>

            <View
              className="mt-4 flex-row items-center justify-between border-t pt-4"
              style={{ borderColor }}>
              <TouchableOpacity
                onPress={seleccionarHoy}
                accessibilityRole="button"
                className="rounded-lg px-3 py-2"
                style={{ backgroundColor: accentSoft }}>
                <Text className="font-semibold" style={{ color: accentColor }}>
                  Hoy
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setAbierto(false)}
                accessibilityRole="button"
                className="rounded-lg px-3 py-2">
                <Text className="font-semibold" style={{ color: mutedColor }}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
