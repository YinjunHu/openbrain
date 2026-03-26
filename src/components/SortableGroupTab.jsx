import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export default function SortableGroupTab({
    id,
    activeGroup,
    setActiveGroup,
    editingGroupName,
    setEditingGroupName,
    editingGroupValue,
    setEditingGroupValue,
    renamePromptGroup,
    setPromptGroups,
    setPromptPresets,
    deletePromptGroup,
    activeDragType,
}) {
    const sortableId = 'grp-' + id;
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
        isOver,
    } = useSortable({ id: sortableId });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 1 : 0,
    };

    if (editingGroupName === id) {
        return (
            <input
                ref={setNodeRef}
                style={style}
                className="prompt-group-edit-input"
                autoFocus
                value={editingGroupValue}
                onChange={e => setEditingGroupValue(e.target.value)}
                onBlur={() => {
                    if (editingGroupValue.trim() && editingGroupValue.trim() !== id) {
                        const res = renamePromptGroup(id, editingGroupValue.trim());
                        setPromptGroups(res.groups);
                        setPromptPresets(res.presets);
                        if (activeGroup === id) setActiveGroup(editingGroupValue.trim());
                    }
                    setEditingGroupName(null);
                }}
                onKeyDown={e => {
                    if (e.key === 'Enter') e.target.blur();
                    if (e.key === 'Escape') setEditingGroupName(null);
                }}
            />
        );
    }

    return (
        <button
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            className={`prompt-group-tab ${activeGroup === id ? 'active' : ''} ${isOver && activeDragType === 'preset' ? 'drag-over' : ''}`}
            onClick={() => setActiveGroup(activeGroup === id ? null : id)}
            onContextMenu={e => {
                e.preventDefault();
                const action = prompt(`分组「${id}」操作:\n1. 重命名\n2. 删除\n\n输入 1 或 2：`);
                if (action === '1') {
                    setEditingGroupName(id);
                    setEditingGroupValue(id);
                } else if (action === '2') {
                    const res = deletePromptGroup(id);
                    setPromptGroups(res.groups);
                    setPromptPresets(res.presets);
                    if (activeGroup === id) setActiveGroup(null);
                }
            }}
            title="右键管理分组 · 拖拽卡片到此归组"
        >
            {id}
        </button>
    );
}
