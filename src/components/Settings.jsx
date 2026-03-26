import { useState, useRef, useEffect } from 'react';
import { getProviders, addProvider, updateProvider, removeProvider, hasApiKey, API_MODES, fetchRemoteModels, proxyFetch } from '../services/gemini';
import { getSettings, updateSettings, getCustomThemes, saveCustomTheme, deleteCustomTheme, getTestResults, saveTestResult } from '../services/settings';
import './Settings.css';

export function SettingsButton({ onClick }) {
    const connected = hasApiKey();
    return (
        <button className="settings-btn" onClick={onClick}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            API 设置
            <span className={`api-status-dot ${connected ? 'connected' : 'disconnected'}`} />
        </button>
    );
}

function generateModelId() {
    return 'model-' + Date.now().toString(36);
}

export function SettingsModal({ onClose }) {
    const [providers, setProviders] = useState(getProviders);
    const [selectedId, setSelectedId] = useState(providers[0]?.id || null);
    const [editingModel, setEditingModel] = useState(null);
    const [testResults, setTestResults] = useState(() => getTestResults());
    const [menuId, setMenuId] = useState(null);
    const [menuPos, setMenuPos] = useState({ x: 0, y: 0 });
    const [isEditing, setIsEditing] = useState(false);
    const [fetchingModels, setFetchingModels] = useState(false);
    const [globalSettings, setGlobalSettings] = useState(() => getSettings());
    const menuRef = useRef(null);

    const selected = providers.find(p => p.id === selectedId);

    // Close menu on outside click
    useEffect(() => {
        if (!menuId) return;
        const handler = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setMenuId(null);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [menuId]);

    // Exit editing mode when switching provider
    const handleSelectProvider = (id) => {
        setSelectedId(id);
        setEditingModel(null);
        setIsEditing(false);
    };

    // --- Provider CRUD ---
    const handleAddProvider = () => {
        const np = addProvider({ name: '新提供商', baseUrl: '', apiKey: '', models: [] });
        setProviders(getProviders());
        setSelectedId(np.id);
        setIsEditing(true); // New provider → auto enter edit mode
    };

    const handleDeleteProvider = (id) => {
        removeProvider(id);
        const updated = getProviders();
        setProviders(updated);
        if (selectedId === id) setSelectedId(updated[0]?.id || null);
        setMenuId(null);
        setIsEditing(false);
    };

    const handlePinProvider = (id) => {
        const p = providers.find(pr => pr.id === id);
        if (p) {
            updateProvider(id, { pinned: !p.pinned });
            setProviders(getProviders());
        }
        setMenuId(null);
    };

    const handleEnterEdit = (id) => {
        if (id) setSelectedId(id);
        setEditingModel(null);
        setIsEditing(true);
        setMenuId(null);
    };

    const handleFieldChange = (field, value) => {
        updateProvider(selectedId, { [field]: value });
        setProviders(getProviders());
    };

    const openProviderMenu = (e, id) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuPos({ x: e.clientX, y: e.clientY });
        setMenuId(id);
    };

    // --- Model CRUD ---
    const handleAddModel = () => {
        setEditingModel({ id: '', name: '', desc: '', tags: ['text'], timeout: '', isNew: true });
    };

    const handleEditModel = (model) => {
        setEditingModel({ ...model, timeout: model.timeout ?? '', isNew: false });
    };

    const handleSaveModel = () => {
        if (!editingModel || !selected) return;
        const timeout = editingModel.timeout === '' || editingModel.timeout == null ? null : Number(editingModel.timeout);
        const models = [...selected.models];
        if (editingModel.isNew) {
            models.push({
                id: editingModel.id || generateModelId(),
                name: editingModel.name || editingModel.id,
                desc: editingModel.desc || '',
                tags: editingModel.tags || ['text'],
                timeout,
            });
        } else {
            const idx = models.findIndex(m => m.id === editingModel.id);
            if (idx >= 0) {
                models[idx] = { ...models[idx], name: editingModel.name, desc: editingModel.desc, tags: editingModel.tags, timeout };
            }
        }
        updateProvider(selectedId, { models });
        setProviders(getProviders());
        setEditingModel(null);
    };

    const handleDeleteModel = (modelId) => {
        if (!selected) return;
        const models = selected.models.filter(m => m.id !== modelId);
        updateProvider(selectedId, { models });
        setProviders(getProviders());
    };

    // --- Test Connection ---
    const testKey = (modelId) => `${selectedId}__${modelId}`;

    // --- Fetch Remote Models (modal mode) ---
    const [remoteModels, setRemoteModels] = useState(null); // null = modal closed
    const [remoteSearch, setRemoteSearch] = useState('');

    const handleFetchModels = async () => {
        if (!selected?.baseUrl || !selected?.apiKey) return;
        setFetchingModels(true);
        setRemoteSearch('');
        try {
            const models = await fetchRemoteModels(selected);
            if (models.length === 0) {
                alert('未获取到可用模型。');
                return;
            }
            setRemoteModels(models);
        } catch (err) {
            alert(`获取模型失败: ${err.message}`);
        } finally {
            setFetchingModels(false);
        }
    };

    const handleRemoteAdd = (rm) => {
        if (!selected) return;
        const models = [...selected.models, { id: rm.id, name: rm.name || rm.id, desc: '', tags: ['text'] }];
        updateProvider(selectedId, { models });
        setProviders(getProviders());
    };

    const handleRemoteRemove = (modelId) => {
        if (!selected) return;
        const models = selected.models.filter(m => m.id !== modelId);
        updateProvider(selectedId, { models });
        setProviders(getProviders());
    };

    const handleTestModel = async (model) => {
        if (!selected) return;
        const key = testKey(model.id);
        setTestResults(prev => ({ ...prev, [key]: { status: 'loading', time: prev[key]?.time || null } }));
        try {
            const baseUrl = selected.baseUrl.replace(/\/+$/, '');
            const t0 = performance.now();
            const res = await proxyFetch(`${baseUrl}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${selected.apiKey}`,
                },
                body: JSON.stringify({
                    model: model.id,
                    messages: [{ role: 'user', content: 'Hi' }],
                    max_tokens: 5,
                    stream: true,
                }),
            });
            if (!res.ok) {
                const elapsed = (performance.now() - t0) / 1000;
                const all = saveTestResult(selectedId, model.id, 'fail', { ttft: Math.round(elapsed * 10) / 10 });
                setTestResults(all);
                return;
            }
            // Read SSE stream to measure TTFT and count tokens
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let ttft = null;
            let tokenCount = 0;
            let buffer = '';
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                // Record TTFT on first chunk
                if (ttft === null) {
                    ttft = Math.round((performance.now() - t0) / 100) / 10; // 1 decimal
                }
                buffer += decoder.decode(value, { stream: true });
                // Parse SSE lines
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';
                for (const line of lines) {
                    if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
                    try {
                        const json = JSON.parse(line.slice(6));
                        const delta = json.choices?.[0]?.delta;
                        if (delta?.content) tokenCount++;
                    } catch { /* skip parse errors */ }
                }
            }
            const totalTime = (performance.now() - t0) / 1000;
            const tokenSpeed = tokenCount > 0 && totalTime > 0
                ? Math.round(tokenCount / totalTime * 10) / 10
                : null;
            const all = saveTestResult(selectedId, model.id, 'ok', { ttft, tokenSpeed });
            setTestResults(all);
        } catch {
            const all = saveTestResult(selectedId, model.id, 'fail');
            setTestResults(all);
        }
    };

    const handleTestAll = () => {
        if (!selected) return;
        for (const m of selected.models) {
            handleTestModel(m);
        }
    };

    // Mask API key for display
    const maskApiKey = (key) => {
        if (!key) return '未设置';
        if (key.length <= 8) return '••••••••';
        return key.substring(0, 4) + '••••••••' + key.substring(key.length - 4);
    };

    const menuProvider = menuId ? providers.find(p => p.id === menuId) : null;

    // Helper: render test status badge inline
    const renderTestBadge = (modelId) => {
        const key = testKey(modelId);
        const result = testResults[key];
        if (!result) {
            return <span className="test-badge untested" title="未测试">?</span>;
        }
        if (result.status === 'loading') {
            return <span className="test-badge loading">⏳</span>;
        }
        const icon = result.status === 'ok' ? '✅' : '❌';
        const metrics = [];
        if (result.ttft != null) metrics.push(`${result.ttft}s`);
        if (result.tokenSpeed != null) metrics.push(`${result.tokenSpeed}t/s`);
        const timeStr = result.time ? formatTestTime(result.time) : '';
        return (
            <span className={`test-badge ${result.status}`}>
                <span className="test-badge-row1">
                    {icon}
                    {metrics.length > 0 && <span className="test-metrics">{metrics.join(' ')}</span>}
                </span>
                {timeStr && <span className="test-badge-row2">{timeStr}</span>}
            </span>
        );
    };

    const formatTestTime = (isoStr) => {
        try {
            const d = new Date(isoStr);
            const pad = n => String(n).padStart(2, '0');
            return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        } catch {
            return '';
        }
    };


    return (
        <>
        <div className="modal-overlay" onClick={onClose}>
            <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
                <div className="settings-nav">
                    <span className="settings-nav-title">API 设置</span>
                    <button className="settings-nav-close" onClick={onClose}>✕</button>
                </div>

                <div className="settings-main">
                    {/* Left: Provider List */}
                            <div className="provider-list">
                                <div className="provider-list-header">
                                    <span>提供商</span>
                                    <button className="provider-add-btn" onClick={handleAddProvider} title="添加提供商">＋</button>
                                </div>
                                 {providers.map(p => (
                                    <div
                                        key={p.id}
                                        className={`provider-item ${p.id === selectedId ? 'active' : ''} ${p.pinned ? 'pinned' : ''}`}
                                        onClick={() => handleSelectProvider(p.id)}
                                    >
                                        <span className="provider-item-name">{p.name}</span>
                                        <span className="provider-item-count">{p.models.length} 模型</span>
                                        <span
                                            className="provider-item-more"
                                            onClick={(e) => openProviderMenu(e, p.id)}
                                            title="更多选项"
                                        >
                                            ⋯
                                        </span>
                                    </div>
                                ))}
                                <div className="provider-list-footer">
                                    <label className="modal-label" style={{ marginBottom: 4, fontSize: 11 }}>全局超时（秒）</label>
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                        <input type="number" className="modal-input" style={{ width: 70, padding: '6px 8px', fontSize: 13, marginBottom: 0 }} min="5" max="600" value={globalSettings.defaultTimeout || 30} onChange={(e) => { const v = Number(e.target.value); const next = { ...globalSettings, defaultTimeout: v }; updateSettings({ defaultTimeout: v }); setGlobalSettings(next); }} />
                                        {(globalSettings.defaultTimeout || 30) !== 30 && (
                                            <button className="timeout-reset-btn" style={{ marginBottom: 0, width: 26, height: 26, fontSize: 14 }} title="重置为 30 秒" onClick={() => { const next = { ...globalSettings, defaultTimeout: 30 }; updateSettings({ defaultTimeout: 30 }); setGlobalSettings(next); }}>↺</button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Provider context menu */}
                            {menuId && menuProvider && (
                                <div
                                    ref={menuRef}
                                    className="ctx-menu"
                                    style={{ top: menuPos.y, left: menuPos.x }}
                                >
                                    <button className="ctx-menu-item" onClick={() => handleEnterEdit(menuId)}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.85 2.85 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                                        编辑
                                    </button>
                                    <button className="ctx-menu-item" onClick={() => handlePinProvider(menuId)}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 17v5" /><path d="M9 3h6l-1 7h4l-7 8 1-5H8l1-10z" /></svg>
                                        {menuProvider.pinned ? '取消固定' : '固定'}
                                    </button>
                                    <div className="ctx-menu-divider" />
                                    <button className="ctx-menu-item danger" onClick={() => handleDeleteProvider(menuId)}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                                        删除
                                    </button>
                                </div>
                            )}

                            {/* Right: Provider Details */}
                            <div className="provider-detail">
                                {selected ? (
                                    <>
                                        <div className="provider-detail-header">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <h2 className="modal-title">{selected.name}</h2>
                                                <span className="timeout-badge" title="提供商超时">⏱ {selected.timeout ?? (globalSettings.defaultTimeout || 30)}s</span>
                                            </div>
                                            {!isEditing && (
                                                <button className="provider-edit-btn" onClick={() => handleEnterEdit()}>
                                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14"><path d="M17 3a2.85 2.85 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                                                    编辑
                                                </button>
                                            )}
                                        </div>

                                        {!isEditing ? (
                                            <>
                                                <label className="modal-label">提供商名称</label>
                                                <div className="modal-value">{selected.name}</div>
                                                <label className="modal-label">API 模式</label>
                                                <div className="modal-value">{API_MODES.find(m => m.id === (selected.apiMode || 'openai'))?.label || 'OpenAI API 兼容'}</div>
                                                <label className="modal-label">API Base URL</label>
                                                <div className="modal-value">{selected.baseUrl || '未设置'}</div>
                                                <label className="modal-label">API Key</label>
                                                <div className="modal-value mono">{maskApiKey(selected.apiKey)}</div>
                                                <div className="models-section">
                                                    <div className="models-section-header">
                                                        <label className="modal-label" style={{ marginBottom: 0 }}>模型列表</label>
                                                        <button className="test-all-btn" onClick={handleTestAll} title="测试全部模型连接">🔗 测试全部</button>
                                                    </div>
                                                    {selected.models.length === 0 && <div className="models-empty">尚未添加模型</div>}
                                                    <div className="models-list">
                                                        {selected.models.map(m => (
                                                            <div key={m.id} className="model-row">
                                                                <div className="model-row-info">
                                                                    <div className="model-row-name-line">
                                                                        <span className="model-row-name">{m.name}</span>
                                                                        {renderTestBadge(m.id)}
                                                                    </div>
                                                                    <span className="model-row-id">{m.id}</span>
                                                                </div>
                                                                <span className="timeout-badge small" title="模型超时">{m.timeout ?? selected.timeout ?? (globalSettings.defaultTimeout || 30)}s</span>
                                                                <span className="model-row-desc">{m.desc}</span>
                                                                {m.tags?.includes('image') && <span className="model-row-tag">🎨</span>}
                                                                <div className="model-row-actions">
                                                                    <button className="model-row-btn test" onClick={() => handleTestModel(m)} disabled={testResults[testKey(m.id)]?.status === 'loading'} title="测试连接">
                                                                        🔗
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="modal-actions" style={{ marginTop: 'auto', paddingTop: 16 }}>
                                                    <button className="modal-btn modal-btn-save" onClick={onClose}>关闭</button>
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <label className="modal-label">提供商名称</label>
                                                <input type="text" className="modal-input" value={selected.name} autoComplete="off" onChange={(e) => handleFieldChange('name', e.target.value)} />
                                                <label className="modal-label">API 模式</label>
                                                <select className="modal-input" value={selected.apiMode || 'openai'} onChange={(e) => handleFieldChange('apiMode', e.target.value)}>
                                                    {API_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                                                </select>
                                                <label className="modal-label">API Base URL</label>
                                                <input type="text" className="modal-input" placeholder={API_MODES.find(m => m.id === (selected.apiMode || 'openai'))?.placeholder || ''} value={selected.baseUrl} autoComplete="off" onChange={(e) => handleFieldChange('baseUrl', e.target.value)} />
                                                <label className="modal-label">API Key</label>
                                                <input type="text" className="modal-input mono" placeholder="sk-..." value={selected.apiKey} autoComplete="new-password" style={{ WebkitTextSecurity: 'disc' }} onChange={(e) => handleFieldChange('apiKey', e.target.value)} />
                                                <label className="modal-label">提供商超时</label>
                                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                                    <select className="modal-input" style={{ width: 'auto', flex: '0 0 auto', marginBottom: 0 }} value={selected.timeout == null ? 'global' : 'custom'} onChange={(e) => handleFieldChange('timeout', e.target.value === 'global' ? null : (globalSettings.defaultTimeout || 30))}>
                                                        <option value="global">全局默认 ({globalSettings.defaultTimeout || 30}s)</option>
                                                        <option value="custom">自定义</option>
                                                    </select>
                                                    {selected.timeout != null && (
                                                        <>
                                                            <input type="number" className="modal-input" style={{ width: 80, marginBottom: 0 }} min="5" max="600" value={selected.timeout} onChange={(e) => handleFieldChange('timeout', e.target.value === '' ? null : Number(e.target.value))} />
                                                            {selected.timeout !== 30 && (
                                                                <button className="timeout-reset-btn" style={{ marginBottom: 0 }} title="重置为 30 秒" onClick={() => handleFieldChange('timeout', 30)}>↺</button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                                <div className="models-section">
                                                    <div className="models-section-header">
                                                        <label className="modal-label" style={{ marginBottom: 0 }}>模型列表</label>
                                                        <div style={{ display: 'flex', gap: 6 }}>
                                                            <button className="provider-add-btn" onClick={handleAddModel}>＋ 添加</button>
                                                            <button className="provider-add-btn" onClick={handleFetchModels} disabled={fetchingModels}>
                                                                {fetchingModels ? '获取中...' : '📡 获取'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {selected.models.length === 0 && <div className="models-empty">尚未添加模型，点击上方 "＋ 添加" 按钮</div>}
                                                    <div className="models-list">
                                                        {selected.models.map(m => (
                                                            <div key={m.id} className="model-row">
                                                                <div className="model-row-info">
                                                                    <div className="model-row-name-line">
                                                                        <span className="model-row-name">{m.name}</span>
                                                                        {renderTestBadge(m.id)}
                                                                    </div>
                                                                    <span className="model-row-id">{m.id}</span>
                                                                </div>
                                                                <span className="model-row-desc">{m.desc}</span>
                                                                <div className="model-row-actions">
                                                                    <button className="model-row-btn test" onClick={() => handleTestModel(m)} disabled={testResults[testKey(m.id)]?.status === 'loading'} title="测试连接">
                                                                        🔗
                                                                    </button>
                                                                    <button className="model-row-btn" onClick={() => handleEditModel(m)}>✎</button>
                                                                    <button className="model-row-btn delete" onClick={() => handleDeleteModel(m.id)}>✕</button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                {editingModel && (
                                                    <div className="model-edit-form">
                                                        <div className="model-edit-title">{editingModel.isNew ? '添加模型' : '编辑模型'}</div>
                                                        <label className="modal-label">模型 ID</label>
                                                        <input type="text" className="modal-input" value={editingModel.id} disabled={!editingModel.isNew} onChange={(e) => setEditingModel({ ...editingModel, id: e.target.value })} />
                                                        <label className="modal-label">显示名称</label>
                                                        <input type="text" className="modal-input" value={editingModel.name} onChange={(e) => setEditingModel({ ...editingModel, name: e.target.value })} />
                                                        <label className="modal-label">超时时间</label>
                                                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                                            <select className="modal-input" style={{ width: 'auto', flex: '0 0 auto', marginBottom: 0 }} value={editingModel.timeout === '' || editingModel.timeout == null ? (editingModel._timeoutMode || 'provider') : 'custom'} onChange={(e) => { if (e.target.value === 'custom') { setEditingModel({ ...editingModel, timeout: selected.timeout ?? (globalSettings.defaultTimeout || 30), _timeoutMode: 'custom' }); } else { setEditingModel({ ...editingModel, timeout: '', _timeoutMode: e.target.value }); } }}>
                                                                <option value="provider">提供商默认 ({selected.timeout ?? (globalSettings.defaultTimeout || 30)}s)</option>
                                                                <option value="global">全局默认 ({globalSettings.defaultTimeout || 30}s)</option>
                                                                <option value="custom">自定义</option>
                                                            </select>
                                                            {editingModel.timeout !== '' && editingModel.timeout != null && (
                                                                <>
                                                                    <input type="number" className="modal-input" style={{ width: 80, marginBottom: 0 }} min="5" max="600" value={editingModel.timeout} onChange={(e) => setEditingModel({ ...editingModel, timeout: e.target.value === '' ? '' : Number(e.target.value) })} />
                                                                    {editingModel.timeout !== 30 && (
                                                                        <button className="timeout-reset-btn" style={{ marginBottom: 0 }} title="重置为 30 秒" onClick={() => setEditingModel({ ...editingModel, timeout: 30 })}>↺</button>
                                                                    )}
                                                                </>
                                                            )}
                                                        </div>
                                                        <div className="modal-actions">
                                                            <button className="modal-btn modal-btn-cancel" onClick={() => setEditingModel(null)}>取消</button>
                                                            <button className="modal-btn modal-btn-save" onClick={handleSaveModel}>保存</button>
                                                        </div>
                                                    </div>
                                                )}
                                                <div className="modal-actions" style={{ marginTop: 'auto', paddingTop: 16 }}>
                                                    <button className="modal-btn modal-btn-save" onClick={() => { setIsEditing(false); setEditingModel(null); }}>完成</button>
                                                </div>
                                            </>
                                        )}
                                    </>
                                ) : (
                                    <div className="models-empty">请选择或添加一个提供商</div>
                                )}
                            </div>
                </div>
            </div>
        </div>

        {/* Remote models picker modal */}
        {remoteModels && selected && (() => {
            const existingIds = new Set(selected.models.map(m => m.id));
            const q = remoteSearch.toLowerCase();
            const added = remoteModels.filter(m => existingIds.has(m.id));
            const available = remoteModels.filter(m => !existingIds.has(m.id));
            const all = [...added, ...available];
            const filtered = q
                ? all.filter(m => m.id.toLowerCase().includes(q) || (m.name || '').toLowerCase().includes(q))
                : all;
            return (
                <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => setRemoteModels(null)}>
                    <div className="remote-models-modal" onClick={e => e.stopPropagation()}>
                        <div className="remote-models-header">
                            <span className="remote-models-title">模型</span>
                            <button className="settings-nav-close" onClick={() => setRemoteModels(null)}>✕</button>
                        </div>
                        <div className="remote-models-search">
                            <span className="remote-search-icon">🔍</span>
                            <input
                                type="text"
                                placeholder="搜索模型..."
                                value={remoteSearch}
                                onChange={e => setRemoteSearch(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <div className="remote-models-list">
                            {filtered.map(m => {
                                const isAdded = existingIds.has(m.id);
                                return (
                                    <div key={m.id} className={`remote-model-row ${isAdded ? 'added' : ''}`}>
                                        <span className="remote-model-name">{m.name || m.id}</span>
                                        {isAdded ? (
                                            <button className="remote-model-btn remove" onClick={() => handleRemoteRemove(m.id)} title="移除">⊖</button>
                                        ) : (
                                            <button className="remote-model-btn add" onClick={() => handleRemoteAdd(m)} title="添加">⊕</button>
                                        )}
                                    </div>
                                );
                            })}
                            {filtered.length === 0 && <div className="remote-models-empty">无匹配模型</div>}
                        </div>
                    </div>
                </div>
            );
        })()}
    </>
    );
}


// ===== Appearance Modal (Theme Settings) =====
const BUILTIN_PRESETS = [
    { id: 'dark',    label: '默认深色', baseTheme: 'dark',  colors: {} },
    { id: 'light',   label: '默认浅色', baseTheme: 'light', colors: {} },
    { id: 'ocean',   label: '深海蓝',   baseTheme: 'dark',  colors: { '--bg-primary': '#0a192f', '--bg-secondary': '#112240', '--bg-tertiary': '#1d2d50', '--accent-blue': '#64ffda', '--accent-purple': '#48cfad' } },
    { id: 'forest',  label: '静谧森',   baseTheme: 'dark',  colors: { '--bg-primary': '#0f1715', '--bg-secondary': '#1c2621', '--accent-blue': '#10b981', '--accent-purple': '#34d399' } },
    { id: 'sunset',  label: '落日橙',   baseTheme: 'dark',  colors: { '--bg-primary': '#1a1614', '--bg-secondary': '#26211d', '--accent-blue': '#f97316', '--accent-purple': '#fb923c' } },
];

const COLOR_FIELDS = [
    { key: '--bg-primary',    label: '背景主色' },
    { key: '--bg-secondary',  label: '侧边栏背景' },
    { key: '--text-primary',  label: '正文文字' },
    { key: '--accent-blue',   label: '第一强调色' },
    { key: '--accent-purple',  label: '第二强调色' },
    { key: '--border-color',  label: '边框线条' },
];

export function AppearanceModal({ onClose }) {
    const [settings, setLocalSettings] = useState(getSettings());
    const [customThemes, setCustomThemes] = useState(getCustomThemes);
    const [editingTheme, setEditingTheme] = useState(null); // null | { id, label, baseTheme, colors, isNew }

    const applyPreset = (preset) => {
        const updated = updateSettings({ theme: preset.baseTheme, customColors: preset.colors });
        setLocalSettings(updated);
    };

    const handleColorChange = (key, val) => {
        const newColors = { ...settings.customColors, [key]: val };
        const updated = updateSettings({ customColors: newColors });
        setLocalSettings(updated);
    };

    const handleResetColors = () => {
        const updated = updateSettings({ customColors: {} });
        setLocalSettings(updated);
    };

    // --- Custom theme CRUD ---
    const startNewTheme = () => {
        if (customThemes.length >= 10) return;
        setEditingTheme({
            id: 'custom-' + Date.now().toString(36),
            label: '我的主题',
            baseTheme: settings.theme || 'dark',
            colors: { ...settings.customColors },
            isNew: true,
        });
    };

    const startEditTheme = (theme) => {
        setEditingTheme({ ...theme, isNew: false });
    };

    const saveEditingTheme = () => {
        if (!editingTheme || !editingTheme.label.trim()) return;
        const toSave = { id: editingTheme.id, label: editingTheme.label.trim(), baseTheme: editingTheme.baseTheme, colors: editingTheme.colors };
        const updated = saveCustomTheme(toSave);
        setCustomThemes(updated);
        setEditingTheme(null);
    };

    const handleDeleteTheme = (id) => {
        const updated = deleteCustomTheme(id);
        setCustomThemes(updated);
    };

    const handleEditColor = (key, val) => {
        setEditingTheme(prev => ({ ...prev, colors: { ...prev.colors, [key]: val } }));
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="settings-panel appearance-mode" onClick={(e) => e.stopPropagation()}>
                <div className="settings-nav">
                    <span className="settings-nav-title">外观方案</span>
                    <button className="settings-nav-close" onClick={onClose}>✕</button>
                </div>

                <div className="appearance-tab">
                    {!editingTheme ? (
                        <>
                            <h2 className="modal-title">个性化主题</h2>
                            <p className="modal-subtitle">选择预设或创建自己的主题配色方案。</p>

                            {/* All presets in one grid */}
                            <div className="appearance-section">
                                <label className="modal-label">内置主题</label>
                                <div className="presets-grid">
                                    {BUILTIN_PRESETS.map(p => (
                                        <button key={p.id} className="preset-card" onClick={() => applyPreset(p)}>
                                            <div className="preset-preview" style={{ background: p.colors['--bg-primary'] || (p.baseTheme === 'dark' ? '#0f0f15' : '#f7f7fa') }}>
                                                <div className="preset-accent" style={{ background: p.colors['--accent-blue'] || (p.baseTheme === 'dark' ? '#4a8cff' : '#3b7cf5') }} />
                                            </div>
                                            <span>{p.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Custom themes */}
                            <div className="appearance-section">
                                <div className="custom-themes-header">
                                    <label className="modal-label" style={{ marginBottom: 0 }}>我的主题 ({customThemes.length}/10)</label>
                                    <button
                                        className="provider-add-btn"
                                        onClick={startNewTheme}
                                        disabled={customThemes.length >= 10}
                                        title="新建自定义主题"
                                    >＋ 新建</button>
                                </div>
                                {customThemes.length === 0 ? (
                                    <div className="models-empty" style={{ padding: '12px 0' }}>还没有自定义主题，点击上方「＋ 新建」创建。</div>
                                ) : (
                                    <div className="presets-grid">
                                        {customThemes.map(t => (
                                            <div key={t.id} className="preset-card custom-theme-card">
                                                <div className="preset-preview" onClick={() => applyPreset(t)} style={{ background: t.colors['--bg-primary'] || (t.baseTheme === 'dark' ? '#0f0f15' : '#f7f7fa'), cursor: 'pointer' }}>
                                                    <div className="preset-accent" style={{ background: t.colors['--accent-blue'] || '#4a8cff' }} />
                                                </div>
                                                <span>{t.label}</span>
                                                <div className="custom-theme-actions">
                                                    <button className="custom-theme-action-btn" onClick={() => startEditTheme(t)} title="编辑">✎</button>
                                                    <button className="custom-theme-action-btn delete" onClick={() => handleDeleteTheme(t.id)} title="删除">✕</button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Quick color override */}
                            <div className="appearance-section">
                                <label className="modal-label">颜色微调</label>
                                <div className="colors-custom-list">
                                    {COLOR_FIELDS.map(c => (
                                        <div key={c.key} className="color-item">
                                            <div className="color-pick-wrapper">
                                                <input
                                                    type="color"
                                                    value={settings.customColors[c.key] || (settings.theme === 'dark' ? '#0f0f15' : '#f7f7fa')}
                                                    onChange={(e) => handleColorChange(c.key, e.target.value)}
                                                />
                                            </div>
                                            <span className="color-label">{c.label}</span>
                                            <span className="color-hex">{settings.customColors[c.key] || '默认'}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="modal-actions" style={{ marginTop: 'auto' }}>
                                <button className="modal-btn modal-btn-cancel" onClick={handleResetColors}>恢复默认颜色</button>
                                <button className="modal-btn modal-btn-save" onClick={onClose}>完成</button>
                            </div>
                        </>
                    ) : (
                        /* --- Editing a custom theme --- */
                        <>
                            <div className="custom-theme-edit-header">
                                <button className="bottom-menu-back" onClick={() => setEditingTheme(null)}>
                                    <span className="bottom-menu-arrow back">‹</span>{editingTheme.isNew ? '新建主题' : '编辑主题'}
                                </button>
                            </div>
                            <div className="appearance-section">
                                <label className="modal-label">主题名称</label>
                                <input
                                    type="text"
                                    className="modal-input"
                                    value={editingTheme.label}
                                    onChange={(e) => setEditingTheme(prev => ({ ...prev, label: e.target.value }))}
                                    placeholder="输入主题名称..."
                                    maxLength={20}
                                    autoFocus
                                />
                            </div>
                            <div className="appearance-section">
                                <label className="modal-label">基础模式</label>
                                <div className="theme-toggle-row">
                                    <button className={`theme-btn ${editingTheme.baseTheme === 'dark' ? 'active' : ''}`} onClick={() => setEditingTheme(prev => ({ ...prev, baseTheme: 'dark' }))}>🌙 深色</button>
                                    <button className={`theme-btn ${editingTheme.baseTheme === 'light' ? 'active' : ''}`} onClick={() => setEditingTheme(prev => ({ ...prev, baseTheme: 'light' }))}>☀️ 浅色</button>
                                </div>
                            </div>
                            <div className="appearance-section">
                                <label className="modal-label">配色方案</label>
                                <div className="colors-custom-list">
                                    {COLOR_FIELDS.map(c => (
                                        <div key={c.key} className="color-item">
                                            <div className="color-pick-wrapper">
                                                <input
                                                    type="color"
                                                    value={editingTheme.colors[c.key] || (editingTheme.baseTheme === 'dark' ? '#0f0f15' : '#f7f7fa')}
                                                    onChange={(e) => handleEditColor(c.key, e.target.value)}
                                                />
                                            </div>
                                            <span className="color-label">{c.label}</span>
                                            <span className="color-hex">{editingTheme.colors[c.key] || '默认'}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="modal-actions" style={{ marginTop: 'auto' }}>
                                <button className="modal-btn modal-btn-cancel" onClick={() => setEditingTheme(null)}>取消</button>
                                <button className="modal-btn modal-btn-save" onClick={saveEditingTheme} disabled={!editingTheme.label.trim()}>保存主题</button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}


// ===== Data Directory Modal =====
export function DataDirModal({ onClose }) {
    const [dataDir, setDataDir] = useState('');
    const [defaultDir, setDefaultDir] = useState('');
    const [newDir, setNewDir] = useState('');
    const [status, setStatus] = useState(null);
    const [message, setMessage] = useState('');
    const [oldDir, setOldDir] = useState(null);

    useEffect(() => {
        fetch('/api/datadir').then(r => r.json()).then(d => {
            setDataDir(d.dataDir);
            setDefaultDir(d.defaultDir);
            setNewDir(d.dataDir);
        });
    }, []);

    const handlePickFolder = async () => {
        setStatus('loading'); setMessage('正在打开文件夹选择...');
        try {
            const res = await fetch('/api/pick-folder', { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            if (data.path) {
                setNewDir(data.path);
                setStatus(null);
            } else {
                setStatus(null); // user cancelled
            }
        } catch (e) {
            setStatus('error'); setMessage(e.message);
        }
    };

    const handleSwitch = async () => {
        if (!newDir.trim() || newDir === dataDir) return;
        setStatus('loading'); setMessage('正在切换...');
        try {
            const res = await fetch('/api/datadir', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dataDir: newDir }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setDataDir(data.dataDir);
            setStatus('success'); setMessage('已切换到新路径');
            setOldDir(null);
        } catch (e) {
            setStatus('error'); setMessage(e.message);
        }
    };

    const handleMigrate = async () => {
        if (!newDir.trim() || newDir === dataDir) return;
        setStatus('loading'); setMessage('正在迁移数据...');
        try {
            const res = await fetch('/api/datadir/migrate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dataDir: newDir }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setOldDir(data.oldDir);
            setDataDir(data.dataDir);
            setStatus('success'); setMessage(`迁移完成，已复制 ${data.filesCopied} 个文件`);
        } catch (e) {
            setStatus('error'); setMessage(e.message);
        }
    };

    const handleDeleteOld = async () => {
        if (!oldDir) return;
        setStatus('loading'); setMessage('正在删除旧数据...');
        try {
            const res = await fetch('/api/datadir/old', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ oldDir }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setOldDir(null);
            setStatus('success'); setMessage('旧数据已删除');
        } catch (e) {
            setStatus('error'); setMessage(e.message);
        }
    };

    const handleReset = () => setNewDir(defaultDir);
    const isDifferent = newDir.trim() && newDir !== dataDir;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="datadir-panel" onClick={(e) => e.stopPropagation()}>
                <div className="datadir-header">
                    <h2 className="modal-title">资源库设置</h2>
                    <button className="datadir-close" onClick={onClose}>✕</button>
                </div>

                <label className="modal-label">当前资源库路径</label>
                <div className="datadir-current">{dataDir || '加载中...'}</div>

                <label className="modal-label">新路径</label>
                <div className="datadir-input-row">
                    <input
                        type="text"
                        className="modal-input"
                        value={newDir}
                        onChange={(e) => { setNewDir(e.target.value); setStatus(null); }}
                        placeholder="输入新的资源库路径..."
                    />
                    <button className="datadir-browse-btn" onClick={handlePickFolder} title="浏览文件夹">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                            <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
                        </svg>
                    </button>
                    <button className="datadir-reset-btn" onClick={handleReset} title="恢复默认路径">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                            <polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 105.64-12.36L1 10" />
                        </svg>
                    </button>
                </div>

                {defaultDir && <div className="datadir-hint">默认路径：{defaultDir}</div>}

                {status && (
                    <div className={`datadir-status ${status}`}>
                        {status === 'loading' && '⏳ '}{status === 'success' && '✅ '}{status === 'error' && '❌ '}
                        {message}
                    </div>
                )}

                {oldDir && status === 'success' && (
                    <div className="datadir-cleanup">
                        <span>是否删除旧数据？</span>
                        <button className="datadir-del-btn" onClick={handleDeleteOld}>删除旧数据</button>
                        <button className="datadir-keep-btn" onClick={() => setOldDir(null)}>保留</button>
                    </div>
                )}

                <div className="datadir-actions">
                    <button className="modal-btn modal-btn-save" onClick={handleMigrate} disabled={!isDifferent || status === 'loading'}>
                        迁移到此目录
                    </button>
                    <button className="modal-btn modal-btn-cancel" onClick={handleSwitch} disabled={!isDifferent || status === 'loading'}>
                        直接指向
                    </button>
                </div>
            </div>
        </div>
    );
}
