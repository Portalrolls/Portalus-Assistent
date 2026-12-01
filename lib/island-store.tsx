import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import { native, unavailable, noPermissions, type Capabilities, type Permissions } from './native-bridge';
import { remainingSeconds, nextAlarm } from './island-core';
import type { ChatMessage } from './local-ai';
import { normalizeAssistantMemory, type AssistantMemory } from './assistant-memory';

export type Settings = { theme: 'dark' | 'light' | 'color'; accent: string; material: 'matte' | 'glass' | 'soft'; provider: 'ollama' | 'api'; apiProvider: string; memoryInCloud: boolean; endpoint: string; apiEndpoint: string; model: string; imageEndpoint: string; voice: boolean; reduceMotion: boolean; background: boolean; startup: boolean };
const defaults: Settings = { theme: 'dark', accent: '#B8ACFF', material: 'matte', provider: 'ollama', apiProvider: 'glm', memoryInCloud: false, endpoint: 'http://127.0.0.1:11434', apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4', model: '', imageEndpoint: '', voice: false, reduceMotion: false, background: false, startup: false };
export function palette(settings: Settings) {
  const light = settings.theme === 'light';
  return { background: light ? '#F3F2F6' : '#101114', surface: light ? '#FFFFFF' : settings.theme === 'color' ? '#252335' : '#1B1C21', raised: light ? '#EAE9EF' : '#25262D', text: light ? '#17171D' : '#F6F5FA', muted: light ? '#656572' : '#A1A1B0', border: light ? '#D9D8E2' : '#33343F', accent: settings.accent, onAccent: '#15121E' };
}
interface Store {
  settings: Settings; updateSettings(patch: Partial<Settings>): void; colors: ReturnType<typeof palette>;
  capabilities: Capabilities; permissions: Permissions; refreshNative(): Promise<void>;
  notice: string; notify(text: string): void; now: number; seconds: number; running: boolean;
  startTimer(seconds: number): Promise<void>; pauseTimer(): Promise<void>; resetTimer(): Promise<void>;
  scheduleAlarm(time: string): Promise<void>; removeAlarm(): Promise<void>; alarm: string;
  apiKey: string; updateApiKey(key: string, providerId?: string): void;
  memory: AssistantMemory; updateMemory(value: unknown): void;
  messages: ChatMessage[]; setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
}
const Context = createContext<Store | null>(null);
const KEY = 'portalus.preferences.v1';
const KEY_API = 'portalus.apikey.v1';
const KEY_MEMORY = 'portalus.memory.v1';
export function IslandProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState(defaults); const [loaded, setLoaded] = useState(false);
  const [capabilities, setCapabilities] = useState(unavailable); const [permissions, setPermissions] = useState(noPermissions);
  const [notice, notify] = useState(''); const [now, setNow] = useState(() => Platform.OS === 'web' ? 0 : Date.now());
  const [deadline, setDeadline] = useState<number | null>(null); const [paused, setPaused] = useState(0);
  const [alarm, setAlarm] = useState(''); const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [apiKey, setApiKey] = useState('');
  const [memory, setMemory] = useState<AssistantMemory>(() => normalizeAssistantMemory(null));
  const [memoryLoaded, setMemoryLoaded] = useState(false);
  const timerId = useRef<string | null>(null); const alarmId = useRef<string | null>(null); const generation = useRef(0);
  const seconds = remainingSeconds(deadline, paused, now);
  async function refreshNative() {
    if (!native) return;
    try { setCapabilities(await native.getCapabilities()); setPermissions(await native.getPermissions()); } catch { notify('Не удалось прочитать нативные разрешения.'); }
  }
  useEffect(() => {
    setNow(Date.now());
    AsyncStorage.getItem(KEY).then(raw => {
      if (raw) {
        try {
          const value = JSON.parse(raw);
          const safe: Partial<Settings> = {};
          if (['dark', 'light', 'color'].includes(value.theme)) safe.theme = value.theme;
          if (['matte', 'glass', 'soft'].includes(value.material)) safe.material = value.material;
          if (['ollama', 'api'].includes(value.provider)) safe.provider = value.provider;
          if (typeof value.apiProvider === 'string' && /^[a-z0-9-]{1,32}$/.test(value.apiProvider)) safe.apiProvider = value.apiProvider;
          if (typeof value.memoryInCloud === 'boolean') safe.memoryInCloud = value.memoryInCloud;
          if (/^#[0-9a-f]{6}$/i.test(value.accent)) safe.accent = value.accent;
          for (const key of ['endpoint', 'apiEndpoint', 'model', 'imageEndpoint'] as const) if (typeof value[key] === 'string' && value[key].length < 512) safe[key] = value[key];
          for (const key of ['voice', 'reduceMotion', 'background', 'startup'] as const) if (typeof value[key] === 'boolean') safe[key] = value[key];
          setSettings({ ...defaults, ...safe });
        } catch { notify('Настройки повреждены; использованы безопасные значения.'); }
      }
    }).finally(() => setLoaded(true));
    AsyncStorage.getItem(KEY_MEMORY).then(raw => {
      if (!raw) return;
      try { setMemory(normalizeAssistantMemory(JSON.parse(raw))); }
      catch { notify('Память повреждена; загружена пустая память.'); }
    }).catch(() => notify('Не удалось загрузить память.')).finally(() => setMemoryLoaded(true));
    void refreshNative();
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (enabled) setSettings(s => ({ ...s, reduceMotion: true })); });
    const sub = AppState.addEventListener('change', state => { if (state === 'active') { setNow(Date.now()); void refreshNative(); } });
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(tick); sub.remove(); };
  }, []);
  function updateApiKey(value: string, providerId = settings.apiProvider) {
    if (!/^[a-z0-9-]{1,32}$/.test(providerId)) { notify('Некорректный идентификатор API-провайдера.'); return; }
    if (providerId === settings.apiProvider) setApiKey(value);
    if (Platform.OS === 'web') return;
    const keyName = `${KEY_API}.${providerId}`;
    if (value) SecureStore.setItemAsync(keyName, value).catch(() => notify('Не удалось сохранить ключ в защищённом хранилище устройства.'));
    else SecureStore.deleteItemAsync(keyName).catch(() => {});
  }
  useEffect(() => {
    if (Platform.OS === 'web') { setApiKey(''); return; }
    let active = true;
    setApiKey('');
    SecureStore.getItemAsync(KEY_API + '.' + settings.apiProvider).then(async value => {
      if (!active) return;
      if (value) { setApiKey(value); return; }
      // Migrate the previous single-key setting without exposing it in preferences or logs.
      if (settings.apiProvider === 'glm') {
        const legacy = await SecureStore.getItemAsync(KEY_API).catch(() => null);
        if (legacy && active) {
          await SecureStore.setItemAsync(KEY_API + '.' + settings.apiProvider, legacy).catch(() => {});
          await SecureStore.deleteItemAsync(KEY_API).catch(() => {});
          setApiKey(legacy);
        }
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [settings.apiProvider]);
  useEffect(() => {
    if (!memoryLoaded) return;
    AsyncStorage.setItem(KEY_MEMORY, JSON.stringify(memory)).catch(() => notify('Не удалось сохранить память.'));
  }, [memory, memoryLoaded]);
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(KEY, JSON.stringify(settings)).catch(() => notify('Не удалось сохранить настройки.'));
    if (native && capabilities.overlay) native.setOverlayAppearance(settings.theme, settings.accent, settings.material).catch(() => notify('Не удалось изменить внешний вид наложения.'));
  }, [settings, loaded, capabilities.overlay]);
  useEffect(() => {
    if (deadline !== null && seconds === 0) { setDeadline(null); setPaused(0); notify('Таймер завершён.'); timerId.current = null; }
  }, [deadline, seconds]);
  async function cancelTimerNotification() {
    if (timerId.current && Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(timerId.current).catch(() => {});
    timerId.current = null;
  }
  async function notificationAccess(): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('portalus-alarms', { name: 'Будильники и таймеры', importance: Notifications.AndroidImportance.HIGH, sound: 'default' });
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    return permission.granted;
  }
  async function startTimer(value: number) {
    if (!Number.isFinite(value) || value <= 0 || value > 86400) { notify('Укажите длительность от 1 секунды до 24 часов.'); return; }
    const token = ++generation.current; await cancelTimerNotification();
    const end = Date.now() + Math.round(value) * 1000; setPaused(Math.round(value)); setDeadline(end); setNow(Date.now());
    try {
      if (await notificationAccess()) {
        if (token !== generation.current) return;
        const id = await Notifications.scheduleNotificationAsync({ content: { title: 'Portalus', body: 'Таймер завершён', sound: 'default' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(end), channelId: 'portalus-alarms' } });
        if (token === generation.current) timerId.current = id; else await Notifications.cancelScheduledNotificationAsync(id);
      } else notify('Таймер запущен. Без разрешения на уведомления сигнал доступен только в открытом приложении.');
    } catch { notify('Таймер запущен, но системное уведомление не удалось запланировать.'); }
  }
  async function pauseTimer() { ++generation.current; const left = remainingSeconds(deadline, paused); setPaused(left); setDeadline(null); await cancelTimerNotification(); }
  async function resetTimer() { ++generation.current; setPaused(0); setDeadline(null); await cancelTimerNotification(); }
  async function scheduleAlarm(time: string) {
    try {
      if (!/^\d{2}:\d{2}$/.test(time)) throw new Error('Введите время в формате 07:30.');
      const [hour, minute] = time.split(':').map(Number); const date = nextAlarm(hour, minute);
      if (!(await notificationAccess())) { notify('Для будильника требуется нативная сборка и разрешение на уведомления.'); return; }
      await removeAlarm();
      alarmId.current = await Notifications.scheduleNotificationAsync({ content: { title: 'Portalus — будильник', body: 'Время просыпаться', sound: 'default' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'portalus-alarms' } });
      setAlarm(time); notify(`Будильник: ${date.toLocaleString('ru-RU')}. Это системное уведомление, не замена гарантированному системному будильнику.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Не удалось создать будильник.'); }
  }
  async function removeAlarm() { if (alarmId.current) await Notifications.cancelScheduledNotificationAsync(alarmId.current); alarmId.current = null; setAlarm(''); }
  return <Context.Provider value={{ settings, updateSettings: patch => setSettings(s => ({ ...s, ...patch })), colors: palette(settings), capabilities, permissions, refreshNative, notice, notify, now, seconds, running: deadline !== null, startTimer, pauseTimer, resetTimer, scheduleAlarm, removeAlarm, alarm, apiKey, updateApiKey, memory, updateMemory: value => setMemory(normalizeAssistantMemory(value)), messages, setMessages }}>{children}</Context.Provider>;
}
export function useIsland(): Store { const value = useContext(Context); if (!value) throw new Error('IslandProvider required'); return value; }
