/**
 * Núcleo liviano, 100% Web-standard (sin dependencias de Node `fs`/`process`)
 * para despachar todos los mensajes automáticos vía Bot de WhatsApp (Baileys en Oracle Cloud)
 * desde Cloudflare Pages Functions (`functions/api/whatsapp/[[action]].js`),
 * Netlify Functions (`netlify/functions/whatsapp-bot.mjs`) y Vercel (`api/whatsapp/[action].js`).
 *
 * Soporta:
 * - GET  /api/whatsapp/ping
 * - POST /api/whatsapp/enviar-asignacion-cortesia
 * - POST /api/whatsapp/enviar-inscripcion-cortesia
 * - POST /api/whatsapp/cobro-mora-individual
 * - POST /api/whatsapp/cobro-mora-masivo
 */

const DEFAULT_BAILEYS_BASE_URL = 'http://193.122.218.65:3000';

const PLAN_PRICES_COP = {
  'plan básico': 120000,
  'plan basico': 120000,
  basico: 120000,
  'plan alfa': 150000,
  alfa: 150000,
  'plan beta': 180000,
  beta: 180000,
  'plan family': 120000,
  family: 120000,
  'plan plus': 200000,
  plus: 200000
};

const PLAN_BASICO_WOMPI_LINK = 'https://checkout.nequi.wompi.co/l/VPOS_1Bc0Ii';

function getSafeProcessEnv() {
  try {
    if (typeof process !== 'undefined' && process && process.env) {
      return process.env;
    }
  } catch {}
  return {};
}

