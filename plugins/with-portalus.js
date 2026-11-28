const { withAndroidManifest, withInfoPlist, createRunOncePlugin } = require('expo/config-plugins');

function withPortalus(config) {
  config = withInfoPlist(config, cfg => {
    Object.assign(cfg.modResults, {
      NSMicrophoneUsageDescription: 'Portalus использует микрофон только после нажатия голосового ввода. Запись не сохраняется.',
      NSSpeechRecognitionUsageDescription: 'Portalus преобразует вашу речь в текст. Распознавание может использовать сервис Apple, если офлайн-режим недоступен.',
      NSLocalNetworkUsageDescription: 'Подключение к вашему серверу Ollama или генератору изображений в домашней сети.',
      LSApplicationQueriesSchemes: ['app-settings', 'https'],
    });
    cfg.modResults.NSAppTransportSecurity = {
      ...(cfg.modResults.NSAppTransportSecurity || {}), NSAllowsLocalNetworking: true,
    };
    return cfg;
  });
  config = withAndroidManifest(config, cfg => {
    const app = cfg.modResults.manifest.application?.[0];
    // HTTP is accepted by JS only for loopback/RFC1918. External endpoints require HTTPS.
    if (app) app.$['android:usesCleartextTraffic'] = 'true';
    // Local library AndroidManifest merges services, permissions and narrow intent queries.
    return cfg;
  });
  return config;
}
module.exports = createRunOncePlugin(withPortalus, 'portalus-native-config', '0.1.0');
