import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

import {
  handleWompiWebhookRequest,
  handleGenerateWompiSignature,
  handlePortalPaymentNotificationsRoute,
  handleSolicitudesRoute,
  handlePublicAthleteLookupRoute
} from './server/wompi-webhook.js';
import { handleMoraAndWhatsAppRoutes } from './server/whatsapp-mora.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const THEME_UPLOADS_DIR = path.join(__dirname, 'public', 'uploads', 'themes');

function handleThemeAssetUpload(req, res) {
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Método no permitido' }));
    return;
  }

  let body = '';
  const MAX_BYTES = 10 * 1024 * 1024;
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > MAX_BYTES) {
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Archivo demasiado grande (máx 10MB)' }));
      req.destroy();
    }
  });
  req.on('end', () => {
    try {
      const parsed = JSON.parse(body || '{}');
      const dataUrl = String(parsed.dataUrl || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,(.+)$/i);
      if (!match) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Formato de imagen inválido' }));
        return;
      }
      const extMap = { png: '.png', jpeg: '.jpg', jpg: '.jpg', webp: '.webp', gif: '.gif', 'svg+xml': '.svg' };
      const ext = extMap[match[1].toLowerCase()] || '.jpg';
      const safeBase = String(parsed.fileName || 'asset')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .slice(0, 40) || 'asset';
      const finalName = `${safeBase}-${Date.now()}${ext}`;
      fs.mkdirSync(THEME_UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(path.join(THEME_UPLOADS_DIR, finalName), Buffer.from(match[2], 'base64'));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, url: `/uploads/themes/${finalName}` }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error guardando imagen' }));
    }
  });
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const cleanPath = (req.url || '').split('?')[0];

  // 0. Subida y servicio de imágenes para el Catálogo de Temas (Marketing)
  if (cleanPath === '/api/themes/upload') {
    handleThemeAssetUpload(req, res);
    return;
  }

  if (cleanPath.startsWith('/uploads/themes/')) {
    const safeFile = path.basename(cleanPath);
    const fullPath = path.join(THEME_UPLOADS_DIR, safeFile);
    if (fs.existsSync(fullPath)) {
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }
  }

  // 1. Endpoint Wompi: Generación segura de firma de integridad SHA-256 (POST /api/pagos/generar-firma)
  if (cleanPath === '/api/pagos/generar-firma') {
    handleGenerateWompiSignature(req, res);
    return;
  }

  // 1A. Endpoint privado de búsqueda filtrada de afiliados (GET /api/pagos/buscar-afiliado?q=...)
  if (cleanPath === '/api/pagos/buscar-afiliado') {
    handlePublicAthleteLookupRoute(req, res);
    return;
  }

  // 1B. Endpoints de Notificaciones de Pago desde Portales Públicos
  if (
    cleanPath === '/api/pagos/notificar' ||
    cleanPath === '/api/pagos/notificaciones' ||
    cleanPath === '/api/pagos/stream'
  ) {
    handlePortalPaymentNotificationsRoute(req, res);
    return;
  }

  // 1C. Endpoint de Solicitudes de Inscripción (+ stream SSE y configuración de WhatsApp de alertas)
  if (
    cleanPath === '/api/solicitudes' ||
    cleanPath === '/api/solicitudes/stream' ||
    cleanPath === '/api/solicitudes/config'
  ) {
    handleSolicitudesRoute(req, res);
    return;
  }

  // 2. Endpoint Wompi: Recepción de Webhook de transacciones (POST /api/pagos/webhook-wompi y /api/wompi/*)
  if (
    cleanPath === '/api/pagos/webhook-wompi' ||
    req.url.startsWith('/api/wompi')
  ) {
    handleWompiWebhookRequest(req, res);
    return;
  }

  // Rutas de API para Detección de Cartera en Mora y Bot de WhatsApp (Baileys)
  if (req.url.startsWith('/api/cartera/morosos') || req.url.startsWith('/api/whatsapp/')) {
    handleMoraAndWhatsAppRoutes(req, res);
    return;
  }

  // Redirigir al portal oficial único en React (PortalPagosWompi), preservando host para celulares en red local
  const reqHost = String(req.headers.host || 'localhost').split(':')[0] || 'localhost';
  res.writeHead(302, { Location: `http://${reqHost}:5173/pagos` });
  res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`API & static server running at http://localhost:${PORT}/`);
});
