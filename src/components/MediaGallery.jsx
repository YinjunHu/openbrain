import { useState, useEffect, useCallback } from 'react';
import { useChatDispatch } from '../context/ChatContext';
import ImageLightbox from './ImageLightbox';
import './MediaGallery.css';

export default function MediaGallery() {
    const dispatch = useChatDispatch();
    const [media, setMedia] = useState([]);
    const [loading, setLoading] = useState(true);
    const [previewItem, setPreviewItem] = useState(null);
    const [activeTab, setActiveTab] = useState('images');

    useEffect(() => {
        fetch('/api/media')
            .then(r => r.json())
            .then(items => { setMedia(items); setLoading(false); })
            .catch(() => setLoading(false));
    }, []);

    const handleImageClick = useCallback((item) => {
        setPreviewItem(item);
    }, []);

    const handleGoToConversation = useCallback((conversationId) => {
        setPreviewItem(null);
        dispatch({ type: 'SET_ACTIVE_CONVERSATION', id: conversationId });
        dispatch({ type: 'SET_VIEW', view: 'chat' });
    }, [dispatch]);

    const handleCloseLightbox = useCallback(() => {
        setPreviewItem(null);
    }, []);

    const tabs = [
        { id: 'images', label: '图片', icon: '🖼️' },
        { id: 'documents', label: '文档', icon: '📄' },
        { id: 'videos', label: '视频', icon: '🎬' },
        { id: 'audio', label: '音频', icon: '🎵' },
    ];

    const images = media.filter(m => /\.(png|jpg|jpeg|webp|gif)$/i.test(m.filename));

    return (
        <div className="media-gallery">
            <div className="media-header">
                <h1 className="media-title">我的内容</h1>
            </div>

            {/* Tabs */}
            <div className="media-tabs">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        className={`media-tab ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <span className="media-tab-icon">{tab.icon}</span>
                        {tab.label}
                        {tab.id === 'images' && <span className="media-tab-count">{images.length}</span>}
                    </button>
                ))}
            </div>

            {/* Content */}
            <div className="media-content">
                {activeTab === 'images' ? (
                    loading ? (
                        <div className="media-empty">加载中...</div>
                    ) : images.length === 0 ? (
                        <div className="media-empty">
                            <span className="media-empty-icon">🖼️</span>
                            <p>暂无图片</p>
                            <p className="media-empty-hint">与 AI 对话时生成的图片将显示在这里</p>
                        </div>
                    ) : (
                        <div className="media-grid">
                            {images.map((item, i) => (
                                <div
                                    key={i}
                                    className="media-card"
                                    onClick={() => handleImageClick(item)}
                                >
                                    <img
                                        src={item.url}
                                        alt={item.filename}
                                        loading="lazy"
                                    />
                                    <div className="media-card-overlay">
                                        <span className="media-card-source">{item.conversationTitle}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <div className="media-empty">
                        <span className="media-empty-icon">{tabs.find(t => t.id === activeTab)?.icon}</span>
                        <p>即将推出</p>
                        <p className="media-empty-hint">此类型的媒体内容功能正在开发中</p>
                    </div>
                )}
            </div>

            {/* Lightbox */}
            {previewItem && (
                <ImageLightbox
                    src={previewItem.url}
                    alt={previewItem.filename}
                    title={previewItem.conversationTitle}
                    onClose={handleCloseLightbox}
                    extraActions={
                        <button
                            className="image-lightbox-btn"
                            onClick={() => handleGoToConversation(previewItem.conversationId)}
                            title="跳转到对话"
                        >
                            💬
                        </button>
                    }
                />
            )}
        </div>
    );
}
