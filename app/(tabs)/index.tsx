import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View, Platform } from 'react-native';
import { router } from 'expo-router';
import { Shell, Card, Label, Action, ToolButton, Input, styles, motion } from '@/components/island-ui';
import { PortalusIcon } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';
import { formatDuration } from '@/lib/island-core';
import { native, nativeExplanation } from '@/lib/native-bridge';

export default function IslandScreen() {
  const { colors, settings, now, seconds, running, startTimer, pauseTimer, resetTimer, capabilities, notify } = useIsland();
  const [expanded, setExpanded] = useState(false); const [minutes, setMinutes] = useState('5');
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(progress, { toValue: expanded ? 1 : 0, useNativeDriver: false, friction: 9, tension: 170, overshootClamping: settings.reduceMotion }).start(); }, [expanded, settings.reduceMotion]);
  const date = new Date(now);
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const secondsText = ':' + String(date.getSeconds()).padStart(2, '0');
  async function activate() {
    if (!native || !capabilities.overlay) { notify(nativeExplanation('Глобальный остров')); return; }
    try { const ok = await native.setOverlayEnabled(true); notify(ok ? 'Остров включён поверх приложений.' : 'Сначала разрешите наложение в настройках.'); } catch { notify('Не удалось включить остров. Проверьте разрешение на наложение.'); }
  }
  return <Shell title="Всё важное. Рядом." subtitle="Одна панель вместо десятка открытых окон.">
    <View style={{ minHeight: 160, justifyContent: 'center', alignItems: 'center', paddingVertical: 10 }}>
      <Animated.View style={{ width: progress.interpolate({ inputRange: [0, 1], outputRange: ['72%', '100%'] }), borderRadius: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.radius.pill, motion.radius.card] }), backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, overflow: 'hidden', padding: 18, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1] }) }] }}>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Свернуть остров' : 'Раскрыть остров'} accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><PortalusIcon name="island" size={22} color={colors.accent} /><Text style={{ color: colors.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{time}</Text></View>
          {seconds > 0 ? <Label size={13} style={{ color: colors.accent }}>{formatDuration(seconds)}</Label> : <PortalusIcon name={expanded ? 'close' : 'settings'} color={colors.muted} size={18} />}
        </Pressable>
        {expanded && <View style={{ marginTop: 18, gap: 16 }}><Label muted size={12}>Ваши инструменты — в одном касании.</Label><View style={styles.row}><ToolButton icon="mic" label="Помощник" onPress={() => router.push('/assistant')} /><ToolButton icon="bell" label="Будильник" onPress={() => router.push('/tools')} /><ToolButton icon="music" label="Музыка" onPress={() => router.push('/tools')} /><ToolButton icon="settings" label="Настройки" onPress={() => router.push('/settings')} /></View></View>}
      </Animated.View>
      <Label muted size={11} style={{ marginTop: 12 }}>Нажмите на остров, чтобы раскрыть</Label>
    </View>
    <View style={{ gap: 6 }}><Label muted size={12}>{date.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</Label><View style={{ flexDirection: 'row', alignItems: 'flex-end' }}><Text style={{ color: colors.text, fontSize: 68, letterSpacing: -4, fontWeight: '300', fontVariant: ['tabular-nums'] }}>{time}</Text><Text style={{ color: colors.muted, fontSize: 24, fontWeight: '300', fontVariant: ['tabular-nums'], paddingBottom: 12 }}>{secondsText}</Text></View></View>
    <Card><View style={styles.row}><View style={{ gap: 4 }}><Label size={17} style={styles.heading}>Время на своё</Label><Label muted size={12}>Таймер без лишнего шума</Label></View><PortalusIcon name="bell" color={colors.accent} /></View>
      <Text style={{ color: seconds > 0 ? colors.accent : colors.text, fontSize: 46, letterSpacing: -2, fontVariant: ['tabular-nums'] }}>{formatDuration(seconds)}</Text>
      <View style={styles.row}><Input accessibilityLabel="Длительность в минутах" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={4} style={{ flex: 1 }} placeholder="Минуты" /><ToolButton icon={running ? 'pause' : 'play'} label={running ? 'Пауза' : 'Запустить таймер'} active={!running} onPress={() => { if (running) void pauseTimer(); else void startTimer(seconds || Number(minutes) * 60); }} /><ToolButton icon="reset" label="Сбросить" onPress={() => void resetTimer()} /></View>
      <View style={styles.wrap}>{[5, 15, 25].map(value => <Action key={value} label={`${value} мин`} secondary onPress={() => { setMinutes(String(value)); void startTimer(value * 60); }} />)}</View>
    </Card>
    <Card><View style={styles.row}><PortalusIcon name="shield" color={colors.accent} /><View style={{ flex: 1, gap: 3 }}><Label size={15} style={styles.heading}>Устройство под вашим контролем</Label><Label muted size={12}>ИИ не получает доступ к паролям. Переписка не сохраняется.</Label></View></View><Action label={capabilities.overlay ? 'Включить остров поверх приложений' : 'Возможности вашей платформы'} secondary onPress={activate} /><Label muted size={11}>{Platform.OS === 'android' ? 'Громкость − и +: после включения службы доступности.' : Platform.OS === 'ios' ? 'iOS: остров внутри приложения. Глобальные кнопки недоступны.' : 'Предпросмотр интерфейса. Windows: отдельный клиент с F8 + G.'}</Label></Card>
  </Shell>;
}
