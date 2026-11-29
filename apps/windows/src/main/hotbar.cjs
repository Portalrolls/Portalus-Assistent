'use strict';
// Bottom-center glass hotbar: separate always-on-top window, same preload bridge.
const { BrowserWindow, screen } = require('electron');
const path = require('node:path');

const WIDTH = 520;
const HEIGHT = 92;
let hotbar = null;

function placeHotbar() {
  if (!hotbar || hotbar.isDestroyed()) return;
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  hotbar.setBounds({ x: Math.round(area.x + (area.width - WIDTH) / 2), y: area.y + area.height - HEIGHT - 6, width: WIDTH, height: HEIGHT });
}

function entryUrl() {
  const { pathToFileURL } = require('node:url');
  return pathToFileURL(path.join(__dirname, '..', 'renderer', 'hotbar.html')).href;
}

function createHotbar() {
  if (hotbar && !hotbar.isDestroyed()) return hotbar;
  hotbar = new BrowserWindow({
    width: WIDTH, height: HEIGHT, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, show: false, hasShadow: false,
    title: 'Portalus Hotbar',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true,
      sandbox: true, webSecurity: true, allowRunningInsecureContent: false,
      webviewTag: false, devTools: false, partition: 'portalus-ephemeral', spellcheck: false, backgroundThrottling: false
    }
  });
  hotbar.setAlwaysOnTop(true, 'floating');
  hotbar.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  hotbar.webContents.on('will-navigate', event => event.preventDefault());
  hotbar.webContents.on('will-redirect', event => event.preventDefault());
  hotbar.webContents.on('will-attach-webview', event => event.preventDefault());
  hotbar.webContents.on('did-finish-load', () => placeHotbar());
  hotbar.loadFile(path.join(__dirname, '..', 'renderer', 'hotbar.html'));
  return hotbar;
}

function syncHotbar(enabled) {
  if (enabled) { createHotbar(); return true; }
  if (hotbar && !hotbar.isDestroyed()) hotbar.destroy();
  hotbar = null;
  return false;
}

function isHotbar(webContents) { return Boolean(hotbar && !hotbar.isDestroyed() && webContents === hotbar.webContents); }
function isHotbarActive() { return Boolean(hotbar && !hotbar.isDestroyed() && hotbar.webContents && !hotbar.webContents.isDestroyed()); }
function sendState(value) { if (isHotbarActive()) hotbar.webContents.send('portalus:state', value); }
// IPC trust: hotbar webContents plus its main frame loaded from the bundled hotbar.html.
function trusted(webContents, frame) { return isHotbar(webContents) && Boolean(frame) && frame.url === entryUrl(); }
function disposeHotbar() { if (hotbar && !hotbar.isDestroyed()) hotbar.destroy(); hotbar = null; }
function focusHotbar() { if (hotbar && !hotbar.isDestroyed()) placeHotbar(); }

module.exports = { syncHotbar, isHotbar, isHotbarActive, sendState, trusted, disposeHotbar, placeHotbar, focusHotbar };
