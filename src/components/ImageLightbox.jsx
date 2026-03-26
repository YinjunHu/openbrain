import { useCallback } from 'react';
import './ImageLightbox.css';

/**
 * Reusable image lightbox with download support.
 * @param {{ src: string, alt?: string, title?: string, onClose: () => void, extraActions?: React.ReactNode }} props
 */
export default function ImageLightbox({ src, alt = '', title, onClose, extraActions }) {
    const handleDownload = useCallback(() => {
        const link = document.createElement('a');
        link.href = src;
        // Generate filename from title or timestamp
        const ext = src.startsWith('data:image/png') ? 'png'
            : src.startsWith('data:image/webp') ? 'webp'
            : src.startsWith('data:image/gif') ? 'gif' : 'jpg';
        const name = title
            ? title.replace(/[^\w\u4e00-\u9fff]/g, '_').substring(0, 30)
            : `image_${Date.now()}`;
        link.download = `${name}.${ext}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }, [src, title]);

    return (
        <div className="image-lightbox-overlay" onClick={onClose}>
            <div className="image-lightbox-container" onClick={e => e.stopPropagation()}>
                <img src={src} alt={alt} className="image-lightbox-img" />
                <div className="image-lightbox-toolbar">
                    {title && <span className="image-lightbox-title">{title}</span>}
                    <div className="image-lightbox-actions">
                        {extraActions}
                        <button className="image-lightbox-btn" onClick={handleDownload} title="下载">
                            💾
                        </button>
                        <button className="image-lightbox-btn close" onClick={onClose} title="关闭">
                            ✕
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
