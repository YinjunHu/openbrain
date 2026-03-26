// ============================================================
// Global Settings Manager (localStorage-based)
// ============================================================

const STORAGE_KEY = 'brainchat-settings';

// Major world time zones
export const TIMEZONES = [
    { id: 'UTC', label: 'UTC / 协调世界时', offset: 0 },
    { id: 'Asia/Shanghai', label: '中国标准时间 (UTC+8)', offset: 8 },
    { id: 'Asia/Tokyo', label: '日本标准时间 (UTC+9)', offset: 9 },
    { id: 'Asia/Seoul', label: '韩国标准时间 (UTC+9)', offset: 9 },
    { id: 'Asia/Kolkata', label: '印度标准时间 (UTC+5:30)', offset: 5.5 },
    { id: 'Asia/Dubai', label: '阿联酋标准时间 (UTC+4)', offset: 4 },
    { id: 'Europe/London', label: '英国时间 (UTC+0)', offset: 0 },
    { id: 'Europe/Berlin', label: '欧洲中部时间 (UTC+1)', offset: 1 },
    { id: 'Europe/Moscow', label: '莫斯科时间 (UTC+3)', offset: 3 },
    { id: 'America/New_York', label: '美国东部时间 (UTC-5)', offset: -5 },
    { id: 'America/Chicago', label: '美国中部时间 (UTC-6)', offset: -6 },
    { id: 'America/Los_Angeles', label: '美国西部时间 (UTC-8)', offset: -8 },
    { id: 'Australia/Sydney', label: '澳洲东部时间 (UTC+11)', offset: 11 },
    { id: 'Pacific/Auckland', label: '新西兰时间 (UTC+13)', offset: 13 },
    { id: 'local', label: '跟随系统', offset: null },
];

// Sort options for conversation list
export const SORT_OPTIONS = [
    { id: 'updatedAt', label: '最后消息时间' },
    { id: 'createdAt', label: '创建时间' },
    { id: 'title', label: '标题首字母' },
    { id: 'messageCount', label: '消息数量' },
    { id: 'group', label: '按分组' },
];

const DEFAULTS = {
    theme: 'dark',           // 'dark' | 'light'
    timezone: 'local',       // timezone id from TIMEZONES
    sortBy: 'updatedAt',     // sort option id
    showTimeGroups: true,    // show time period labels in time-based sort
    customColors: {},        // { '--bg-primary': '#...', ... }
    systemPrompt: '',        // global system prompt injected into all requests
    defaultTimeout: 30,      // default API timeout in seconds
};

export function getSettings() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
    } catch {
        return { ...DEFAULTS };
    }
}

export function updateSettings(patch) {
    const current = getSettings();
    const updated = { ...current, ...patch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    // Apply side effects
    if (patch.theme || patch.customColors) {
        const full = getSettings();
        applyTheme(full.theme, full.customColors);
    }

    return updated;
}

// --- Theme ---

export function applyTheme(theme, customColors = {}) {
    document.documentElement.setAttribute('data-theme', theme);
    // Clear ALL known custom CSS properties first, so switching to a theme
    // with empty colors {} resets everything to CSS defaults from data-theme.
    const knownProps = [
        '--bg-primary', '--bg-secondary', '--bg-tertiary',
        '--text-primary', '--text-secondary',
        '--accent-blue', '--accent-purple',
        '--border-color',
    ];
    knownProps.forEach(prop => document.documentElement.style.removeProperty(prop));
    // Apply new custom color overrides
    Object.entries(customColors).forEach(([key, val]) => {
        if (val) document.documentElement.style.setProperty(key, val);
    });
}

export function initSettings() {
    const settings = getSettings();
    applyTheme(settings.theme, settings.customColors);
}

// --- Timestamp Formatting ---

/**
 * Format an ISO timestamp string for display using the user's selected timezone.
 * @param {string} isoString - ISO 8601 timestamp
 * @returns {string} formatted display string like "2026-02-16 22:50"
 */
export function formatTimestamp(isoString) {
    if (!isoString) return '';

    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return isoString;

        const settings = getSettings();
        const tz = settings.timezone;

        if (tz === 'local' || !tz) {
            // Use browser's local timezone
            return formatDate(date);
        }

        // Find timezone config
        const tzConfig = TIMEZONES.find(t => t.id === tz);
        if (!tzConfig || tzConfig.offset === null) {
            return formatDate(date);
        }

        // Convert to target timezone
        const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
        const targetMs = utcMs + tzConfig.offset * 3600000;
        const targetDate = new Date(targetMs);

        return formatDate(targetDate);
    } catch {
        return isoString;
    }
}

