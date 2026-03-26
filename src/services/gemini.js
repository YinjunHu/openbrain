import { logger } from './logger';
import { getSettings } from './settings';

const STORAGE_KEY = 'gemini-chat-providers';
const ACTIVE_KEY = 'gemini-chat-active';

// ============================================================
// Default Providers & Models
// ============================================================

const DEFAULT_PROVIDERS = [
    {
        id: 'local-proxy',
        name: '本地中转站',
        baseUrl: 'http://127.0.0.1:8045/v1',
        apiKey: '',
        apiMode: 'openai',
        models: [
            { id: 'gemini-3-flash', name: 'Gemini 3 Flash', desc: '极速预览', tags: ['text'] },
            { id: 'gemini-3-pro-high', name: 'Gemini 3 Pro High', desc: '最强推理', tags: ['text'] },
            { id: 'gemini-3-pro-low', name: 'Gemini 3 Pro Low', desc: '标准性能', tags: ['text'] },
            { id: 'gemini-3-pro-image', name: 'Gemini 3 Pro Image', desc: '图片生成', tags: ['text', 'image'] },
            { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', desc: '极速 (2.5)', tags: ['text'] },
            { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite', desc: '轻量极速', tags: ['text'] },
            { id: 'gemini-2.5-flash-thinking', name: 'Gemini 2.5 Flash Think', desc: '思考能力', tags: ['text'] },
            { id: 'claude-sonnet-4-5', name: 'Claude 4.5', desc: '最新版推理', tags: ['text'] },
            { id: 'claude-sonnet-4-5-thinking', name: 'Claude 4.5 TK', desc: '思维链', tags: ['text'] },
            { id: 'claude-opus-4-6-thinking', name: 'Claude 4.6 TK', desc: '最强思维', tags: ['text'] },
        ],
    },
    {
        id: 'deepseek',
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: '',
        apiMode: 'openai',
        models: [
            { id: 'deepseek-chat', name: 'DeepSeek V3.2', desc: '通用对话', tags: ['text'] },
            { id: 'deepseek-reasoner', name: 'DeepSeek V3.2 Think', desc: '深度推理', tags: ['text'] },
        ],
    },
];

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
}

// ============================================================
// Provider CRUD (localStorage-backed)
// ============================================================

/** Migrate old single-config to new provider format */
function migrateOldConfig() {
    const oldPrefix = 'gemini-chat-';
    const oldBaseUrl = localStorage.getItem(oldPrefix + 'baseUrl');
    const oldApiKey = localStorage.getItem(oldPrefix + 'apiKey');
    const oldModel = localStorage.getItem(oldPrefix + 'model');

    if (oldBaseUrl || oldApiKey) {
        logger.info('Migration', '检测到旧配置，正在迁移...');
        const migrated = {
            ...DEFAULT_PROVIDERS[0],
            id: 'migrated-default',
            name: '默认 (已迁移)',
            baseUrl: oldBaseUrl || DEFAULT_PROVIDERS[0].baseUrl,
            apiKey: oldApiKey || DEFAULT_PROVIDERS[0].apiKey,
        };
        saveProviders([migrated]);
        setActive(migrated.id, oldModel || migrated.models[0].id);

        // Clean up old keys
        ['baseUrl', 'apiKey', 'model'].forEach(k => localStorage.removeItem(oldPrefix + k));
        return true;
    }
    return false;
}

function loadProviders() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return null;
}

function saveProviders(providers) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(providers));
    // Sync to server-side providers.json (fire-and-forget)
    fetch('/api/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(providers),
    }).catch(() => { /* ignore */ });
}

// Load providers from server-side providers.json on startup
export async function initProviders() {
    try {
        const res = await fetch('/api/providers');
        const data = await res.json();
        if (data && Array.isArray(data) && data.length > 0) {
            // Server file exists — use it as source of truth
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            return;
        }
    } catch { /* ignore */ }
    // No server file yet — check localStorage or use defaults
    let providers = loadProviders();
    if (!providers) {
        if (!migrateOldConfig()) {
            providers = JSON.parse(JSON.stringify(DEFAULT_PROVIDERS));
        } else {
            providers = loadProviders();
        }
    }
    // Always sync to server file so providers.json gets created
    if (providers) {
        saveProviders(providers);
    }
}

