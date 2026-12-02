/**
 * Núcleo liviano sin dependencias externas para despachar mensajes automáticos
 * vía Bot de WhatsApp (Baileys en Oracle Cloud) desde funciones serverless
 * (Netlify Functions y Vercel Serverless Functions).
 */

export const BAILEYS_BASE_URL =
  process.env.WHATSAPP_BOT_BASE_URL || 'http://193.122.218.65:3000';

export const BAILEYS_BOT_URL =
  process.env.WHATSAPP_BOT_URL || `${BAILEYS_BASE_URL}/send-message`;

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
  const resolvedLink = String(linkInscripcion || 'https://soul-volley.netlify.app/inscripcion').trim();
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

export async function dispatchToBaileysBot(telefono, message) {
  const cleanNumber = sanitizePhone(telefono);
  const controller = new AbortController();
  const timeoutMs = 15000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const requestBody = {
    number: cleanNumber,
    phone: cleanNumber,
    to: cleanNumber,
    jid: `${cleanNumber}@s.whatsapp.net`,
    message,
    text: message
  };

  try {
    const response = await fetch(BAILEYS_BOT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    clearTimeout(timeoutId);
    const rawText = await response.text();

    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status} (${response.statusText}) desde Bot Oracle: ${rawText || 'Sin detalle en la respuesta'}`
      );
    }

    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { raw: rawText };
    }

    return {
      ok: true,
      status: response.status,
      botResponse: parsed
    };
  } catch (err) {
    clearTimeout(timeoutId);
    const causeCode = err?.cause?.code || err?.code || '';
    const isTimeout =
      err?.name === 'AbortError' ||
      causeCode === 20 ||
      causeCode === 'ABORT_ERR' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      err?.message?.includes('aborted');

    if (isTimeout) {
      throw new Error(
        `Timeout (${timeoutMs / 1000}s) intentando conectar con el servidor del Bot (${BAILEYS_BOT_URL}). Verifica que Baileys esté activo (pm2 status) y el puerto 3000 abierto.`
      );
    }
    if (err?.message?.includes('fetch failed') || causeCode === 'ECONNREFUSED' || causeCode === 'EHOSTUNREACH') {
      throw new Error(
        `Fallo de red (${causeCode || 'fetch failed'}) hacia ${BAILEYS_BOT_URL}. El servidor del Bot rechazó la conexión o está apagado.`
      );
    }
    throw err;
  }
}

export async function pingBaileysOracleServer() {
  const startMs = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(BAILEYS_BASE_URL, {
      method: 'GET',
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    const latencyMs = Date.now() - startMs;
    const bodyText = await response.text();

    return {
      ok: true,
      reachable: true,
      endpoint: BAILEYS_BOT_URL,
      targetUrl: BAILEYS_BOT_URL,
      httpStatus: response.status,
      statusText: response.statusText,
      latencyMs,
      responseText: bodyText.slice(0, 500),
      responseBody: bodyText.slice(0, 500),
      diagnosis: `Conexión exitosa con el Bot WhatsApp (${BAILEYS_BASE_URL}) en ${latencyMs}ms (HTTP ${response.status}).`
    };
  } catch (err) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startMs;
    const rawCode = err?.cause?.code || err?.code;
    const isAbortTimeout =
      err?.name === 'AbortError' ||
      rawCode === 20 ||
      rawCode === 'ABORT_ERR' ||
      rawCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      err?.message?.includes('aborted');
    const causeCode = isAbortTimeout ? 'TIMEOUT' : rawCode || 'NETWORK_ERROR';
    const causeDetail = isAbortTimeout
      ? `Timeout tras ${latencyMs}ms sin respuesta de ${BAILEYS_BASE_URL}`
      : err?.cause?.message || err?.message || 'Error desconocido';

    const diagnosis =
      causeCode === 'TIMEOUT'
        ? `Timeout (${latencyMs}ms): El servidor del Bot (${BAILEYS_BASE_URL}) no respondió. Verifica que Baileys esté activo (pm2 status) y el puerto 3000 abierto.`
        : causeCode === 'ECONNREFUSED'
        ? `Conexión rechazada (ECONNREFUSED): El proceso del Bot Baileys en el puerto 3000 está detenido.`
        : `Error de red (${causeCode}): ${causeDetail}`;

    return {
      ok: false,
      reachable: false,
      endpoint: BAILEYS_BOT_URL,
      targetUrl: BAILEYS_BOT_URL,
      httpStatus: null,
      latencyMs,
      errorCode: String(causeCode),
      error: diagnosis,
      diagnosis
    };
  }
}

export async function executeWhatsAppBotAction(action, method, payload = {}) {
  const cleanAction = String(action || '').replace(/^\/+|\/+$/g, '');
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET' && cleanAction === 'ping') {
    const pingResult = await pingBaileysOracleServer();
    return {
      statusCode: pingResult.reachable ? 200 : 502,
      body: pingResult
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

    const botResult = await dispatchToBaileysBot(telefono, message);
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

    const linkInscripcion = String(
      payload.linkInscripcion || 'https://soul-volley.netlify.app/inscripcion'
    ).trim();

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

    const botResult = await dispatchToBaileysBot(telefono, message);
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
