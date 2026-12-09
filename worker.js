/**
 * worker.js — Proxy de IA + mails para FitCheck
 * ==============================================
 * Rutas:
 *   POST /            → probador virtual (VTON, compatibilidad con la app)
 *   POST /tryon       → probador virtual
 *   POST /send-email  → mail transaccional vía Resend
 *   GET  /health      → estado público (sin exponer secretos)
 *
 * Secretos (wrangler secret put / Cloudflare dashboard):
 *   HF_TOKENS        → tokens HF separados por coma (rotación)
 *   HF_TOKEN         → compatibilidad con un solo token
 *   RESEND_API_KEY   → clave de Resend para /send-email
 *   RESEND_FROM      → remitente opcional (ej: "FitCheck <hola@tudominio.com>")
 */

const HF = 'https://franciszzj-leffa.hf.space/gradio_api';

function loadHfTokens(env) {
  const rtEnv = env || globalThis.Deno?.env;
  const get = (k) => rtEnv?.[k] ?? rtEnv?.get?.(k) ?? '';
  const multi = String(get('HF_TOKENS') || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const single = String(get('HF_TOKEN') || '').trim();
  return multi.length ? multi : single ? [single] : [];
}

const DEADLINE_MS = 135000;
const FALLBACK_FN_INDEX = 2;
const CAPACITY_RE = /too many users|try again later|capacity|rate.?limit|queue.*(full|busy)/i;
const QUOTA_RE = /zero.?gpu|exceeded|quota|runs? limit|gpu.*(limit|quota)|token/i;
const ROTATE_STATUS = new Set([429, 502]);
const RETRY_DELAYS_MS = [4000, 9000, 15000];
const BASE_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const maxAttempts = (tokenCount) =>
  Math.max(BASE_ATTEMPTS, tokenCount ? tokenCount + 1 : BASE_ATTEMPTS);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/health') {
      const tokens = loadHfTokens(env);
      return respond(200, {
        ok: true,
        service: 'fitcheck-worker',
        hfTokensConfigured: tokens.length,
        resendConfigured: Boolean(getSecret(env, 'RESEND_API_KEY')),
        timestamp: new Date().toISOString(),
      });
    }

    if (path === '/send-email' && request.method === 'POST') {
      return handleSendEmail(request, env);
    }

    if (request.method !== 'POST') {
      return respond(405, { error: 'Método no permitido' });
    }

    // Default: VTON (compatibilidad con clientes existentes que postean a /)
    return handleTryOn(request, env);
  },
};

function getSecret(env, key) {
  const rtEnv = env || globalThis.Deno?.env;
  return String(rtEnv?.[key] ?? rtEnv?.get?.(key) ?? '').trim();
}

// ── Email (Resend) ──────────────────────────────────────────

async function handleSendEmail(request, env) {
  try {
    const apiKey = getSecret(env, 'RESEND_API_KEY');
    if (!apiKey) {
      return respond(503, { error: 'RESEND_API_KEY no está configurada en el worker.' });
    }

    const body = await request.json().catch(() => ({}));
    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const html = String(body.html || '').trim();
    const text = String(body.text || '').trim();
    const from = String(body.from || '').trim() || getSecret(env, 'RESEND_FROM') || 'FitCheck <onboarding@resend.dev>';

    if (!to || !subject || (!html && !text)) {
      return respond(400, { error: 'Faltan campos requeridos: to, subject y html/text.' });
    }

    const payload = { from, to: [to], subject };
    if (html) payload.html = html;
    if (text) payload.text = text;

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = data?.message || data?.error?.message || data?.name || `Error Resend ${resp.status}`;
      return respond(resp.status, { error: msg });
    }

    return respond(200, { ok: true, id: data?.id || null });
  } catch (err) {
    return respond(500, { error: err?.message || 'No se pudo enviar el mail' });
  }
}

// ── VTON ────────────────────────────────────────────────────

