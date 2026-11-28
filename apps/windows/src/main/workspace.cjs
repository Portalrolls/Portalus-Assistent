'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');
const { fileName, projectName } = require('../shared/security.cjs');
function escapeHTML(text) { return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function inside(root, target) {
  const relative = path.relative(root, target);
  return !!relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
class Workspace {
  constructor() { this.root = null; }
  async approve(directory) {
    const real = await fs.realpath(directory);
    if (!(await fs.stat(real)).isDirectory()) throw new Error('Выберите папку.');
    this.root = real;
    return real;
  }
  async verify() {
    if (!this.root) throw new Error('Сначала выберите рабочую папку.');
    const stat = await fs.lstat(this.root);
    if (!stat.isDirectory() || stat.isSymbolicLink() || await fs.realpath(this.root) !== this.root) throw new Error('Рабочая папка изменилась. Выберите её заново.');
    return this.root;
  }
  async writeExclusive(target, content) {
    const root = await this.verify();
    if (!inside(root, target)) throw new Error('Файл должен находиться внутри рабочей папки.');
    const parent = path.dirname(target);
    if (await fs.realpath(parent) !== parent || (await fs.lstat(parent)).isSymbolicLink()) throw new Error('Ссылки и перенаправления папок запрещены.');
    const file = await fs.open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0), 0o600);
    try { await file.writeFile(content, 'utf8'); } finally { await file.close(); }
  }
  async createFile(name, content) {
    fileName(name);
    const root = await this.verify();
    const target = path.join(root, name);
    await this.writeExclusive(target, content);
    return { path: target };
  }
  async createSite(name, title, content) {
    projectName(name);
    const root = await this.verify();
    const directory = path.join(root, name);
    if (!inside(root, directory)) throw new Error('Недопустимый путь проекта.');
    await fs.mkdir(directory, { recursive: false, mode: 0o700 });
    const html = '<!doctype html>\n<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'self\'"><title>' + escapeHTML(title) + '</title><link rel="stylesheet" href="style.css"></head><body><main><h1>' + escapeHTML(title) + '</h1><p>' + escapeHTML(content) + '</p></main></body></html>\n';
    const css = ':root{color-scheme:light dark}body{margin:0;font-family:system-ui,sans-serif;background:#151518;color:#f7f7fa}main{max-width:760px;margin:12vh auto;padding:32px}h1{font-size:clamp(32px,6vw,64px);letter-spacing:-.04em}p{white-space:pre-wrap;line-height:1.7;color:#c9c6d3}\n';
    await this.writeExclusive(path.join(directory, 'index.html'), html);
    await this.writeExclusive(path.join(directory, 'style.css'), css);
    return { path: directory };
  }
}
module.exports = { Workspace, inside, escapeHTML };
