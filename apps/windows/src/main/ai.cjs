'use strict';
const { endpoint } = require('../shared/security.cjs');
async function boundedJson(url, options, maxBytes, timeout) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (!response.ok) { await response.body?.cancel(); throw new Error('Сервер вернул HTTP ' + response.status + '. Проверьте сервис и выбранную модель.'); }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('Ответ сервера слишком большой.');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
}
function safeImage(base64) {
  if (typeof base64 !== 'string' || base64.length > 18 * 1024 * 1024 || !/^[A-Za-z0-9+/=\r\n]+$/.test(base64)) throw new Error('Некорректное изображение сервера.');
  const bytes = Buffer.from(base64, 'base64');
  let mime;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
  else throw new Error('Поддерживаются только реальные PNG/JPEG, не SVG/HTML.');
  return 'data:' + mime + ';base64,' + bytes.toString('base64');
}
class LocalAI {
  constructor(getPrefs) { this.getPrefs = getPrefs; this.history = []; this.chatBusy = false; this.imageBusy = false; }
  clear() { this.history = []; }
  async models() {
    const base = endpoint(this.getPrefs().ollamaEndpoint);
    try {
      const result = await boundedJson(base + '/api/tags', { method: 'GET' }, 512 * 1024, 8000);
      return (Array.isArray(result.models) ? result.models : []).map(model => model.name).filter(name => typeof name === 'string' && name.length <= 120).slice(0, 100);
    } catch (error) { if (error.message.startsWith('Сервер')) throw error; throw new Error('Ollama недоступна. Запустите её отдельно и проверьте адрес сервера.'); }
  }
  async chat(text) {
    if (this.chatBusy) throw new Error('Дождитесь текущего ответа.');
    const config = this.getPrefs();
    if (!config.model) throw new Error('Сначала выберите установленную модель в настройках.');
    const base = endpoint(config.ollamaEndpoint);
    this.chatBusy = true;
    const generationHistory = this.history;
    try {
      const messages = [{ role: 'system', content: 'Ты Portalus, локальный помощник. Отвечай кратко на русском. У тебя нет доступа к системным инструментам. Не утверждай, что выполнил действие; ответы являются только текстом.' }, ...generationHistory.slice(-20), { role: 'user', content: text }];
      const result = await boundedJson(base + '/api/chat', { method: 'POST', body: JSON.stringify({ model: config.model, messages, stream: false, options: { num_predict: 2048 } }) }, 512 * 1024, 180000);
      if (!result.message || typeof result.message.content !== 'string') throw new Error('Модель не вернула текст.');
      const reply = result.message.content.slice(0, 20000);
      // A reset or endpoint change while the request was running must not restore old history.
      if (this.history === generationHistory) {
        this.history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
        this.history = this.history.slice(-20);
      }
      return { text: reply };
    } catch (error) {
      if (error.message.startsWith('Сервер') || error.message.startsWith('Модель')) throw error;
      throw new Error('Нет ответа Ollama. Проверьте модель, доступность сервера и свободную память.');
    } finally { this.chatBusy = false; }
  }
  async image(prompt) {
    if (this.imageBusy) throw new Error('Изображение уже генерируется.');
    this.imageBusy = true;
    try {
      const base = endpoint(this.getPrefs().imageEndpoint, true);
      const result = await boundedJson(base + '/sdapi/v1/txt2img', { method: 'POST', body: JSON.stringify({ prompt, steps: 20, width: 512, height: 512, batch_size: 1, n_iter: 1, save_images: false, send_images: true }) }, 20 * 1024 * 1024, 240000);
      if (!Array.isArray(result.images) || !result.images[0]) throw new Error('Генератор не вернул изображение.');
      return { dataUrl: safeImage(result.images[0]) };
    } catch (error) {
      if (error.message.startsWith('Сервер') || error.message.startsWith('Генератор')) throw error;
      throw new Error('Automatic1111 недоступен или вернул неподдерживаемое изображение. Нужен локальный сервер с --api.');
    } finally { this.imageBusy = false; }
  }
}
module.exports = { LocalAI, boundedJson, safeImage };
