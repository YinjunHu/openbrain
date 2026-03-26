import { useState, useRef, useEffect } from 'react';
import { useChat, useActiveConversation, useSendMessage, useChatDispatch, useAbortRequest, reJudge } from '../context/ChatContext';
import { getActiveSelection, setActiveModel, getGroupedModels } from '../services/gemini';
import { getArenaPresets, saveArenaPreset, deleteArenaPreset, getArenaCriteria, saveArenaCriteria, getJudgePresets, saveJudgePreset, deleteJudgePreset, getCriteriaPresets, saveCriteriaPreset, deleteCriteriaPreset, getSettings, updateSettings, getPromptPresets, savePromptPreset, deletePromptPreset, updatePromptPreset, getPromptGroups, savePromptGroup, deletePromptGroup, renamePromptGroup, reorderPromptGroups, reorderPromptPresets } from '../services/settings';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, horizontalListSortingStrategy, verticalListSortingStrategy } from '@dnd-kit/sortable';
import MessageBubble from './MessageBubble';
import ArenaCards from './ArenaCards';
import ArenaRoundCard from './ArenaRoundCard';
import ArenaJudgeCard from './ArenaJudgeCard';
import ImageLightbox from './ImageLightbox';
import SortableGroupTab from './SortableGroupTab';
import SortablePresetItem from './SortablePresetItem';
import DroppableAllTab from './DroppableAllTab';
import './ChatWindow.css';

const SUGGESTIONS = [
    '解释一下量子计算的基本原理',
    '帮我写一首关于春天的诗',
    '推荐一些提高效率的方法',
    '如何学习一门新的编程语言',
];

