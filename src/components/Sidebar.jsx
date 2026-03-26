import { useState, useRef, useEffect } from 'react';
import { useChat, useChatDispatch } from '../context/ChatContext';
import { SettingsModal, DataDirModal, AppearanceModal } from './Settings';
import {
    getSettings, updateSettings, TIMEZONES, SORT_OPTIONS,
    getGroups, addGroup, removeGroup, renameGroup, updateGroupEmoji, getCollapsedGroups, toggleGroupCollapse,
} from '../services/settings';
import './Sidebar.css';

export default function Sidebar() {
    const state = useChat();
    const { conversations, activeConversationId } = state;
    const dispatch = useChatDispatch();
    const [showSettings, setShowSettings] = useState(false);
    const [showDataDir, setShowDataDir] = useState(false);
    const [showAppearance, setShowAppearance] = useState(false);
    const [menuId, setMenuId] = useState(null);
    const [menuPos, setMenuPos] = useState({ x: 0, y: 0 });
    const [renamingId, setRenamingId] = useState(null);
    const [renameText, setRenameText] = useState('');
    const [showBottomMenu, setShowBottomMenu] = useState(false);
    const [subMenu, setSubMenu] = useState(null);
    const [settings, setSettings] = useState(getSettings);
    const [showSortMenu, setShowSortMenu] = useState(false);
    const [groups, setGroups] = useState(getGroups);
    const [collapsedGroups, setCollapsedGroups] = useState(getCollapsedGroups);
    const [renamingGroup, setRenamingGroup] = useState(null);
    const [renameGroupText, setRenameGroupText] = useState('');
    const [emojiPickerGroup, setEmojiPickerGroup] = useState(null);
    const [emojiTab, setEmojiTab] = useState(0);
    const [promptModal, setPromptModal] = useState(null);
    const [dragId, setDragId] = useState(null);
    const [dropIndicator, setDropIndicator] = useState(null); // { id, position: 'top'|'bottom' } or { group: name }
    const promptInputRef = useRef(null);
    const menuRef = useRef(null);
    const renameRef = useRef(null);
    const renameGroupRef = useRef(null);
    const bottomMenuRef = useRef(null);
    const sortMenuRef = useRef(null);
    const emojiPickerRef = useRef(null);

    const sortBy = settings.sortBy || 'updatedAt';
    const showTimeGroups = settings.showTimeGroups !== false;

    // --- Sort comparator (without pinned logic) ---
    const sortCompare = (a, b) => {
        switch (sortBy) {
            case 'updatedAt': return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
            case 'createdAt': return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
            case 'title': return (a.title || '').localeCompare(b.title || '', 'zh-Hans-CN');
            case 'messageCount': return (b.messages?.length || 0) - (a.messages?.length || 0);
            case 'group': return ((a.group || '').localeCompare(b.group || '', 'zh-Hans-CN')) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
            default: return 0;
        }
    };

    // Full sort: pinned first, then by sort method
    const sortedConversations = [...conversations].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return sortCompare(a, b);
    });

    // --- Time grouping helper ---
    const getTimeGroup = (convo) => {
        const dateStr = convo.updatedAt || convo.createdAt;
        if (!dateStr) return '更早';
        const now = new Date();
        const d = new Date(dateStr);
        if (d.toDateString() === now.toDateString()) return '今天';
        const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
        if (d.toDateString() === yesterday.toDateString()) return '昨天';
        const diffDays = Math.floor((now - d) / 86400000);
        if (diffDays <= 7) return '最近 7 天';
        if (diffDays <= 30) return '最近 30 天';
        return '更早';
    };

    // --- Build grouped data ---
    // showTimeGroups ON  → top-level = time periods, items sorted by sortBy within each
    // showTimeGroups OFF + sortBy=group → top-level = custom groups
    // showTimeGroups OFF + other → flat list
    const buildGroupedData = () => {
        if (showTimeGroups) {
            // Time labels as top-level grouping
            const result = {};
            const TIME_ORDER = ['今天', '昨天', '最近 7 天', '最近 30 天', '更早'];
            sortedConversations.forEach(c => {
                const g = getTimeGroup(c);
                if (!result[g]) result[g] = [];
                result[g].push(c);
            });
            // Sort within each time group: pinned first, then by sortBy
            Object.values(result).forEach(items => items.sort((a, b) => {
                if (a.pinned && !b.pinned) return -1;
                if (!a.pinned && b.pinned) return 1;
                return sortCompare(a, b);
            }));
            // Return in time order
            const ordered = {};
            TIME_ORDER.forEach(k => { if (result[k]) ordered[k] = result[k]; });
            return ordered;
        }
        if (sortBy === 'group') {
            const result = {};
            const allGroups = getGroups();
            const groupNames = allGroups.map(g => g.name);
            groupNames.forEach(name => result[name] = []);
            result['未分组'] = [];
            sortedConversations.forEach(c => {
                const gName = c.group && groupNames.includes(c.group) ? c.group : '未分组';
                result[gName].push(c);
            });
            return result;
        }
        return null; // flat list
    };

    const groupedData = buildGroupedData();

    // --- Outside click handlers ---
    useEffect(() => {
        if (!menuId) return;
        const handler = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuId(null); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [menuId]);

    useEffect(() => {
        if (!showBottomMenu) return;
        const handler = (e) => { if (bottomMenuRef.current && !bottomMenuRef.current.contains(e.target)) { setShowBottomMenu(false); setSubMenu(null); } };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showBottomMenu]);

    useEffect(() => {
        if (!showSortMenu) return;
        const handler = (e) => { if (sortMenuRef.current && !sortMenuRef.current.contains(e.target)) setShowSortMenu(false); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showSortMenu]);

    // Close emoji picker on outside click
    useEffect(() => {
        if (!emojiPickerGroup) return;
        const handler = (e) => { if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target)) setEmojiPickerGroup(null); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [emojiPickerGroup]);

    useEffect(() => {
        if (renamingId && renameRef.current) { renameRef.current.focus(); renameRef.current.select(); }
    }, [renamingId]);

    // --- Conversation actions ---
    const openMenu = (e, id) => {
        e.preventDefault(); e.stopPropagation();
        setMenuPos({ x: e.clientX, y: e.clientY });
        setMenuId(id);
    };
    const handleRename = (convo) => { setMenuId(null); setRenamingId(convo.id); setRenameText(convo.title); };
    const commitRename = () => {
        if (renamingId && renameText.trim()) dispatch({ type: 'RENAME_CONVERSATION', id: renamingId, title: renameText.trim() });
        setRenamingId(null);
    };
    const handlePin = (id) => { dispatch({ type: 'TOGGLE_PIN', id }); setMenuId(null); };
    const handleDelete = (id) => { dispatch({ type: 'DELETE_CONVERSATION', id }); setMenuId(null); };
    const handleShare = (convo) => {
        const text = convo.messages.map(m => `${m.role === 'user' ? '👤 用户' : '🤖 AI'}:\n${m.text}`).join('\n\n---\n\n');
        navigator.clipboard.writeText(`# ${convo.title}\n\n${text}`).catch(() => { });
        setMenuId(null);
    };
    const handleSetGroup = (id, group) => {
        dispatch({ type: 'SET_GROUP', id, group });
        setMenuId(null);
    };
    const openAddGroupPrompt = (assignConvoId) => {
        setPromptModal({
            title: '新建分组',
            placeholder: '输入分组名称...',
            value: '',
            onConfirm: (val) => {
                if (val.trim()) {
                    const updated = addGroup(val.trim());
                    setGroups(updated);
                    if (assignConvoId) dispatch({ type: 'SET_GROUP', id: assignConvoId, group: val.trim() });
                }
                setPromptModal(null);
            },
        });
        setTimeout(() => promptInputRef.current?.focus(), 0);
    };
    const handleAddGroupFromMenu = () => {
        const convoId = menuId;
        setMenuId(null);
        openAddGroupPrompt(convoId);
    };

    // --- Bottom menu handlers ---
    const handleTimezone = (tz) => { const s = updateSettings({ timezone: tz }); setSettings(s); dispatch({ type: 'SETTINGS_CHANGED' }); setSubMenu(null); setShowBottomMenu(false); };
    const handleOpenMedia = () => { dispatch({ type: 'SET_VIEW', view: state.activeView === 'media' ? 'chat' : 'media' }); setShowBottomMenu(false); };
    const handleOpenApiSettings = () => { setShowBottomMenu(false); setSubMenu(null); setShowSettings(true); };
    const handleOpenDataDir = () => { setShowBottomMenu(false); setSubMenu(null); setShowDataDir(true); };
    const handleOpenAppearance = () => { setShowBottomMenu(false); setSubMenu(null); setShowAppearance(true); };
    const handleToggleTimeGroups = () => {
        const s = updateSettings({ showTimeGroups: !showTimeGroups });
        setSettings(s);
        dispatch({ type: 'SETTINGS_CHANGED' });
    };

    const handleGroupCollapse = (groupName) => {
        const updated = toggleGroupCollapse(groupName);
        setCollapsedGroups(updated);
    };

    const handleDeleteGroup = (name) => {
        // Remove group from list and unset from all conversations
        const updated = removeGroup(name);
        setGroups(updated);
        conversations.forEach(c => {
            if (c.group === name) dispatch({ type: 'SET_GROUP', id: c.id, group: null });
        });
    };

    const menuConvo = menuId ? conversations.find(c => c.id === menuId) : null;
    const currentTzLabel = TIMEZONES.find(t => t.id === settings.timezone)?.label || '跟随系统';

    // --- Drag & Drop ---
    const handleDragStart = (e, convoId) => {
        setDragId(convoId);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', convoId);
    };
    const handleDragOver = (e, convoId) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!dragId || dragId === convoId) { setDropIndicator(null); return; }
        const rect = e.currentTarget.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        setDropIndicator({ id: convoId, position: e.clientY < midY ? 'top' : 'bottom' });
    };
    const handleGroupDragOver = (e, groupName) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!dragId) return;
        setDropIndicator({ group: groupName });
    };
    const handleDrop = (e, targetConvoId) => {
        e.preventDefault();
        if (!dragId || dragId === targetConvoId) { setDragId(null); setDropIndicator(null); return; }
        const position = dropIndicator?.position || 'bottom';
        dispatch({ type: 'REORDER_CONVERSATION', dragId, targetId: targetConvoId, position });
        setDragId(null);
        setDropIndicator(null);
    };
    const handleGroupDrop = (e, groupName) => {
        e.preventDefault();
        if (!dragId) return;
        dispatch({ type: 'SET_GROUP', id: dragId, group: groupName === '未分组' ? null : groupName });
        setDragId(null);
        setDropIndicator(null);
    };
    const handleDragEnd = () => {
        setDragId(null);
        setDropIndicator(null);
    };

    // --- Render a single conversation item ---
    const renderConvoItem = (convo) => {
        const isActive = convo.id === activeConversationId;
        const isDragging = dragId === convo.id;
        const dropClass = dropIndicator?.id === convo.id ? `drag-over-${dropIndicator.position}` : '';
        return (
            <div
                key={convo.id}
                className={`conversation-item ${isActive ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${dropClass}`}
                onClick={() => dispatch({ type: 'SWITCH_CONVERSATION', id: convo.id })}
                onContextMenu={(e) => openMenu(e, convo.id)}
                draggable
                onDragStart={(e) => handleDragStart(e, convo.id)}
                onDragOver={(e) => handleDragOver(e, convo.id)}
                onDrop={(e) => handleDrop(e, convo.id)}
                onDragEnd={handleDragEnd}
            >
                {renamingId === convo.id ? (
                    <input
                        ref={renameRef}
                        className="conversation-rename-input"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename();
                            if (e.key === 'Escape') setRenamingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                    />
                ) : (
                    <span className="conversation-item-text">{convo.title}</span>
                )}
                <span className="conversation-item-actions">
                    {convo.pinned && (
                        <span className="conversation-item-pin" title="已置顶">
                            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/></svg>
                        </span>
                    )}
                    <span className="conversation-item-more" onClick={(e) => openMenu(e, convo.id)} title="更多选项">⋯</span>
                </span>
            </div>
        );
    };

    // --- Group rename ---
    const startGroupRename = (name) => {
        setRenamingGroup(name);
        setRenameGroupText(name);
        setTimeout(() => renameGroupRef.current?.select(), 0);
    };
    const commitGroupRename = () => {
        if (renamingGroup && renameGroupText.trim() && renameGroupText.trim() !== renamingGroup) {
            const updated = renameGroup(renamingGroup, renameGroupText.trim());
            setGroups(updated);
            // Update all conversations in this group
            conversations.forEach(c => {
                if (c.group === renamingGroup) dispatch({ type: 'SET_GROUP', id: c.id, group: renameGroupText.trim() });
            });
        }
        setRenamingGroup(null);
    };

    const EMOJI_CATEGORIES = [
        { label: '颜色', items: ['🔴','🟠','🟡','🟢','🔵','🟣','🟤','⚫','⚪','🟥','🟧','🟨','🟩','🟦','🟪','🟫','⬛','⬜','🔶','🔷','🔸','🔹','💠','🔘'] },
        { label: '表情', items: ['😀','😂','🤣','😊','😍','🥰','😎','🤩','🥳','😇','🤔','🤗','🤭','😏','😴','🥱','😤','😡','🥺','😱','🤯','😈','👻','💀','🤖','👽','🎃','👾'] },
        { label: '手势', items: ['👍','👎','👏','🙌','🤝','✌️','🤞','💪','🙏','👀','🧑‍💻','👨‍🔬','👩‍🎨','🧙','🦸','🧑‍🚀'] },
        { label: '动物', items: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🐔','🐧','🐦','🦅','🦆','🦉','🐴','🦄','🐝','🐛','🦋','🐌','🐙','🦀','🐠','🐬','🐳','🦈','🐊','🐉','🦖'] },
        { label: '食物', items: ['🍎','🍊','🍋','🍇','🍓','🍒','🍑','🥝','🍌','🍉','🥑','🌶️','🍕','🍔','🍟','🍩','🍪','🎂','🍫','🍬','🍭','☕','🍵','🍺','🍷','🧋'] },
        { label: '自然', items: ['🌸','🌹','🌻','🌺','🍀','🌿','🌴','🌵','🍄','🌈','⭐','🌙','☀️','⛅','❄️','🔥','💧','🌊','⚡','💫','✨'] },
        { label: '活动', items: ['⚽','🏀','🏈','🎾','🎱','🏓','🎯','🎮','🕹️','🎲','🎭','🎨','🎬','🎤','🎧','🎵','🎶','🎹','🥁','🎸'] },
        { label: '旅行', items: ['🚀','✈️','🚗','🚕','🚌','🚂','🚢','🛸','🏠','🏢','🏫','🏥','🏦','⛪','🗼','🗽','🌍','🌏','🗺️'] },
        { label: '物品', items: ['💻','📱','⌨️','🖥️','🖨️','📷','📹','💡','🔦','📚','📖','📝','✏️','📌','📎','📁','📂','🗂️','📊','📈','📉','💰','💎','🔑','🔒','🔓','🛡️','⚔️','🔧','🔨','🛠️','⚙️','💊','🧪','🧬','🔬','🔭','📡','🧲','🧰'] },
        { label: '符号', items: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','💯','🏆','🥇','🥈','🥉','🏅','🎖️','🎗️','🎁','🎀','🎊','🎉','✅','❌','⭕','🚫','💤','💬','💭','🗣️','📢','🔔','🔕','♻️','🏳️','🏴','🚩'] },
    ];

    // Tab order persisted in localStorage
    const [emojiTabOrder, setEmojiTabOrder] = useState(() => {
        try { return JSON.parse(localStorage.getItem('emojiTabOrder')) || EMOJI_CATEGORIES.map((_, i) => i); }
        catch { return EMOJI_CATEGORIES.map((_, i) => i); }
    });
    const [dragTabIdx, setDragTabIdx] = useState(null);
    const orderedCategories = emojiTabOrder.map(i => EMOJI_CATEGORIES[i]);

    const handleTabDragStart = (e, idx) => {
        setDragTabIdx(idx);
        e.dataTransfer.effectAllowed = 'move';
    };
    const handleTabDragOver = (e, idx) => {
        e.preventDefault();
        if (dragTabIdx === null || dragTabIdx === idx) return;
        const newOrder = [...emojiTabOrder];
        const [moved] = newOrder.splice(dragTabIdx, 1);
        newOrder.splice(idx, 0, moved);
        setEmojiTabOrder(newOrder);
        setDragTabIdx(idx);
        // Keep emojiTab pointing at the same visual category
        if (emojiTab === dragTabIdx) setEmojiTab(idx);
    };
    const handleTabDragEnd = () => {
        setDragTabIdx(null);
        localStorage.setItem('emojiTabOrder', JSON.stringify(emojiTabOrder));
    };

    const handleEmojiSelect = (groupName, emoji) => {
        const updated = updateGroupEmoji(groupName, emoji);
        setGroups(updated);
        setEmojiPickerGroup(null);
    };

    // --- Render group header ---
    const renderGroupHeader = (name, count, isCustom) => {
        const isRenaming = renamingGroup === name;
        const allGroups = getGroups();
        const groupObj = allGroups.find(g => g.name === name);
        const tags = groupObj?.tags || [];
        const emoji = groupObj?.emoji || '';

        return (
            <div
                className={`group-header ${dropIndicator?.group === name ? 'drag-over' : ''}`}
                onClick={() => !isRenaming && handleGroupCollapse(name)}
                onDragOver={(e) => handleGroupDragOver(e, name)}
                onDrop={(e) => handleGroupDrop(e, name)}
            >
                {/* Left side: display emoji if set */}
                {emoji && (
                    <span
                        className="group-emoji"
                        onClick={(e) => { e.stopPropagation(); handleEmojiSelect(name, ''); }}
                        title="点击移除图标"
                    >
                        {emoji}
                    </span>
                )}
                {emojiPickerGroup === name && (
                    <div className="emoji-picker" ref={emojiPickerRef} onClick={(e) => e.stopPropagation()}>
                        <div className="emoji-picker-tabs">
                            {orderedCategories.map((cat, i) => (
                                <span
                                    key={cat.label}
                                    className={`emoji-picker-tab${emojiTab === i ? ' active' : ''}${dragTabIdx === i ? ' dragging' : ''}`}
                                    onClick={() => setEmojiTab(i)}
                                    draggable
                                    onDragStart={(e) => handleTabDragStart(e, i)}
                                    onDragOver={(e) => handleTabDragOver(e, i)}
                                    onDragEnd={handleTabDragEnd}
                                >{cat.label}</span>
                            ))}
                        </div>
                        <div className="emoji-category-grid">
                            {orderedCategories[emojiTab].items.map(e => (
                                <span key={e} className={`emoji-option${emoji === e ? ' selected' : ''}`} onClick={() => handleEmojiSelect(name, e)}>{e}</span>
                            ))}
                        </div>
                        {emoji && <span className="emoji-clear-btn" onClick={() => handleEmojiSelect(name, '')}>移除图标</span>}
                    </div>
                )}
                {isRenaming ? (
                    <input
                        ref={renameGroupRef}
                        className="group-rename-input"
                        value={renameGroupText}
                        onChange={(e) => setRenameGroupText(e.target.value)}
                        onBlur={commitGroupRename}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') commitGroupRename();
                            if (e.key === 'Escape') setRenamingGroup(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        autoFocus
                    />
                ) : (
                    <>
                        <span className="group-name">{name}</span>
                        {tags.length > 0 && (
                            <div className="group-tags">
                                {tags.map(t => <span key={t} className="group-tag">{t}</span>)}
                            </div>
                        )}
                    </>
                )}
                <span className="group-count">{count}</span>
                {/* Right side: action buttons */}
                {isCustom && name !== '未分组' && !isRenaming && (
                    <>
                        <span
                            className="group-add-emoji"
                            onClick={(e) => { e.stopPropagation(); setEmojiPickerGroup(emojiPickerGroup === name ? null : name); }}
                            title="添加图标"
                        >☺</span>
                        <span
                            className="group-edit"
                            onClick={(e) => { e.stopPropagation(); startGroupRename(name); }}
                            title="重命名分组"
                        >✎</span>
                        <span
                            className="group-delete"
                            onClick={(e) => { e.stopPropagation(); handleDeleteGroup(name); }}
                            title="删除分组"
                        >×</span>
                    </>
                )}
            </div>
        );
    };

    return (
        <>
            <aside className="sidebar">
                <div className="sidebar-header">
                    <div className="sidebar-logo">
                        <img src="/logo.svg" alt="Logo" className="sidebar-logo-icon" />
                        <span className="sidebar-logo-text">第二大脑</span>
                    </div>
                    <button className="new-chat-btn" onClick={() => dispatch({ type: 'NEW_CONVERSATION' })}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        新对话
                    </button>
                </div>

                <div className="sidebar-conversations">
                    {/* Header: label + sort button */}
                    <div className="sidebar-section-header">
                        <span className="sidebar-section-label">对话记录</span>
                        <div className="sort-selector" ref={sortMenuRef}>
                            {sortBy === 'group' && (
                                <button className="add-group-btn" onClick={() => openAddGroupPrompt(null)} title="新建分组">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="12" y1="5" x2="12" y2="19" />
                                        <line x1="5" y1="12" x2="19" y2="12" />
                                    </svg>
                                </button>
                            )}
                            <button className="sort-btn" onClick={() => setShowSortMenu(!showSortMenu)} title="排序方式">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="4" y1="6" x2="16" y2="6" />
                                    <line x1="4" y1="12" x2="12" y2="12" />
                                    <line x1="4" y1="18" x2="8" y2="18" />
                                </svg>
                            </button>
                            {showSortMenu && (
                                <div className="sort-menu">
                                    {SORT_OPTIONS.map(opt => (
                                        <button
                                            key={opt.id}
                                            className={`sort-menu-item ${sortBy === opt.id ? 'active' : ''}`}
                                            onClick={() => {
                                                const s = updateSettings({ sortBy: opt.id });
                                                setSettings(s);
                                                dispatch({ type: 'SETTINGS_CHANGED' });
                                                setShowSortMenu(false);
                                            }}
                                        >
                                            {opt.label}
                                            {sortBy === opt.id && <span className="sort-check">✓</span>}
                                        </button>
                                    ))}
                                    {/* Time label toggle — always visible */}
                                    <div className="sort-menu-divider" />
                                    <button className="sort-menu-item" onClick={handleToggleTimeGroups}>
                                        显示时间标签
                                        {showTimeGroups && <span className="sort-check">✓</span>}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Conversation list */}
                    {groupedData ? (
                        Object.entries(groupedData).map(([group, items]) => (
                            <div key={group} className="conversation-group">
                                {renderGroupHeader(group, items.length, sortBy === 'group')}
                                {!collapsedGroups.includes(group) && items.map(c => renderConvoItem(c))}
                            </div>
                        ))
                    ) : (
                        sortedConversations.map(c => renderConvoItem(c))
                    )}


                </div>

                {/* --- Bottom: Settings & Help trigger --- */}
                <div className="sidebar-footer" ref={bottomMenuRef}>
                    <button
                        className={`settings-btn ${showBottomMenu ? 'active' : ''}`}
                        onClick={() => { setShowBottomMenu(!showBottomMenu); setSubMenu(null); }}
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="3" />
                            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                        </svg>
                        设置和帮助
                    </button>

                    {showBottomMenu && (
                        <div className="bottom-menu">
                            {!subMenu && (
                                <>
                                    <button className="bottom-menu-item" onClick={handleOpenMedia}>
                                        <span className="bottom-menu-icon">🖼️</span>
                                        我的内容
                                        {state.activeView === 'media' && <span className="bottom-menu-dot" />}
                                    </button>
                                    <button className="bottom-menu-item" onClick={handleOpenAppearance}>
                                        <span className="bottom-menu-icon">{settings.theme === 'dark' ? '🌙' : '☀️'}</span>
                                        外观方案
                                    </button>
                                    <button className="bottom-menu-item has-sub" onClick={() => setSubMenu('timezone')}>
                                        <span className="bottom-menu-icon">🌐</span>
                                        时区
                                        <span className="bottom-menu-value">{currentTzLabel.split(' ')[0]}</span>
                                        <span className="bottom-menu-arrow">›</span>
                                    </button>
                                    <div className="bottom-menu-divider" />
                                    <button className="bottom-menu-item" onClick={handleOpenApiSettings}>
                                        <span className="bottom-menu-icon">⚙️</span>
                                        API 设置
                                    </button>
                                    <button className="bottom-menu-item" onClick={handleOpenDataDir}>
                                        <span className="bottom-menu-icon">📂</span>
                                        资源库
                                    </button>
                                    <button className="bottom-menu-item" onClick={() => setShowBottomMenu(false)}>
                                        <span className="bottom-menu-icon">❓</span>
                                        帮助
                                    </button>
                                </>
                            )}
                            {subMenu === 'timezone' && (
                                <>
                                    <button className="bottom-menu-back" onClick={() => setSubMenu(null)}>
                                        <span className="bottom-menu-arrow back">‹</span>时区
                                    </button>
                                    <div className="bottom-menu-divider" />
                                    <div className="bottom-menu-scroll">
                                        {TIMEZONES.map(tz => (
                                            <button key={tz.id} className="bottom-menu-item" onClick={() => handleTimezone(tz.id)}>
                                                <span className="bottom-menu-tz-label">{tz.label}</span>
                                                {settings.timezone === tz.id && <span className="bottom-menu-check">✓</span>}
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </aside>

            {/* Conversation Context Menu */}
            {menuId && menuConvo && (
                <div ref={menuRef} className="ctx-menu" style={{ top: menuPos.y, left: menuPos.x }}>
                    <button className="ctx-menu-item" onClick={() => handleShare(menuConvo)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                        分享对话内容
                    </button>
                    <button className="ctx-menu-item" onClick={() => handlePin(menuId)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="17" x2="12" y2="22" /><path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6h1a2 2 0 000-4H8a2 2 0 000 4h1v4.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24z" /></svg>
                        {menuConvo.pinned ? '取消固定' : '固定对话'}
                    </button>
                    <button className="ctx-menu-item" onClick={() => handleRename(menuConvo)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.85 2.85 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                        重命名
                    </button>

                    {/* Move to group sub-menu */}
                    <div className="ctx-menu-divider" />
                    <div className="ctx-menu-group-section">
                        <span className="ctx-menu-group-label">移动到分组</span>
                        <div className="ctx-menu-group-list">
                            {groups.map(g => (
                                <button
                                    key={g.name}
                                    className={`ctx-menu-item small ${menuConvo.group === g.name ? 'active' : ''}`}
                                    onClick={() => handleSetGroup(menuId, g.name)}
                                >
                                    {g.name}
                                    {menuConvo.group === g.name && <span className="ctx-menu-check">✓</span>}
                                </button>
                            ))}
                            <button className="ctx-menu-item small new-group" onClick={handleAddGroupFromMenu}>
                                + 新建分组
                            </button>
                            {menuConvo.group && (
                                <button className="ctx-menu-item small remove-group" onClick={() => handleSetGroup(menuId, null)}>
                                    移出分组
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="ctx-menu-divider" />
                    <button className="ctx-menu-item danger" onClick={() => handleDelete(menuId)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                        删除
                    </button>
                </div>
            )}

            {promptModal && (
                <div className="prompt-overlay" onClick={() => setPromptModal(null)}>
                    <div className="prompt-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="prompt-title">{promptModal.title}</div>
                        <input
                            ref={promptInputRef}
                            className="prompt-input"
                            placeholder={promptModal.placeholder}
                            defaultValue={promptModal.value}
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') promptModal.onConfirm(e.target.value);
                                if (e.key === 'Escape') setPromptModal(null);
                            }}
                        />
                        <div className="prompt-actions">
                            <button className="prompt-btn confirm" onClick={() => promptModal.onConfirm(promptInputRef.current.value)}>确定</button>
                            <button className="prompt-btn cancel" onClick={() => setPromptModal(null)}>取消</button>
                        </div>
                    </div>
                </div>
            )}

            {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
            {showDataDir && <DataDirModal onClose={() => setShowDataDir(false)} />}
            {showAppearance && <AppearanceModal onClose={() => { setShowAppearance(false); setSettings(getSettings()); dispatch({ type: 'SETTINGS_CHANGED' }); }} />}
        </>
    );
}
