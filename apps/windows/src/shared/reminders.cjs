'use strict';
const { randomUUID } = require('node:crypto');
function nextAlarm(time, now = Date.now()) {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(now);
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() <= now) date.setDate(date.getDate() + 1);
  return date.getTime();
}
class Reminders {
  constructor(onDue, now = () => Date.now()) { this.items = []; this.onDue = onDue; this.now = now; }
  addTimer(seconds, label) { return this.add('timer', this.now() + seconds * 1000, label || 'Таймер'); }
  addAlarm(time, label) { return this.add('alarm', nextAlarm(time, this.now()), label || 'Будильник'); }
  add(kind, dueAt, label) {
    if (this.items.length >= 20) throw new Error('Не более 20 активных напоминаний.');
    const item = { id: randomUUID(), kind, dueAt, label };
    this.items.push(item); return item;
  }
  cancel(id) { this.items = this.items.filter(item => item.id !== id); }
  tick() {
    const now = this.now();
    const due = this.items.filter(item => item.dueAt <= now);
    this.items = this.items.filter(item => item.dueAt > now);
    for (const item of due) this.onDue(item);
    return due;
  }
  snapshot() { return this.items.map(item => ({ ...item })); }
}
module.exports = { Reminders, nextAlarm };
