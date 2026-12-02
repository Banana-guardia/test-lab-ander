import { executeWhatsAppBotAction } from '../../server/courtesy-bot-core.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const rawAction = Array.isArray(req.query?.action)
    ? req.query.action[0]
    : req.query?.action ||
      String(req.url || '')
        .replace(/^\/api\/whatsapp\/?/, '')
        .split('?')[0];

  let payload = {};
  if (req.body) {
    if (typeof req.body === 'string') {
      try {
        payload = JSON.parse(req.body);
      } catch {
        res.status(400).json({ success: false, error: 'JSON inválido en el cuerpo de la petición' });
        return;
      }
    } else {
      payload = req.body;
    }
  }

  try {
    const result = await executeWhatsAppBotAction(rawAction, req.method, payload);
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err?.message || 'Error al comunicar con el Bot de WhatsApp'
    });
  }
}