export default function ChatWindow() {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    const chatState = useChat();
    const { isLoading, streamingText, streamingImages, streamingImageLoading, arenaMode, arenaModels, arenaStreaming, arenaJudges, arenaCriteria, criteriaMode, arenaJudging, arenaJudgeResults, arenaLocalResults, arenaTotalJudges, arenaJudgeNames, arenaAutoWinner, pollingCount, pollingMode, pollingStreaming } = chatState;
    const conversation = useActiveConversation();
    const sendMessage = useSendMessage();
    const abortRequest = useAbortRequest();
    const dispatch = useChatDispatch();
    const messagesEndRef = useRef(null);
    const messagesAreaRef = useRef(null);
    const isNearBottomRef = useRef(true);
    const textareaRef = useRef(null);
    const fileInputRef = useRef(null);
    const pickerRef = useRef(null);

    const [text, setText] = useState('');
    const [images, setImages] = useState([]);
    const [pollingLightbox, setPollingLightbox] = useState(null);
    const [showModelMenu, setShowModelMenu] = useState(false);
    // Tool menu (+ button) & panel visibility
    const [showToolMenu, setShowToolMenu] = useState(false);
    const [showPlayerPanel, setShowPlayerPanel] = useState(false);
    const [showJudgePanel, setShowJudgePanel] = useState(false);
    const [showCriteriaPanel, setShowCriteriaPanel] = useState(false);
    const [playerExpanded, setPlayerExpanded] = useState(true);
    const [judgeExpanded, setJudgeExpanded] = useState(true);
    const [criteriaExpanded, setCriteriaExpanded] = useState(true);
    // Prompt preset panel (modal overlay)
    const [showPromptPanel, setShowPromptPanel] = useState(false);
    const [promptPanelStyle, setPromptPanelStyle] = useState({});
    const [promptPresets, setPromptPresets] = useState(() => getPromptPresets());
    const [promptSearch, setPromptSearch] = useState('');
    const [promptCreateModal, setPromptCreateModal] = useState(false);
    const [promptCreateName, setPromptCreateName] = useState('');
    const [promptCreateContent, setPromptCreateContent] = useState('');
    const [editingPromptId, setEditingPromptId] = useState(null); // null=create, id=edit
    const [promptGroups, setPromptGroups] = useState(() => getPromptGroups());
    const [activeGroup, setActiveGroup] = useState(null); // null=all
    const [activeDragType, setActiveDragType] = useState(null); // 'group' | 'preset' | null
    const [activeDragId, setActiveDragId] = useState(null);
    const groupNavRef = useRef(null);
    const [promptCreateGroup, setPromptCreateGroup] = useState('');
    const [editingGroupName, setEditingGroupName] = useState(null); // group being renamed
    const [editingGroupValue, setEditingGroupValue] = useState('');
    // Horizontal wheel scroll for group nav
    useEffect(() => {
        const el = groupNavRef.current;
        if (!el) return;
        const handler = (e) => {
            if (e.deltaY !== 0) {
                el.scrollLeft += e.deltaY;
                e.preventDefault();
            }
        };
        el.addEventListener('wheel', handler, { passive: false });
        return () => el.removeEventListener('wheel', handler);
    }, [showPromptPanel]);

    // Unified drag handlers for single DndContext
    const handleDragStart = (event) => {
        const id = String(event.active.id);
        setActiveDragId(id);
        setActiveDragType(id.startsWith('grp-') ? 'group' : 'preset');
    };
    const handleDragEnd = (event) => {
        const { active, over } = event;
        setActiveDragId(null);
        setActiveDragType(null);
        if (!over || active.id === over.id) return;
        const activeId = String(active.id);
        const overId = String(over.id);
        // Group reordering
        if (activeId.startsWith('grp-') && overId.startsWith('grp-')) {
            const activeGroupName = activeId.slice(4);
            const overGroupName = overId.slice(4);
            if (activeGroupName === '__all__' || overGroupName === '__all__') return;
            const oldIndex = promptGroups.indexOf(activeGroupName);
            const newIndex = promptGroups.indexOf(overGroupName);
            if (oldIndex !== -1 && newIndex !== -1) {
                setPromptGroups(reorderPromptGroups(oldIndex, newIndex));
            }
            return;
        }
        // Preset dropped on group tab → change group
        if (!activeId.startsWith('grp-') && overId.startsWith('grp-')) {
            const targetGroup = overId === 'grp-__all__' ? '' : overId.slice(4);
            setPromptPresets(updatePromptPreset(activeId, undefined, undefined, targetGroup));
            return;
        }
        // Preset reordering
        if (!activeId.startsWith('grp-') && !overId.startsWith('grp-')) {
            const oldIndex = promptPresets.findIndex(p => p.id === activeId);
            const newIndex = promptPresets.findIndex(p => p.id === overId);
            if (oldIndex !== -1 && newIndex !== -1) {
                const result = Array.from(promptPresets);
                const [removed] = result.splice(oldIndex, 1);
                result.splice(newIndex, 0, removed);
                setPromptPresets(reorderPromptPresets(result));
            }
        }
    };
    const handleDragCancel = () => { setActiveDragId(null); setActiveDragType(null); };

    const [appliedSysPromptId, setAppliedSysPromptId] = useState(() => {
        // Restore from settings on mount
        const sp = getSettings().systemPrompt || '';
        if (!sp) return null;
        const all = getPromptPresets();
        const match = all.find(p => p.content === sp);
        return match ? match.id : null;
    });

    // Sync appliedSysPromptId when switching conversations
    useEffect(() => {
        if (conversation?.systemPromptId) {
            setAppliedSysPromptId(conversation.systemPromptId === '__global__' ? null : conversation.systemPromptId);
        } else {
            // No system prompt bound to this conversation
            setAppliedSysPromptId(null);
        }
    }, [conversation?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const toolbarsFloatRef = useRef(null);
    const toolMenuRef = useRef(null);
    const inputBoxRef = useRef(null);
    const [showPresetMenu, setShowPresetMenu] = useState(false);
    const [arenaPresets, setArenaPresets] = useState(() => getArenaPresets());
    const [saveModal, setSaveModal] = useState(null); // { type: 'player'|'judge'|'criteria' }
    const [saveModalName, setSaveModalName] = useState('');
    const presetMenuRef = useRef(null);
    const presetInputRef = useRef(null);
    const [showJudgeMenu, setShowJudgeMenu] = useState(false);
    const [showCriteriaEditor, setShowCriteriaEditor] = useState(false);
    const [criteriaInput, setCriteriaInput] = useState('');
    const judgeMenuRef = useRef(null);
    const criteriaEditorRef = useRef(null);
    // Judge presets
    const [judgePresets, setJudgePresets] = useState(() => getJudgePresets());
    const [showJudgePresetMenu, setShowJudgePresetMenu] = useState(false);
    const judgePresetRef = useRef(null);
    // Criteria presets
    const [criteriaPresets, setCriteriaPresets] = useState(() => getCriteriaPresets());
    const [showCriteriaPresetMenu, setShowCriteriaPresetMenu] = useState(false);
    const criteriaPresetRef = useRef(null);

    // Current active provider + model
    const active = getActiveSelection();
    const [activeProviderId, setActiveProviderId] = useState(active.provider?.id);
    const [activeModelId, setActiveModelId] = useState(active.model?.id);

    const currentModelInfo = active.model || { id: '', name: 'Unknown', desc: '' };
    const currentProviderName = active.provider?.name || '';
    const isImageModel = activeModelId?.includes('image');
    const groupedModels = getGroupedModels();

    // Arena: toggle model selection
    const toggleArenaModel = (providerId, modelId, providerName, modelName) => {
        const exists = arenaModels.find(m => m.providerId === providerId && m.modelId === modelId);
        let updated;
        if (exists) {
            updated = arenaModels.filter(m => !(m.providerId === providerId && m.modelId === modelId));
        } else {
            updated = [...arenaModels, { providerId, modelId, providerName, modelName }];
        }
        dispatch({ type: 'SET_ARENA_MODELS', models: updated });
    };

    const isModelInArena = (providerId, modelId) =>
        arenaModels.some(m => m.providerId === providerId && m.modelId === modelId);

    const handleArenaWinner = (entry) => {
        dispatch({
            type: 'ARENA_SELECT_WINNER',
            text: entry.text,
            images: entry.images,
            providerName: entry.providerName,
            modelName: entry.modelName,
        });
    };

    // --- Arena Presets ---
    const handleSavePreset = () => {
        if (arenaModels.length === 0) return;
        setSaveModalName('');
        setSaveModal({ type: 'player' });
        setTimeout(() => presetInputRef.current?.focus(), 50);
    };
    const confirmSavePreset = () => {
        if (!saveModalName.trim()) return;
        if (saveModal.type === 'player') {
            setArenaPresets(saveArenaPreset(saveModalName.trim(), arenaModels));
        } else if (saveModal.type === 'judge') {
            setJudgePresets(saveJudgePreset(saveModalName.trim(), arenaJudges));
        } else if (saveModal.type === 'criteria') {
            setCriteriaPresets(saveCriteriaPreset(saveModalName.trim(), arenaCriteria));
        }
        setSaveModal(null);
    };
    const handleLoadPreset = (preset) => {
        dispatch({ type: 'SET_ARENA_MODELS', models: preset.models });
        setShowPresetMenu(false);
    };
    const handleDeletePreset = (e, id) => {
        e.stopPropagation();
        const updated = deleteArenaPreset(id);
        setArenaPresets(updated);
    };

    // Close preset menu on outside click
    useEffect(() => {
        if (!showPresetMenu) return;
        const handler = (e) => {
            if (presetMenuRef.current && !presetMenuRef.current.contains(e.target)) setShowPresetMenu(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showPresetMenu]);

    // Close judge menu on outside click
    useEffect(() => {
        if (!showJudgeMenu) return;
        const handler = (e) => {
            if (judgeMenuRef.current && !judgeMenuRef.current.contains(e.target)) setShowJudgeMenu(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showJudgeMenu]);

    // Close judge preset menu on outside click
    useEffect(() => {
        if (!showJudgePresetMenu) return;
        const handler = (e) => {
            if (judgePresetRef.current && !judgePresetRef.current.contains(e.target)) setShowJudgePresetMenu(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showJudgePresetMenu]);

    // Close criteria editor on outside click
    useEffect(() => {
        if (!showCriteriaEditor) return;
        const handler = (e) => {
            if (criteriaEditorRef.current && !criteriaEditorRef.current.contains(e.target)) setShowCriteriaEditor(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showCriteriaEditor]);

    // Close criteria preset menu on outside click
    useEffect(() => {
        if (!showCriteriaPresetMenu) return;
        const handler = (e) => {
            if (criteriaPresetRef.current && !criteriaPresetRef.current.contains(e.target)) setShowCriteriaPresetMenu(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showCriteriaPresetMenu]);

    // Collapse toolbars on outside click
    useEffect(() => {
        const handler = (e) => {
            if (toolbarsFloatRef.current && !toolbarsFloatRef.current.contains(e.target)) {
                setPlayerExpanded(false);
                setJudgeExpanded(false);
                setCriteriaExpanded(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);

    // Load saved criteria on mount
    useEffect(() => {
        const saved = getArenaCriteria();
        if (saved) dispatch({ type: 'SET_ARENA_CRITERIA', criteria: saved });
    }, [dispatch]);

    // Judge selection (toggle)
    const handleToggleJudge = (providerId, modelId, providerName, modelName) => {
        dispatch({ type: 'TOGGLE_ARENA_JUDGE', judge: { providerId, modelId, providerName, modelName } });
    };
    const handleClearJudges = () => {
        dispatch({ type: 'CLEAR_ARENA_JUDGES' });
    };
    // Re-judge with current judges/criteria
    const handleReJudge = () => {
        reJudge(dispatch, chatState);
    };

    // Criteria editing
    const handleAddCriteria = () => {
        const val = criteriaInput.trim();
        if (!val || arenaCriteria.includes(val)) return;
        const updated = [...arenaCriteria, val];
        dispatch({ type: 'SET_ARENA_CRITERIA', criteria: updated });
        saveArenaCriteria(updated);
        setCriteriaInput('');
    };
    const handleRemoveCriteria = (c) => {
        const updated = arenaCriteria.filter(x => x !== c);
        dispatch({ type: 'SET_ARENA_CRITERIA', criteria: updated });
        saveArenaCriteria(updated);
    };

    // --- Judge Presets ---
    const handleSaveJudgePreset = () => {
        if (arenaJudges.length === 0) return;
        setSaveModalName('');
        setSaveModal({ type: 'judge' });
        setTimeout(() => presetInputRef.current?.focus(), 50);
    };
    const handleLoadJudgePreset = (preset) => {
        preset.judges.forEach(j => {
            if (!arenaJudges.some(x => x.providerId === j.providerId && x.modelId === j.modelId)) {
                dispatch({ type: 'TOGGLE_ARENA_JUDGE', judge: j });
            }
        });
        setShowJudgePresetMenu(false);
    };
    const handleDeleteJudgePreset = (e, id) => {
        e.stopPropagation();
        setJudgePresets(deleteJudgePreset(id));
    };

    // --- Criteria Presets ---
    const handleSaveCriteriaPreset = () => {
        if (arenaCriteria.length === 0) return;
        setSaveModalName('');
        setSaveModal({ type: 'criteria' });
        setTimeout(() => presetInputRef.current?.focus(), 50);
    };
    const handleLoadCriteriaPreset = (preset) => {
        dispatch({ type: 'SET_ARENA_CRITERIA', criteria: [...preset.criteria] });
        saveArenaCriteria([...preset.criteria]);
        setShowCriteriaPresetMenu(false);
    };
    const handleDeleteCriteriaPreset = (e, id) => {
        e.stopPropagation();
        setCriteriaPresets(deleteCriteriaPreset(id));
    };

    const isArenaStreaming = streamingText === '__arena__';
    const isPollingStreaming = streamingText === '__polling__';

    const handleModelChange = (providerId, modelId) => {
        setActiveProviderId(providerId);
        setActiveModelId(modelId);
        setActiveModel(providerId, modelId);
        setShowModelMenu(false);
    };

    const getMenuStyle = () => {
        if (!pickerRef.current) return {};
        const rect = pickerRef.current.getBoundingClientRect();
        return {
            position: 'fixed',
            bottom: window.innerHeight - rect.top + 8,
            right: window.innerWidth - rect.right,
        };
    };

    const messages = conversation?.messages || [];
    const isEmpty = messages.length === 0;

    // Track scroll position
    const handleMessagesScroll = () => {
        const el = messagesAreaRef.current;
        if (!el) return;
        isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    };

    useEffect(() => {
        if (isNearBottomRef.current) {
            messagesEndRef.current?.scrollIntoView({ behavior: 'instant' });
        }
    }, [messages, streamingText]);

    useEffect(() => {
        const handleClickOutside = () => setShowModelMenu(false);
        if (showModelMenu) {
            document.addEventListener('click', handleClickOutside);
            return () => document.removeEventListener('click', handleClickOutside);
        }
    }, [showModelMenu]);

    useEffect(() => {
        if (!showToolMenu) return;
        const handleClickOutside = (e) => {
            if (toolMenuRef.current && !toolMenuRef.current.contains(e.target)) {
                setShowToolMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [showToolMenu]);

    const handleSend = () => {
        const trimmed = text.trim();
        if ((!trimmed && images.length === 0) || isLoading) return;
        sendMessage(trimmed, [...images]);
        setText('');
        setImages([]);
        if (textareaRef.current) textareaRef.current.style.height = 'auto';
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
    };

    const handleTextareaChange = (e) => {
        setText(e.target.value);
        e.target.style.height = 'auto';
        e.target.style.height = Math.min(e.target.scrollHeight, 150) + 'px';
    };

    // Shared image compression: resize to max 1536px, convert to JPEG 85%
    const compressAndAddImage = (file) => {
        const MAX_DIM = 1536;
        const JPEG_QUALITY = 0.85;
        if (!file.type.startsWith('image/')) return;
        const img = new Image();
        img.onload = () => {
            let w = img.width, h = img.height;
            if (w > MAX_DIM || h > MAX_DIM) {
                const ratio = Math.min(MAX_DIM / w, MAX_DIM / h);
                w = Math.round(w * ratio);
                h = Math.round(h * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            setImages(prev => [...prev, canvas.toDataURL('image/jpeg', JPEG_QUALITY)]);
            URL.revokeObjectURL(img.src);
        };
        img.src = URL.createObjectURL(file);
    };

    const handleImageUpload = (e) => {
        Array.from(e.target.files).forEach(compressAndAddImage);
        e.target.value = '';
    };

    const handlePaste = (e) => {
        const cd = e.clipboardData;
        if (!cd) return;
        let hasImage = false;
        // Check clipboardData.files first (covers file manager copy)
        if (cd.files?.length) {
            for (const file of cd.files) {
                if (file.type.startsWith('image/')) {
                    compressAndAddImage(file);
                    hasImage = true;
                }
            }
        }
        // Also check items (covers screenshots, browser copies)
        if (!hasImage && cd.items) {
            for (const item of cd.items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) { compressAndAddImage(file); hasImage = true; }
                }
            }
        }
        if (hasImage) e.preventDefault();
    };

    const removeImage = (index) => setImages(prev => prev.filter((_, i) => i !== index));
    const handleSuggestion = (s) => sendMessage(s, []);
    const canSend = (text.trim().length > 0 || images.length > 0) && !isLoading;

    // Get short display name for the picker button
    const shortName = currentModelInfo.name || 'Model';

    return (
        <>
        <div className="chat-window">
            {isEmpty && !isLoading ? (
                <div className="welcome-screen">
                    <div className="welcome-icon">✦</div>
                    <h1 className="welcome-title">你好，有什么我可以帮助你的？</h1>
                    <p className="welcome-subtitle">
                        我可以帮你回答问题、撰写文章、编写代码、分析数据，以及更多。
                        试试下面的建议，或直接输入你的问题。
                    </p>
                    <div className="welcome-suggestions">
                        {SUGGESTIONS.map((s, i) => (
                            <button key={i} className="suggestion-card" onClick={() => handleSuggestion(s)}>
                                {s}
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="messages-area" ref={messagesAreaRef} onScroll={handleMessagesScroll}>
                    <div className="messages-container">
                        {(() => {
                            const rendered = [];
                            let collapsedGroup = [];
                            const flushGroup = () => {
                                if (collapsedGroup.length > 0) {
                                    rendered.push(
                                        <div key={`cg-${collapsedGroup[0].id}`} className="arena-collapsed-row">
                                            {collapsedGroup.map(item => item.el)}
                                        </div>
                                    );
                                    collapsedGroup = [];
                                }
                            };
                            for (const msg of messages) {
                                if (msg.role === 'arena-round') {
                                    const judgeMsg = messages.find(m => m.role === 'arena-judge' && m.roundId === msg.id);
                                    const el = <ArenaRoundCard key={msg.id} message={msg} judgeMessage={judgeMsg} />;
                                    if (msg.collapsed) { collapsedGroup.push({ id: msg.id, el }); }
                                    else { flushGroup(); rendered.push(el); }
                                } else if (msg.role === 'arena-judge') {
                                    const roundMsg = messages.find(m => m.id === msg.roundId);
                                    const el = <ArenaJudgeCard key={msg.id} message={msg} roundMessage={roundMsg} />;
                                    if (msg.collapsed) { collapsedGroup.push({ id: msg.id, el }); }
                                    else { flushGroup(); rendered.push(el); }
                                } else {
                                    flushGroup();
                                    rendered.push(<MessageBubble key={msg.id} message={msg} />);
                                }
                            }
                            flushGroup();
                            return rendered;
                        })()}
                        {/* Arena mode: show cards */}
                        {isArenaStreaming && (
                            <ArenaCards
                                arenaStreaming={arenaStreaming}
                                arenaModels={arenaModels}
                                onSelectWinner={handleArenaWinner}
                                arenaJudging={arenaJudging}
                                arenaJudgeResults={arenaJudgeResults}
                                arenaCriteria={arenaCriteria}
                                arenaJudges={arenaJudges}
                                arenaLocalResults={arenaLocalResults}
                                onReJudge={handleReJudge}
                                arenaTotalJudges={arenaTotalJudges}
                                arenaJudgeNames={arenaJudgeNames}
                            />
                        )}
                        {/* Polling mode: show result cards */}
                        {isPollingStreaming && Object.keys(pollingStreaming).length > 0 && (
                            <div className="polling-results">
                                <div className="polling-header">
                                    🔄 轮询结果 ({Object.values(pollingStreaming).filter(r => r.done).length}/{Object.keys(pollingStreaming).length})
                                </div>
                                <div className="polling-cards">
                                    {Object.entries(pollingStreaming).map(([idx, result]) => (
                                        <div key={idx} className={`polling-card ${result.done ? (result.error ? 'error' : 'done') : 'loading'}`}>
                                            <div className="polling-card-header">
                                                <span className="polling-card-index">#{Number(idx) + 1}</span>
                                                {result.done && !result.error && (
                                                    <button
                                                        className="polling-select-btn"
                                                        onClick={() => {
                                                            const { provider, model } = getActiveSelection();
                                                            dispatch({ type: 'POLLING_SELECT', index: Number(idx), provider: provider?.name || '', model: model?.name || '' });
                                                        }}
                                                    >
                                                        ✅ 选用
                                                    </button>
                                                )}
                                            </div>
                                            <div className="polling-card-content">
                                                {result.error ? (
                                                    <div className="polling-card-error">❌ {result.error}</div>
                                                ) : result.images && result.images.length > 0 ? (
                                                    <div className="polling-card-images">
                                                        {result.images.map((img, i) => (
                                                            <img key={i} src={img} alt="" className="polling-card-img" onClick={() => setPollingLightbox(img)} style={{ cursor: 'pointer' }} />
                                                        ))}
                                                        {result.text && <div className="polling-card-text">{result.text.substring(0, 200)}{result.text.length > 200 ? '...' : ''}</div>}
                                                    </div>
                                                ) : (
                                                    <div className="polling-card-text">{result.text ? (result.text.substring(0, 300) + (result.text.length > 300 ? '...' : '')) : '⏳ 生成中...'}</div>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {Object.values(pollingStreaming).every(r => r.done) && (
                                    <div className="polling-actions-row">
                                        <button
                                            className="polling-action-btn save-local"
                                            onClick={async () => {
                                                try {
                                                    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
                                                    const results = Object.values(pollingStreaming).filter(r => r.done && !r.error);
                                                    const ts = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
                                                    for (let i = 0; i < results.length; i++) {
                                                        const r = results[i];
                                                        // Save images
                                                        if (r.images?.length) {
                                                            for (let j = 0; j < r.images.length; j++) {
                                                                const img = r.images[j];
                                                                const ext = img.startsWith('data:image/png') ? 'png' : 'jpg';
                                                                const name = `${ts}_${i + 1}_img${j + 1}.${ext}`;
                                                                const res = await fetch(img);
                                                                const blob = await res.blob();
                                                                const fh = await dirHandle.getFileHandle(name, { create: true });
                                                                const ws = await fh.createWritable();
                                                                await ws.write(blob);
                                                                await ws.close();
                                                            }
                                                        }
                                                        // Save text
                                                        if (r.text) {
                                                            const name = `${ts}_${i + 1}.txt`;
                                                            const fh = await dirHandle.getFileHandle(name, { create: true });
                                                            const ws = await fh.createWritable();
                                                            await ws.write(r.text);
                                                            await ws.close();
                                                        }
                                                    }
                                                } catch (e) {
                                                    if (e.name !== 'AbortError') console.error('保存失败:', e);
                                                }
                                            }}
                                        >
                                            💾 保存本地
                                        </button>
                                        <button
                                            className="polling-action-btn keep-all"
                                            onClick={() => {
                                                const { provider, model } = getActiveSelection();
                                                dispatch({ type: 'POLLING_SELECT_ALL', provider: provider?.name || '', model: model?.name || '' });
                                            }}
                                        >
                                            📥 全部保留
                                        </button>
                                        <button
                                            className="polling-action-btn discard"
                                            onClick={() => { dispatch({ type: 'POLLING_RESET' }); dispatch({ type: 'SET_LOADING', isLoading: false }); dispatch({ type: 'STREAMING_UPDATE', text: '', images: [] }); }}
                                        >
                                            🗑️ 全部丢弃
                                        </button>
                                        <button
                                            className="polling-action-btn retry"
                                            onClick={() => {
                                                const lastUserMsg = [...(conversation?.messages || [])].reverse().find(m => m.role === 'user');
                                                dispatch({ type: 'POLLING_RESET' });
                                                dispatch({ type: 'SET_LOADING', isLoading: false });
                                                dispatch({ type: 'STREAMING_UPDATE', text: '', images: [] });
                                                if (lastUserMsg) {
                                                    setTimeout(() => sendMessage(lastUserMsg.text, lastUserMsg.images || []), 50);
                                                }
                                            }}
                                        >
                                            🔄 重新轮询
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                        {/* Normal streaming */}
                        {isLoading && streamingText && !isArenaStreaming && !isPollingStreaming && (
                            <MessageBubble
                                message={{
                                    id: 'streaming', role: 'assistant',
                                    text: streamingText,
                                    images: streamingImages || [],
                                    timestamp: new Date().toISOString(),
                                }}
                            />
                        )}
                        {/* Image generation loading animation */}
                        {isLoading && streamingImageLoading && !streamingText && (
                            <div className="image-loading-indicator">
                                <div className="image-loading-content">
                                    <div className="image-loading-shimmer" />
                                    <div className="image-loading-text">🎨 正在生成图片...</div>
                                </div>
                            </div>
                        )}
                        {isLoading && !streamingText && !streamingImageLoading && (
                            <div className="loading-indicator">
                                <div className="loading-dots"><span /><span /><span /></div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>
                </div>
            )}

            <div className="compose-area">
                {/* === Arena toolbars (floating above input) === */}
                {(arenaMode || showCriteriaPanel) && (
                <div className="arena-toolbars-float" ref={toolbarsFloatRef}>

                {/* --- 展开面板区（在按钮行上方） --- */}
                {arenaMode && showPlayerPanel && playerExpanded && (
                    <div className="tool-tags-row arena-toolbar-row">
                        <div className="arena-preset-bar" ref={presetMenuRef}>
                            <button className="arena-preset-btn" onClick={() => setShowPresetMenu(!showPresetMenu)} title="选手预设">
                                📋 选手预设
                            </button>
                            <button className="arena-preset-btn" onClick={handleSavePreset} title="保存当前选手模型为预设" disabled={arenaModels.length === 0}>
                                💾 保存选手
                            </button>
                            {showPresetMenu && (
                                <div className="arena-preset-menu">
                                    {arenaPresets.length === 0 ? (
                                        <div className="arena-preset-empty">暂无预设，选择模型后点击保存</div>
                                    ) : arenaPresets.map(p => (
                                        <div key={p.id} className="arena-preset-item" onClick={() => handleLoadPreset(p)}>
                                            <span className="arena-preset-name">{p.name}</span>
                                            <span className="arena-preset-count">{p.models.length} 模型</span>
                                            <button className="arena-preset-delete" onClick={(e) => handleDeletePreset(e, p.id)} title="删除">×</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        {arenaModels.map(m => (
                            <span key={`${m.providerId}:${m.modelId}`} className="tool-tag arena-model-tag">
                                {m.modelName}
                                <button className="tool-tag-remove" onClick={() => toggleArenaModel(m.providerId, m.modelId, m.providerName, m.modelName)}>×</button>
                            </span>
                        ))}
                    </div>
                )}

                {arenaMode && showJudgePanel && judgeExpanded && (
                    <div className="tool-tags-row arena-toolbar-row">
                        <div className="arena-judge-bar" ref={judgeMenuRef}>
                            <button className="arena-preset-btn" onClick={() => setShowJudgeMenu(!showJudgeMenu)} title="选择裁判模型">
                                ⚖️ 裁判 {arenaJudges.length > 0 ? `(${arenaJudges.length})` : ''}
                            </button>

                            {showJudgeMenu && (
                                <div className="arena-preset-menu">
                                    {groupedModels.flatMap(g => g.models.map(m => {
                                        const isSelected = arenaJudges.some(j => j.providerId === g.providerId && j.modelId === m.id);
                                        return (
                                            <div key={`${g.providerId}:${m.id}`}
                                                className={`arena-preset-item ${isSelected ? 'selected' : ''}`}
                                                onClick={() => handleToggleJudge(g.providerId, m.id, g.providerName, m.name)}>
                                                <span className="arena-preset-name">{isSelected ? '✓ ' : ''}{g.providerName} · {m.name}</span>
                                            </div>
                                        );
                                    }))}
                                </div>
                            )}
                        </div>
                        <div className="arena-preset-bar" ref={judgePresetRef}>
                            <button className="arena-preset-btn" onClick={() => setShowJudgePresetMenu(!showJudgePresetMenu)} title="裁判预设">
                                📋 裁判预设
                            </button>
                            <button className="arena-preset-btn" onClick={handleSaveJudgePreset} title="保存当前裁判为预设" disabled={arenaJudges.length === 0}>
                                💾 保存裁判
                            </button>
                            <button
                                className={`arena-preset-btn arena-auto-winner-btn ${arenaAutoWinner ? 'active' : ''}`}
                                onClick={() => dispatch({ type: 'TOGGLE_ARENA_AUTO_WINNER' })}
                                title="评审完自动选择综合评分冠军为胜者"
                            >
                                🏆 自动选冠 {arenaAutoWinner ? 'ON' : 'OFF'}
                            </button>
                            {showJudgePresetMenu && (
                                <div className="arena-preset-menu">
                                    {judgePresets.length === 0 ? (
                                        <div className="arena-preset-empty">暂无裁判预设，选择裁判后点击保存</div>
                                    ) : judgePresets.map(p => (
                                        <div key={p.id} className="arena-preset-item" onClick={() => handleLoadJudgePreset(p)}>
                                            <span className="arena-preset-name">{p.name}</span>
                                            <span className="arena-preset-count">{p.judges.length} 裁判</span>
                                            <button className="arena-preset-delete" onClick={(e) => handleDeleteJudgePreset(e, p.id)} title="删除">×</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        {arenaJudges.map(j => (
                            <span key={`${j.providerId}:${j.modelId}`} className="tool-tag arena-judge-tag">
                                {j.modelName}
                                <button className="tool-tag-remove" onClick={() => handleToggleJudge(j.providerId, j.modelId, j.providerName, j.modelName)}>×</button>
                            </span>
                        ))}
                    </div>
                )}

                {showCriteriaPanel && criteriaExpanded && (
                    <div className="tool-tags-row arena-toolbar-row">
                        <div className="arena-criteria-bar" ref={criteriaEditorRef}>
                            <button className="arena-preset-btn" onClick={() => setShowCriteriaEditor(!showCriteriaEditor)} title="编辑指标维度">
                                📊 指标 ({arenaCriteria.length})
                            </button>
                            <button
                                className={`arena-preset-btn criteria-mode-btn ${criteriaMode}`}
                                onClick={() => dispatch({ type: 'SET_CRITERIA_MODE', mode: criteriaMode === 'system' ? 'single' : 'system' })}
                                title={criteriaMode === 'system' ? '系统指令：指标作为系统提示词' : '单次指令：指标拼接到消息'}
                            >
                                {criteriaMode === 'system' ? '🔒 系统' : '💬 单次'}
                            </button>
                            {showCriteriaEditor && (
                                <div className="arena-criteria-editor">
                                    <div className="arena-criteria-list">
                                        {arenaCriteria.map(c => (
                                            <span key={c} className="arena-criteria-chip">
                                                {c}
                                                <button onClick={() => handleRemoveCriteria(c)}>×</button>
                                            </span>
                                        ))}
                                    </div>
                                    <div className="arena-criteria-add">
                                        <input
                                            className="arena-criteria-input"
                                            placeholder="添加指标..."
                                            value={criteriaInput}
                                            onChange={(e) => setCriteriaInput(e.target.value)}
                                            onKeyDown={(e) => { if (e.key === 'Enter') handleAddCriteria(); }}
                                        />
                                        <button className="arena-criteria-add-btn" onClick={handleAddCriteria}>+</button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="arena-preset-bar" ref={criteriaPresetRef}>
                            <button className="arena-preset-btn" onClick={() => setShowCriteriaPresetMenu(!showCriteriaPresetMenu)} title="指标预设">
                                📋 预设
                            </button>
                            <button className="arena-preset-btn" onClick={handleSaveCriteriaPreset} title="保存当前指标为预设" disabled={arenaCriteria.length === 0}>
                                💾
                            </button>
                            {showCriteriaPresetMenu && (
                                <div className="arena-preset-menu">
                                    {criteriaPresets.length === 0 ? (
                                        <div className="arena-preset-empty">暂无指标预设</div>
                                    ) : criteriaPresets.map(p => (
                                        <div key={p.id} className="arena-preset-item" onClick={() => handleLoadCriteriaPreset(p)}>
                                            <span className="arena-preset-name">{p.name}</span>
                                            <span className="arena-preset-count">{p.criteria.length} 指标</span>
                                            <button className="arena-preset-delete" onClick={(e) => handleDeleteCriteriaPreset(e, p.id)} title="删除">×</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        {arenaCriteria.map(c => (
                            <span key={c} className="tool-tag arena-criteria-tag">
                                {c}
                                <button className="tool-tag-remove" onClick={() => handleRemoveCriteria(c)}>×</button>
                            </span>
                        ))}
                    </div>
                )}

                {/* --- 固定按钮行（始终可见，贴近输入框） --- */}
                <div className="arena-pills-row">
                    {arenaMode && showPlayerPanel && (
                        <span className={`arena-collapsed-pill arena-pill-player ${playerExpanded ? 'active' : ''}`}
                              onClick={() => setPlayerExpanded(!playerExpanded)}>
                            ⚔️ 竞技场 ({arenaModels.length})

                        </span>
                    )}
                    {arenaMode && showJudgePanel && (
                        <span className={`arena-collapsed-pill arena-pill-judge ${judgeExpanded ? 'active' : ''}`}
                              onClick={() => setJudgeExpanded(!judgeExpanded)}>
                            ⚖️ 裁判 ({arenaJudges.length})
                        </span>
                    )}
                    {showCriteriaPanel && (
                        <span className={`arena-collapsed-pill arena-pill-criteria ${criteriaExpanded ? 'active' : ''}`}
                              onClick={() => setCriteriaExpanded(!criteriaExpanded)}>
                            📊 指标 ({arenaCriteria.length})
                        </span>
                    )}
                </div>

                </div>
                )}

                {/* Image model tag (non-arena) */}
                {isImageModel && !arenaMode && (
                    <div className="tool-tags-row">
                        <span className="tool-tag">
                            🎨 图片
                            <button className="tool-tag-remove" onClick={() => {
                                const defaultGroup = groupedModels[0];
                                if (defaultGroup?.models[0]) handleModelChange(defaultGroup.providerId, defaultGroup.models[0].id);
                            }}>×</button>
                        </span>
                    </div>
                )}

                <div className="input-box" ref={inputBoxRef}>
                    {images.length > 0 && (
                        <div className="image-preview-area">
                            {images.map((img, index) => (
                                <div key={index} className="image-preview-item">
                                    <img src={img} alt={`预览 ${index + 1}`} />
                                    <button className="image-preview-remove" onClick={() => removeImage(index)}>×</button>
                                </div>
                            ))}
                        </div>
                    )}
                    {/* Row 1: Textarea */}
                    <div className="input-row-textarea">
                        <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden-file-input" onChange={handleImageUpload} />
                        <textarea
                            ref={textareaRef}
                            className="input-textarea"
                            placeholder={isLoading ? 'AI 正在回复...' : '在这里输入消息...'}
                            value={text}
                            onChange={handleTextareaChange}
                            onKeyDown={handleKeyDown}
                            onPaste={handlePaste}
                            rows={2}
                            disabled={isLoading}
                        />
                    </div>
                    {/* Row 2: Tools left + model/send right */}
                    <div className="input-row-tools">
                        <div className="input-tools-left">
                            {/* Image upload */}
                            <button className="input-tool-btn" onClick={() => fileInputRef.current?.click()} title="上传图片" disabled={isLoading}>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                    <circle cx="8.5" cy="8.5" r="1.5" />
                                    <polyline points="21 15 16 10 5 21" />
                                </svg>
                            </button>
                            {/* Arena tool menu (+ button) */}
                            <div className="arena-tool-menu-wrap" ref={toolMenuRef}>
                                <button
                                    className={`input-tool-btn ${showToolMenu ? 'open' : ''} ${arenaMode ? 'active' : ''}`}
                                    onClick={() => setShowToolMenu(!showToolMenu)}
                                    title="竞技场工具"
                                >
                                    ⚔️
                                </button>
                                {showToolMenu && (
                                    <div className="arena-tool-popup">
                                        <button
                                            className={`arena-tool-btn ${arenaMode && showPlayerPanel ? 'active' : ''}`}
                                            onClick={() => {
                                                if (showPlayerPanel) {
                                                    setShowPlayerPanel(false);
                                                    if (!showJudgePanel) dispatch({ type: 'SET_ARENA_MODE', enabled: false });
                                                } else {
                                                    if (!arenaMode) dispatch({ type: 'SET_ARENA_MODE', enabled: true });
                                                    setShowPlayerPanel(true);
                                                }
                                            }}
                                            title="选手面板"
                                        >
                                            ⚔️
                                        </button>
                                        <button
                                            className={`arena-tool-btn ${arenaMode && showJudgePanel ? 'active' : ''}`}
                                            onClick={() => {
                                                if (showJudgePanel) {
                                                    setShowJudgePanel(false);
                                                    dispatch({ type: 'SET_JUDGE_PANEL_ENABLED', enabled: false });
                                                    if (!showPlayerPanel) dispatch({ type: 'SET_ARENA_MODE', enabled: false });
                                                } else {
                                                    if (!arenaMode) dispatch({ type: 'SET_ARENA_MODE', enabled: true });
                                                    setShowJudgePanel(true);
                                                    dispatch({ type: 'SET_JUDGE_PANEL_ENABLED', enabled: true });
                                                }
                                            }}
                                            title="裁判面板"
                                        >
                                            ⚖️
                                        </button>

                                    </div>
                                )}
                            </div>
                            {/* Criteria button (independent) */}
                            <button
                                className={`input-tool-btn ${showCriteriaPanel ? 'active' : ''}`}
                                onClick={() => {
                                    const next = !showCriteriaPanel;
                                    setShowCriteriaPanel(next);
                                    dispatch({ type: 'SET_PROMPT_PANEL_ENABLED', enabled: next });
                                }}
                                title="指标面板"
                            >
                                📊
                            </button>
                            {/* Polling config */}
                            <div className={`polling-input-wrap ${pollingCount > 1 ? 'active' : ''}`}>
                                <button
                                    className="input-tool-btn"
                                    onClick={() => dispatch({ type: 'SET_POLLING_COUNT', count: pollingCount > 1 ? 1 : 2 })}
                                    onContextMenu={(e) => {
                                        e.preventDefault();
                                        dispatch({ type: 'SET_POLLING_MODE', mode: pollingMode === 'parallel' ? 'serial' : 'parallel' });
                                    }}
                                    title={`轮询${pollingCount > 1 ? ` ${pollingCount}次 (${pollingMode === 'parallel' ? '并行' : '串行'})` : '：点击开启'}\n右键: 切换并行/串行`}
                                >
                                    🔄
                                </button>
                                {pollingCount > 1 && (
                                    <>
                                        <input
                                            type="number"
                                            className="polling-count-input"
                                            value={pollingCount}
                                            min={2}
                                            onChange={(e) => {
                                                const v = parseInt(e.target.value, 10);
                                                if (v >= 1) dispatch({ type: 'SET_POLLING_COUNT', count: v });
                                            }}
                                            onKeyDown={(e) => e.stopPropagation()}
                                            onFocus={(e) => e.target.select()}
                                        />
                                        <span className="polling-mode-label">{pollingMode === 'parallel' ? '⚡' : '📶'}</span>
                                    </>
                                )}
                            </div>
                            {/* Prompt preset panel button (rightmost) */}
                            <button
                                className={`input-tool-btn ${showPromptPanel ? 'active' : ''}`}
                                onClick={() => {
                                    setShowPromptPanel(v => {
                                        if (!v && inputBoxRef.current) {
                                            const rect = inputBoxRef.current.getBoundingClientRect();
                                            setPromptPanelStyle({ position: 'fixed', bottom: (window.innerHeight - rect.top + 8) + 'px', left: rect.left + 'px' });
                                        }
                                        return !v;
                                    });
                                }}
                                title="预设提示词"
                            >
                                📝
                            </button>
                        </div>
                        <div className="input-tools-right">
                            {/* Model picker */}
                            <div className="model-picker" ref={pickerRef} onClick={(e) => e.stopPropagation()}>
                                <button className="model-picker-btn" onClick={() => setShowModelMenu(!showModelMenu)} title="选择模型">
                                    {arenaMode ? `${arenaModels.length}个模型` : shortName}
                                    <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor"><path d="M8 11L3 6h10l-5 5z" /></svg>
                                </button>
                                {showModelMenu && (
                                    <div className="model-menu" style={getMenuStyle()}>
                                        {/* Platform tabs */}
                                        <div className="model-platform-tabs">
                                            {groupedModels.map(group => (
                                                <button
                                                    key={group.providerId}
                                                    className={`model-platform-tab ${group.providerId === activeProviderId ? 'active' : ''}`}
                                                    onClick={() => {
                                                        if (!arenaMode) {
                                                            const firstModel = group.models[0];
                                                            if (firstModel) handleModelChange(group.providerId, firstModel.id);
                                                        }
                                                        setActiveProviderId(group.providerId);
                                                    }}
                                                >
                                                    {group.providerName}
                                                </button>
                                            ))}
                                        </div>
                                        {/* Models for active platform */}
                                        {groupedModels
                                            .filter(g => g.providerId === activeProviderId)
                                            .map(group => group.models.map(m => (
                                                <button
                                                    key={`${group.providerId}-${m.id}`}
                                                    className={`model-menu-item ${arenaMode ? (isModelInArena(group.providerId, m.id) ? 'active' : '') : (m.id === activeModelId ? 'active' : '')}`}
                                                    onClick={(e) => {
                                                        if (arenaMode) {
                                                            e.stopPropagation();
                                                            toggleArenaModel(group.providerId, m.id, group.providerName, m.name);
                                                        } else {
                                                            handleModelChange(group.providerId, m.id);
                                                        }
                                                    }}
                                                >
                                                    {arenaMode && (
                                                        <span className="arena-checkbox">{isModelInArena(group.providerId, m.id) ? '☑' : '☐'}</span>
                                                    )}
                                                    <span className="model-menu-name">{m.name}</span>
                                                    <span className="model-menu-desc">{m.desc}</span>
                                                    {!arenaMode && m.id === activeModelId && <span className="model-menu-check">✓</span>}
                                                </button>
                                            )))}
                                    </div>
                                )}
                            </div>
                            {/* Send / Stop */}
                            {isLoading ? (
                                <button className="send-btn active stop-btn" onClick={abortRequest} title="停止生成">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                                </button>
                            ) : (
                                <button className={`send-btn ${canSend ? 'active' : ''}`} onClick={handleSend} title="发送" disabled={!canSend}>
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" /></svg>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="input-hint">
                    {currentProviderName} · {currentModelInfo.name} · 回复仅供参考
                </div>
        </div>
        </div>

            {/* Preset save modal */}
            {saveModal && (
                <div className="prompt-overlay" onClick={() => setSaveModal(null)}>
                    <div className="prompt-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="prompt-title">
                            {saveModal.type === 'player' ? '保存选手预设' : saveModal.type === 'judge' ? '保存裁判预设' : '保存指标预设'}
                        </div>
                        <input
                            ref={presetInputRef}
                            className="prompt-input"
                            placeholder="输入预设名称..."
                            value={saveModalName}
                            onChange={(e) => setSaveModalName(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') confirmSavePreset();
                                if (e.key === 'Escape') setSaveModal(null);
                            }}
                        />
                        <div className="prompt-actions">
                            <button className="prompt-btn confirm" onClick={confirmSavePreset}>确定</button>
                            <button className="prompt-btn cancel" onClick={() => setSaveModal(null)}>取消</button>
                        </div>
                    </div>
                </div>
            )}
            {pollingLightbox && (
                <ImageLightbox
                    src={pollingLightbox}
                    alt="轮询结果图片"
                    onClose={() => setPollingLightbox(null)}
                />
            )}

            {/* === 提示词预设管理弹窗 === */}
            {showPromptPanel && (
                <div className="prompt-panel-overlay" onClick={() => { setShowPromptPanel(false); setPromptCreateModal(false); }}>
                    <div className="prompt-panel" onClick={e => e.stopPropagation()}
                        style={promptPanelStyle}
                    >
                        <div className="prompt-panel-header">
                            <span className="prompt-panel-title">⌨️ 预设提示词</span>
                            <div className="prompt-panel-actions">
                                <button className="prompt-panel-icon-btn" title="导入" onClick={() => {
                                    const input = document.createElement('input');
                                    input.type = 'file';
                                    input.accept = '.json';
                                    input.onchange = (e) => {
                                        const file = e.target.files[0];
                                        if (!file) return;
                                        const reader = new FileReader();
                                        reader.onload = (ev) => {
                                            try {
                                                const data = JSON.parse(ev.target.result);
                                                if (Array.isArray(data)) {
                                                    data.forEach(p => {
                                                        if (p.name && p.content) savePromptPreset(p.name, p.content);
                                                    });
                                                    setPromptPresets(getPromptPresets());
                                                }
                                            } catch { /* ignore */ }
                                        };
                                        reader.readAsText(file);
                                    };
                                    input.click();
                                }}>⬇️</button>
                                <button className="prompt-panel-icon-btn" title="导出" onClick={() => {
                                    const data = JSON.stringify(promptPresets, null, 2);
                                    const blob = new Blob([data], { type: 'application/json' });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url; a.download = 'prompt-presets.json'; a.click();
                                    URL.revokeObjectURL(url);
                                }}>⬆️</button>
                            </div>
                        </div>

                        <div className="prompt-panel-search-row">
                            <input
                                className="prompt-panel-search"
                                placeholder="🔍 搜索预设..."
                                value={promptSearch}
                                onChange={e => setPromptSearch(e.target.value)}
                            />
                            <button className="prompt-panel-create-btn" onClick={() => { setPromptCreateModal(true); setPromptCreateName(''); setPromptCreateContent(''); setPromptCreateGroup(activeGroup || ''); }}>
                                + 新建
                            </button>
                        </div>

                        <DndContext
                            sensors={sensors}
                            collisionDetection={closestCenter}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            onDragCancel={handleDragCancel}
                        >
                        {/* Group navigation tabs */}
                        <div className="prompt-group-nav" ref={groupNavRef}>
                            <DroppableAllTab activeGroup={activeGroup} setActiveGroup={setActiveGroup} activeDragType={activeDragType} />
                            <SortableContext items={promptGroups.map(g => 'grp-' + g)} strategy={horizontalListSortingStrategy}>
                                {promptGroups.map(g => (
                                    <SortableGroupTab
                                        key={g}
                                        id={g}
                                        activeGroup={activeGroup}
                                        setActiveGroup={setActiveGroup}
                                        editingGroupName={editingGroupName}
                                        setEditingGroupName={setEditingGroupName}
                                        editingGroupValue={editingGroupValue}
                                        setEditingGroupValue={setEditingGroupValue}
                                        renamePromptGroup={renamePromptGroup}
                                        setPromptGroups={setPromptGroups}
                                        setPromptPresets={setPromptPresets}
                                        deletePromptGroup={deletePromptGroup}
                                        activeDragType={activeDragType}
                                    />
                                ))}
                            </SortableContext>
                            <button className="prompt-group-tab add" onClick={() => {
                                const name = prompt('新分组名称：');
                                if (name && name.trim()) setPromptGroups(savePromptGroup(name.trim()));
                            }}>+</button>
                        </div>

                        <div className="prompt-panel-list">
                            {(() => {
                                const filtered = promptPresets.filter(p => {
                                    const matchSearch = !promptSearch || p.name.includes(promptSearch) || p.content.includes(promptSearch);
                                    const matchGroup = activeGroup === null || (p.group || '') === activeGroup;
                                    return matchSearch && matchGroup;
                                });
                                if (filtered.length === 0) {
                                    return (
                                        <div className="prompt-panel-empty">
                                            <div className="prompt-panel-empty-icon">📚</div>
                                            <div>暂无预设，点击新建创建第一个预设</div>
                                        </div>
                                    );
                                }
                                return (
                                    <SortableContext items={filtered.map(p => p.id)} strategy={verticalListSortingStrategy}>
                                        <div className="prompt-panel-list-inner">
                                            {filtered.map(p => (
                                                <SortablePresetItem
                                                    key={p.id}
                                                    preset={p}
                                                    appliedSysPromptId={appliedSysPromptId}
                                                    setAppliedSysPromptId={setAppliedSysPromptId}
                                                    setPromptPresets={setPromptPresets}
                                                    updateSettings={updateSettings}
                                                    dispatch={dispatch}
                                                    deletePromptPreset={deletePromptPreset}
                                                    savePromptPreset={savePromptPreset}
                                                    setText={setText}
                                                    setShowPromptPanel={setShowPromptPanel}
                                                    textareaRef={textareaRef}
                                                    setEditingPromptId={setEditingPromptId}
                                                    setPromptCreateName={setPromptCreateName}
                                                    setPromptCreateContent={setPromptCreateContent}
                                                    setPromptCreateGroup={setPromptCreateGroup}
                                                    setPromptCreateModal={setPromptCreateModal}
                                                />
                                            ))}
                                        </div>
                                    </SortableContext>
                                );
                            })()}
                    </div>

                    <DragOverlay>
                        {activeDragId && activeDragType === 'group' ? (
                            <div className="prompt-group-tab drag-overlay" style={{ cursor: 'grabbing', opacity: 0.8 }}>
                                {String(activeDragId).slice(4)}
                            </div>
                        ) : null}
                        {activeDragId && activeDragType === 'preset' ? (() => {
                            const p = promptPresets.find(x => x.id === activeDragId);
                            if (!p) return null;
                            return (
                                <div className="prompt-panel-item drag-overlay" style={{ cursor: 'grabbing', opacity: 0.8 }}>
                                    <div className="prompt-panel-item-header">
                                        <span className="prompt-panel-item-name">{p.name}{p.group && <span className="prompt-panel-item-group">{p.group}</span>}</span>
                                    </div>
                                    <div className="prompt-panel-item-content">{p.content.substring(0, 80)}{p.content.length > 80 ? '...' : ''}</div>
                                </div>
                            );
                        })() : null}
                    </DragOverlay>
                    </DndContext>
                    </div>
                </div>
            )}

            {/* === 新建/编辑提示词预设弹窗 === */}
            {promptCreateModal && (
                <div className="prompt-panel-overlay" onClick={() => { setPromptCreateModal(false); setEditingPromptId(null); }}>
                    <div className="prompt-create-modal" onClick={e => e.stopPropagation()}>
                        <div className="prompt-create-header">
                            <span className="prompt-create-title">{editingPromptId ? '编辑预设' : '新建预设'}</span>
                            <button className="prompt-create-close" onClick={() => { setPromptCreateModal(false); setEditingPromptId(null); }}>×</button>
                        </div>
                        <div className="prompt-create-body">
                            <label className="prompt-create-label">预设名称 *</label>
                            <input
                                className="prompt-create-input"
                                placeholder="请输入预设名称"
                                value={promptCreateName}
                                onChange={e => setPromptCreateName(e.target.value)}
                            />
                            {promptCreateName.length === 0 && <span className="prompt-create-hint">预设名称不能为空</span>}

                            <label className="prompt-create-label">分组</label>
                            <select className="prompt-create-input" value={promptCreateGroup} onChange={e => setPromptCreateGroup(e.target.value)}>
                                <option value="">无分组</option>
                                {promptGroups.map(g => <option key={g} value={g}>{g}</option>)}
                            </select>

                            <label className="prompt-create-label">预设内容 *</label>
                            <textarea
                                className="prompt-create-textarea"
                                placeholder="请输入预设内容..."
                                value={promptCreateContent}
                                onChange={e => setPromptCreateContent(e.target.value.substring(0, 2000))}
                            />
                            <div className="prompt-create-counter">{promptCreateContent.length}/2000</div>
                            {promptCreateContent.length === 0 && <span className="prompt-create-hint">预设内容不能为空</span>}
                        </div>
                        <div className="prompt-create-footer">
                            <button className="prompt-create-cancel" onClick={() => { setPromptCreateModal(false); setEditingPromptId(null); }}>取消</button>
                            <button className="prompt-create-submit" disabled={!promptCreateName.trim() || !promptCreateContent.trim()} onClick={() => {
                                let next;
                                if (editingPromptId) {
                                    next = updatePromptPreset(editingPromptId, promptCreateName.trim(), promptCreateContent.trim(), promptCreateGroup);
                                } else {
                                    next = savePromptPreset(promptCreateName.trim(), promptCreateContent.trim(), promptCreateGroup);
                                }
                                setPromptPresets(next);
                                setPromptCreateModal(false);
                                setEditingPromptId(null);
                            }}>{editingPromptId ? '保存' : '创建'}</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
