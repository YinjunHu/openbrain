import { useState, useCallback } from 'react';
import { formatTimestamp } from '../services/settings';
import ImageLightbox from './ImageLightbox';
import './MessageBubble.css';

function renderText(text) {
    return text.split(/(\*\*.*?\*\*)/g).map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
}

export default function MessageBubble({ message }) {
    const isUser = message.role === 'user';
    const [lightboxImg, setLightboxImg] = useState(null);

    const handleImageClick = useCallback((img) => {
        setLightboxImg(img);
    }, []);

    return (
        <div className={`message-row ${message.role}`}>
            {!isUser && <div className="message-avatar">✦</div>}
            <div className="message-body">
                {/* User: images above text; AI: text above images */}
                {isUser && message.images && message.images.length > 0 && (
                    <div className="message-images user-uploaded">
                        {message.images.map((img, index) => (
                            <img
                                key={index}
                                src={img}
                                alt={`附件 ${index + 1}`}
                                className="message-image user-uploaded"
                                onClick={() => handleImageClick(img)}
                                style={{ cursor: 'pointer' }}
                            />
                        ))}
                    </div>
                )}
                {message.text && (
                    <div className="message-text">{renderText(message.text)}</div>
                )}
                {!isUser && message.images && message.images.length > 0 && (
                    <div className="message-images">
                        {message.images.map((img, index) => (
                            <img
                                key={index}
                                src={img}
                                alt={`附件 ${index + 1}`}
                                className="message-image"
                                onClick={() => handleImageClick(img)}
                                style={{ cursor: 'pointer' }}
                            />
                        ))}
                    </div>
                )}
                <div className="message-time">{formatTimestamp(message.timestamp)}</div>
            </div>
            {lightboxImg && (
                <ImageLightbox
                    src={lightboxImg}
                    alt="图片"
                    onClose={() => setLightboxImg(null)}
                />
            )}
        </div>
    );
}
