// Fail-closed: toda la suite se ejecuta únicamente contra la BD aislada de Spec 014.
// Este archivo se carga mediante Jest setupFiles antes de los módulos que importan Pool.
const BASE_DE_PRUEBAS = 'findu_pruebas_014';

if (process.env.DB_NAME !== BASE_DE_PRUEBAS) {
  throw new Error('Preflight de pruebas rechazado: destino de BD no autorizado');
}
