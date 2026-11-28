import { validateEndpoint } from './island-core';
export type ChatMessage = { role: 'user' | 'assistant'; content: string; image?: string };
const SYSTEM = 'Ты Portalus, лаконичный русскоязычный помощник. Не утверждай, что выполнил действия, искал в интернете или прочитал файлы, если у тебя нет результатов инструмента. Ты не имеешь прямого доступа к ОС. Не проси пароли. Команды ОС обрабатывает приложение отдельно. Генерируемый код никогда не исполняется автоматически.';

async function request(base: string, path: string, body?: unknown): Promise<any> {
  const endpoint = validateEndpoint(base);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), path.includes('txt2img') ? 180000 : path === '/api/pull' ? 900000 : 60000);
  try {
    const response = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined, signal: controller.signal, redirect: 'error',
    });
    if (!response.ok) throw new Error(`Сервер вернул HTTP ${response.status}. Проверьте адрес и модель.`);
    return await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Сервер не ответил вовремя.');
    if (error instanceof Error && /HTTP/.test(error.message)) throw error;
    throw new Error('Нет связи с локальным сервером. На телефоне localhost означает сам телефон; укажите LAN/HTTPS-адрес ПК. Для Web Preview серверу также нужен CORS и HTTPS.');
  } finally { clearTimeout(timeout); }
}
export async function listModels(endpoint: string): Promise<string[]> {
  const data = await request(endpoint, '/api/tags');
  if (!Array.isArray(data.models)) throw new Error('Это не ответ Ollama. Проверьте адрес.');
  return data.models.map((m: any) => m.name).filter((name: unknown): name is string => typeof name === 'string');
}
export const LIGHTWEIGHT_MODELS = [
  { name: 'qwen2.5:0.5b', size: 'около 400 МБ', description: 'Быстрый русский текстовый помощник' },
  { name: 'qwen2.5:1.5b', size: 'около 1 ГБ', description: 'Лучшее качество при небольшом размере' },
  { name: 'llama3.2:1b', size: 'около 1,3 ГБ', description: 'Компактная универсальная модель' },
] as const;
export async function pullLightweightModel(endpoint: string, model: string): Promise<void> {
  if (!LIGHTWEIGHT_MODELS.some(item => item.name === model)) throw new Error('Эта модель не входит в разрешённый список.');
  await request(endpoint, '/api/pull', { name: model, stream: false });
}
export async function chat(endpoint: string, model: string, messages: ChatMessage[]): Promise<string> {
  if (!model.trim()) throw new Error('Выберите установленную модель в настройках.');
  const data = await request(endpoint, '/api/chat', {
    model: model.trim(), stream: false,
    messages: [{ role: 'system', content: SYSTEM }, ...messages.slice(-16).map(({ role, content }) => ({ role, content: content.slice(0, 16000) }))],
    options: { num_predict: 2048 },
  });
  if (typeof data.message?.content !== 'string') throw new Error('Модель не вернула текст.');
  return data.message.content;
}
/** Optional local AUTOMATIC1111 with --api; not a public cloud API. */
export async function generateImage(endpoint: string, prompt: string): Promise<string> {
  const data = await request(endpoint, '/sdapi/v1/txt2img', { prompt: prompt.slice(0, 4000), steps: 16, width: 512, height: 512, batch_size: 1 });
  if (!Array.isArray(data.images) || typeof data.images[0] !== 'string' || data.images[0].length > 16000000) throw new Error('Генератор не вернул допустимое изображение.');
  return `data:image/png;base64,${data.images[0].replace(/^data:image\/\w+;base64,/, '')}`;
}