async function handleTryOn(request, env) {
  const tokens = loadHfTokens(env);
  let tokenIdx = 0;
  let token = tokens[0] || '';
  const deadline = Date.now() + DEADLINE_MS;

  try {
    const ct = request.headers.get('Content-Type') || '';
    let humanFile, garmentFile, desc, steps, seed, category;

    if (ct.includes('multipart/form-data')) {
      const form = await request.formData();
      humanFile = form.get('human_image');
      garmentFile = form.get('garment_image');
      desc = form.get('description') || '';
      category = form.get('category') || '';
      steps = parseInt(form.get('steps') || '30', 10);
      seed = parseInt(form.get('seed') || '0', 10);
    } else {
      const body = await request.json();
      if (!body.humanUrl || !body.garmentUrl) {
        return respond(400, { error: 'humanUrl y garmentUrl requeridos' });
      }
      desc = body.description || '';
      category = body.category || '';
      steps = parseInt(body.steps || '30', 10);
      seed = parseInt(body.seed || '0', 10);

      const [hResp, gResp] = await Promise.all([
        fetch(body.humanUrl),
        fetch(body.garmentUrl),
      ]);
      if (!hResp.ok) return respond(502, { error: `No se pudo descargar human: ${hResp.status}` });
      if (!gResp.ok) return respond(502, { error: `No se pudo descargar garment: ${gResp.status}` });

      humanFile = await toFile(hResp, 'human.png');
      garmentFile = await toFile(gResp, 'garment.png');
    }

    if (!humanFile || !garmentFile) {
      return respond(400, { error: 'human_image y garment_image requeridos' });
    }

    const p1 = await uploadOne(HF, token, humanFile, humanFile.name || 'human.png', 'human');
    const p2 = await uploadOne(HF, token, garmentFile, garmentFile.name || 'garment.png', 'garment');
    const fnIndex = await resolveFnIndex(token);
    const seedVal = Number.isFinite(seed) && seed > 0 && seed <= 2147483647 ? seed : 42;
    const stepsVal = Number.isFinite(steps) ? Math.min(50, Math.max(30, steps)) : 30;
    const garmentType = leffaGarmentType(category);
    const data = [
      { path: p1, meta: { _type: 'gradio.FileData' } },
      { path: p2, meta: { _type: 'gradio.FileData' } },
      false,
      stepsVal,
      2.5,
      seedVal,
      leffaModel(garmentType),
      garmentType,
      true,
    ];

    let lastError = 'La IA no respondió';
    const attempts = maxAttempts(tokens.length);
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const imageUrl = await runTryon(HF, token, data, fnIndex, deadline);
        return respond(200, { imageUrl });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastError = err?.message || 'Error desconocido en la IA';
        const msg = String(lastError);
        const isQuota = QUOTA_RE.test(msg) || ROTATE_STATUS.has(err?.status);
        const wait = RETRY_DELAYS_MS[attempt - 1] || 0;

        if (isQuota && tokenIdx + 1 < tokens.length && attempt < attempts) {
          tokenIdx += 1;
          token = tokens[tokenIdx];
          console.log(`[Worker] intento ${attempt}: cuota/límite agotada; rotando a token #${tokenIdx + 1}/${tokens.length}`);
          continue;
        }

        const canRetry = err?.retryable === true && attempt < attempts && deadline - Date.now() > wait + 15000;
        if (!canRetry) break;
        console.log(`[Worker] intento ${attempt} falló (${lastError}); reintento en ${wait}ms`);
        await sleep(wait);
      }
    }

    const isQuotaFinal = QUOTA_RE.test(String(lastError)) || /502|quota|exceeded/i.test(String(lastError));
    if (isQuotaFinal) {
      return respond(502, { error: 'El probador alcanzó el límite momentáneo de usos del servidor gratuito. Volvé a intentarlo en unos minutos.' });
    }
    return respond(502, { error: lastError });
  } catch (err) {
    if (err?.name === 'AbortError') {
      return respond(504, { error: 'El modelo tardó demasiado (más de 2 minutos). Probá de nuevo.' });
    }
    console.error('[Worker]', err.message);
    return respond(500, { error: err.message });
  }
}

// ── Helpers ─────────────────────────────────────────────────

class TryonError extends Error {
  constructor(message, retryable = false, status = 0) {
    super(message);
    this.retryable = retryable;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function hfHeaders(token, extra = {}) {
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

const LOWER_RE = /pantal|short|falda|pollera|jean/i;
const DRESS_RE = /vestido|dress/i;
function leffaGarmentType(raw = '') {
  const c = String(raw);
  if (/^lower_body$/i.test(c) || LOWER_RE.test(c)) return 'lower_body';
  if (/^dresses?$/i.test(c) || DRESS_RE.test(c)) return 'dresses';
  return 'upper_body';
}

function leffaModel(garmentType) {
  return garmentType === 'upper_body' ? 'viton_hd' : 'dress_code';
}

function respond(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS,
    },
  });
}

