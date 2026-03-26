import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export default function SortablePresetItem({
    preset: p,
    appliedSysPromptId,
    setAppliedSysPromptId,
    setPromptPresets,
    updateSettings,
    dispatch,
    deletePromptPreset,
    savePromptPreset,
    setText,
    setShowPromptPanel,
    textareaRef,
    setEditingPromptId,
    setPromptCreateName,
    setPromptCreateContent,
    setPromptCreateGroup,
    setPromptCreateModal,
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: p.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 2 : 1,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            className="prompt-panel-item"
            onClick={() => {
                navigator.clipboard.writeText(p.content);
            }}
            title="点击复制 · 拖拽排序 · 拖拽到分组标签归组"
        >
            <div className="prompt-panel-item-header">
                <span className="prompt-panel-item-name">{p.name}{p.group && <span className="prompt-panel-item-group">{p.group}</span>}</span>
                <div className="prompt-panel-item-actions" onClick={e => e.stopPropagation()}>
                    <button className="prompt-panel-action-btn delete" title="删除" onClick={() => {
                        setPromptPresets(deletePromptPreset(p.id));
                        if (appliedSysPromptId === p.id) {
                            updateSettings({ systemPrompt: '' });
                            setAppliedSysPromptId(null);
                        }
                    }}>🗑️</button>
                    <button className="prompt-panel-action-btn" title="复制为副本" onClick={() => {
                        setPromptPresets(savePromptPreset(p.name + ' (副本)', p.content, p.group || ''));
                    }}>📄</button>
                    <button
                        className={`prompt-panel-action-btn sys ${appliedSysPromptId === p.id ? 'applied' : ''}`}
                        title={appliedSysPromptId === p.id ? '取消系统提示词' : '应用为系统提示词'}
                        onPointerDown={(e) => {
                            e.stopPropagation();
                            if (appliedSysPromptId === p.id) {
                                updateSettings({ systemPrompt: '' });
                                setAppliedSysPromptId(null);
                                dispatch({ type: 'SET_CONVERSATION_SYSTEM_PROMPT', systemPromptId: '', systemPromptContent: '' });
                            } else {
                                updateSettings({ systemPrompt: p.content });
                                setAppliedSysPromptId(p.id);
                                dispatch({ type: 'SET_CONVERSATION_SYSTEM_PROMPT', systemPromptId: p.id, systemPromptContent: p.content });
                            }
                        }}
                    >{appliedSysPromptId === p.id ? '✅' : '⚙️'}</button>
                    <button className="prompt-panel-action-btn" title="填入输入框" onClick={() => {
                        setText(p.content);
                        setShowPromptPanel(false);
                        setTimeout(() => { if (textareaRef.current) textareaRef.current.focus(); }, 50);
                    }}>📥</button>
                    <button className="prompt-panel-action-btn" title="编辑" onClick={() => {
                        setEditingPromptId(p.id);
                        setPromptCreateName(p.name);
                        setPromptCreateContent(p.content);
                        setPromptCreateGroup(p.group || '');
                        setPromptCreateModal(true);
                    }}>✏️</button>
                </div>
            </div>
            <div className="prompt-panel-item-content">{p.content.substring(0, 80)}{p.content.length > 80 ? '...' : ''}</div>
        </div>
    );
}
