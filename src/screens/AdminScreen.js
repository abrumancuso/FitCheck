/**
 * AdminScreen — Panel Superadmin
 * ==============================
 * Solo para role=admin. Métricas reales desde Supabase + health del worker.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, RefreshControl, Alert, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../constants/theme';
import { useAppScale } from '../utils/responsive';
import ScreenWrapper from '../components/ScreenWrapper';
import { PLANS, getPlan } from '../constants/plans';
import { getAdminStats, listAllAccounts, listApiUsageLogs, adminUpdateAccount } from '../services/accountService';

const WORKER_URL = process.env.EXPO_PUBLIC_AIFIT_API_BASE || '';

function MetricCard({ label, value, hint, S, FS, color = COLORS.primary }) {
  return (
    <View style={{ width: '48%', backgroundColor: COLORS.white, borderRadius: S(14), padding: S(14), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(10) }}>
      <Text style={{ fontSize: FS(11), color: COLORS.textLight, textTransform: 'uppercase', letterSpacing: 0.6 }}>{label}</Text>
      <Text style={{ fontSize: FS(22), fontWeight: '700', color, marginTop: S(6) }}>{value}</Text>
      {hint ? <Text style={{ fontSize: FS(11), color: COLORS.textLight, marginTop: S(4) }}>{hint}</Text> : null}
    </View>
  );
}

export default function AdminScreen({ navigation }) {
  const { scale, fontScale, verticalScale } = useAppScale();
  const { account } = useAuth();
  const S = (n) => scale(n);
  const FS = (n) => fontScale(n);
  const VS = (n) => verticalScale(n);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [busyUser, setBusyUser] = useState('');
  const [health, setHealth] = useState({ loading: true, ok: false, data: null, error: '' });

  const isAdmin = account?.role === 'admin';

  const loadHealth = async () => {
    if (!WORKER_URL) {
      setHealth({ loading: false, ok: false, data: null, error: 'No hay URL de worker configurada.' });
      return;
    }
    try {
      const resp = await fetch(`${WORKER_URL.replace(/\/$/, '')}/health`);
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || `HTTP ${resp.status}`);
      setHealth({ loading: false, ok: true, data, error: '' });
    } catch (e) {
      setHealth({ loading: false, ok: false, data: null, error: e?.message || 'No se pudo consultar el worker.' });
    }
  };

  const load = async () => {
    if (!isAdmin) return;
    try {
      const [s, a, l] = await Promise.all([
        getAdminStats(),
        listAllAccounts(),
        listApiUsageLogs({ limit: 120, service: serviceFilter, status: statusFilter }),
      ]);
      setStats(s);
      setAccounts(a);
      setLogs(l);
    } catch (e) {
      console.warn('[admin] load error:', e?.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { load(); loadHealth(); }, [isAdmin, serviceFilter, statusFilter]));

  useEffect(() => { if (isAdmin) load(); }, [serviceFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), loadHealth()]);
    setRefreshing(false);
  };

  const confirm = (title, message, onConfirm) => {
    if (Platform.OS === 'web') {
      // eslint-disable-next-line no-alert
      const ok = window.confirm(`${title}\n\n${message}`);
      if (ok) onConfirm();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: onConfirm },
    ]);
  };

  const runUserAction = async (userId, patch, label) => {
    setBusyUser(`${userId}-${label}`);
    try {
      await adminUpdateAccount(userId, patch);
      await load();
    } catch (e) {
      const msg = e?.message || 'No se pudo actualizar el usuario.';
      if (Platform.OS === 'web') window.alert(msg); else Alert.alert('Error', msg);
    } finally {
      setBusyUser('');
    }
  };

  if (!isAdmin) {
    return (
      <ScreenWrapper>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: S(24) }}>
          <Ionicons name="lock-closed-outline" size={S(42)} color={COLORS.border} />
          <Text style={{ fontSize: FS(18), fontWeight: '700', color: COLORS.text, marginTop: S(12) }}>Acceso restringido</Text>
          <Text style={{ fontSize: FS(13), color: COLORS.textLight, marginTop: S(8), textAlign: 'center' }}>
            Esta sección está disponible solo para administradores.
          </Text>
        </View>
      </ScreenWrapper>
    );
  }

  const filteredAccounts = accounts.filter((a) => (a.email || '').toLowerCase().includes(query.trim().toLowerCase()));
  const avgVton = stats?.avgVtonMs ? `${(stats.avgVtonMs / 1000).toFixed(1)}s` : '—';
  const successRate = stats && (stats.successCount + stats.errorCount) > 0
    ? `${Math.round((stats.successCount / (stats.successCount + stats.errorCount)) * 100)}%`
    : '—';

  return (
    <ScreenWrapper>
      <ScrollView
        contentContainerStyle={{ paddingBottom: VS(40) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: VS(12), marginBottom: S(16) }}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ marginRight: S(12) }}>
            <Ionicons name="arrow-back" size={FS(24)} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={{ fontSize: FS(24), fontWeight: '700', color: COLORS.primary }}>Panel Superadmin</Text>
        </View>

        <View style={{ backgroundColor: COLORS.white, borderRadius: S(14), padding: S(14), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(16), flexDirection: 'row', alignItems: 'center', gap: S(10) }}>
          <View style={{ width: S(10), height: S(10), borderRadius: 999, backgroundColor: health.ok ? COLORS.success : COLORS.error }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: FS(14), fontWeight: '600', color: COLORS.text }}>Cloudflare Worker</Text>
            <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(2) }}>
              {health.loading ? 'Consultando estado...' : health.ok
                ? `Activo · ${health.data?.hfTokensConfigured ?? 0} token(s) HF configurado(s) · Resend ${health.data?.resendConfigured ? 'configurado' : 'sin configurar'}`
                : `Sin respuesta: ${health.error}`}
            </Text>
          </View>
        </View>

        {loading || !stats ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: VS(30) }} />
        ) : (
          <>
            <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: S(10) }}>Métricas globales</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <MetricCard S={S} FS={FS} label="Usuarios totales" value={stats.totalUsers} hint={`Free ${stats.byPlan.free} · Plus ${stats.byPlan.plus} · Pro ${stats.byPlan.pro} · B2B ${stats.byPlan.b2b}`} />
              <MetricCard S={S} FS={FS} label="Generaciones IA" value={stats.totalVtonUnits} hint="Créditos/prendas procesadas" color={COLORS.secondary} />
              <MetricCard S={S} FS={FS} label="Recortes remove.bg" value={stats.totalBgUnits} hint="Total acumulado" color={COLORS.gold} />
              <MetricCard S={S} FS={FS} label="Éxito de APIs" value={successRate} hint={`${stats.successCount} OK · ${stats.errorCount} errores`} color={COLORS.secondary} />
              <MetricCard S={S} FS={FS} label="Tiempo promedio IA" value={avgVton} hint="Promedio de probador virtual" />
              <MetricCard S={S} FS={FS} label="Costo estimado APIs" value={`USD ${stats.totalCostUsd.toFixed(2)}`} hint={`Ingresos mensuales estimados: USD ${stats.monthlyRevenueUsd.toFixed(2)}`} color={COLORS.primary} />
            </View>

            <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: S(14), marginBottom: S(10) }}>Monitor de APIs</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: S(8) }}>
              {[['all', 'Todos'], ['vton', 'Probador IA'], ['remove_bg', 'remove.bg'], ['email', 'Mails']].map(([value, label]) => (
                <TouchableOpacity key={value} onPress={() => setServiceFilter(value)} style={{ paddingVertical: S(8), paddingHorizontal: S(12), borderRadius: 999, backgroundColor: serviceFilter === value ? COLORS.primary : COLORS.white, borderWidth: 1, borderColor: serviceFilter === value ? COLORS.primary : COLORS.border, marginRight: S(8) }}>
                  <Text style={{ fontSize: FS(12), color: serviceFilter === value ? '#fff' : COLORS.text, fontWeight: '600' }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: S(12) }}>
              {[['all', 'Todos'], ['success', 'Exitosos'], ['error', 'Errores']].map(([value, label]) => (
                <TouchableOpacity key={value} onPress={() => setStatusFilter(value)} style={{ paddingVertical: S(8), paddingHorizontal: S(12), borderRadius: 999, backgroundColor: statusFilter === value ? COLORS.secondary : COLORS.white, borderWidth: 1, borderColor: statusFilter === value ? COLORS.secondary : COLORS.border, marginRight: S(8) }}>
                  <Text style={{ fontSize: FS(12), color: statusFilter === value ? '#fff' : COLORS.text, fontWeight: '600' }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {logs.length === 0 ? (
              <View style={{ backgroundColor: COLORS.white, borderRadius: S(12), padding: S(16), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(16) }}>
                <Text style={{ fontSize: FS(13), color: COLORS.textLight }}>No hay logs para este filtro.</Text>
              </View>
            ) : (
              logs.slice(0, 30).map((log) => (
                <View key={log.id} style={{ backgroundColor: COLORS.white, borderRadius: S(12), padding: S(12), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(8) }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: FS(12), fontWeight: '700', color: COLORS.text }}>{log.service === 'vton' ? 'Probador IA' : log.service === 'remove_bg' ? 'remove.bg' : 'Mail'}</Text>
                    <Text style={{ fontSize: FS(11), color: log.status === 'success' ? COLORS.success : COLORS.error, fontWeight: '700' }}>{log.status === 'success' ? 'OK' : 'Error'}</Text>
                  </View>
                  <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(4) }}>{log.user_email || 'Sin mail'} · {new Date(log.created_at).toLocaleString('es-AR')}</Text>
                  <Text style={{ fontSize: FS(12), color: COLORS.text, marginTop: S(4) }}>
                    {log.units} unidad(es) · USD {Number(log.estimated_cost_usd || 0).toFixed(2)}{log.duration_ms ? ` · ${(log.duration_ms / 1000).toFixed(1)}s` : ''}
                  </Text>
                  {log.error_message ? <Text style={{ fontSize: FS(11), color: COLORS.error, marginTop: S(4) }}>{log.error_message}</Text> : null}
                </View>
              ))
            )}

            <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: S(14), marginBottom: S(10) }}>Gestión de usuarios</Text>
            <View style={{ backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderRadius: S(12), paddingHorizontal: S(12), marginBottom: S(12) }}>
              <TextInput
                placeholder="Buscar por mail"
                placeholderTextColor={COLORS.textLight}
                value={query}
                onChangeText={setQuery}
                style={{ paddingVertical: S(12), fontSize: FS(14), color: COLORS.text }}
                autoCapitalize="none"
              />
            </View>

            {filteredAccounts.map((u) => {
              const plan = getPlan(u.plan);
              return (
                <View key={u.user_id} style={{ backgroundColor: COLORS.white, borderRadius: S(14), padding: S(14), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(10) }}>
                  <Text style={{ fontSize: FS(14), fontWeight: '700', color: COLORS.text }}>{u.email || u.user_id}</Text>
                  <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(4) }}>
                    {plan.name} · {u.ai_credits_remaining} créditos IA · {u.bg_removals_remaining} recortes
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S(8), marginTop: S(10) }}>
                    {['free', 'plus', 'pro', 'b2b'].map((planId) => (
                      <TouchableOpacity
                        key={planId}
                        onPress={() => confirm('Cambiar plan', `¿Cambiar ${u.email} a ${getPlan(planId).name}?`, () => runUserAction(u.user_id, { plan: planId }, `plan-${planId}`))}
                        disabled={!!busyUser}
                        style={{ paddingVertical: S(7), paddingHorizontal: S(10), borderRadius: 999, backgroundColor: u.plan === planId ? COLORS.primary : '#F5F0EB' }}
                      >
                        <Text style={{ fontSize: FS(11), fontWeight: '700', color: u.plan === planId ? '#fff' : COLORS.text }}>{getPlan(planId).name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: S(8), marginTop: S(10) }}>
                    <TouchableOpacity
                      onPress={() => runUserAction(u.user_id, { ai_credits_remaining: (u.ai_credits_remaining || 0) + 10 }, 'add10')}
                      disabled={!!busyUser}
                      style={{ flex: 1, backgroundColor: '#F7F2EA', borderWidth: 1, borderColor: COLORS.border, borderRadius: S(10), paddingVertical: S(10), alignItems: 'center' }}
                    >
                      <Text style={{ fontSize: FS(12), fontWeight: '600', color: COLORS.primary }}>+10 créditos IA</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => confirm('Resetear cupos', `¿Resetear cupos de ${u.email} a los valores de su plan?`, () => runUserAction(u.user_id, { plan: u.plan || 'free' }, 'reset'))}
                      disabled={!!busyUser}
                      style={{ flex: 1, backgroundColor: '#F7F2EA', borderWidth: 1, borderColor: COLORS.border, borderRadius: S(10), paddingVertical: S(10), alignItems: 'center' }}
                    >
                      <Text style={{ fontSize: FS(12), fontWeight: '600', color: COLORS.text }}>Resetear cupos</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}