async function toFile(response, filename) {
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

async function uploadOne(base, token, file, filename, label) {
  const safeName = filename.includes('.')
    ? filename
    : `${filename}.${(file.type || '').includes('png') ? 'png' : 'jpg'}`;
  const form = new FormData();
  form.append('files', file, safeName);
  const resp = await fetch(`${base}/upload`, {
    method: 'POST',
    body: form,
    headers: hfHeaders(token),
  });
  if (!resp.ok) {
    throw new TryonError(`Upload ${label}: ${resp.status}`, true, resp.status);
  }
  const items = await resp.json();
  const item = Array.isArray(items) ? items[0] : items;
  const path = typeof item === 'string' ? item : item?.path;
  if (!path) throw new TryonError(`Upload ${label} no devolvió path`);
  return path;
}

async function resolveFnIndex(token) {
  try {
    const resp = await fetch(`${HF}/config`, { headers: hfHeaders(token) });
    if (!resp.ok) return FALLBACK_FN_INDEX;
    const cfg = await resp.json();
    const types = {};
    for (const c of cfg.components || []) types[c.id] = c.type;
    const deps = cfg.dependencies || [];
    const inp = (d) => (d.inputs || []).map((i) => types[i]);
    const out = (d) => (d.outputs || []).map((i) => types[i]);

    let idx = deps.findIndex((d) => d.api_name === 'leffa_predict_vt');
    if (idx < 0) {
      idx = deps.findIndex((d) => {
        const i = inp(d);
        return (
          i[0] === 'image' &&
          i[1] === 'image' &&
          i[2] === 'radio' &&
          i[3] === 'number' &&
          i.length === 9 &&
          out(d)[0] === 'image'
        );
      });
    }
    if (idx < 0) {
      idx = deps.findIndex((d) => {
        const i = inp(d);
        return i[0] === 'image' && i[1] === 'image' && i[2] === 'radio';
      });
    }
    return idx >= 0 ? idx : FALLBACK_FN_INDEX;
  } catch {
    return FALLBACK_FN_INDEX;
  }
}

async function runTryon(base, token, data, fnIndex, deadline) {
  const session = crypto.randomUUID();
  const joinResp = await fetch(`${base}/queue/join`, {
    method: 'POST',
    headers: hfHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ data, fn_index: fnIndex, session_hash: session }),
  });
  if (!joinResp.ok) {
    const txt = await joinResp.text().catch(() => '');
    throw new TryonError(`IA rechazó la llamada: ${joinResp.status} ${txt.slice(0, 150)}`, true, joinResp.status);
  }
  const { event_id } = await joinResp.json().catch(() => ({}));
  if (!event_id) throw new TryonError('No se recibió event_id de la IA', true);

  const msg = await readSSE(`${base}/queue/data?session_hash=${session}`, deadline, token);
  const out = msg.output || {};
  if (msg.success && !out.error) {
    const img = await downloadResult(base, token, (out.data || [])[0]);
    if (img) return img.imageUrl;
    const info = Array.isArray(out.data) ? out.data[2] : null;
    const infoText = typeof info === 'string' && info.trim() ? info.trim() : '';
    throw new TryonError(
      infoText ? `El servicio de IA respondió: ${infoText}` : 'La IA devolvió una imagen que no se pudo descargar',
      true
    );
  }

  const errText = out.error || 'crash interno del servicio (sin detalle)';
  const isTransient = !out.error || CAPACITY_RE.test(String(errText)) || String(errText).toLowerCase() === 'success';
  throw new TryonError(`El servicio de IA respondió: ${errText}`, isTransient);
}

async function downloadResult(base, token, imgData) {
  let d = imgData;
  if (Array.isArray(d)) d = d[0];
  if (d && d.image) d = d.image;

  const candidates = [];
  const push = (u) => { if (u && !candidates.includes(u)) candidates.push(u); };
  const host = base.replace(/\/gradio_api$/, '');

  if (typeof d === 'string') {
    if (d.startsWith('http')) push(d);
    else {
      push(`${base}/file=${d}`);
      push(`${host}/file=${d}`);
    }
  } else if (d) {
    if (d.url) {
      push(String(d.url));
      if (String(d.url).includes('/gradio_api/file=')) {
        push(String(d.url).replace('/gradio_api/file=', '/file='));
      }
    }
    if (d.path) {
      push(`${base}/file=${d.path}`);
      push(`${host}/file=${d.path}`);
    }
  }

  for (const url of candidates) {
    try {
      const r = await fetch(url, { headers: hfHeaders(token) });
      if (!r.ok) continue;
      const blob = await r.blob();
      return { imageUrl: await blobToDataUri(blob) };
    } catch { /* probamos la siguiente */ }
  }
  return null;
}

async function blobToDataUri(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(bin)}`;
}

async function readSSE(url, deadline, token) {
  const ctrl = new AbortController();
  const killer = setTimeout(() => ctrl.abort(), Math.max(0, deadline - Date.now()));
  let resp;
  try {
    resp = await fetch(url, { signal: ctrl.signal, headers: hfHeaders(token) });
  } catch (err) {
    clearTimeout(killer);
    throw err;
  }
  if (!resp.ok) {
    clearTimeout(killer);
    throw new TryonError(`Stream de la IA: HTTP ${resp.status}`, true, resp.status);
  }

  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        for (const line of part.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.msg === 'process_completed') {
              reader.cancel();
              return data;
            }
          } catch { /* ignorar líneas mal formadas */ }
        }
      }
    }
    throw new TryonError('El stream de la IA se cortó sin resultado', true);
  } finally {
    clearTimeout(killer);
  }
}
