import { useState, useEffect, useRef } from 'react';
import { logger } from '../services/logger';
import './LogPanel.css';

const LEVEL_COLORS = {
    info: '#4ade80',
    warn: '#facc15',
    error: '#f87171',
    api: '#60a5fa',
    stream: '#a78bfa',
};

const LEVEL_LABELS = {
    info: 'INFO',
    warn: 'WARN',
    error: 'ERR',
    api: 'API',
    stream: 'SSE',
};

export default function LogPanel() {
    const [visible, setVisible] = useState(false);
    const [logs, setLogs] = useState(logger.getLogs);
    const [filter, setFilter] = useState('all');
    const bottomRef = useRef(null);

    useEffect(() => {
        const unsub = logger.subscribe(setLogs);
        return unsub;
    }, []);

    // Keyboard shortcut: Ctrl+Shift+L to toggle
    useEffect(() => {
        const handler = (e) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'L') {
                e.preventDefault();
                setVisible(v => !v);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);

    useEffect(() => {
        if (visible) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [logs, visible]);

    if (!visible) return null;

    const filtered = filter === 'all' ? logs : logs.filter(l => l.level === filter);

    return (
        <div className="log-panel">
            <div className="log-header">
                <span className="log-title">📋 运行日志</span>
                <div className="log-filters">
                    {['all', 'api', 'stream', 'info', 'warn', 'error'].map(f => (
                        <button
                            key={f}
                            className={`log-filter-btn ${filter === f ? 'active' : ''}`}
                            onClick={() => setFilter(f)}
                        >
                            {f === 'all' ? '全部' : f.toUpperCase()}
                        </button>
                    ))}
                </div>
                <div className="log-actions">
                    <button className="log-action-btn" onClick={() => logger.clear()}>清空</button>
                    <button className="log-action-btn" onClick={() => setVisible(false)}>✕</button>
                </div>
            </div>
            <div className="log-body">
                {filtered.length === 0 && <div className="log-empty">暂无日志 · 发送消息后会记录 API 请求</div>}
                {filtered.map(entry => (
                    <div key={entry.id} className={`log-entry log-${entry.level}`}>
                        <span className="log-time">{entry.time}</span>
                        <span className="log-level" style={{ color: LEVEL_COLORS[entry.level] }}>
                            {LEVEL_LABELS[entry.level]}
                        </span>
                        <span className="log-category">{entry.category}</span>
                        <span className="log-message">{entry.message}</span>
                        {entry.data && (
                            <span className="log-data">
                                {typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data)}
                            </span>
                        )}
                    </div>
                ))}
                <div ref={bottomRef} />
            </div>
        </div>
    );
}
