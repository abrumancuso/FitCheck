/**
 * emailService.js — Mails transaccionales vía Cloudflare Worker
 * =============================================================
 * El frontend NUNCA llama a Resend directo.
 */

const WORKER_URL = (process.env.EXPO_PUBLIC_AIFIT_API_BASE || '').replace(/\/$/, '');
const APP_URL = 'https://abrumancuso.github.io/FitCheck/';

async function postEmail(payload) {
  if (!WORKER_URL) {
    return { ok: false, skipped: true, error: 'No hay URL de worker configurada.' };
  }

  const resp = await fetch(`${WORKER_URL}/send-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
  }
  return { ok: true, id: data?.id || null };
}

function layout({ title, preheader, body, ctaLabel, ctaUrl }) {
  return `
<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#FDF8F0;font-family:Arial,Helvetica,sans-serif;color:#1A1A1A;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || '')}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FDF8F0;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E8E0D6;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 18px 28px;background:#FDF8F0;border-bottom:1px solid #E8E0D6;">
                <div style="font-size:28px;font-weight:700;letter-spacing:1px;color:#6B1D2B;">FitCheck</div>
                <div style="margin-top:6px;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#8A8A8A;">Tu guardarropas digital</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px 0;font-size:24px;line-height:1.3;color:#1A1A1A;">${escapeHtml(title)}</h1>
                <div style="font-size:15px;line-height:1.7;color:#1A1A1A;">${body}</div>
                ${ctaLabel && ctaUrl ? `
                <div style="margin-top:24px;">
                  <a href="${escapeAttr(ctaUrl)}" style="display:inline-block;background:#6B1D2B;color:#FFFFFF;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:600;font-size:14px;">${escapeHtml(ctaLabel)}</a>
                </div>` : ''}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 24px 28px;border-top:1px solid #E8E0D6;background:#FDF8F0;">
                <p style="margin:0;font-size:12px;line-height:1.6;color:#8A8A8A;">
                  FitCheck · Proyecto académico<br/>
                  <span style="color:#C9A84C;">Hecho con cuidado para que combines mejor.</span>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function escapeAttr(value = '') {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

export async function sendWelcomeEmail({ to }) {
  return postEmail({
    to,
    subject: 'Bienvenida a FitCheck',
    html: layout({
      title: 'Tu guardarropas ya tiene lugar',
      preheader: 'Tu cuenta está lista y tenés 3 créditos IA para empezar.',
      body: `
        <p style="margin:0 0 12px 0;">Hola,</p>
        <p style="margin:0 0 12px 0;">Tu cuenta en <strong>FitCheck</strong> ya está lista. Desde ahora podés cargar prendas, armar outfits y probar looks con IA.</p>
        <p style="margin:0 0 12px 0;">Para empezar tenés <strong>3 créditos IA iniciales</strong> y <strong>15 recortes de fondo</strong> disponibles en el plan Free.</p>
        <p style="margin:0;color:#4A5D23;"><strong>Tip:</strong> cargá una foto de cuerpo entero y una prenda para probar el probador virtual.</p>
      `,
      ctaLabel: 'Abrir FitCheck',
      ctaUrl: APP_URL,
    }),
  });
}

export async function sendLookReadyEmail({ to, lookName }) {
  return postEmail({
    to,
    subject: 'Tu look ya está listo',
    html: layout({
      title: 'Tu look ya está listo',
      preheader: 'La generación terminó y ya podés verlo en FitCheck.',
      body: `
        <p style="margin:0 0 12px 0;">La generación de tu look <strong>${escapeHtml(lookName || 'con IA')}</strong> terminó correctamente.</p>
        <p style="margin:0 0 12px 0;">Ya podés verlo en el Probador Virtual y guardarlo en tu sección de Outfits para tenerlo a mano.</p>
        <p style="margin:0;color:#8A8A8A;">Si estabas esperando la generación, este es tu aviso.</p>
      `,
      ctaLabel: 'Ver mi look',
      ctaUrl: APP_URL,
    }),
  });
}

export async function sendCreditsLowEmail({ to, remaining = 0 }) {
  return postEmail({
    to,
    subject: 'Te quedaste sin créditos IA',
    html: layout({
      title: 'Te quedaste sin créditos IA',
      preheader: 'Podés seguir usando FitCheck y sumar créditos cuando quieras.',
      body: `
        <p style="margin:0 0 12px 0;">Usaste tus créditos disponibles para el Probador Virtual.</p>
        <p style="margin:0 0 12px 0;">Tu saldo actual es <strong>${Number(remaining)} crédito(s) IA</strong>. Podés seguir usando tu guardarropas y, cuando quieras, elegir un plan o sumar un pack para generar más looks.</p>
        <p style="margin:0;color:#8A8A8A;">Simulación académica: el cambio de plan se aplica en la app.</p>
      `,
      ctaLabel: 'Ver planes y créditos',
      ctaUrl: APP_URL,
    }),
  });
}
