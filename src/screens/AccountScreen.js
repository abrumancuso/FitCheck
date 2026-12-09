/**
 * AccountScreen — Mi cuenta y plan
 * ================================
 * Muestra estado real de cuenta, cupos y planes.
 * La "compra" es una simulación académica que actualiza Supabase.
 */

import { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, ActivityIndicator,
  Alert, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../constants/theme';
import { useAppScale } from '../utils/responsive';
import ScreenWrapper from '../components/ScreenWrapper';
import { PLANS, PLAN_ORDER, CREDIT_PACKS, formatLimit, getPlan, isWatermarkForcedOff, isWatermarkForcedOn } from '../constants/plans';
import { changePlan, addCreditPack, setWatermarkEnabled, createNotification } from '../services/accountService';

function ProgressBar({ value, max, color, S }) {
  const safeMax = max === Infinity ? 1 : Math.max(max, 1);
  const ratio = max === Infinity ? 0 : Math.max(0, Math.min(1, value / safeMax));
  return (
    <View style={{ height: S(8), backgroundColor: '#EFE7DD', borderRadius: 999, overflow: 'hidden' }}>
      <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: color, borderRadius: 999 }} />
    </View>
  );
}

export default function AccountScreen({ navigation }) {
  const { scale, fontScale, verticalScale } = useAppScale();
  const { user, account, usageCounts, refreshAccount, refreshUsageCounts } = useAuth();
  const S = (n) => scale(n);
  const FS = (n) => fontScale(n);
  const VS = (n) => verticalScale(n);

  const [busy, setBusy] = useState('');
  const [localMsg, setLocalMsg] = useState('');

  useFocusEffect(useCallback(() => {
    refreshAccount();
    refreshUsageCounts();
  }, [refreshAccount, refreshUsageCounts]));

  const plan = getPlan(account?.plan || 'free');
  const garmentsLimit = plan.garmentsLimit;
  const outfitsLimit = plan.outfitsLimit;
  const bgLimit = plan.bgRemovals;
  const aiLimit = plan.aiCredits;

  const confirmAction = (title, message, onConfirm) => {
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

  const handlePlanChange = (planId) => {
    const target = getPlan(planId);
    confirmAction(
      `Cambiar a ${target.name}`,
      `Simulación de pago académico: se actualiza tu plan y tus cupos en tiempo real.\n\n${target.name} (${target.priceLabel})`,
      async () => {
        setBusy(`plan-${planId}`);
        setLocalMsg('');
        try {
          await changePlan(user.id, planId);
          await refreshAccount();
          await createNotification({
            userId: user.id,
            type: 'plan_updated',
            title: 'Plan actualizado',
            body: `Tu cuenta ahora está en el plan ${target.name}. Tus cupos ya se actualizaron.`,
          });
          setLocalMsg(`Listo. Tu plan ahora es ${target.name}.`);
        } catch (e) {
          setLocalMsg(e?.message || 'No se pudo cambiar el plan.');
        } finally {
          setBusy('');
        }
      }
    );
  };

  const handlePack = (pack) => {
    confirmAction(
      `Comprar ${pack.name}`,
      `Simulación de pago académico: se suman ${pack.credits} créditos IA a tu cuenta.\n\n${pack.name} (${pack.priceLabel})`,
      async () => {
        setBusy(`pack-${pack.id}`);
        setLocalMsg('');
        try {
          await addCreditPack(user.id, pack.credits);
          await refreshAccount();
          setLocalMsg(`Listo. Se sumaron ${pack.credits} créditos IA a tu cuenta.`);
        } catch (e) {
          setLocalMsg(e?.message || 'No se pudo sumar el pack.');
        } finally {
          setBusy('');
        }
      }
    );
  };

  const handleToggleWatermark = async () => {
    if (isWatermarkForcedOn(plan.id) || isWatermarkForcedOff(plan.id)) return;
    setBusy('watermark');
    setLocalMsg('');
    try {
      await setWatermarkEnabled(user.id, !account?.watermark_enabled);
      await refreshAccount();
    } catch (e) {
      setLocalMsg(e?.message || 'No se pudo actualizar la marca de agua.');
    } finally {
      setBusy('');
    }
  };

  const renewal = account?.plan_renews_at
    ? new Date(account.plan_renews_at).toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—';

  const usageRows = [
    { label: 'Prendas cargadas', value: usageCounts.garments, max: garmentsLimit, color: COLORS.primary },
    { label: 'Outfits guardados', value: usageCounts.outfits, max: outfitsLimit, color: COLORS.gold },
    { label: 'Recortes remove.bg restantes', value: account?.bg_removals_remaining ?? 0, max: bgLimit, color: COLORS.secondary, inverse: true },
    { label: 'Créditos IA restantes', value: account?.ai_credits_remaining ?? 0, max: aiLimit, color: COLORS.primary, inverse: true },
  ];

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={{ paddingBottom: VS(40) }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: VS(12), marginBottom: S(16) }}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ marginRight: S(12) }}>
            <Ionicons name="arrow-back" size={FS(24)} color={COLORS.text} />
          </TouchableOpacity>
          <Text style={{ fontSize: FS(24), fontWeight: '700', color: COLORS.primary }}>Mi cuenta y plan</Text>
        </View>

        <View style={{ backgroundColor: COLORS.white, borderRadius: S(16), padding: S(16), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(16) }}>
          <Text style={{ fontSize: FS(12), color: COLORS.textLight, textTransform: 'uppercase', letterSpacing: 0.8 }}>Cuenta</Text>
          <Text style={{ fontSize: FS(16), fontWeight: '600', color: COLORS.text, marginTop: S(6) }}>{user?.email}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S(8), marginTop: S(10) }}>
            <View style={{ backgroundColor: `${COLORS.primary}12`, borderRadius: 999, paddingHorizontal: S(10), paddingVertical: S(5) }}>
              <Text style={{ fontSize: FS(12), fontWeight: '700', color: COLORS.primary }}>Plan {plan.name}</Text>
            </View>
            <Text style={{ fontSize: FS(12), color: COLORS.textLight }}>Renueva: {renewal}</Text>
          </View>
        </View>

        <View style={{ backgroundColor: COLORS.white, borderRadius: S(16), padding: S(16), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(16) }}>
          <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: S(12) }}>
            Uso de tu plan
          </Text>
          {usageRows.map((row) => {
            const maxLabel = formatLimit(row.max);
            const shownValue = row.value;
            const progressValue = row.inverse ? (row.max === Infinity ? 0 : (row.max - shownValue)) : shownValue;
            const progressMax = row.max === Infinity ? 1 : row.max;
            return (
              <View key={row.label} style={{ marginBottom: S(12) }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: S(6) }}>
                  <Text style={{ fontSize: FS(13), color: COLORS.text }}>{row.label}</Text>
                  <Text style={{ fontSize: FS(13), fontWeight: '600', color: COLORS.text }}>
                    {shownValue}{row.max === Infinity ? '' : ` / ${maxLabel}`}
                  </Text>
                </View>
                {row.max === Infinity ? (
                  <Text style={{ fontSize: FS(11), color: COLORS.secondary }}>Ilimitado en tu plan</Text>
                ) : (
                  <ProgressBar value={progressValue} max={progressMax} color={row.color} S={S} />
                )}
              </View>
            );
          })}
        </View>

        <View style={{ backgroundColor: COLORS.white, borderRadius: S(16), padding: S(16), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(16) }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: S(12) }}>
              <Text style={{ fontSize: FS(14), fontWeight: '600', color: COLORS.text }}>Marca de agua en looks IA</Text>
              <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(4) }}>
                {isWatermarkForcedOn(plan.id) && 'En el plan Free la marca de agua está siempre activa.'}
                {isWatermarkForcedOff(plan.id) && 'En el plan Pro la marca de agua está desactivada.'}
                {!isWatermarkForcedOn(plan.id) && !isWatermarkForcedOff(plan.id) && 'Podés activarla o desactivarla cuando quieras.'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleToggleWatermark}
              disabled={busy === 'watermark' || isWatermarkForcedOn(plan.id) || isWatermarkForcedOff(plan.id)}
              style={{
                width: S(52), height: S(30), borderRadius: 999,
                backgroundColor: account?.watermark_enabled ? COLORS.primary : '#D8D2CA',
                padding: S(3), justifyContent: 'center',
                opacity: (isWatermarkForcedOn(plan.id) || isWatermarkForcedOff(plan.id)) ? 0.6 : 1,
              }}
            >
              <View style={{ width: S(24), height: S(24), borderRadius: 999, backgroundColor: COLORS.white, alignSelf: account?.watermark_enabled ? 'flex-end' : 'flex-start' }} />
            </TouchableOpacity>
          </View>
        </View>

        {localMsg ? (
          <View style={{ backgroundColor: '#F7F2EA', borderWidth: 1, borderColor: COLORS.border, borderRadius: S(10), padding: S(12), marginBottom: S(16) }}>
            <Text style={{ color: COLORS.text, fontSize: FS(13), textAlign: 'center' }}>{localMsg}</Text>
          </View>
        ) : null}

        <Text style={{ fontSize: FS(18), fontWeight: '700', color: COLORS.text, marginBottom: S(10) }}>Planes</Text>
        {PLAN_ORDER.map((planId) => {
          const p = PLANS[planId];
          const current = account?.plan === p.id;
          return (
            <View key={p.id} style={{ backgroundColor: COLORS.white, borderRadius: S(16), padding: S(16), borderWidth: 1.5, borderColor: current ? COLORS.primary : COLORS.border, marginBottom: S(12) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={{ fontSize: FS(18), fontWeight: '700', color: COLORS.text }}>{p.name}</Text>
                  <Text style={{ fontSize: FS(13), color: COLORS.primary, marginTop: S(2), fontWeight: '600' }}>{p.priceLabel}</Text>
                </View>
                {current ? (
                  <View style={{ backgroundColor: `${COLORS.secondary}18`, borderRadius: 999, paddingHorizontal: S(10), paddingVertical: S(5) }}>
                    <Text style={{ fontSize: FS(11), fontWeight: '700', color: COLORS.secondary }}>Plan actual</Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ fontSize: FS(13), color: COLORS.textLight, marginTop: S(8), marginBottom: S(10) }}>{p.tagline}</Text>
              {p.includes.map((item) => (
                <View key={item} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: S(8), marginBottom: S(6) }}>
                  <Ionicons name="checkmark" size={FS(14)} color={COLORS.secondary} style={{ marginTop: S(2) }} />
                  <Text style={{ flex: 1, fontSize: FS(13), color: COLORS.text }}>{item}</Text>
                </View>
              ))}
              {p.excludes.map((item) => (
                <View key={item} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: S(8), marginBottom: S(6) }}>
                  <Ionicons name="remove" size={FS(14)} color={COLORS.textLight} style={{ marginTop: S(2) }} />
                  <Text style={{ flex: 1, fontSize: FS(13), color: COLORS.textLight }}>{item}</Text>
                </View>
              ))}
              {!current ? (
                <TouchableOpacity
                  style={{ marginTop: S(12), backgroundColor: COLORS.primary, borderRadius: S(10), paddingVertical: S(12), alignItems: 'center', opacity: busy === `plan-${p.id}` ? 0.7 : 1 }}
                  onPress={() => handlePlanChange(p.id)}
                  disabled={!!busy}
                >
                  {busy === `plan-${p.id}` ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '600', fontSize: FS(14) }}>Elegir {p.name}</Text>}
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}

        <Text style={{ fontSize: FS(18), fontWeight: '700', color: COLORS.text, marginTop: S(8), marginBottom: S(10) }}>Packs de créditos extra</Text>
        {CREDIT_PACKS.map((pack) => (
          <View key={pack.id} style={{ backgroundColor: COLORS.white, borderRadius: S(14), padding: S(16), borderWidth: 1, borderColor: COLORS.border, marginBottom: S(10) }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, paddingRight: S(10) }}>
                <Text style={{ fontSize: FS(16), fontWeight: '700', color: COLORS.text }}>{pack.name}</Text>
                <Text style={{ fontSize: FS(13), color: COLORS.textLight, marginTop: S(4) }}>{pack.description}</Text>
              </View>
              <Text style={{ fontSize: FS(15), fontWeight: '700', color: COLORS.primary }}>{pack.priceLabel}</Text>
            </View>
            <TouchableOpacity
              style={{ marginTop: S(12), backgroundColor: '#F7F2EA', borderRadius: S(10), paddingVertical: S(12), alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, opacity: busy === `pack-${pack.id}` ? 0.7 : 1 }}
              onPress={() => handlePack(pack)}
              disabled={!!busy}
            >
              {busy === `pack-${pack.id}` ? <ActivityIndicator color={COLORS.primary} /> : <Text style={{ color: COLORS.primary, fontWeight: '600', fontSize: FS(14) }}>Sumar {pack.credits} créditos</Text>}
            </TouchableOpacity>
          </View>
        ))}

        <Text style={{ fontSize: FS(12), color: COLORS.textLight, textAlign: 'center', marginTop: S(8), lineHeight: FS(18) }}>
          Simulación académica: los pagos no son reales. Los planes y cupos se actualizan en Supabase para demostrar el flujo completo.
        </Text>
      </ScrollView>
    </ScreenWrapper>
  );
}
