import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { Action, Card, Input, Label, Shell, ToolButton, styles } from '@/components/island-ui';
import { PortalusIcon } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';
import { native, nativeExplanation, type AudioDevice, type Media, type NativeNotification } from '@/lib/native-bridge';

export default function ToolsScreen() {
  const { colors, capabilities, permissions, notify, alarm, scheduleAlarm, removeAlarm } = useIsland();
  const [alarmInput, setAlarmInput] = useState('07:30');
  const [media, setMedia] = useState<Media>({ available: false, title: '', artist: '', playing: false });
  const [devices, setDevices] = useState<AudioDevice[]>([]); const [notifications, setNotifications] = useState<NativeNotification[]>([]);
  async function refresh() {
    if (!native) return;
    try { const [m, d, n] = await Promise.all([native.getMedia(), native.getAudioDevices(), native.getNotifications()]); setMedia(m); setDevices(d); setNotifications(n); } catch { notify('Не удалось обновить системные данные.'); }
  }
  useEffect(() => { void refresh(); const tick = setInterval(() => void refresh(), 5000); return () => clearInterval(tick); }, []);
  async function mediaAction(action: string) { if (!native) return; try { if (!(await native.mediaAction(action))) notify('Активная медиасессия не найдена.'); await refresh(); } catch { notify('Не удалось управлять музыкой.'); } }
  async function openCalendar() { try { if (native) { if (!(await native.launchApp('calendar'))) notify('Календарь недоступен на этом устройстве.'); } else await Linking.openURL('https://calendar.google.com'); } catch { notify('Не удалось открыть календарь.'); } }
  return <Shell title="Место для полезного" subtitle="Музыка, уведомления и время. Без лишнего.">
    <Card><View style={styles.row}><Label size={18} style={styles.heading}>Сейчас играет</Label><PortalusIcon name="music" color={colors.accent} /></View><View style={{ gap: 4 }}><Label size={20}>{media.available ? media.title || 'Без названия' : 'Нет доступной медиасессии'}</Label><Label muted size={13}>{media.available ? media.artist : capabilities.media ? 'Разрешите доступ к уведомлениям и запустите музыку.' : nativeExplanation('Музыка из других приложений')}</Label></View><View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}><ToolButton icon="prev" label="Предыдущий трек" disabled={!media.available} onPress={() => void mediaAction('previous')} /><ToolButton icon={media.playing ? 'pause' : 'play'} label={media.playing ? 'Пауза' : 'Воспроизвести'} active disabled={!media.available} onPress={() => void mediaAction('playPause')} /><ToolButton icon="next" label="Следующий трек" disabled={!media.available} onPress={() => void mediaAction('next')} /></View></Card>
    <Card><View style={styles.row}><Label size={18} style={styles.heading}>Будильник</Label><PortalusIcon name="bell" color={colors.accent} /></View><Label muted size={13}>Одно уведомление в ближайшее выбранное время. Доставка зависит от настроек ОС, режима фокусирования и энергосбережения.</Label><View style={styles.row}><Input accessibilityLabel="Время будильника" value={alarmInput} onChangeText={setAlarmInput} placeholder="07:30" keyboardType="numbers-and-punctuation" maxLength={5} style={{ flex: 1 }} /><Action label="Установить" onPress={() => void scheduleAlarm(alarmInput)} /></View>{alarm !== '' && <View style={styles.row}><Label>Установлен на {alarm}</Label><ToolButton icon="close" label="Удалить будильник" onPress={() => { void removeAlarm().catch(() => notify('Не удалось удалить будильник.')); }} /></View>}</Card>
    <Card><View style={styles.row}><Label size={18} style={styles.heading}>Центр уведомлений</Label><ToolButton icon="reset" label="Обновить" small onPress={() => void refresh()} /></View>{notifications.length > 0 ? notifications.slice(0, 8).map((item, index) => <View key={`${item.id}-${index}`} style={{ gap: 3, paddingBottom: 10 }}><Label muted size={10}>{item.app}</Label><Label size={14} style={styles.heading}>{item.title}</Label><Label muted size={12}>{item.text}</Label></View>) : <Label muted size={13}>{permissions.notifications ? 'Нет доступных уведомлений.' : 'На Android нужен Notification Listener. iOS не предоставляет уведомления чужих приложений.'}</Label>}</Card>
    <Card><View style={styles.row}><Label size={18} style={styles.heading}>Аудиоустройства</Label><PortalusIcon name="headphones" color={colors.accent} /></View>{devices.length ? devices.map((device, index) => <View key={index} style={styles.row}><Label size={14}>{device.name}</Label><Label muted size={12}>{device.type}</Label></View>) : <Label muted size={13}>Список доступен в нативной сборке. Проверяются настоящие устройства, не демонстрационные данные.</Label>}</Card>
    <View style={styles.row}><View style={{ flex: 1, gap: 5 }}><Label size={17} style={styles.heading}>Календарь</Label><Label muted size={12}>Открыть системное приложение</Label></View><ToolButton icon="calendar" label="Открыть календарь" onPress={() => void openCalendar()} /></View>
    <Label muted size={12}>Полный диспетчер чужих процессов доступен только в Windows-клиенте. Мобильные ОС не предоставляют обычному приложению такие права.</Label>
  </Shell>;
}
