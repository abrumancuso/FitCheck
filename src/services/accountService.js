/**
 * accountService.js — Cuenta, plan, cupos, logs y notificaciones
 * ==============================================================
 * Fuente de verdad: tablas user_accounts / api_usage_logs / user_notifications.
 */

import { supabase } from '../config/supabaseClient';
import { PLANS, getPlan, defaultWatermarkForPlan } from '../constants/plans';

const ACCOUNT_TABLE = 'user_accounts';
const LOGS_TABLE = 'api_usage_logs';
const NOTIF_TABLE = 'user_notifications';

// Fallback local para demo/final cuando la migración SQL todavía no se ejecutó.
// No reemplaza Supabase: solo evita bloquear la demo si la tabla/RPC no existe.
const localAccounts = new Map();

const isMissingBackendError = (error) => {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' || // relation does not exist
    code === 'PGRST202' || // function not found
    code === 'PGRST204' ||
    msg.includes('relation') && msg.includes('does not exist') ||
    msg.includes('could not find the function') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
};

const makeLocalAccount = (user, planId = 'free') => {
  const now = new Date().toISOString();
  return {
    id: `local-${user.id}`,
    user_id: user.id,
    email: user.email || null,
    created_at: now,
    updated_at: now,
    ...PLAN_DEFAULTS(planId),
  };
};

const getLocalAccount = (userOrId, email) => {
  const userId = typeof userOrId === 'string' ? userOrId : userOrId?.id;
  if (!userId) return null;
  if (!localAccounts.has(userId)) {
    localAccounts.set(userId, makeLocalAccount({ id: userId, email: email || null }, 'free'));
  }
  return localAccounts.get(userId);
};

const setLocalAccount = (userId, patch) => {
  const current = getLocalAccount(userId);
  const next = { ...current, ...patch, updated_at: new Date().toISOString() };
  localAccounts.set(userId, next);
  return next;
};

const PLAN_DEFAULTS = (planId = 'free') => {
  const plan = getPlan(planId);
  return {
    role: 'user',
    plan: plan.id,
    ai_credits_remaining: plan.aiCredits,
    ai_credits_used: 0,
    bg_removals_remaining: plan.bgRemovals,
    bg_removals_used: 0,
    watermark_enabled: defaultWatermarkForPlan(plan.id),
    plan_renews_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
};

export async function ensureUserAccount(user) {
  if (!user?.id) return null;

  const { data: existing, error: selectError } = await supabase
    .from(ACCOUNT_TABLE)
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (selectError) {
    if (isMissingBackendError(selectError)) {
      console.warn('[account] usando cuenta local de demo (faltó correr la migración SQL):', selectError.message);
      return getLocalAccount(user, user.email);
    }
    throw selectError;
  }
  if (existing) {
    // Si el mail cambió o quedó vacío, lo sincronizamos.
    if (user.email && existing.email !== user.email) {
      const { data: patched } = await supabase
        .from(ACCOUNT_TABLE)
        .update({ email: user.email })
        .eq('user_id', user.id)
        .select()
        .maybeSingle();
      return patched || { ...existing, email: user.email };
    }
    return existing;
  }

  const payload = {
    user_id: user.id,
    email: user.email || null,
    ...PLAN_DEFAULTS('free'),
  };

  const { data: created, error: insertError } = await supabase
    .from(ACCOUNT_TABLE)
    .insert(payload)
    .select()
    .single();

  // Si el trigger lo creó en paralelo, leemos la fila.
  if (insertError) {
    if (isMissingBackendError(insertError)) {
      console.warn('[account] usando cuenta local de demo (faltó correr la migración SQL):', insertError.message);
      return getLocalAccount(user, user.email);
    }
    const { data: fallback, error: fallbackError } = await supabase
      .from(ACCOUNT_TABLE)
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (fallbackError) {
      if (isMissingBackendError(fallbackError)) return getLocalAccount(user, user.email);
      throw fallbackError;
    }
    return fallback;
  }

  return created;
}

export async function getUserAccount(userId) {
  if (!userId) return null;
  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    if (isMissingBackendError(error)) return getLocalAccount(userId);
    throw error;
  }
  return data;
}

