import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Share, View } from 'react-native';
import { Action, Card, Input, Label, Shell, ToolButton, styles } from '@/components/island-ui';
import { PortalusIcon } from '@/components/portalus-icon';
import { useIsland } from '@/lib/island-store';
import { parseCommand, type AppName } from '@/lib/island-core';
import { chat, chatApi, generateImage, type ChatMessage } from '@/lib/local-ai';
import { native, nativeExplanation } from '@/lib/native-bridge';

export default function AssistantScreen() {
  const { colors, settings, messages, setMessages, notify, startTimer, capabilities, apiKey } = useIsland();
  const [input, setInput] = useState(''); const [busy, setBusy] = useState(false); const sending = useRef(false);
  const [imageMode, setImageMode] = useState(false); const [listening, setListening] = useState(false);
  const [pendingApp, setPendingApp] = useState<AppName | null>(null);
  useEffect(() => {
    if (!native) return;
    const bridge = native;
    const speech = bridge.addListener('onSpeech', (event: { text: string; isFinal: boolean }) => { setInput(event.text); if (event.isFinal) { setListening(false); void bridge.stopListening(); } });
    const error = bridge.addListener('onSpeechError', (event: { message: string }) => { setListening(false); notify(event.message); });
    return () => { speech.remove(); error.remove(); void bridge.stopListening(); };
  }, []);
  async function microphone() {
    if (!native || !capabilities.speech) { notify(nativeExplanation('Голос')); return; }
    try {
      if (listening) { await native.stopListening(); setListening(false); }
      else { const ok = await native.startListening(); setListening(ok); if (!ok) notify('Распознавание недоступно или не разрешён микрофон.'); }
    } catch { setListening(false); notify('Не удалось начать распознавание. Проверьте микрофон и разрешения.'); }
  }
  function append(message: ChatMessage) { setMessages(items => [...items, message]); }
  async function send() {
    const text = input.trim(); if (!text || sending.current) return;
    sending.current = true; setBusy(true); setInput('');
    const user: ChatMessage = { role: 'user', content: text }; const history = [...messages, user]; append(user);
    try {
      if (imageMode) {
        if (!settings.imageEndpoint) throw new Error('Укажите адрес локального AUTOMATIC1111 с включённым --api в настройках.');
        const image = await generateImage(settings.imageEndpoint, text); append({ role: 'assistant', content: 'Изображение создано вашим локальным генератором.', image });
      } else {
        const command = parseCommand(text);
        if (command.kind === 'launch') {
          if (!native) throw new Error(nativeExplanation('Запуск приложений'));
          setPendingApp(command.app); append({ role: 'assistant', content: 'Подтвердите открытие приложения. Произвольные команды системы не исполняются.' });
        } else if (command.kind === 'timer') {
          await startTimer(command.seconds); append({ role: 'assistant', content: `Таймер установлен на ${command.seconds} секунд.` });
        } else if (command.kind === 'search') {
          await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(command.query)}`); append({ role: 'assistant', content: 'Поиск открыт в вашем браузере. Я не читаю результаты автоматически.' });
        } else {
          const answer = settings.provider === 'api'
            ? await chatApi(settings.apiEndpoint, apiKey, settings.model, history)
            : await chat(settings.endpoint, settings.model, history);
          append({ role: 'assistant', content: answer });
          if (settings.voice && native) await native.speak(answer.slice(0, 4000));
        }
      }
    } catch (error) { notify(error instanceof Error ? error.message : 'Не удалось выполнить запрос.'); }
    finally { sending.current = false; setBusy(false); }
  }
  async function launch() {
    const app = pendingApp; setPendingApp(null); if (!app || !native) return;
    try { const ok = await native.launchApp(app); append({ role: 'assistant', content: ok ? 'Приложение открыто.' : 'Система не нашла приложение или запретила запуск.' }); } catch { notify('Не удалось открыть приложение.'); }
  }
  return <Shell title="Что сделать?" subtitle="Ваш голос. Ваши команды. Ваше устройство.">
    <Card><View style={styles.row}><View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: settings.model ? colors.accent : colors.muted }} /><Label size={13}>{settings.model ? (settings.provider === 'api' ? 'API · ' + settings.model : settings.model) : 'Модель не подключена'}</Label></View><ToolButton small icon="close" label="Очистить чат" disabled={busy} onPress={() => setMessages([])} /></View><Label muted size={12}>{settings.provider === 'api' ? 'Облачный OpenAI-совместимый сервис. Ключ — только в защищённом хранилище.' : 'Ollama на вашем ПК. Переписка — только в памяти. Распознавание речи может использовать сервис ОС.'}</Label></Card>
    {messages.length === 0 && <View style={{ paddingVertical: 20, gap: 20 }}><PortalusIcon name="chat" size={38} color={colors.accent} /><Label size={22} style={styles.heading}>Меньше действий. Больше времени.</Label><Label muted size={14}>Открывайте приложения, ставьте таймеры и задавайте вопросы. Доступ к системе всегда ограничен разрешёнными действиями.</Label><View style={styles.wrap}>{['Запусти календарь', 'Таймер на 5 минут', 'Найди прогноз погоды'].map(text => <Action key={text} label={text} secondary onPress={() => setInput(text)} />)}</View></View>}
    <View style={{ gap: 16 }}>{messages.map((message, index) => <View key={index} style={{ gap: 8, padding: 18, borderRadius: 18, backgroundColor: message.role === 'user' ? colors.raised : colors.surface, borderWidth: message.role === 'assistant' ? 1 : 0, borderColor: colors.border }}><View style={styles.row}><Label muted size={11}>{message.role === 'user' ? 'ВЫ' : 'PORTALUS'}</Label>{message.role === 'assistant' && <ToolButton small icon="copy" label="Поделиться ответом" onPress={() => { void Share.share({ message: message.content }).catch(() => notify('Не удалось открыть меню отправки.')); }} />}</View><Label size={15} style={{ userSelect: 'text' }}>{message.content}</Label>{message.image && <Image source={{ uri: message.image }} accessibilityLabel="Сгенерированное изображение" style={{ width: '100%', aspectRatio: 1, borderRadius: 16 }} resizeMode="contain" />}</View>)}</View>
    {busy && <Label muted>Модель отвечает…</Label>}
    <View style={{ gap: 12 }}><Input accessibilityLabel={imageMode ? 'Описание изображения' : 'Сообщение помощнику'} multiline value={input} onChangeText={setInput} placeholder={listening ? 'Слушаю…' : imageMode ? 'Опишите изображение' : 'Напишите или скажите команду'} maxLength={16000} style={{ minHeight: 84 }} /><View style={styles.row}><View style={{ flexDirection: 'row', gap: 10 }}><ToolButton icon="mic" label={listening ? 'Остановить запись' : 'Голосовой ввод'} active={listening} disabled={busy} onPress={() => void microphone()} /><ToolButton icon="image" label="Режим изображения" active={imageMode} disabled={busy} onPress={() => setImageMode(!imageMode)} /></View><ToolButton icon="send" label="Отправить" active disabled={busy || !input.trim()} onPress={() => void send()} /></View><Label muted size={11}>{imageMode ? 'Изображения: отдельный локальный сервер AUTOMATIC1111.' : 'После голосового ввода проверьте текст и нажмите «Отправить».'}</Label></View>
    <Modal visible={pendingApp !== null} transparent animationType={settings.reduceMotion ? 'none' : 'fade'} onRequestClose={() => setPendingApp(null)}><View style={{ flex: 1, backgroundColor: '#00000099', justifyContent: 'center', padding: 28 }}><Card><Label size={20}>Открыть приложение?</Label><Label>Разрешённое действие: {pendingApp}</Label><Label muted size={12}>ИИ не получает другие права на устройстве.</Label><Action label="Открыть" onPress={() => void launch()} /><Action label="Отмена" secondary onPress={() => setPendingApp(null)} /></Card></View></Modal>
  </Shell>;
}
