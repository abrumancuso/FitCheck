/**
 * ProfileScreen — Perfil
 */

import { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, Alert, ScrollView, ActivityIndicator, Image, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useBodyPhoto } from '../hooks/useBodyPhoto';
import { withCacheBuster } from '../services/bodyPhotoService';
import { getClothingItems } from '../services/clothingService';
import { getOutfits } from '../services/outfitService';
import { COLORS } from '../constants/theme';
import { useAppScale } from '../utils/responsive';
import ScreenWrapper from '../components/ScreenWrapper';
import { getPlan } from '../constants/plans';

export default function ProfileScreen({ navigation }) {
  const { scale, fontScale, verticalScale } = useAppScale();
  const { user, account, logout, refreshAccount, refreshUsageCounts } = useAuth();
  const { bodyPhotoUrl, bodyPhotoVersion, changePhoto, uploading: uploadingPhoto } = useBodyPhoto();
  const [items, setItems] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    (async () => {
      try {
        const [clothes, savedOutfits] = await Promise.all([
          getClothingItems(user.id),
          getOutfits(user.id),
        ]);
        setItems(clothes);
        setOutfits(savedOutfits);
        await Promise.all([refreshAccount(), refreshUsageCounts()]);
      } catch (_) {} finally {
        setLoading(false);
      }
    })();
  }, [user?.id]));

  const confirmLogout = () => {
    if (Platform.OS === 'web') {
      // eslint-disable-next-line no-alert
      const ok = window.confirm('¿Querés cerrar sesión?');
      if (ok) logout();
      return;
    }
    Alert.alert('Cerrar sesión', '¿Querés cerrar sesión?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const confirmChangePhoto = () => {
    if (Platform.OS === 'web') {
      changePhoto('gallery');
      return;
    }
    Alert.alert('Foto de cuerpo', '¿Desde dónde querés elegirla?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Galería', onPress: () => changePhoto('gallery') },
      { text: 'Cámara', onPress: () => changePhoto('camera') },
    ]);
  };

  const previewSource = bodyPhotoUrl ? withCacheBuster(bodyPhotoUrl, bodyPhotoVersion) : null;
  const initials = (user?.email?.[0] || 'F').toUpperCase();
  const S = (n) => scale(n);
  const FS = (n) => fontScale(n);
  const VS = (n) => verticalScale(n);
  const plan = getPlan(account?.plan || 'free');

  const categories = [...new Set(items.map((i) => i.category))];
  const daysActive = Math.floor((Date.now() - new Date(user?.created_at || Date.now()).getTime()) / (1000 * 60 * 60 * 24));

  const STATS = [
    { icon: 'shirt-outline', number: items.length, label: 'Prendas', color: COLORS.primary },
    { icon: 'layers-outline', number: categories.length, label: 'Categorías', color: COLORS.secondary },
    { icon: 'sparkles-outline', number: outfits.length, label: 'Outfits', color: COLORS.gold },
    { icon: 'calendar-outline', number: daysActive, label: 'Días activo', color: '#6B4FA0' },
  ];

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={{ paddingBottom: VS(40) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: S(4), paddingTop: VS(12), marginBottom: S(8) }}>
          <Text style={{ fontSize: FS(24), fontWeight: '700', color: COLORS.primary }}>Mi Perfil</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Notifications')} style={{ width: S(40), height: S(40), borderRadius: S(20), backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="notifications-outline" size={FS(20)} color={COLORS.primary} />
          </TouchableOpacity>
        </View>

        <View style={{ alignItems: 'center', paddingTop: VS(12) }}>
          {previewSource ? (
            <Image source={{ uri: previewSource }} style={{ width: S(72), height: S(72), borderRadius: S(36), borderWidth: S(2), borderColor: COLORS.gold, marginBottom: S(12) }} />
          ) : (
            <View style={{ width: S(72), height: S(72), borderRadius: S(36), backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center', marginBottom: S(12) }}>
              <Text style={{ fontSize: FS(28), fontWeight: '700', color: '#fff' }}>{initials}</Text>
            </View>
          )}
          <Text style={{ fontSize: FS(15), color: '#1A1A1A', fontWeight: '500', marginBottom: S(4) }}>{user?.email}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S(6), marginBottom: S(10) }}>
            <View style={{ backgroundColor: `${COLORS.primary}12`, borderRadius: 999, paddingHorizontal: S(10), paddingVertical: S(4) }}>
              <Text style={{ fontSize: FS(11), fontWeight: '700', color: COLORS.primary }}>Plan {plan.name}</Text>
            </View>
            <Text style={{ fontSize: FS(12), color: COLORS.textLight }}>{account?.ai_credits_remaining ?? 0} créditos IA</Text>
          </View>
          <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginBottom: S(24) }}>
            Miembro desde {new Date(user?.created_at || Date.now()).toLocaleDateString('es-AR', { year: 'numeric', month: 'long' })}
          </Text>
        </View>

        <View style={{ gap: S(10), marginBottom: S(24) }}>
          <TouchableOpacity style={{ backgroundColor: COLORS.white, borderRadius: S(14), borderWidth: 1, borderColor: COLORS.border, padding: S(16), flexDirection: 'row', alignItems: 'center' }} onPress={() => navigation.navigate('Account')} activeOpacity={0.85}>
            <View style={{ width: S(38), height: S(38), borderRadius: S(19), backgroundColor: `${COLORS.gold}20`, alignItems: 'center', justifyContent: 'center', marginRight: S(12) }}>
              <Ionicons name="card-outline" size={FS(18)} color={COLORS.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: FS(15), fontWeight: '600', color: COLORS.text }}>Mi cuenta y plan</Text>
              <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(2) }}>Cupos, créditos y suscripción</Text>
            </View>
            <Ionicons name="chevron-forward" size={FS(18)} color={COLORS.textLight} />
          </TouchableOpacity>

          {account?.role === 'admin' ? (
            <TouchableOpacity style={{ backgroundColor: COLORS.white, borderRadius: S(14), borderWidth: 1, borderColor: COLORS.border, padding: S(16), flexDirection: 'row', alignItems: 'center' }} onPress={() => navigation.navigate('AdminPanel')} activeOpacity={0.85}>
              <View style={{ width: S(38), height: S(38), borderRadius: S(19), backgroundColor: `${COLORS.secondary}18`, alignItems: 'center', justifyContent: 'center', marginRight: S(12) }}>
                <Ionicons name="shield-checkmark-outline" size={FS(18)} color={COLORS.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: FS(15), fontWeight: '600', color: COLORS.text }}>Panel Superadmin</Text>
                <Text style={{ fontSize: FS(12), color: COLORS.textLight, marginTop: S(2) }}>Métricas, APIs y usuarios</Text>
              </View>
              <Ionicons name="chevron-forward" size={FS(18)} color={COLORS.textLight} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={{ marginBottom: S(24) }}>
          <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, letterSpacing: 0.8, marginBottom: S(10), textTransform: 'uppercase' }}>Foto de cuerpo</Text>
          <View style={{ backgroundColor: COLORS.white, borderRadius: S(14), borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' }}>
            {previewSource ? (
              <View style={{ height: VS(180), backgroundColor: '#F5F0EB' }}>
                <Image source={{ uri: previewSource }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
              </View>
            ) : (
              <View style={{ height: VS(120), alignItems: 'center', justifyContent: 'center', gap: S(6) }}>
                <Ionicons name="person-outline" size={S(32)} color={COLORS.border} />
                <Text style={{ fontSize: FS(13), fontWeight: '600', color: '#1A1A1A' }}>Todavía no subiste tu foto</Text>
                <Text style={{ fontSize: FS(11), color: COLORS.textLight, textAlign: 'center', paddingHorizontal: S(24) }}>El Probador Virtual la va a usar automáticamente</Text>
              </View>
            )}
            {uploadingPhoto && (
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(253,248,240,0.9)', justifyContent: 'center', alignItems: 'center', gap: S(8) }}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={{ fontSize: FS(12), color: COLORS.primary }}>Guardando…</Text>
              </View>
            )}
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S(6), paddingVertical: S(13), borderTopWidth: 1, borderTopColor: COLORS.border }} onPress={confirmChangePhoto} disabled={uploadingPhoto} activeOpacity={0.85}>
              <Ionicons name={bodyPhotoUrl ? 'create-outline' : 'add-outline'} size={FS(16)} color={COLORS.primary} />
              <Text style={{ fontSize: FS(13), fontWeight: '600', color: COLORS.primary }}>{bodyPhotoUrl ? 'Actualizar / Cambiar foto de cuerpo' : 'Subir foto de cuerpo'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <View style={{ flexDirection: 'row', gap: S(10), marginBottom: S(24) }}>
            {[1, 2, 3, 4].map((_, i) => (
              <View key={i} style={{ flex: 1, height: VS(100), backgroundColor: '#F5F0EB', borderRadius: S(14) }} />
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: S(10), marginBottom: S(24), flexWrap: 'wrap' }}>
            {STATS.map((stat, i) => (
              <View key={i} style={{ width: '47%', backgroundColor: COLORS.white, borderRadius: S(14), paddingVertical: S(18), paddingHorizontal: S(8), alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: S(3) }, shadowOpacity: 0.07, shadowRadius: S(8), elevation: 3 }}>
                <View style={{ width: S(38), height: S(38), borderRadius: S(19), backgroundColor: `${stat.color}15`, justifyContent: 'center', alignItems: 'center', marginBottom: S(8) }}>
                  <Ionicons name={stat.icon} size={FS(20)} color={stat.color} />
                </View>
                <Text style={{ fontSize: FS(22), fontWeight: '700', color: '#1A1A1A' }}>{stat.number}</Text>
                <Text style={{ fontSize: FS(11), color: COLORS.textLight, marginTop: S(2), textTransform: 'uppercase', letterSpacing: 0.8, textAlign: 'center' }}>{stat.label}</Text>
              </View>
            ))}
          </View>
        )}

        {categories.length > 0 && (
          <View style={{ marginBottom: S(24) }}>
            <Text style={{ fontSize: FS(13), fontWeight: '700', color: COLORS.text, letterSpacing: 0.8, marginBottom: S(10), textTransform: 'uppercase' }}>Tus categorías</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S(8) }}>
              {categories.map((cat) => {
                const count = items.filter((i) => i.category === cat).length;
                return (
                  <View key={cat} style={{ backgroundColor: COLORS.white, borderRadius: S(10), paddingVertical: S(8), paddingHorizontal: S(14), borderWidth: 1, borderColor: COLORS.border, flexDirection: 'row', alignItems: 'center', gap: S(6) }}>
                    <Text style={{ fontSize: FS(13), fontWeight: '600', color: '#1A1A1A' }}>{cat}</Text>
                    <View style={{ backgroundColor: COLORS.primary + '15', borderRadius: S(6), paddingHorizontal: S(6), paddingVertical: S(1) }}>
                      <Text style={{ fontSize: FS(11), fontWeight: '600', color: COLORS.primary }}>{count}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S(6), paddingVertical: S(14), marginTop: S(12), borderWidth: 1, borderColor: COLORS.border, borderRadius: S(10) }} onPress={confirmLogout}>
          <Ionicons name="log-out-outline" size={FS(16)} color={COLORS.error} />
          <Text style={{ color: COLORS.error, fontSize: FS(15), fontWeight: '500' }}>Cerrar sesión</Text>
        </TouchableOpacity>

        <Text style={{ textAlign: 'center', fontSize: FS(12), color: COLORS.textLight, marginTop: VS(24) }}>FitCheck v1.0</Text>
      </ScrollView>
    </ScreenWrapper>
  );
}
