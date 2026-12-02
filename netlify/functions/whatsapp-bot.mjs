import { executeWhatsAppBotAction } from '../../server/courtesy-bot-core.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8'
};

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: CORS_HEADERS,
      body: ''
    };
  }

  const rawPath = String(event.path || '');
  const action = rawPath
    .replace(/^\/\.netlify\/functions\/whatsapp-bot\/?/, '')
    .replace(/^\/api\/whatsapp\/?/, '')
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '');

  let payload = {};
  if (event.body) {
    try {
      payload = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    } catch {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ success: false, error: 'JSON inválido en el cuerpo de la petición' })
      };
    }
  }

  try {
    const result = await executeWhatsAppBotAction(action, event.httpMethod, payload);
    return {
      statusCode: result.statusCode,
      headers: CORS_HEADERS,
      body: JSON.stringify(result.body)
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: false,
        error: err?.message || 'Error al comunicar con el Bot de WhatsApp'
      })
    };
  }
}