export function resolveBotUrls(env = {}) {
  const procEnv = getSafeProcessEnv();
  const baseUrl = String(
    env?.WHATSAPP_BOT_BASE_URL || procEnv.WHATSAPP_BOT_BASE_URL || DEFAULT_BAILEYS_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const botUrl = String(
    env?.WHATSAPP_BOT_URL || procEnv.WHATSAPP_BOT_URL || `${baseUrl}/send-message`
  ).trim();
  return { baseUrl, botUrl };
}

export const BAILEYS_BASE_URL = resolveBotUrls().baseUrl;
export const BAILEYS_BOT_URL = resolveBotUrls().botUrl;

export function sanitizePhone(rawPhone) {
  if (rawPhone === undefined || rawPhone === null) return '';
  let digits = String(rawPhone).replace(/\D/g, '').trim();
  if (!digits) return '';
  if (digits.startsWith('0057')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('573')) {
    return digits;
  }
  if (digits.length === 10) {
    return `57${digits}`;
  }
  return digits;
}

export function formatCourtesyDateEs(rawDate) {
  const value = String(rawDate || '').trim();
  if (!value) return '';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  const [, y, m, d] = match;
  const parsed = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(parsed);
}

export function buildCourtesyAssignmentMessage({
  nombre,
  grupo,
  horario,
  fechaClase,
  sede,
  nivel,
  entrenador
}) {
  const safeName = String(nombre || 'Deportista').trim();
  const safeGroup = String(grupo || 'Clase de Cortesía').trim();
  const safeSchedule = String(horario || 'Por confirmar').trim();
  const safeSede = String(sede || 'Parque del Country Sur').trim();
  const formattedDate = formatCourtesyDateEs(fechaClase);

  const lines = [
    `🏐 *CLUB DE VOLEIBOL SOUL — #estilosoul*`,
    ``,
    `¡Hola *${safeName}*! Tu clase de cortesía gratuita ya quedó agendada. 🙌`,
    ``,
    `📋 *Detalles de tu clase asignada:*`,
    `• *Clase / Grupo:* ${safeGroup}`,
    `• *Horario:* ${safeSchedule}`
  ];

  if (formattedDate) {
    lines.push(`• *Fecha:* ${formattedDate}`);
  }
  lines.push(`• *Sede:* ${safeSede}`);
  if (nivel) {
    lines.push(`• *Nivel / Categoría:* ${String(nivel).trim()}`);
  }
  if (entrenador) {
    lines.push(`• *Entrenador:* ${String(entrenador).trim()}`);
  }

  lines.push(
    ``,
    `Te recomendamos llegar 10 minutos antes con ropa deportiva cómoda, tenis adecuados e hidratación.`,
    `Si tienes alguna novedad o necesitas reprogramar, escríbenos por este mismo medio. ¡Te esperamos en cancha! 🏐✨`
  );

  return lines.join('\n');
}

export function buildCourtesyEnrollmentMessage({
  nombre,
  nivel,
  tiempoEntrenando,
  grupoTomado,
  linkInscripcion
}) {
  const safeName = String(nombre || 'Deportista').trim();
  const resolvedLink = String(linkInscripcion || 'https://soul-volley.pages.dev/inscripcion').trim();
  const groupLine = grupoTomado ? ` en el grupo *${grupoTomado}*` : '';
  const levelLine = nivel
    ? `\n🎯 *Categoría sugerida:* ${nivel}${tiempoEntrenando ? ` (${tiempoEntrenando})` : ''}`
    : '';

  return (
    `🏐 *CLUB DE VOLEIBOL SOUL — #estilosoul*\n\n` +
    `¡Hola *${safeName}*! Qué alegría haberte tenido en tu clase de cortesía${groupLine}. 🙌\n\n` +
    `Esperamos que hayas disfrutado el entrenamiento en cancha.${levelLine}\n\n` +
    `Si deseas continuar tu proceso deportivo y hacer parte oficial de la familia SOUL (inscripción *$120.000 COP* — incluye uniforme y afiliación anual), completa tu ficha de inscripción aquí:\n\n` +
    `🔗 *Formulario oficial de inscripción:*\n${resolvedLink}\n\n` +
    `Si tienes alguna duda sobre horarios o planes, escríbenos por este mismo medio. ¡Te esperamos en el próximo entrenamiento! 🏐✨`
  );
}

function resolveWompiLink(planName) {
  const s = String(planName || '').toLowerCase().trim();
  if (s.includes('básico') || s.includes('basico')) {
    return PLAN_BASICO_WOMPI_LINK;
  }
  return '';
}

function resolveDueDate(data = {}, today = new Date()) {
  const raw = String(data.fechaVencimiento || data.dueDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const dueObj = day > 5 ? new Date(year, month, 5) : new Date(year, month - 1, 5);
  return `${dueObj.getFullYear()}-${String(dueObj.getMonth() + 1).padStart(2, '0')}-${String(dueObj.getDate()).padStart(2, '0')}`;
}

function calculateDaysOverdue(fechaVencimiento, today = new Date()) {
  const parts = String(fechaVencimiento || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 1;
  const dueUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.floor((todayUtc - dueUtc) / 86400000);
  return diff > 0 ? diff : 1;
}

function resolvePlanPrice(data = {}) {
  const explicit = Number(data.valorTotalPlan || 0);
  if (explicit > 0) return explicit;
  const key = String(data.plan || 'Plan Alfa').toLowerCase().trim();
  return PLAN_PRICES_COP[key] || 150000;
}

export function buildOverdueMessage({
  nombres,
  concepto,
  valorPendiente,
  valorAbonado,
  valorTotalPlan,
  fechaVencimiento,
  diasMora,
  linkPago,
  esPagoParcial
}) {
  const fmt = (n) => Number(n || 0).toLocaleString('es-CO');
  const diasTexto = diasMora === 1 ? '1 día' : `${diasMora} días`;

  if (esPagoParcial) {
    return (
      `🏐 *CLUB DE VOLEIBOL SOUL*\n` +
      `_Recordatorio de Saldo Pendiente (Pago Parcial)_\n\n` +
      `Hola *${nombres}*, esperamos que te encuentres muy bien.\n\n` +
      `Te escribimos desde la administración de *Soul Volley Club* para confirmar que tenemos registrado tu abono parcial y recordarte el saldo restante pendiente para completar tu mensualidad:\n\n` +
      `📋 *Concepto:* ${concepto}\n` +
      `🏷️ *Valor total del plan:* $${fmt(valorTotalPlan)} COP\n` +
      (valorAbonado > 0 ? `✅ *Abono registrado:* $${fmt(valorAbonado)} COP\n` : '') +
      `💳 *Saldo restante por pagar:* $${fmt(valorPendiente)} COP\n` +
      `📅 *Fecha límite de pago:* ${fechaVencimiento}\n\n` +
      (linkPago
        ? `🔗 *Paga tu saldo restante en línea aquí (Wompi / Nequi / PSE):*\n${linkPago}\n\n` +
          `Te agradecemos realizar el pago a través del enlace anterior y enviarnos el soporte por este medio para actualizar tu estado a *Al día*.\n\n`
        : `Te agradecemos realizar el pago a través de nuestros canales autorizados (Transferencia Bancolombia / Nequi / Efectivo) y enviarnos el soporte por este medio para actualizar tu estado a *Al día*.\n\n`) +
      `_Si ya completaste el pago recientemente, por favor haz caso omiso a este mensaje y compártenos el comprobante._\n\n` +
      `¡Muchas gracias por tu compromiso con el club! 💜🏐`
    );
  }

  return (
    `🏐 *CLUB DE VOLEIBOL SOUL*\n` +
    `_Notificación Administrativa de Cartera en Mora_\n\n` +
    `Hola *${nombres}*, esperamos que te encuentres muy bien.\n\n` +
    `Te escribimos de manera atenta desde la administración de *Soul Volley Club* para recordarte que a la fecha tu pago se encuentra pendiente:\n\n` +
    `📋 *Concepto:* ${concepto}\n` +
    `💳 *Valor pendiente:* $${fmt(valorPendiente)} COP\n` +
    `📅 *Fecha de vencimiento:* ${fechaVencimiento}\n` +
    `⏳ *Tiempo en mora:* ${diasTexto}\n\n` +
    (linkPago
      ? `🔗 *Paga tu mensualidad en línea aquí (Wompi / Nequi / PSE):*\n${linkPago}\n\n` +
        `Te agradecemos realizar tu pago a través del enlace oficial anterior y enviarnos el soporte por este medio para actualizar tu estado a *Al día*.\n\n`
      : `Te agradecemos realizar tu pago a través de nuestros canales autorizados (Transferencia Bancolombia / Nequi / Efectivo) y enviarnos el soporte por este medio para actualizar tu estado a *Al día*.\n\n`) +
    `_Si ya realizaste el pago recientemente, por favor haz caso omiso a este mensaje y compártenos el comprobante._\n\n` +
    `¡Muchas gracias por tu puntualidad y compromiso con el club! 💜🏐`
  );
}

/**
 * Helpers HTTP/1.1 puros sobre Uint8Array (sin Buffer de Node) para que Cloudflare Pages Functions
 * pueda hablar directamente con IPs públicas y puertos no estándar (como `193.122.218.65:3000`)
 * usando `cloudflare:sockets` sin sufrir Error 1003 ni recorte del puerto 3000.
 */
export function buildRawHttp1Request({ method = 'GET', url, headers = {}, body = '' }) {
  const parsed = new URL(url);
  const pathWithQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;
  const hostHeader = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  const encoder = new TextEncoder();
  const bodyBytes = body ? encoder.encode(body) : new Uint8Array(0);

  const lines = [`${String(method).toUpperCase()} ${pathWithQuery} HTTP/1.1`, `Host: ${hostHeader}`];
  const headerKeysLower = new Set();
  for (const [k, v] of Object.entries(headers || {})) {
    if (v === undefined || v === null) continue;
    lines.push(`${k}: ${v}`);
    headerKeysLower.add(k.toLowerCase());
  }
  if (bodyBytes.byteLength > 0 && !headerKeysLower.has('content-length')) {
    lines.push(`Content-Length: ${bodyBytes.byteLength}`);
  }
  if (!headerKeysLower.has('connection')) {
    lines.push('Connection: close');
  }
  lines.push('', '');

  const headerBytes = encoder.encode(lines.join('\r\n'));
  const combined = new Uint8Array(headerBytes.byteLength + bodyBytes.byteLength);
  combined.set(headerBytes, 0);
  combined.set(bodyBytes, headerBytes.byteLength);
  return combined;
}

function concatUint8Arrays(chunks) {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

function decodeChunkedBytes(bodyBytes) {
  const out = [];
  let pos = 0;
  const len = bodyBytes.byteLength;
  while (pos < len) {
    let lineEnd = -1;
    for (let i = pos; i < len - 1; i++) {
      if (bodyBytes[i] === 13 && bodyBytes[i + 1] === 10) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd === -1) break;
    const sizeStr = new TextDecoder().decode(bodyBytes.subarray(pos, lineEnd)).split(';')[0].trim();
    const chunkSize = parseInt(sizeStr, 16);
    if (Number.isNaN(chunkSize) || chunkSize <= 0) break;
    const dataStart = lineEnd + 2;
    const dataEnd = Math.min(len, dataStart + chunkSize);
    out.push(bodyBytes.subarray(dataStart, dataEnd));
    pos = dataEnd + 2;
  }
  return concatUint8Arrays(out);
}

export function parseRawHttp1Response(rawBytes) {
  let sepIdx = -1;
  for (let i = 0; i <= rawBytes.byteLength - 4; i++) {
    if (
      rawBytes[i] === 13 &&
      rawBytes[i + 1] === 10 &&
      rawBytes[i + 2] === 13 &&
      rawBytes[i + 3] === 10
    ) {
      sepIdx = i;
      break;
    }
  }

  const decoder = new TextDecoder('utf-8');
  if (sepIdx === -1) {
    const rawText = decoder.decode(rawBytes);
    throw new Error(`Respuesta HTTP incompleta desde servidor Oracle: ${rawText.slice(0, 200)}`);
  }

  const headerText = decoder.decode(rawBytes.subarray(0, sepIdx));
  const headerLines = headerText.split('\r\n');
  const statusLine = headerLines[0] || '';
  const statusMatch = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})\s*(.*)$/i);
  const status = statusMatch ? Number(statusMatch[1]) : 502;
  const statusText = statusMatch ? statusMatch[2].trim() : '';

  const headers = {};
  for (let i = 1; i < headerLines.length; i++) {
    const colon = headerLines[i].indexOf(':');
    if (colon > 0) {
      const k = headerLines[i].slice(0, colon).trim().toLowerCase();
      const v = headerLines[i].slice(colon + 1).trim();
      headers[k] = v;
    }
  }

  let bodyBytes = rawBytes.subarray(sepIdx + 4);
  if ((headers['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
    bodyBytes = decodeChunkedBytes(bodyBytes);
  }
  const bodyText = decoder.decode(bodyBytes);
  return { status, statusText, headers, bodyText, ok: status >= 200 && status < 300 };
}

export async function defaultFetchTransport({ method = 'GET', url, headers = {}, body, timeoutMs = 15000 }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    const bodyText = await response.text();
    return {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      bodyText
    };
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function dispatchToBaileysBot(telefono, message, options = {}) {
  const { botUrl } = resolveBotUrls(options.env);
  const transport = options.httpTransport || defaultFetchTransport;
  const cleanNumber = sanitizePhone(telefono);
  const timeoutMs = options.timeoutMs || 15000;

  const requestBody = JSON.stringify({
    number: cleanNumber,
    phone: cleanNumber,
    to: cleanNumber,
    jid: `${cleanNumber}@s.whatsapp.net`,
    message,
    text: message
  });

  try {
    const response = await transport({
      method: 'POST',
      url: botUrl,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json'
      },
      body: requestBody,
      timeoutMs
    });

    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status} (${response.statusText || 'Error'}) desde Bot Oracle (${botUrl}): ${response.bodyText || 'Sin detalle en la respuesta'}`
      );
    }

    let parsed = null;
    try {
      parsed = JSON.parse(response.bodyText);
    } catch {
      parsed = { raw: response.bodyText };
    }

    return {
      ok: true,
      status: response.status,
      botResponse: parsed
    };
  } catch (err) {
    const causeCode = err?.cause?.code || err?.code || '';
    const isTimeout =
      err?.name === 'AbortError' ||
      causeCode === 20 ||
      causeCode === 'ABORT_ERR' ||
      causeCode === 'TIMEOUT' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      String(err?.message || '').toLowerCase().includes('timeout') ||
      String(err?.message || '').includes('aborted');

    if (isTimeout) {
      throw new Error(
        `Timeout (${timeoutMs / 1000}s) intentando conectar con el servidor del Bot (${botUrl}). Verifica que Baileys esté activo (pm2 status) y el puerto 3000 abierto.`
      );
    }
    if (
      String(err?.message || '').includes('fetch failed') ||
      causeCode === 'ECONNREFUSED' ||
      causeCode === 'EHOSTUNREACH'
    ) {
      throw new Error(
        `Fallo de red (${causeCode || 'fetch failed'}) hacia ${botUrl}. El servidor del Bot rechazó la conexión o está apagado.`
      );
    }
    throw err;
  }
}

export async function pingBaileysOracleServer(options = {}) {
  const { baseUrl, botUrl } = resolveBotUrls(options.env);
  const transport = options.httpTransport || defaultFetchTransport;
  const startMs = Date.now();

  try {
    // Probamos OPTIONS /send-message para verificar que el endpoint real de envío existe y responde (HTTP 200)
    const response = await transport({
      method: 'OPTIONS',
      url: botUrl,
      headers: { Accept: '*/*' },
      timeoutMs: 8000
    });
    const latencyMs = Date.now() - startMs;
    const bodyText = String(response.bodyText || '').slice(0, 400);

    return {
      ok: true,
      reachable: true,
      endpoint: botUrl,
      targetUrl: botUrl,
      httpStatus: response.status,
      statusText: response.statusText,
      latencyMs,
      responseText: bodyText,
      responseBody: bodyText,
      transport: options.transportName || 'fetch',
      diagnosis: `Conexión exitosa con el Bot Oracle (${botUrl}) en ${latencyMs}ms (HTTP ${response.status}). Si un envío falla con HTTP 500/503, verifica en el VPS (pm2 logs) que el QR de WhatsApp siga vinculado.`
    };
  } catch (err) {
    const latencyMs = Date.now() - startMs;
    const rawCode = err?.cause?.code || err?.code;
    const isAbortTimeout =
      err?.name === 'AbortError' ||
      rawCode === 20 ||
      rawCode === 'ABORT_ERR' ||
      rawCode === 'TIMEOUT' ||
      rawCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      String(err?.message || '').toLowerCase().includes('timeout') ||
      String(err?.message || '').includes('aborted');
    const causeCode = isAbortTimeout ? 'TIMEOUT' : rawCode || 'NETWORK_ERROR';
    const causeDetail = isAbortTimeout
      ? `Timeout tras ${latencyMs}ms sin respuesta de ${baseUrl}`
      : err?.cause?.message || err?.message || 'Error desconocido';

    const diagnosis =
      causeCode === 'TIMEOUT'
        ? `Timeout (${latencyMs}ms): El servidor del Bot (${baseUrl}) no respondió. Verifica que Baileys esté activo (pm2 status) y el puerto 3000 abierto.`
        : causeCode === 'ECONNREFUSED'
        ? `Conexión rechazada (ECONNREFUSED): El proceso del Bot Baileys en el puerto 3000 está detenido.`
        : `Error de red (${causeCode}): ${causeDetail}`;

    return {
      ok: false,
      reachable: false,
      endpoint: botUrl,
      targetUrl: botUrl,
      httpStatus: null,
      latencyMs,
      errorCode: String(causeCode),
      error: diagnosis,
      diagnosis
    };
  }
}

async function handleCobroIndividual(payload = {}, options = {}) {
  const resolvedId = String(payload.deportistaId || payload.athlete?.id || '').trim();
  const data = { ...(payload.athlete || {}), ...(payload.athlete ? {} : payload) };
  const nombres = String(data.name || data.nombres || 'Deportista SOUL').trim();
  const rawPhone = data.telefono || data.celular || data.whatsapp || data.phone || '';
  const telefono = sanitizePhone(rawPhone);

  if (!telefono || telefono.length < 10) {
    return {
      statusCode: 400,
      body: {
        success: false,
        error: `El deportista "${nombres}" no tiene un número de WhatsApp válido (valor actual: "${rawPhone || 'vacío'}").`
      }
    };
  }

  const today = new Date();
  const fechaVencimiento = resolveDueDate(data, today);
  const diasMora = calculateDaysOverdue(fechaVencimiento, today);
  const valorTotalPlan = resolvePlanPrice(data);
  const rawEstado = String(data.financialStatus || data.estado_pago || '').toLowerCase();
  const esPagoParcial = rawEstado.includes('parcial');
  const valorPendiente =
    data.valorPendiente !== undefined && data.valorPendiente !== null && Number(data.valorPendiente) > 0
      ? Number(data.valorPendiente)
      : valorTotalPlan;
  const valorAbonado =
    data.valorAbonado !== undefined && data.valorAbonado !== null
      ? Number(data.valorAbonado)
      : esPagoParcial
      ? Math.max(0, valorTotalPlan - valorPendiente)
      : 0;
  const planName = String(data.plan || 'Plan Alfa').trim();
  const concepto = String(
    data.concepto || data.conceptoCobro || `Mensualidad - ${planName}`
  ).trim();
  const linkPago = concepto.toLowerCase().includes('torneo') ? '' : resolveWompiLink(planName);

  const message =
    payload.customMessage && String(payload.customMessage).trim()
      ? String(payload.customMessage).trim()
      : buildOverdueMessage({
          nombres,
          concepto,
          valorPendiente,
          valorAbonado,
          valorTotalPlan,
          fechaVencimiento,
          diasMora,
          linkPago,
          esPagoParcial
        });

  const botResult = await dispatchToBaileysBot(telefono, message, options);
  const sentAtISO = new Date().toISOString();

  return {
    statusCode: 200,
    body: {
      success: true,
      deportistaId: resolvedId,
      nombres,
      telefono,
      valorPendiente,
      fechaVencimiento,
      diasMora,
      concepto,
      ultimoRecordatorioEnviado: sentAtISO,
      mensajeEnviado: message,
      botResult
    }
  };
}

export async function executeWhatsAppBotAction(action, method, payload = {}, options = {}) {
  const cleanAction = String(action || '').replace(/^\/+|\/+$/g, '');
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET' && cleanAction === 'ping') {
    const pingResult = await pingBaileysOracleServer(options);
    return {
      statusCode: pingResult.reachable ? 200 : 502,
      body: pingResult
    };
  }

  if (upperMethod === 'POST' && cleanAction === 'cobro-mora-individual') {
    return handleCobroIndividual(payload, options);
  }

  if (upperMethod === 'POST' && cleanAction === 'cobro-mora-masivo') {
    const morosos = Array.isArray(payload.morosos) ? payload.morosos : [];
    if (morosos.length === 0) {
      return {
        statusCode: 200,
        body: { total: 0, exitosos: 0, fallidos: 0, detalles: [], ultimoError: null, erroresResumen: [] }
      };
    }

    let exitosos = 0;
    let fallidos = 0;
    const detalles = [];
    const erroresResumen = [];

    for (let i = 0; i < morosos.length; i++) {
      const alumno = morosos[i] || {};
      if (i > 0) {
        const delayMs = 7000 + Math.floor(Math.random() * 5000);
        await new Promise((r) => setTimeout(r, delayMs));
      }
      try {
        const res = await handleCobroIndividual({ deportistaId: alumno.id, athlete: alumno }, options);
        if (res.statusCode >= 400 || !res.body?.success) {
          throw new Error(res.body?.error || `HTTP ${res.statusCode}`);
        }
        exitosos++;
        detalles.push({
          deportistaId: alumno.id || '',
          nombres: res.body.nombres,
          telefono: res.body.telefono,
          estado: 'ENVIADO',
          ultimoRecordatorioEnviado: res.body.ultimoRecordatorioEnviado
        });
      } catch (err) {
        fallidos++;
        const errorMsg = err?.message || 'Error desconocido al enviar';
        const nombre = alumno.name || alumno.nombres || 'Deportista';
        const tel = sanitizePhone(alumno.telefono || alumno.phone || '');
        erroresResumen.push(`${nombre} (${tel || 'sin tel'}): ${errorMsg}`);
        detalles.push({
          deportistaId: alumno.id || '',
          nombres: nombre,
          telefono: tel,
          estado: 'FALLIDO',
          error: errorMsg
        });
      }
    }

    return {
      statusCode: 200,
      body: {
        total: morosos.length,
        exitosos,
        fallidos,
        detalles,
        ultimoError: erroresResumen[0] || null,
        erroresResumen
      }
    };
  }

  if (upperMethod === 'POST' && cleanAction === 'enviar-asignacion-cortesia') {
    const cortesiaId = payload.cortesiaId || payload.id || '';
    const nombre = String(payload.nombre || 'Deportista').trim();
    const rawPhone = payload.telefono || payload.phone || payload.whatsapp || '';
    const telefono = sanitizePhone(rawPhone);

    if (!telefono || telefono.length < 10) {
      return {
        statusCode: 400,
        body: {
          success: false,
          error: `El registro de cortesía "${nombre}" no tiene un número de WhatsApp válido (valor actual: "${rawPhone || 'vacío'}").`
        }
      };
    }

    const grupo = String(payload.grupo || payload.assignedGroup || '').trim();
    const horario = String(payload.horario || payload.assignedSchedule || '').trim();
    const fechaClase = String(payload.fechaClase || payload.assignedDate || '').trim();
    const sede = String(payload.sede || 'Parque del Country Sur').trim();
    const nivel = String(payload.nivel || '').trim();
    const entrenador = String(payload.entrenador || payload.assignedCoach || '').trim();

    if (!grupo) {
      return {
        statusCode: 400,
        body: { success: false, error: 'Debes indicar la clase o grupo asignado.' }
      };
    }
    if (!horario) {
      return {
        statusCode: 400,
        body: { success: false, error: 'Debes indicar el horario de la clase asignada.' }
      };
    }

    const message =
      payload.customMessage && String(payload.customMessage).trim()
        ? String(payload.customMessage).trim()
        : buildCourtesyAssignmentMessage({
            nombre,
            grupo,
            horario,
            fechaClase,
            sede,
            nivel,
            entrenador
          });

    const botResult = await dispatchToBaileysBot(telefono, message, options);
    const sentAt = new Date().toISOString();

    return {
      statusCode: 200,
      body: {
        success: true,
        cortesiaId,
        nombre,
        telefono,
        grupo,
        horario,
        fechaClase,
        sede,
        sentAt,
        mensajeEnviado: message,
        botResult
      }
    };
  }

  if (upperMethod === 'POST' && cleanAction === 'enviar-inscripcion-cortesia') {
    const cortesiaId = payload.cortesiaId || payload.id || '';
    const nombre = String(payload.nombre || 'Deportista').trim();
    const rawPhone = payload.telefono || payload.phone || payload.whatsapp || '';
    const telefono = sanitizePhone(rawPhone);

    if (!telefono || telefono.length < 10) {
      return {
        statusCode: 400,
        body: {
          success: false,
          error: `El registro de cortesía "${nombre}" no tiene un número de WhatsApp válido (valor actual: "${rawPhone || 'vacío'}").`
        }
      };
    }

    const defaultLink = options.defaultOrigin
      ? `${String(options.defaultOrigin).replace(/\/+$/, '')}/inscripcion`
      : 'https://soul-volley.pages.dev/inscripcion';

    const linkInscripcion = String(payload.linkInscripcion || defaultLink).trim();

    const message =
      payload.customMessage && String(payload.customMessage).trim()
        ? String(payload.customMessage).trim()
        : buildCourtesyEnrollmentMessage({
            nombre,
            nivel: payload.nivel,
            tiempoEntrenando: payload.tiempoEntrenando,
            grupoTomado: payload.grupoTomado || payload.assignedGroup,
            linkInscripcion
          });

    const botResult = await dispatchToBaileysBot(telefono, message, options);
    const sentAt = new Date().toISOString();

    return {
      statusCode: 200,
      body: {
        success: true,
        cortesiaId,
        nombre,
        telefono,
        linkInscripcion,
        sentAt,
        mensajeEnviado: message,
        botResult
      }
    };
  }

  return {
    statusCode: 404,
    body: {
      success: false,
      error: `Endpoint /api/whatsapp/${cleanAction} no encontrado`
    }
  };
}
