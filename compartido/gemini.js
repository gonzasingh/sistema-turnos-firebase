// Gemini por su API REST. Cada negocio usa su propia clave de Google AI Studio.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const MODELOS = {
  'gemini-3.8-flash': 'Gemini 3.8 Flash: entiende mejor, recomendado',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite: más rápido y económico'
};
export const MODELO_BASE = 'gemini-3.8-flash';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function problemaDeGemini(estado, detalle = '') {
  if (estado === 400 && /api key/i.test(detalle)) return 'La clave de Gemini no es válida. Copiala de nuevo desde Google AI Studio.';
  if (estado === 401 || estado === 403) return 'Gemini rechazó la clave. Revisá que esté activa en Google AI Studio.';
  if (estado === 404) return 'Ese modelo de Gemini ya no está disponible. Elegí otro en la configuración del asistente.';
  if (estado === 429) return 'Se llegó al límite de uso de Gemini por ahora. Se libera solo o podés pasar a un plan pago de Google.';
  return 'Gemini no respondió. Probá de nuevo en un rato.';
}

async function fallo(respuesta) {
  const cuerpo = await respuesta.json().catch(() => ({}));
  const detalle = cuerpo?.error?.message ?? '';
  return Object.assign(new Error(problemaDeGemini(respuesta.status, detalle)), { estado: respuesta.status, detalle });
}

export async function verificarClave(clave, { pedir = fetch } = {}) {
  const respuesta = await pedir(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': clave } });
  if (!respuesta.ok) throw await fallo(respuesta);
  const { models = [] } = await respuesta.json();
  return models.map((m) => m.name?.replace('models/', '')).filter(Boolean);
}

// modelo({ clave, modelo, sistema, contenidos, herramientas }) devuelve el contenido que armó Gemini.
export const crearGemini =
  ({ pedir = fetch, pausa = 1500 } = {}) =>
  async ({ clave, modelo = MODELO_BASE, sistema, contenidos, herramientas }) => {
    const cuerpo = {
      systemInstruction: { parts: [{ text: sistema }] },
      contents: contenidos,
      ...(herramientas?.length ? { tools: [{ functionDeclarations: herramientas }] } : {}),
      generationConfig: { maxOutputTokens: 4096 }
    };
    for (let intento = 0; ; intento += 1) {
      const respuesta = await pedir(`${BASE}/models/${modelo}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
        body: JSON.stringify(cuerpo)
      });
      if (respuesta.ok) {
        const { candidates = [] } = await respuesta.json();
        return candidates[0]?.content ?? { role: 'model', parts: [] };
      }
      const error = await fallo(respuesta);
      if (intento >= 2 || ![429, 500, 503].includes(error.estado)) throw error;
      await esperar(pausa * (intento + 1));
    }
  };
