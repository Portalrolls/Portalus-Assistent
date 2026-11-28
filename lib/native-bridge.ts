import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
export type Capabilities = { overlay: boolean; volumeShortcut: boolean; startup: boolean; media: boolean; tasks: boolean; speech: boolean };
export type Permissions = { overlay: boolean; accessibility: boolean; notifications: boolean; microphone: boolean };
export type Media = { available: boolean; title: string; artist: string; playing: boolean };
export type NativeNotification = { id: string; title: string; text: string; app: string };
export type AudioDevice = { name: string; type: string };
interface PortalusModule {
  getCapabilities(): Promise<Capabilities>; getPermissions(): Promise<Permissions>;
  openPermissionSettings(kind: string): Promise<unknown>;
  setOverlayEnabled(enabled: boolean): Promise<boolean>; setStartupEnabled(enabled: boolean): Promise<boolean>;
  setOverlayAppearance(theme: string, color: string, style: string): Promise<boolean>;
  getMedia(): Promise<Media>; mediaAction(action: string): Promise<boolean>;
  getNotifications(): Promise<NativeNotification[]>; getAudioDevices(): Promise<AudioDevice[]>;
  launchApp(name: string): Promise<boolean>;
  startListening(): Promise<boolean>; stopListening(): Promise<boolean>; speak(text: string): Promise<boolean>;
  addListener(event: string, callback: (data: any) => void): { remove(): void };
}
export const native = Platform.OS === 'web' ? null : requireOptionalNativeModule<PortalusModule>('PortalusNative');
export const unavailable: Capabilities = { overlay: false, volumeShortcut: false, startup: false, media: false, tasks: false, speech: false };
export const noPermissions: Permissions = { overlay: false, accessibility: false, notifications: false, microphone: false };
export function nativeExplanation(feature: string): string {
  if (Platform.OS === 'web' || !native) return 'Нужна нативная сборка. Web Preview и Expo Go не поддерживают этот модуль.';
  if (Platform.OS === 'ios') return `${feature}: iOS не разрешает глобальное наложение, перехват громкости, автозапуск и доступ к чужим процессам. Остров доступен внутри приложения.`;
  return `${feature}: проверьте разрешения в настройках Android.`;
}
