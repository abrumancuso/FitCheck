/**
 * NotificationsScreen — Bandeja de avisos
 */

import { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../constants/theme';
import { useAppScale } from '../utils/responsive';
import ScreenWrapper from '../components/ScreenWrapper';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '../services/accountService';

const ICONS = {
  vton_ready: 'sparkles-outline',
  vton_error: 'alert-circle-outline',
  credits_low: 'wallet-outline',
  plan_updated: 'card-outline',
};

export default function NotificationsScreen({ navigation }) {
  const { scale, fontScale, verticalScale } = useAppScale();
  const { user } = useAuth();
  const S = (n) => scale(n);
  const FS = (n) => fontScale(n);
  const VS = (n) => verticalScale(n);

  const [items, setItems] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    if (!user?.id) return;
    try {
      const data = await getNotifications(user.id, 40);
      setItems(data);
    } catch (_) {}
  };

  useFocusEffect(useCallback(() => { load(); }, [user?.id]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const handleMarkAll = async () => {
    await markAllNotificationsRead(user.id);
    load();
  };

  const handleOpen = async (item) => {
    if (!item.read) {
      await markNotificationRead(item.id);
      load();
    }
  };

  return (
    <ScreenWrapper>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: VS(12), marginBottom: S(16) }}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ marginRight: S(12) }}>
          <Ionicons name="arrow-back" size={FS(24)} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={{ flex: 1, fontSize: FS(24), fontWeight: '700', color: COLORS.primary }}>Avisos</Text>
        {items.some((i) => !i.read) ? (
          <TouchableOpacity onPress={handleMarkAll}>
            <Text style={{ fontSize: FS(12), color: COLORS.primary, fontWeight: '600' }}>Marcar leídos</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: VS(40) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}
      >
        {items.length === 0 ? (
          <View style={{ alignItems: 'center', paddingTop: VS(60) }}>
            <Ionicons name="notifications-off-outline" size={S(42)} color={COLORS.border} />
            <Text style={{ fontSize: FS(16), fontWeight: '600', color: COLORS.text, marginTop: S(12) }}>No tenés avisos</Text>
            <Text style={{ fontSize: FS(13), color: COLORS.textLight, marginTop: S(6), textAlign: 'center' }}>
              Acá vas a ver cuando tu look esté listo o si te quedás sin créditos.
            </Text>
          </View>
        ) : (
          items.map((item) => (
            <TouchableOpacity
              key={item.id}
              onPress={() => handleOpen(item)}
              activeOpacity={0.85}
              style={{
                backgroundColor: item.read ? COLORS.white : '#FBF4EC',
                borderWidth: 1,
                borderColor: item.read ? COLORS.border : '#EADBC8',
                borderRadius: S(14),
                padding: S(14),
                marginBottom: S(10),
                flexDirection: 'row',
                gap: S(12),
              }}
            >
              <View style={{ width: S(36), height: S(36), borderRadius: S(18), backgroundColor: `${COLORS.primary}10`, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={ICONS[item.type] || 'notifications-outline'} size={FS(18)} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: S(8) }}>
                  <Text style={{ flex: 1, fontSize: FS(14), fontWeight: '700', color: COLORS.text }}>{item.title}</Text>
                  {!item.read ? <View style={{ width: S(8), height: S(8), borderRadius: 999, backgroundColor: COLORS.gold }} /> : null}
                </View>
                <Text style={{ fontSize: FS(13), color: COLORS.textLight, marginTop: S(4), lineHeight: FS(18) }}>{item.body}</Text>
                <Text style={{ fontSize: FS(11), color: COLORS.textLight, marginTop: S(8) }}>
                  {new Date(item.created_at).toLocaleString('es-AR')}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}
