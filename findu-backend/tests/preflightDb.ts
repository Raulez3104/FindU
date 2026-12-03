const BASE_DE_PRUEBAS = 'findu_pruebas_012';

if (process.env.DB_NAME !== BASE_DE_PRUEBAS) {
  throw new Error('Preflight de pruebas rechazado: destino de BD no autorizado');
}
