/**
 * Cloudflare Pages Function — Proxy Oficial del Bot de WhatsApp (Baileys en Oracle Cloud)
 * Ruta automática en Cloudflare Pages: /api/whatsapp/:action
 *
 * Usa automáticamente:
 * - `fetch()` estándar si `env.WHATSAPP_BOT_URL` apunta a un dominio HTTPS/puerto estándar (ej. Cloudflare Tunnel).
 * - `cloudflare:sockets` (`connect()` TCP HTTP/1.1) si apunta a la IP pública + puerto no estándar
 *   (por defecto `http://193.122.218.65:3000/send-message`), evitando Error 1003 y el recorte del puerto 3000.
 */

import { connect } from 'cloudflare:sockets';
import {
  executeWhatsAppBotAction,
  buildRawHttp1Request,
  parseRawHttp1Response,
  defaultFetchTransport
} from '../../../server/courtesy-bot-core.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8'
};

function isRawIpOrCustomPort(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname;
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const isIpv6 = host.includes(':');
  const isHttps = parsed.protocol === 'https:';
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
  const isCustomPort = (isHttps && port !== 443) || (!isHttps && port !== 80);
  return isIpv4 || isIpv6 || isCustomPort;
}

async function rawSocketHttpTransport({ method = 'GET', url, headers = {}, body = '', timeoutMs = 15000 }) {
  const parsed = new URL(url);
  const isHttps = parsed.protocol === 'https:';
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;

  const socket = connect(
    { hostname: parsed.hostname, port },
    { secureTransport: isHttps ? 'on' : 'off' }
  );

  let timeoutId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      try {
        socket.close();
      } catch {}
      const err = new Error(`Timeout (${timeoutMs}ms) esperando respuesta TCP de ${parsed.hostname}:${port}`);
      err.code = 'TIMEOUT';
      reject(err);
    }, timeoutMs);
  });

  const ioPromise = (async () => {
    const requestBytes = buildRawHttp1Request({ method, url, headers, body });
    const writer = socket.writable.getWriter();
    await writer.write(requestBytes);
    // Liberar el lock sin cerrar (evita enviar TCP FIN prematuro antes de que Express/Baileys responda)
    writer.releaseLock();

    const reader = socket.readable.getReader();
    const chunks = [];
    let totalBytes = 0;
    const MAX_RESPONSE_BYTES = 1024 * 1024;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) break;
      }
    }
    reader.releaseLock();

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return parseRawHttp1Response(merged);
  })();

  try {
    const result = await Promise.race([ioPromise, timeoutPromise]);
    clearTimeout(timeoutId);
    try {
      await socket.close();
    } catch {}
    return result;
  } catch (err) {
    clearTimeout(timeoutId);
    try {
      await socket.close();
    } catch {}
    throw err;
  }
}

function createCloudflareHttpTransport() {
  return async (reqOpts) => {
    if (isRawIpOrCustomPort(reqOpts.url)) {
      return rawSocketHttpTransport(reqOpts);
    }
    return defaultFetchTransport(reqOpts);
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const rawParam = params?.action;
  const action = Array.isArray(rawParam)
    ? rawParam.join('/')
    : String(
        rawParam ||
          new URL(request.url).pathname.replace(/^\/api\/whatsapp\/?/, '')
      ).replace(/^\/+|\/+$/g, '');

  let payload = {};
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const rawBody = await request.text();
    if (rawBody.trim()) {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return new Response(
          JSON.stringify({ success: false, error: 'JSON inválido en el cuerpo de la petición' }),
          { status: 400, headers: CORS_HEADERS }
        );
      }
    }
  }

  try {
    const origin = new URL(request.url).origin;
    const result = await executeWhatsAppBotAction(action, request.method, payload, {
      env,
      defaultOrigin: origin,
      httpTransport: createCloudflareHttpTransport(),
      transportName: 'cloudflare-sockets'
    });

    return new Response(JSON.stringify(result.body), {
      status: result.statusCode,
      headers: CORS_HEADERS
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Error al comunicar con el Bot de WhatsApp desde Cloudflare'
      }),
      { status: 502, headers: CORS_HEADERS }
    );
  }
}