export async function getUsageCounts(userId) {
  if (!userId) return { garments: 0, outfits: 0 };

  const [garmentsRes, outfitsRes] = await Promise.all([
    supabase.from('clothing_items').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('outfits').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);

  if (garmentsRes.error) throw garmentsRes.error;
  if (outfitsRes.error) throw outfitsRes.error;

  return {
    garments: garmentsRes.count || 0,
    outfits: outfitsRes.count || 0,
  };
}

export function getPlanLimits(planId) {
  const plan = getPlan(planId);
  return {
    garmentsLimit: plan.garmentsLimit,
    outfitsLimit: plan.outfitsLimit,
    bgRemovalsLimit: plan.bgRemovals,
    aiCreditsLimit: plan.aiCredits,
  };
}

export async function consumeAiCredits(userId, units = 1) {
  const { data, error } = await supabase.rpc('consume_ai_credits', {
    p_user_id: userId,
    p_units: units,
  });
  if (error) {
    if (isMissingBackendError(error)) {
      const acc = getLocalAccount(userId);
      const remaining = Number(acc?.ai_credits_remaining || 0);
      if (remaining < units) throw new Error('No tenés créditos IA suficientes para esta acción.');
      const next = setLocalAccount(userId, {
        ai_credits_remaining: remaining - units,
        ai_credits_used: Number(acc?.ai_credits_used || 0) + units,
      });
      return { remaining: next.ai_credits_remaining, used: next.ai_credits_used };
    }
    throw normalizeAccountError(error, 'No tenés créditos IA suficientes.');
  }
  return data;
}

export async function consumeBgRemovals(userId, units = 1) {
  const { data, error } = await supabase.rpc('consume_bg_removals', {
    p_user_id: userId,
    p_units: units,
  });
  if (error) {
    if (isMissingBackendError(error)) {
      const acc = getLocalAccount(userId);
      const remaining = Number(acc?.bg_removals_remaining || 0);
      if (remaining < units) throw new Error('No tenés recortes de fondo disponibles.');
      const next = setLocalAccount(userId, {
        bg_removals_remaining: remaining - units,
        bg_removals_used: Number(acc?.bg_removals_used || 0) + units,
      });
      return { remaining: next.bg_removals_remaining, used: next.bg_removals_used };
    }
    throw normalizeAccountError(error, 'No tenés recortes de fondo disponibles.');
  }
  return data;
}

export async function changePlan(userId, planId) {
  const plan = getPlan(planId);
  const update = {
    plan: plan.id,
    ai_credits_remaining: plan.aiCredits,
    ai_credits_used: 0,
    bg_removals_remaining: plan.bgRemovals,
    bg_removals_used: 0,
    watermark_enabled: defaultWatermarkForPlan(plan.id),
    plan_renews_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };

  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .update(update)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) {
    if (isMissingBackendError(error)) return setLocalAccount(userId, update);
    throw error;
  }
  return data;
}

export async function addCreditPack(userId, creditsToAdd) {
  const account = await getUserAccount(userId);
  if (!account) throw new Error('No se encontró la cuenta del usuario.');

  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .update({
      ai_credits_remaining: (account.ai_credits_remaining || 0) + creditsToAdd,
    })
    .eq('user_id', userId)
    .select()
    .single();
  if (error) {
    if (isMissingBackendError(error)) {
      return setLocalAccount(userId, {
        ai_credits_remaining: Number(account.ai_credits_remaining || 0) + creditsToAdd,
      });
    }
    throw error;
  }
  return data;
}

export async function setWatermarkEnabled(userId, enabled) {
  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .update({ watermark_enabled: !!enabled })
    .eq('user_id', userId)
    .select()
    .single();
  if (error) {
    if (isMissingBackendError(error)) return setLocalAccount(userId, { watermark_enabled: !!enabled });
    throw error;
  }
  return data;
}

export async function logApiUsage({
  userId,
  userEmail,
  service,
  provider = null,
  units = 1,
  estimatedCostUsd = 0,
  status,
  errorMessage = null,
  durationMs = null,
}) {
  const payload = {
    user_id: userId,
    user_email: userEmail || null,
    service,
    provider,
    units,
    estimated_cost_usd: estimatedCostUsd,
    status,
    error_message: errorMessage ? String(errorMessage).slice(0, 500) : null,
    duration_ms: durationMs,
  };

  const { error } = await supabase.from(LOGS_TABLE).insert(payload);
  if (error) {
    // El log no debe romper la app.
    console.warn('[account] no se pudo guardar api_usage_log:', error.message);
  }
}

