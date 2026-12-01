import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View, Platform } from 'react-native';
import { router } from 'expo-router';
import { Shell, Card, Label, Action, ToolButton, Input, styles, motion, GlassFinish } from '@/components/island-ui';
import { LiquidPlate } from '@/components/liquid-plate';
import { PortalusIcon } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';
import { formatDuration } from '@/lib/island-core';
import { native, nativeExplanation } from '@/lib/native-bridge';

export default function IslandScreen() {
  const { colors, settings, now, seconds, running, startTimer, pauseTimer, resetTimer, capabilities, notify } = useIsland();
  const [expanded, setExpanded] = useState(false); const [minutes, setMinutes] = useState('5');
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => { if (settings.reduceMotion) { progress.setValue(expanded ? 1 : 0); return; } const animation = Animated.spring(progress, { toValue: expanded ? 1 : 0, useNativeDriver: false, friction: 9, tension: 170, overshootClamping: true }); animation.start(); return () => animation.stop(); }, [expanded, progress, settings.reduceMotion]);
  const date = new Date(now);
  const time = now ? date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—:—';
  const secondsText = now ? ':' + String(date.getSeconds()).padStart(2, '0') : '';
  async function activate() {
    if (!native || !capabilities.overlay) { notify(nativeExplanation('Глобальный остров')); return; }
    try { const ok = await native.setOverlayEnabled(true); notify(ok ? 'Остров включён поверх приложений.' : 'Сначала разрешите наложение в настройках.'); } catch { notify('Не удалось включить остров. Проверьте разрешение на наложение.'); }
  }
  return <Shell title="Обзор">
    <Card lens style={{ gap: 4, minHeight: 150, alignItems: 'flex-start', justifyContent: 'center' }}>
      <Label size={12} style={{ color: colors.text, fontWeight: '600' }}>{now ? date.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Сегодня'}</Label>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
        <Text style={{ color: colors.text, fontSize: 62, letterSpacing: -4, fontWeight: '300', fontVariant: ['tabular-nums'] }}>{time}</Text>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '400', fontVariant: ['tabular-nums'] }}>{secondsText}</Text>
      </View>
    </Card>
    <View style={{ justifyContent: 'center', alignItems: 'center', paddingVertical: 0 }}>
      <Animated.View style={{ width: progress.interpolate({ inputRange: [0, 1], outputRange: ['72%', '100%'] }), borderRadius: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.radius.pill, motion.radius.card] }), backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, overflow: 'hidden', paddingVertical: 8, paddingHorizontal: 14 }}>
        {expanded ? <GlassFinish id="home-island" /> : <LiquidPlate surface="pill" />}
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Свернуть остров' : 'Раскрыть остров'} accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><PortalusIcon name="island" size={22} color={!expanded && settings.material === 'glass' ? colors.text : colors.accent} /><Text style={{ color: colors.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{time}</Text></View>
          {seconds > 0 ? <Label size={13} style={{ color: colors.accent }}>{formatDuration(seconds)}</Label> : <PortalusIcon name={expanded ? 'close' : 'chevron'} color={settings.material === 'glass' ? colors.text : colors.muted} size={18} />}
        </Pressable>
        {expanded && <View style={{ marginTop: 18, gap: 16 }}><View style={styles.row}><ToolButton icon="mic" label="Помощник" onPress={() => router.push('/assistant')} /><ToolButton icon="bell" label="Будильник" onPress={() => router.push('/tools')} /><ToolButton icon="music" label="Музыка" onPress={() => router.push('/tools')} /><ToolButton icon="settings" label="Настройки" onPress={() => router.push('/settings')} /></View></View>}
      </Animated.View>
    </View>

    <Card><View style={styles.row}><View style={{ gap: 4 }}><Label size={17} style={styles.heading}>Таймер</Label></View><PortalusIcon name="bell" color={colors.accent} /></View>
      <Text style={{ color: seconds > 0 ? colors.accent : colors.text, fontSize: 46, letterSpacing: -2, fontVariant: ['tabular-nums'] }}>{formatDuration(seconds)}</Text>
      <View style={styles.row}><Input accessibilityLabel="Длительность в минутах" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={4} style={{ flex: 1 }} placeholder="Минуты" /><ToolButton icon={running ? 'pause' : 'play'} label={running ? 'Пауза' : 'Запустить таймер'} active={!running} onPress={() => { if (running) void pauseTimer(); else void startTimer(seconds || Number(minutes) * 60); }} /><ToolButton icon="reset" label="Сбросить" onPress={() => void resetTimer()} /></View>
      <View style={styles.wrap}>{[5, 15, 25].map(value => <Action key={value} label={`${value} мин`} secondary onPress={() => { setMinutes(String(value)); void startTimer(value * 60); }} />)}</View>
    </Card>
    <Card><View style={styles.row}><PortalusIcon name="shield" color={colors.accent} /><View style={{ flex: 1, gap: 3 }}><Label size={15} style={styles.heading}>Остров поверх приложений</Label></View></View><Action label={capabilities.overlay ? 'Включить остров' : 'Возможности вашей платформы'} secondary onPress={activate} /><Label muted size={11}>{Platform.OS === 'android' ? 'Громкость − и +: после включения службы доступности.' : Platform.OS === 'ios' ? 'iOS: остров внутри приложения. Глобальные кнопки недоступны.' : 'Предпросмотр интерфейса. Windows: отдельный клиент с F8 + G.'}</Label></Card>
  </Shell>;
}
