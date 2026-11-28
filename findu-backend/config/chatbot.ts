export const MODELO_CHATBOT = 'gemini-3.5-flash-lite';
export const CHATBOT_MAX_OUTPUT_TOKENS = 256;
export const CHATBOT_LIMITE_GENERACION_MS = 6000;
export const CHATBOT_LIMITE_EMBEDDING_MS = 6000;
export const CHATBOT_LIMITE_CONSULTA_MS = 2000;
export const CHATBOT_PRESUPUESTO_MS = 15000;
export const ESQUEMA_RESPUESTA_CHATBOT = Object.freeze({
  type: 'OBJECT',
  anyOf: [
    {
      type: 'OBJECT',
      properties: {
        accion: { type: 'STRING', enum: ['orientar'] },
        tema: {
          type: 'STRING',
          enum: ['uso_findu', 'reportar_perdido', 'reportar_encontrado', 'no_soportado'],
        },
        respuesta: { type: 'STRING' },
      },
      required: ['accion', 'tema', 'respuesta'],
    },
    {
      type: 'OBJECT',
      properties: {
        accion: { type: 'STRING', enum: ['aclarar'] },
        faltante: { type: 'STRING', enum: ['tipo', 'descripcion'] },
        respuesta: { type: 'STRING' },
      },
      required: ['accion', 'faltante', 'respuesta'],
    },
    {
      type: 'OBJECT',
      properties: {
        accion: { type: 'STRING', enum: ['buscar'] },
        tipo_busqueda: { type: 'STRING', enum: ['perdido', 'encontrado'] },
        consulta: { type: 'STRING' },
      },
      required: ['accion', 'tipo_busqueda', 'consulta'],
    },
  ],
});

export interface ConfiguracionChatbot {
  readonly habilitado: boolean;
  readonly apiKey: string | null;
  readonly modelo: typeof MODELO_CHATBOT;
  readonly maxOutputTokens: typeof CHATBOT_MAX_OUTPUT_TOKENS;
}

export function cargarConfiguracionChatbot(
  entorno: NodeJS.ProcessEnv = process.env,
): Readonly<ConfiguracionChatbot> {
  const apiKey = entorno.GEMINI_CHAT_API_KEY?.trim() || null;
  return Object.freeze({
    habilitado: apiKey !== null,
    apiKey,
    modelo: MODELO_CHATBOT,
    maxOutputTokens: CHATBOT_MAX_OUTPUT_TOKENS,
  });
}
