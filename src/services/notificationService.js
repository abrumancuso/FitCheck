/**
 * notificationService.js — Notificaciones locales (mobile + web)
 * =============================================================
 */

import { Platform } from 'react-native';

let Notifications = null;
let handlerSet = false;

async function getNotificationsModule() {
  if (Platform.OS === 'web') return null;
  if (Notifications) return Notifications;
  try {
    Notifications = require('expo-notifications');
    if (!handlerSet && Notifications?.setNotificationHandler) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
      handlerSet = true;
    }
    return Notifications;
  } catch (e) {
    console.warn('[notif] expo-notifications no disponible:', e?.message);
    return null;
  }
}

export async function ensureNotificationPermission() {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const result = await Notification.requestPermission();
    return result === 'granted';
  }

  const Mod = await getNotificationsModule();
  if (!Mod?.getPermissionsAsync) return false;
  const current = await Mod.getPermissionsAsync();
  if (current.status === 'granted') return true;
  if (current.canAskAgain === false) return false;
  const asked = await Mod.requestPermissionsAsync();
  return asked.status === 'granted';
}

export async function notifyLocal({ title, body }) {
  try {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !('Notification' in window)) return false;
      if (Notification.permission !== 'granted') return false;
      // eslint-disable-next-line no-new
      new Notification(title, { body });
      return true;
    }

    const Mod = await getNotificationsModule();
    if (!Mod?.scheduleNotificationAsync) return false;
    const perm = await Mod.getPermissionsAsync();
    if (perm.status !== 'granted') return false;

    await Mod.scheduleNotificationAsync({
      content: { title, body, sound: false },
      trigger: null,
    });
    return true;
  } catch (e) {
    console.warn('[notif] no se pudo enviar notificación local:', e?.message);
    return false;
  }
}