function loadActive() {
    try {
        const raw = localStorage.getItem(ACTIVE_KEY);
        if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return null;
}

function setActive(providerId, modelId) {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ providerId, modelId }));
}

// ============================================================
// Public API: Provider Management
// ============================================================

export function getProviders() {
    let providers = loadProviders();
    if (!providers) {
        if (!migrateOldConfig()) {
            providers = JSON.parse(JSON.stringify(DEFAULT_PROVIDERS));
            saveProviders(providers);
        } else {
            providers = loadProviders();
        }
    }
    // Auto-fix stale baseUrl: if a default provider's baseUrl was changed in code,
    // update the cached version so users don't get stuck with old values
    let dirty = false;
    for (const def of DEFAULT_PROVIDERS) {
        const cached = providers.find(p => p.id === def.id);
        if (cached && cached.baseUrl !== def.baseUrl) {
            logger.info('AutoFix', `修正 ${cached.name} baseUrl: ${cached.baseUrl} → ${def.baseUrl}`);
            cached.baseUrl = def.baseUrl;
            dirty = true;
        }
    }
    if (dirty) saveProviders(providers);
    return providers;
}

export function getActiveSelection() {
    const providers = getProviders();
    const active = loadActive();

    let provider = active ? providers.find(p => p.id === active.providerId) : null;
    if (!provider) provider = providers[0];
    if (!provider) return { provider: null, model: null };

    let model = active ? provider.models.find(m => m.id === active.modelId) : null;
    if (!model) model = provider.models[0] || { id: 'unknown', name: 'Unknown', desc: '' };

    return { provider, model };
}

export function setActiveModel(providerId, modelId) {
    setActive(providerId, modelId);
}

export function addProvider(provider) {
    const providers = getProviders();
    const newProvider = {
        id: generateId(),
        name: provider.name || '新提供商',
        baseUrl: provider.baseUrl || '',
        apiKey: provider.apiKey || '',
        apiMode: provider.apiMode || 'openai',
        models: provider.models || [],
    };
    providers.push(newProvider);
    saveProviders(providers);
    return newProvider;
}

export function updateProvider(id, updates) {
    const providers = getProviders();
    const idx = providers.findIndex(p => p.id === id);
    if (idx >= 0) {
        providers[idx] = { ...providers[idx], ...updates };
        saveProviders(providers);
    }
    return providers;
}

export function removeProvider(id) {
    let providers = getProviders();
    providers = providers.filter(p => p.id !== id);
    if (providers.length === 0) {
        providers = JSON.parse(JSON.stringify(DEFAULT_PROVIDERS));
    }
    saveProviders(providers);

    // If active provider was deleted, switch to first
    const active = loadActive();
    if (active?.providerId === id) {
        setActive(providers[0].id, providers[0].models[0]?.id || '');
    }
    return providers;
}

// Backward compat — used by hasApiKey check in ChatContext
export function hasApiKey() {
    const { provider } = getActiveSelection();
    return !!provider?.apiKey;
}

// ============================================================
// Flat model list for the model selector (grouped by provider)
// ============================================================

export function getGroupedModels() {
    const providers = getProviders();
    return providers.map(p => ({
        providerId: p.id,
        providerName: p.name,
        models: p.models,
    }));
}

// ============================================================
// API Mode Constants
// ============================================================

export const API_MODES = [
    { id: 'openai', label: 'OpenAI API 兼容', placeholder: 'https://api.openai.com/v1' },
    { id: 'anthropic', label: 'Anthropic Claude API', placeholder: 'https://api.anthropic.com' },
    { id: 'gemini', label: 'Google Gemini API', placeholder: 'https://generativelanguage.googleapis.com' },
];

// ============================================================
// Fetch Remote Models (list available models from provider)
// ============================================================

/**
 * Fetch with automatic CORS proxy fallback.
 * Local URLs (localhost/127.0.0.1) go direct; external URLs go via /api/proxy.
 */
