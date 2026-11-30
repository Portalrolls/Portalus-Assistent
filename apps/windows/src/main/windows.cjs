'use strict';
const { execFile, spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const { ChordDetector } = require('../shared/chord.cjs');
const { APP_IDS } = require('../shared/security.cjs');
const SYSTEM_NAMES = new Set(['system', 'registry', 'smss', 'csrss', 'wininit', 'services', 'lsass', 'winlogon', 'svchost', 'dwm', 'memory compression', 'secure system']);
const FOLDER_NAMES = Object.freeze({ downloads: 'Downloads', documents: 'Documents', desktop: 'Desktop', music: 'Music' });
const SCRIPTS = Object.freeze(['processes', 'terminate', 'speak', 'listen', 'chord', 'media', 'pointer']);
function systemPaths(root = process.env.SystemRoot || 'C:\\Windows') {
  return {
    powershell: path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    notepad: path.win32.join(root, 'System32', 'notepad.exe'),
    calculator: path.win32.join(root, 'System32', 'calc.exe'),
    explorer: path.win32.join(root, 'explorer.exe')
  };
}
function scriptArgs(name, args = []) {
  if (!SCRIPTS.includes(name)) throw new Error('Unknown fixed script.');
  if (name !== 'terminate' && args.length) throw new Error('This script accepts no command arguments.');
  if (name === 'terminate' && (args.length !== 2 || !Number.isSafeInteger(args[0]) || args[0] < 5 || args[0] > 2147483647 || !/^\d{10,22}$/.test(args[1]))) throw new Error('Invalid process identity.');
  return ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'platform', name + '.ps1'), ...args.map(String)];
}
class WindowsAdapter {
  constructor() { this.helpers = new Set(); this.paths = systemPaths(); this.chordChild = null; }
  requireWindows() { if (process.platform !== 'win32') throw new Error('Эта операция доступна только в Windows.'); }
  run(name, args = [], input = null, timeout = 20000) {
    this.requireWindows();
    return new Promise((resolve, reject) => {
      const child = execFile(this.paths.powershell, scriptArgs(name, args), { windowsHide: true, encoding: 'utf8', timeout, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
        this.helpers.delete(child);
        if (error) return reject(new Error(name === 'listen' ? 'Windows не распознала речь. Проверьте микрофон и установленный язык распознавания.' : name === 'speak' ? 'SAPI недоступен. Проверьте установленные голоса Windows.' : 'Windows отказала в операции. Процесс мог исчезнуть или требовать недоступных прав.'));
        try { resolve(JSON.parse(stdout.replace(/^\uFEFF/, '').trim())); } catch { reject(new Error('Некорректный ответ системного адаптера.')); }
      });
      this.helpers.add(child);
      child.stdin.on('error', () => {});
      child.stdin.end(input ? JSON.stringify(input) : '');
    });
  }
  pointer(action, x, y) {
    this.requireWindows();
    if (!['move', 'click'].includes(action) || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x > 32767 || y > 32767) throw new Error('Некорректные координаты указателя.');
    return this.run('pointer', [], { action, x, y }, 5000);
  }
  async listProcesses(protectedPids = []) {
    const rows = await this.run('processes');
    if (!Array.isArray(rows)) throw new Error('Список процессов недоступен.');
    const blocked = new Set([process.pid, ...protectedPids, ...[...this.helpers].map(child => child.pid)]);
    return rows.slice(0, 2000).filter(row => Number.isSafeInteger(row.pid) && typeof row.name === 'string').map(row => ({
      pid: row.pid, name: row.name.slice(0, 150), started: /^\d{10,22}$/.test(row.started) ? row.started : null,
      memoryMB: Number.isFinite(row.memoryMB) ? row.memoryMB : null,
      cpuSeconds: Number.isFinite(row.cpuSeconds) ? row.cpuSeconds : null,
      canTerminate: row.pid > 4 && !blocked.has(row.pid) && !SYSTEM_NAMES.has(row.name.toLowerCase()) && /^\d{10,22}$/.test(row.started)
    })).sort((a, b) => (b.memoryMB || 0) - (a.memoryMB || 0));
  }
  terminate(pid, started) { return this.run('terminate', [pid, started]); }
  mediaSnapshot() { return this.run('media', [], { action: 'snapshot' }, 12000); }
  mediaToggle() { return this.run('media', [], { action: 'toggle' }, 12000); }
  mediaNext() { return this.run('media', [], { action: 'next' }, 12000); }
  mediaPrev() { return this.run('media', [], { action: 'prev' }, 12000); }
  launch(id, shell) {
    this.requireWindows();
    if (!APP_IDS.includes(id)) throw new Error('Неизвестное приложение.');
    if (id === 'settings') return shell.openExternal('ms-settings:');
    return new Promise((resolve, reject) => {
      const child = spawn(this.paths[id], [], { detached: true, windowsHide: false, stdio: 'ignore', shell: false });
      child.once('error', () => reject(new Error('Windows не смогла запустить приложение.')));
      child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
    });
  }
  launchCustom(filePath) {
    this.requireWindows();
    if (typeof filePath !== 'string' || !/^[A-Za-z]:\\[^*?"<>|\r\n]+\.exe$/i.test(filePath)) throw new Error('Сохранён только выбранный EXE-файл.');
    return new Promise((resolve, reject) => {
      const child = spawn(filePath, [], { detached: true, windowsHide: false, stdio: 'ignore', shell: false });
      child.once('error', () => reject(new Error('Windows не смогла запустить сохранённое приложение.')));
      child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
    });
  }
  openFolder(id, shell) {
    this.requireWindows();
    const folder = FOLDER_NAMES[id];
    if (!folder) throw new Error('Папка не разрешена.');
    return shell.openPath(path.join(process.env.USERPROFILE || '', folder));
  }
  startChord(onChord, onStatus) {
    this.requireWindows();
    this.stopChord();
    const detector = new ChordDetector();
    const child = spawn(this.paths.powershell, scriptArgs('chord'), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    this.chordChild = child;
    const lines = readline.createInterface({ input: child.stdout });
    let ready = false;
    let lastSample = Date.now();
    const health = setInterval(() => {
      if (Date.now() - lastSample > 6000) onStatus('F8+G: системный опрос не отвечает; откройте остров из трея.');
    }, 6000);
    health.unref();
    lines.on('line', line => {
      if (!/^[01],[01]$/.test(line)) return;
      lastSample = Date.now();
      if (!ready) { ready = true; onStatus('F8+G · одновременное удержание'); }
      if (detector.sample(line[0] === '1', line[2] === '1')) onChord();
    });
    child.stderr.resume();
    child.once('error', () => onStatus('F8+G недоступно. Откройте остров из трея или выберите Ctrl+Shift+Space.'));
    child.once('exit', () => {
      clearInterval(health); lines.close();
      if (this.chordChild === child) { this.chordChild = null; onStatus('F8+G остановлено. Доступен системный трей.'); }
    });
    onStatus('F8+G: запускается системный опрос…');
  }
  stopChord() { const child = this.chordChild; this.chordChild = null; if (child) child.kill(); }
  dispose() { this.stopChord(); for (const child of this.helpers) child.kill(); this.helpers.clear(); }
}
module.exports = { WindowsAdapter, systemPaths, scriptArgs, SYSTEM_NAMES };