export async function createNotification({ userId, type, title, body }) {
  if (!userId) return null;
  const { data, error } = await supabase
    .from(NOTIF_TABLE)
    .insert({ user_id: userId, type, title, body, read: false })
    .select()
    .single();
  if (error) {
    console.warn('[account] no se pudo crear notificación:', error.message);
    return null;
  }
  return data;
}

export async function getNotifications(userId, limit = 20) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from(NOTIF_TABLE)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function markNotificationRead(notificationId) {
  const { error } = await supabase
    .from(NOTIF_TABLE)
    .update({ read: true })
    .eq('id', notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId) {
  const { error } = await supabase
    .from(NOTIF_TABLE)
    .update({ read: true })
    .eq('user_id', userId)
    .eq('read', false);
  if (error) throw error;
}

// ── Admin ───────────────────────────────────────────────────

export async function listAllAccounts() {
  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function adminUpdateAccount(userId, patch) {
  const safePatch = {};
  if (patch.plan) {
    const plan = getPlan(patch.plan);
    safePatch.plan = plan.id;
    safePatch.ai_credits_remaining = plan.aiCredits;
    safePatch.ai_credits_used = 0;
    safePatch.bg_removals_remaining = plan.bgRemovals;
    safePatch.bg_removals_used = 0;
    safePatch.watermark_enabled = defaultWatermarkForPlan(plan.id);
    safePatch.plan_renews_at = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (typeof patch.ai_credits_remaining === 'number') {
    safePatch.ai_credits_remaining = Math.max(0, patch.ai_credits_remaining);
  }
  if (typeof patch.bg_removals_remaining === 'number') {
    safePatch.bg_removals_remaining = Math.max(0, patch.bg_removals_remaining);
  }

  const { data, error } = await supabase
    .from(ACCOUNT_TABLE)
    .update(safePatch)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listApiUsageLogs({ limit = 100, service, status } = {}) {
  let query = supabase
    .from(LOGS_TABLE)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (service && service !== 'all') query = query.eq('service', service);
  if (status && status !== 'all') query = query.eq('status', status);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function getAdminStats() {
  const [accounts, logs] = await Promise.all([
    listAllAccounts(),
    listApiUsageLogs({ limit: 1000 }),
  ]);

  const byPlan = { free: 0, plus: 0, pro: 0, b2b: 0 };
  let monthlyRevenueUsd = 0;
  for (const a of accounts) {
    const plan = getPlan(a.plan);
    byPlan[plan.id] = (byPlan[plan.id] || 0) + 1;
    monthlyRevenueUsd += plan.priceUsd || 0;
  }

  const vtonLogs = logs.filter((l) => l.service === 'vton');
  const bgLogs = logs.filter((l) => l.service === 'remove_bg');
  const successCount = logs.filter((l) => l.status === 'success').length;
  const errorCount = logs.filter((l) => l.status === 'error').length;
  const totalCostUsd = logs.reduce((sum, l) => sum + (Number(l.estimated_cost_usd) || 0), 0);
  const vtonDurations = vtonLogs.map((l) => Number(l.duration_ms)).filter((n) => Number.isFinite(n) && n > 0);
  const avgVtonMs = vtonDurations.length
    ? Math.round(vtonDurations.reduce((a, b) => a + b, 0) / vtonDurations.length)
    : null;

  return {
    totalUsers: accounts.length,
    byPlan,
    totalVtonUnits: vtonLogs.reduce((sum, l) => sum + (Number(l.units) || 0), 0),
    totalBgUnits: bgLogs.reduce((sum, l) => sum + (Number(l.units) || 0), 0),
    successCount,
    errorCount,
    totalCostUsd,
    monthlyRevenueUsd,
    avgVtonMs,
  };
}

function normalizeAccountError(error, fallback) {
  const msg = String(error?.message || '');
  if (msg.includes('créditos IA')) return new Error('No tenés créditos IA suficientes para esta acción.');
  if (msg.includes('recortes de fondo')) return new Error('No tenés recortes de fondo disponibles.');
  if (msg.includes('No autorizado')) return new Error('No tenés permisos para hacer esta acción.');
  return new Error(msg || fallback);
}
