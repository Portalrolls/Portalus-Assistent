export const API_PROVIDER_PRESETS = Object.freeze({
  glm: { label: 'GLM / Z.ai', endpoint: 'https://open.bigmodel.cn/api/paas/v4' },
  openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1' },
  groq: { label: 'Groq', endpoint: 'https://api.groq.com/openai/v1' },
  deepseek: { label: 'DeepSeek', endpoint: 'https://api.deepseek.com' },
  siliconflow: { label: 'SiliconFlow', endpoint: 'https://api.siliconflow.com/v1' },
  together: { label: 'Together AI', endpoint: 'https://api.together.xyz/v1' },
  cerebras: { label: 'Cerebras', endpoint: 'https://api.cerebras.ai/v1' },
  mistral: { label: 'Mistral', endpoint: 'https://api.mistral.ai/v1' },
  custom: { label: 'Свой OpenAI API', endpoint: '' }
});
