import { useEffect, useRef } from 'react';
import './ConfirmDialog.css';

export default function ConfirmDialog({ open, title, message, confirmText = '确定', cancelText = '取消', onConfirm, onCancel, variant = 'default' }) {
    const dialogRef = useRef(null);

    useEffect(() => {
        if (open) dialogRef.current?.focus();
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const handler = (e) => { if (e.key === 'Escape') onCancel?.(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [open, onCancel]);

    if (!open) return null;

    return (
        <div className="confirm-dialog-overlay" onClick={onCancel}>
            <div className="confirm-dialog" ref={dialogRef} tabIndex={-1} onClick={e => e.stopPropagation()}>
                {title && <div className="confirm-dialog-title">{title}</div>}
                <div className="confirm-dialog-message">{message}</div>
                <div className="confirm-dialog-actions">
                    {cancelText && <button className="confirm-dialog-btn cancel" onClick={onCancel}>{cancelText}</button>}
                    <button className={`confirm-dialog-btn confirm ${variant}`} onClick={onConfirm}>{confirmText}</button>
                </div>
            </div>
        </div>
    );
}