function formatDate(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// --- Model Test Results Persistence ---

const TEST_RESULTS_KEY = 'brainchat-test-results';

export function getTestResults() {
    try {
        const raw = localStorage.getItem(TEST_RESULTS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

export function saveTestResult(providerId, modelId, status, metrics = {}) {
    const all = getTestResults();
    const key = `${providerId}__${modelId}`;
    all[key] = { status, time: new Date().toISOString(), ...metrics };
    localStorage.setItem(TEST_RESULTS_KEY, JSON.stringify(all));
    return all;
}

// --- Custom Themes ---

const CUSTOM_THEMES_KEY = 'brainchat-custom-themes';
const MAX_CUSTOM_THEMES = 10;

export function getCustomThemes() {
    try {
        const raw = localStorage.getItem(CUSTOM_THEMES_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

export function saveCustomTheme(theme) {
    // theme: { id, label, baseTheme: 'dark'|'light', colors: {...} }
    const themes = getCustomThemes();
    const idx = themes.findIndex(t => t.id === theme.id);
    if (idx >= 0) {
        themes[idx] = theme;
    } else {
        if (themes.length >= MAX_CUSTOM_THEMES) return themes; // limit reached
        themes.push(theme);
    }
    localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes));
    return themes;
}

export function deleteCustomTheme(id) {
    const themes = getCustomThemes().filter(t => t.id !== id);
    localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes));
    return themes;
}

// --- Custom Groups ---

const GROUPS_KEY = 'brainchat-groups';
const COLLAPSED_KEY = 'brainchat-collapsed-groups';

export function getGroups() {
    try {
        const raw = localStorage.getItem(GROUPS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        // Migration: convert string titles to objects { name, tags, emoji }
        return parsed.map(g => {
            if (typeof g === 'string') return { name: g, tags: [], emoji: '' };
            return { emoji: '', ...g };
        });
    } catch {
        return [];
    }
}

export function saveGroups(groups) {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
}

export function addGroup(name, tags = [], emoji = '') {
    const groups = getGroups();
    if (!groups.find(g => g.name === name)) {
        groups.push({ name, tags, emoji });
        saveGroups(groups);
    }
    return groups;
}

export function removeGroup(name) {
    const groups = getGroups().filter(g => g.name !== name);
    saveGroups(groups);
    return groups;
}

export function renameGroup(oldName, newName, tags) {
    const groups = getGroups().map(g => {
        if (g.name === oldName) {
            return { ...g, name: newName, tags: tags || g.tags };
        }
        return g;
    });
    saveGroups(groups);
    return groups;
}

export function updateGroupEmoji(name, emoji) {
    const groups = getGroups().map(g => {
        if (g.name === name) return { ...g, emoji };
        return g;
    });
    saveGroups(groups);
    return groups;
}

export function getCollapsedGroups() {
    try {
        const raw = localStorage.getItem(COLLAPSED_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

export function toggleGroupCollapse(groupName) {
    const collapsed = getCollapsedGroups();
    const idx = collapsed.indexOf(groupName);
    if (idx >= 0) collapsed.splice(idx, 1);
    else collapsed.push(groupName);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(collapsed));
    return collapsed;
}

// --- Arena Presets ---

const ARENA_PRESETS_KEY = 'brainchat-arena-presets';

export function getArenaPresets() {
    try {
        return JSON.parse(localStorage.getItem(ARENA_PRESETS_KEY)) || [];
    } catch { return []; }
}

export function saveArenaPreset(name, models) {
    const presets = getArenaPresets();
    const preset = {
        id: 'preset_' + Date.now(),
        name,
        models, // [{ providerId, modelId, providerName, modelName }]
        createdAt: new Date().toISOString(),
    };
    presets.push(preset);
    localStorage.setItem(ARENA_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function deleteArenaPreset(id) {
    const presets = getArenaPresets().filter(p => p.id !== id);
    localStorage.setItem(ARENA_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function renameArenaPreset(id, newName) {
    const presets = getArenaPresets().map(p =>
        p.id === id ? { ...p, name: newName } : p
    );
    localStorage.setItem(ARENA_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

// --- Arena Criteria ---

const ARENA_CRITERIA_KEY = 'brainchat-arena-criteria';

export function getArenaCriteria() {
    try {
        const saved = JSON.parse(localStorage.getItem(ARENA_CRITERIA_KEY));
        return Array.isArray(saved) ? saved : null;
    } catch { return null; }
}

export function saveArenaCriteria(criteria) {
    localStorage.setItem(ARENA_CRITERIA_KEY, JSON.stringify(criteria));
}

// --- Judge Presets ---

const JUDGE_PRESETS_KEY = 'brainchat-judge-presets';

export function getJudgePresets() {
    try {
        return JSON.parse(localStorage.getItem(JUDGE_PRESETS_KEY)) || [];
    } catch { return []; }
}

export function saveJudgePreset(name, judges) {
    const presets = getJudgePresets();
    presets.push({
        id: 'jp_' + Date.now(),
        name,
        judges, // [{ providerId, modelId, providerName, modelName }]
        createdAt: new Date().toISOString(),
    });
    localStorage.setItem(JUDGE_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function deleteJudgePreset(id) {
    const presets = getJudgePresets().filter(p => p.id !== id);
    localStorage.setItem(JUDGE_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

// --- Criteria Presets ---

const CRITERIA_PRESETS_KEY = 'brainchat-criteria-presets';

export function getCriteriaPresets() {
    try {
        return JSON.parse(localStorage.getItem(CRITERIA_PRESETS_KEY)) || [];
    } catch { return []; }
}

export function saveCriteriaPreset(name, criteria) {
    const presets = getCriteriaPresets();
    presets.push({
        id: 'cp_' + Date.now(),
        name,
        criteria, // ['逻辑性', '准确性', ...]
        createdAt: new Date().toISOString(),
    });
    localStorage.setItem(CRITERIA_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function deleteCriteriaPreset(id) {
    const presets = getCriteriaPresets().filter(p => p.id !== id);
    localStorage.setItem(CRITERIA_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

const ARENA_RECORDS_KEY = 'brainchat-arena-records';

export function getArenaRecords() {
    try {
        const saved = JSON.parse(localStorage.getItem(ARENA_RECORDS_KEY));
        return Array.isArray(saved) ? saved : [];
    } catch { return []; }
}

export function saveArenaRecord(record) {
    // record: { id, timestamp, question, models, results, judgeResults, criteria, judges }
    const records = getArenaRecords();
    records.unshift(record); // newest first
    // Keep max 50 records
    if (records.length > 50) records.length = 50;
    localStorage.setItem(ARENA_RECORDS_KEY, JSON.stringify(records));
    return records;
}

export function deleteArenaRecord(id) {
    const records = getArenaRecords().filter(r => r.id !== id);
    localStorage.setItem(ARENA_RECORDS_KEY, JSON.stringify(records));
    return records;
}

export function getArenaRecord(id) {
    return getArenaRecords().find(r => r.id === id) || null;
}

// --- Prompt Presets ---
const PROMPT_PRESETS_KEY = 'brainchat-prompt-presets';

export function getPromptPresets() {
    try {
        return JSON.parse(localStorage.getItem(PROMPT_PRESETS_KEY)) || [];
    } catch { return []; }
}

export function savePromptPreset(name, content, group = '') {
    const presets = getPromptPresets();
    presets.push({
        id: 'pp_' + Date.now(),
        name,
        content,
        group,
        createdAt: new Date().toISOString(),
    });
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function deletePromptPreset(id) {
    const presets = getPromptPresets().filter(p => p.id !== id);
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

export function updatePromptPreset(id, name, content, group) {
    const presets = getPromptPresets().map(p => {
        if (p.id !== id) return p;
        const updated = { ...p };
        if (name !== undefined) updated.name = name;
        if (content !== undefined) updated.content = content;
        if (group !== undefined) updated.group = group;
        return updated;
    });
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presets));
    return presets;
}

// ── Prompt Groups ──
const PROMPT_GROUPS_KEY = 'brainchat-prompt-groups';

export function getPromptGroups() {
    try {
        return JSON.parse(localStorage.getItem(PROMPT_GROUPS_KEY)) || [];
    } catch { return []; }
}

export function savePromptGroup(name) {
    const groups = getPromptGroups();
    if (groups.includes(name)) return groups;
    groups.push(name);
    localStorage.setItem(PROMPT_GROUPS_KEY, JSON.stringify(groups));
    return groups;
}

export function deletePromptGroup(name) {
    const groups = getPromptGroups().filter(g => g !== name);
    localStorage.setItem(PROMPT_GROUPS_KEY, JSON.stringify(groups));
    // Clear group field on presets that had this group
    const presets = getPromptPresets().map(p =>
        p.group === name ? { ...p, group: '' } : p
    );
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presets));
    return { groups, presets };
}

export function renamePromptGroup(oldName, newName) {
    const groups = getPromptGroups().map(g => g === oldName ? newName : g);
    localStorage.setItem(PROMPT_GROUPS_KEY, JSON.stringify(groups));
    // Update presets
    const presets = getPromptPresets().map(p =>
        p.group === oldName ? { ...p, group: newName } : p
    );
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presets));
    return { groups, presets };
}

export function reorderPromptGroups(startIndex, endIndex) {
    const groups = getPromptGroups();
    const result = Array.from(groups);
    const [removed] = result.splice(startIndex, 1);
    result.splice(endIndex, 0, removed);
    localStorage.setItem(PROMPT_GROUPS_KEY, JSON.stringify(result));
    return result;
}

export function reorderPromptPresets(presetsArray) {
    // Expects the fully reordered array of ALL presets
    localStorage.setItem(PROMPT_PRESETS_KEY, JSON.stringify(presetsArray));
    return presetsArray;
}
