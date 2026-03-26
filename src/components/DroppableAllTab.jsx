import React from 'react';
import { useDroppable } from '@dnd-kit/core';

export default function DroppableAllTab({ activeGroup, setActiveGroup, activeDragType }) {
    const { isOver, setNodeRef } = useDroppable({ id: 'grp-__all__' });

    return (
        <button
            ref={setNodeRef}
            className={`prompt-group-tab ${activeGroup === null ? 'active' : ''} ${isOver && activeDragType === 'preset' ? 'drag-over' : ''}`}
            onClick={() => setActiveGroup(null)}
        >总览</button>
    );
}