export async function proxyFetch(url, options = {}) {
    // Local URLs don't need proxy
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(url);
    // Use caller-provided signal; fallback to 30s only for non-streaming utility calls
    const fallbackSignal = options.signal || AbortSignal.timeout(30000);

    if (isLocal) {
        return fetch(url, { ...options, signal: fallbackSignal });
    }

    // External URLs: route through server proxy to bypass CORS
    return fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            url,
            method: options.method || 'GET',
            headers: options.headers || {},
            body: options.body ? (typeof options.body === 'string' ? options.body : undefined) : undefined,
        }),
        signal: fallbackSignal,
    });
}

/**
 * Fetch available models from a provider's API.
 * @param {object} provider - { baseUrl, apiKey, apiMode }
 * @returns {Promise<{ id: string, name: string }[]>}
 */
export async function fetchRemoteModels(provider) {
    const mode = provider.apiMode || 'openai';
    const base = provider.baseUrl.replace(/\/+$/, '');
    const key = provider.apiKey;

    if (mode === 'anthropic') {
        throw new Error('Anthropic API 不支持获取模型列表，请手动添加模型。');
    }

    if (mode === 'gemini') {
        const url = `${base}/v1beta/models?key=${key}`;
        const res = await proxyFetch(url);
        if (!res.ok) throw new Error(`获取失败: HTTP ${res.status}`);
        const data = await res.json();
        return (data.models || []).map(m => ({
            id: m.name?.replace(/^models\//, '') || m.name,
            name: m.displayName || m.name,
        }));
    }

    // OpenAI compatible: GET /models
    const url = `${base}/models`;
    const res = await proxyFetch(url, {
        headers: { 'Authorization': `Bearer ${key}` },
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`获取失败: HTTP ${res.status} ${text.slice(0, 100)}`);
    }
    const data = await res.json();
    const models = data.data || data || [];
    return (Array.isArray(models) ? models : []).map(m => ({
        id: m.id || m.name,
        name: m.id || m.name,
    }));
}

// ============================================================
// Error Parsing
// ============================================================

function parseError(err) {
    const msg = err.message || '';
    if (msg.includes('429') || msg.includes('quota') || msg.includes('rate'))
        return '⚠️ API 配额已用尽，请稍后重试。';
    if (msg.includes('401') || msg.includes('403') || msg.includes('invalid'))
        return '⚠️ API Key 无效，请检查设置。';
    if (msg.includes('404'))
        return '⚠️ 模型不可用，请在设置中更换模型名称。';
    if (msg.includes('fetch') || msg.includes('Failed') || msg.includes('NetworkError') || msg.includes('ECONNREFUSED'))
        return '⚠️ 无法连接到 API 服务，请确认服务正在运行。';

    return `⚠️ ${msg.substring(0, 200)}`;
}

// ============================================================
// API Adapters — Request Builders
// ============================================================

function buildOpenAIMessages(history, userText, userImages) {
    const messages = history.map(msg => ({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: msg.text || '',
    }));
    const userContent = [];
    for (const imgDataUrl of userImages) {
        userContent.push({ type: 'image_url', image_url: { url: imgDataUrl } });
    }
    if (userText) userContent.push({ type: 'text', text: userText });
    messages.push({ role: 'user', content: userImages.length > 0 ? userContent : userText });
    return messages;
}

function buildRequest(provider, modelId, history, userText, userImages, stream = true, criteriaPrompt = '', systemPromptOverride) {
    const mode = provider.apiMode || 'openai';
    const base = provider.baseUrl.replace(/\/+$/, '');
    const key = provider.apiKey;
    // Use per-conversation system prompt if provided, otherwise fall back to global
    const systemPrompt = systemPromptOverride != null ? systemPromptOverride : getSettings().systemPrompt;
    // Merge system prompt with criteria prompt
    const fullSystemPrompt = [systemPrompt, criteriaPrompt].filter(Boolean).join('\n\n') || '';

    if (mode === 'anthropic') {
        // Anthropic Messages API
        const messages = history.map(msg => ({
            role: msg.role === 'assistant' ? 'assistant' : 'user',
            content: msg.text || '',
        }));
        // Build user content (with images as base64)
        if (userImages.length > 0) {
            const content = [];
            for (const imgDataUrl of userImages) {
                const match = imgDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
                if (match) {
                    content.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
                }
            }
            if (userText) content.push({ type: 'text', text: userText });
            messages.push({ role: 'user', content });
        } else {
            messages.push({ role: 'user', content: userText });
        }
        const body = { model: modelId, messages, max_tokens: 8192, stream };
        if (fullSystemPrompt) body.system = fullSystemPrompt;
        return {
            url: `${base}/v1/messages`,
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
            },
            body,
        };
    }

    if (mode === 'gemini') {
        // Google Gemini API
        const contents = history.map(msg => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.text || '' }],
        }));
        // Build user parts (with images as inline_data)
        const userParts = [];
        for (const imgDataUrl of userImages) {
            const match = imgDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
            if (match) {
                userParts.push({ inline_data: { mime_type: match[1], data: match[2] } });
            }
        }
        if (userText) userParts.push({ text: userText });
        contents.push({ role: 'user', parts: userParts });

        const endpoint = stream ? 'streamGenerateContent' : 'generateContent';
        const body = { contents };
        if (fullSystemPrompt) body.systemInstruction = { parts: [{ text: fullSystemPrompt }] };
        return {
            url: `${base}/v1beta/models/${modelId}:${endpoint}?alt=sse&key=${key}`,
            headers: { 'Content-Type': 'application/json' },
            body,
        };
    }

    // Default: OpenAI compatible
    const messages = buildOpenAIMessages(history, userText, userImages);
    if (fullSystemPrompt) messages.unshift({ role: 'system', content: fullSystemPrompt });
    return {
        url: `${base}/chat/completions`,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${key}`,
        },
        body: { model: modelId, messages, stream },
    };
}

// ============================================================
// API Adapters — Stream Parsers
// ============================================================

/** Parse one SSE data line → { text?, done? } */
function parseStreamLine(mode, dataStr) {
    if (mode === 'anthropic') {
        // Anthropic SSE has event types; data lines are JSON
        try {
            const parsed = JSON.parse(dataStr);
            // content_block_delta → delta.text
            if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                return { text: parsed.delta.text };
            }
            if (parsed.type === 'message_stop') {
                return { done: true };
            }
        } catch { /* skip */ }
        return {};
    }

    if (mode === 'gemini') {
        try {
            const parsed = JSON.parse(dataStr);
            const parts = parsed.candidates?.[0]?.content?.parts;
            if (parts) {
                let text = '';
                for (const p of parts) {
                    if (p.text) text += p.text;
                }
                if (text) return { text };
            }
        } catch { /* skip */ }
        return {};
    }

    // OpenAI format
    try {
        const parsed = JSON.parse(dataStr);
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return {};
        const result = {};
        const content = delta.content;
        if (typeof content === 'string') {
            result.text = content;
        } else if (Array.isArray(content)) {
            let text = '';
            const images = [];
            for (const part of content) {
                if (part.type === 'text' && part.text) text += part.text;
                else if (part.type === 'image_url' && part.image_url?.url) images.push(part.image_url.url);
            }
            if (text) result.text = text;
            if (images.length) result.images = images;
        }
        if (delta.image_url?.url) {
            result.images = [...(result.images || []), delta.image_url.url];
        }
        return result;
    } catch { /* skip */ }
    return {};
}

/** Non-streaming response parser → text */
function parseNonStreamResponse(mode, data) {
    if (mode === 'anthropic') {
        // { content: [{ type: 'text', text: '...' }] }
        return data.content?.[0]?.text || null;
    }
    if (mode === 'gemini') {
        // { candidates: [{ content: { parts: [{ text }] } }] }
        return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
    }
    // OpenAI
    return data.choices?.[0]?.message?.content || null;
}

// ============================================================
// Summarize Title (non-streaming, short request)
// ============================================================

/**
 * Ask AI to summarize conversation into a short title.
 * @param {Array} messages - [{ role, text }]
 * @returns {Promise<string|null>} title or null on failure
 */
export async function summarizeTitle(messages) {
    try {
        const { provider, model } = getActiveSelection();
        if (!provider?.apiKey) return null;

        const context = messages
            .slice(-6)
            .map(m => `${m.role === 'user' ? '用户' : 'AI'}: ${(m.text || '').substring(0, 150)}`)
            .join('\n');

        const prompt = `用10个字以内总结这段对话的主题，只输出标题，不要任何解释：\n\n${context}`;
        const req = buildRequest(provider, model.id, [], prompt, [], false);

        const res = await proxyFetch(req.url, {
            method: 'POST',
            headers: req.headers,
            body: JSON.stringify(req.body),
        });

        if (!res.ok) return null;
        const data = await res.json();
        const mode = provider.apiMode || 'openai';
        const title = parseNonStreamResponse(mode, data)?.trim();
        if (title && title.length > 0 && title.length <= 30) {
            logger.info('TitleSummary', `AI 生成标题: ${title}`);
            return title;
        }
        return title ? title.substring(0, 30) : null;
    } catch (err) {
        logger.warn('TitleSummary', '标题总结失败:', err.message);
        return null;
    }
}

// ============================================================
// Unified streaming request (shared by sendToGemini & sendToModel)
// ============================================================

async function _streamRequest(provider, modelId, history, userText, userImages, onChunk, logLabel = 'Request', { signal, criteriaPrompt, systemPrompt, timeoutMs } = {}) {
    const req = buildRequest(provider, modelId, history, userText, userImages, true, criteriaPrompt, systemPrompt);
    const mode = provider.apiMode || 'openai';

    logger.api(logLabel, `POST ${req.url}`, {
        provider: provider.name,
        model: modelId,
        mode,
        hasImages: userImages.length > 0,
    });

    // TTFT timeout: abort only if no data arrives within timeoutMs
    const ttftController = new AbortController();
    let ttftTimer = null;
    if (timeoutMs) {
        ttftTimer = setTimeout(() => {
            logger.error('Timeout', `首Token超时 (${timeoutMs / 1000}s)`, { provider: provider.name, model: modelId });
            ttftController.abort(new Error(`请求超时: ${timeoutMs / 1000} 秒内未收到响应`));
        }, timeoutMs);
    }
    // Merge caller signal (manual cancel) with TTFT timeout signal
    const effectiveSignal = signal
        ? AbortSignal.any([signal, ttftController.signal])
        : ttftController.signal;

    try {
        const res = await proxyFetch(req.url, {
            method: 'POST',
            headers: req.headers,
            body: JSON.stringify(req.body),
            signal: effectiveSignal,
        });

        if (!res.ok) {
            if (ttftTimer) clearTimeout(ttftTimer);
            const errorBody = await res.text().catch(() => '');
            logger.error('Response', `HTTP ${res.status} ${res.statusText}`, errorBody.substring(0, 300));
            throw new Error(`${res.status} ${res.statusText}: ${errorBody.substring(0, 200)}`);
        }

        logger.info('Response', `HTTP ${res.status} — 开始流式读取 (${mode})`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        let collectedImages = [];
        let buffer = '';
        let chunkCount = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            // First data arrived — cancel TTFT timeout (streaming is alive)
            if (ttftTimer) { clearTimeout(ttftTimer); ttftTimer = null; }

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith('data:')) continue;

                const dataStr = trimmed.slice(5).trim();
                if (dataStr === '[DONE]') continue;

                const parsed = parseStreamLine(mode, dataStr);
                if (parsed.done) break;
                if (parsed.text) fullText += parsed.text;
                if (parsed.images) collectedImages.push(...parsed.images);

                chunkCount++;
                if (onChunk) {
                    const displayText = stripImageDataForDisplay(fullText);
                    const imageLoading = displayText.length < fullText.length;
                    onChunk({ text: displayText, images: [...collectedImages], imageLoading });
                }
            }
        }

        const extractedImages = extractImagesFromText(fullText);
        const cleanText = extractedImages.cleanText;

        // Deduplicate images
        const seen = new Set();
        const allImages = [...collectedImages, ...extractedImages.images].filter(url => {
            const key = url.substring(0, 100);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });

        logger.info('Complete', `流式结束 (${mode})`, {
            chunks: chunkCount,
            textLen: cleanText.length,
            images: allImages.length,
        });

        return { text: cleanText, images: allImages };
    } catch (err) {
        if (ttftTimer) clearTimeout(ttftTimer);
        logger.error('Error', parseError(err), err.message);
        throw new Error(parseError(err));
    }
}

// ============================================================
// Send Message (main chat — uses active provider/model)
// ============================================================

/**
 * Resolve effective timeout (seconds) for a model.
 * Priority: model.timeout > provider.timeout > global defaultTimeout > 30s
 */
export function getModelTimeout(provider, model) {
    if (model?.timeout != null) return model.timeout;
    if (provider?.timeout != null) return provider.timeout;
    const { defaultTimeout } = getSettings();
    return defaultTimeout || 30;
}

/**
 * @param {Array} history - Previous messages [{ role, text, images }]
 * @param {string} userText
 * @param {string[]} userImages - Base64 data URLs
 * @param {function} onChunk - Called with { text, images } on each chunk
 * @returns {Promise<{ text: string, images: string[] }>}
 */
export async function sendToGemini(history, userText, userImages = [], onChunk, { signal, criteriaPrompt, systemPrompt } = {}) {
    const { provider, model } = getActiveSelection();
    if (!provider?.apiKey) throw new Error('请先设置 API Key');
    // TTFT timeout: model > provider > global (default 30s)
    const timeoutMs = getModelTimeout(provider, model) * 1000;
    return _streamRequest(provider, model.id, history, userText, userImages, onChunk, 'Request', { signal, criteriaPrompt, systemPrompt, timeoutMs });
}

// ============================================================
// Send to specific model (Arena mode)
// ============================================================

/**
 * @param {string} providerId
 * @param {string} modelId
 * @param {Array} history
 * @param {string} userText
 * @param {string[]} userImages
 * @param {function} onChunk
 * @returns {Promise<{ text: string, images: string[] }>}
 */
export async function sendToModel(providerId, modelId, history, userText, userImages = [], onChunk, { signal, criteriaPrompt, systemPrompt } = {}) {
    const providers = getProviders();
    const provider = providers.find(p => p.id === providerId);
    if (!provider?.apiKey) throw new Error(`Provider ${providerId} 未配置 API Key`);
    // TTFT timeout: model > provider > global (default 30s)
    const model = provider.models?.find(m => m.id === modelId);
    const timeoutMs = getModelTimeout(provider, model) * 1000;
    return _streamRequest(provider, modelId, history, userText, userImages, onChunk, 'Arena Request', { signal, criteriaPrompt, systemPrompt, timeoutMs });
}

function extractImagesFromText(text) {
    const images = [];
    let cleanText = text;
    const mdImageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let match;
    while ((match = mdImageRegex.exec(text)) !== null) {
        const url = match[2];
        if (url.startsWith('data:image/') || /\.(png|jpg|jpeg|gif|webp|svg)(\?|$)/i.test(url)) {
            images.push(url);
        }
    }
    if (images.length > 0) {
        cleanText = text.replace(mdImageRegex, '').trim();
    }
    return { cleanText, images };
}

/**
 * Strip base64 image data and markdown image syntax from streaming text.
 * This runs during streaming to keep the display clean.
 */
function stripImageDataForDisplay(text) {
    // Remove complete markdown images: ![alt](data:image/...)
    let clean = text.replace(/!\[[^\]]*\]\([^)]+\)/g, '');

    // Remove partial/incomplete markdown image being streamed: ![...]( prefix with dangling data
    // Matches: ![anything](data:image/... without closing )
    clean = clean.replace(/!\[[^\]]*\]\(data:image\/[^)]*$/s, '');
    // Also match ![anything](http... without closing )
    clean = clean.replace(/!\[[^\]]*\]\(https?:\/\/[^)]*$/s, '');
    // Partial ![... without ]
    clean = clean.replace(/!\[[^\]]*$/s, '');

    // Remove raw base64 data URLs that appear without markdown wrapping
    clean = clean.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=\r\n]{50,}/g, '');

    return clean.trim();
}
