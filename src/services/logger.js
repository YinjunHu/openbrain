/**
 * Simple in-app logger for debugging API interactions.
 * Stores logs in memory, accessible via the LogPanel component.
 */

const MAX_LOGS = 200;
const logs = [];
const listeners = new Set();

export const LogLevel = {
    INFO: 'info',
    WARN: 'warn',
    ERROR: 'error',
    API: 'api',
    STREAM: 'stream',
};

function createEntry(level, category, message, data = null) {
    return {
        id: Date.now() + Math.random(),
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }),
        level,
        category,
        message,
        data,
    };
}

function addLog(entry) {
    logs.push(entry);
    if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
    listeners.forEach(fn => fn([...logs]));
}

export const logger = {
    info: (category, message, data) => addLog(createEntry(LogLevel.INFO, category, message, data)),
    warn: (category, message, data) => addLog(createEntry(LogLevel.WARN, category, message, data)),
    error: (category, message, data) => addLog(createEntry(LogLevel.ERROR, category, message, data)),
    api: (category, message, data) => addLog(createEntry(LogLevel.API, category, message, data)),
    stream: (category, message, data) => addLog(createEntry(LogLevel.STREAM, category, message, data)),
    getLogs: () => [...logs],
    clear: () => { logs.length = 0; listeners.forEach(fn => fn([])); },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
};
