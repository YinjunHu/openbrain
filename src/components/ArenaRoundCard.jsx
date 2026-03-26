import { useState, useMemo, useContext } from 'react';
import { useChatDispatch, useChat, ChatDispatchContext } from '../context/ChatContext';
import ConfirmDialog from './ConfirmDialog';
import './ArenaRoundCard.css';

const MEDALS = ['🥇', '🥈', '🥉'];

function renderText(text) {
    return text.split(/(\*\*.*?\*\*)/g).map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
}

// Parse judge JSON result — same as ArenaJudgeCard
function parseJudgeScores(resultText) {
    try {
        let json = resultText;
        const match = resultText.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (match) json = match[1];
        const parsed = JSON.parse(json.trim());
        if (parsed.scores && Array.isArray(parsed.scores)) return parsed.scores;
    } catch { /* fallback */ }
    return null;
}

export default function ArenaRoundCard({ message, judgeMessage }) {
    const dispatch = useChatDispatch();
    const ctx = useContext(ChatDispatchContext);
    const isLoading = useChat().isLoading;
    const [activeTab, setActiveTab] = useState(0);
    const [confirmAction, setConfirmAction] = useState(null);
    const { id, question, models = [], winnerId, collapsed, timestamp } = message;

    // Compute rankings from judge data
    const rankings = useMemo(() => {
        if (!judgeMessage?.judges?.length || !judgeMessage.criteria?.length) return null;
        const validJudges = judgeMessage.judges.filter(j => !j.error);
        if (validJudges.length === 0) return null;

        const aggregated = {};
        validJudges.forEach(jr => {
            const scores = parseJudgeScores(jr.text);
            if (!scores || !jr.shuffleMap) return;
            scores.forEach(s => {
                const origIdx = jr.shuffleMap[s.player];
                if (origIdx === undefined || !models[origIdx]) return;
                const m = models[origIdx];
                const key = `${m.providerId}:${m.modelId}`;
                if (!aggregated[key]) aggregated[key] = { modelKey: key, totals: [] };
                if (typeof s.total === 'number') aggregated[key].totals.push(s.total);
            });
        });

        const result = Object.values(aggregated).map(agg => ({
            modelKey: agg.modelKey,
            total: agg.totals.length > 0 ? +(agg.totals.reduce((a, b) => a + b, 0) / agg.totals.length).toFixed(1) : 0,
        }));
        result.sort((a, b) => b.total - a.total);
        return result;
    }, [judgeMessage, models]);

    const allJudgesDone = judgeMessage?.totalJudges > 0 && (judgeMessage?.judges?.length || 0) >= judgeMessage.totalJudges;

    // Build tab entries with ranking info
    const tabEntries = useMemo(() => {
        const entries = models.map((m, i) => {
            const key = `${m.providerId}:${m.modelId}`;
            const rankIdx = rankings ? rankings.findIndex(r => r.modelKey === key) : -1;
            const score = rankings?.[rankIdx]?.total;
            return { ...m, key, originalIndex: i, rankIdx, score };
        });
        // Sort by rank when all judges done and rankings exist
        if (allJudgesDone && rankings) {
            entries.sort((a, b) => {
                if (a.rankIdx === -1 && b.rankIdx === -1) return 0;
                if (a.rankIdx === -1) return 1;
                if (b.rankIdx === -1) return -1;
                return a.rankIdx - b.rankIdx;
            });
        }
        return entries;
    }, [models, rankings, allJudgesDone]);

    const getRankClass = (rankIdx) => {
        if (rankIdx === 0) return 'rank-gold';
        if (rankIdx === 1) return 'rank-silver';
        if (rankIdx === 2) return 'rank-bronze';
        return '';
    };

    if (collapsed) {
        return (
            <div className="arena-round-card collapsed" onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })}>
                <span className="arena-round-collapsed-icon">⚔️</span>
                <span className="arena-round-collapsed-text">
                    竞技场回合 · {models.length} 模型
                    {winnerId && <span className="arena-round-winner-badge">👑 已选胜者</span>}
                </span>
                <span className="arena-round-collapsed-time">{new Date(timestamp).toLocaleString()}</span>
            </div>
        );
    }

    const activeEntry = tabEntries[activeTab] || tabEntries[0];
    const active = activeEntry ? models[activeEntry.originalIndex] : models[0];

    const handleConfirm = () => {
        if (!confirmAction) return;
        if (confirmAction.type === 'regenerate') {
            ctx?.regenerateRound?.(id, message);
        } else if (confirmAction.type === 'delete') {
            dispatch({ type: 'ARENA_DELETE_ROUND', messageId: id });
        }
        setConfirmAction(null);
    };

    return (
        <div className="arena-round-card">
            <div className="arena-round-header" onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })} style={{ cursor: 'pointer' }}>
                <span className="arena-round-title">⚔️ 竞技场回合</span>
                <span className="arena-round-question">{question?.substring(0, 60)}{question?.length > 60 ? '...' : ''}</span>
                <div className="arena-round-actions" onClick={e => e.stopPropagation()}>
                    <button
                        className={`arena-round-action-btn ${isLoading ? 'disabled' : ''}`}
                        onClick={() => {
                            if (isLoading) { setConfirmAction({ type: 'busy', title: '请稍候', message: '竞技场正在执行中，请等待完成后再重新生成', busyOnly: true }); return; }
                            setConfirmAction({ type: 'regenerate', title: '重新生成', message: '将重新发送问题给所有选手，当前回复将被替换。' });
                        }}
                        title="重新生成"
                    >🔄</button>
                    <button className="arena-round-action-btn" onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })} title="折叠">−</button>
                    <button
                        className="arena-round-action-btn danger"
                        onClick={() => setConfirmAction({ type: 'delete', title: '删除回合', message: '确定删除此竞技场回合？此操作不可撤销。' })}
                        title="删除"
                    >✕</button>
                </div>
            </div>

            {/* Tabs — sorted by score when judges done */}
            <div className="arena-round-tabs">
                {tabEntries.map((entry, i) => (
                    <button
                        key={entry.key}
                        className={`arena-round-tab ${activeTab === i ? 'active' : ''} ${entry.error ? 'error' : ''} ${entry.done === false ? 'streaming' : ''} ${winnerId === entry.key ? 'winner' : ''} ${allJudgesDone && entry.rankIdx >= 0 ? getRankClass(entry.rankIdx) : ''}`}
                        onClick={() => setActiveTab(i)}
                    >
                        {allJudgesDone && entry.rankIdx >= 0 && MEDALS[entry.rankIdx] && (
                            <span className="tab-medal">{MEDALS[entry.rankIdx]}</span>
                        )}
                        {winnerId === entry.key && <span className="tab-winner">👑</span>}
                        <span className="tab-name">{entry.modelName}</span>
                        {allJudgesDone && entry.score != null && (
                            <span className="tab-score">{entry.score}</span>
                        )}
                        {entry.done === false && <span className="tab-status streaming">⟳</span>}
                        {entry.done !== false && entry.error && <span className="tab-status error">✗</span>}
                        {entry.done !== false && !entry.error && entry.text && <span className="tab-status done">✓</span>}
                    </button>
                ))}
            </div>

            {/* Content */}
            {active && (
                <div className={`arena-round-content ${allJudgesDone && activeEntry?.rankIdx >= 0 ? getRankClass(activeEntry.rankIdx) : ''}`}>
                    <div className="arena-round-content-header">
                        <span>
                            {allJudgesDone && activeEntry?.rankIdx >= 0 && MEDALS[activeEntry.rankIdx] && `${MEDALS[activeEntry.rankIdx]} `}
                            {active.providerName} · {active.modelName}
                            {allJudgesDone && activeEntry?.score != null && <span className="content-score"> · {activeEntry.score}分</span>}
                        </span>
                    </div>
                    {active.error ? (
                        <div className="arena-round-error">⚠️ {active.error}</div>
                    ) : active.text ? (
                        <div className="arena-round-text">{renderText(active.text)}</div>
                    ) : active.done === false ? (
                        <div className="arena-round-loading">
                            <div className="loading-dots"><span /><span /><span /></div>
                        </div>
                    ) : (
                        <div className="arena-round-text">{renderText(active.text || '')}</div>
                    )}
                    {!winnerId && !active.error && (
                        <button
                            className="arena-round-winner-btn"
                            onClick={() => dispatch({
                                type: 'ARENA_SET_WINNER',
                                roundId: id,
                                winnerId: `${active.providerId}:${active.modelId}`,
                                text: active.text || '',
                                images: active.images || [],
                                modelName: active.modelName,
                                providerName: active.providerName,
                            })}
                        >
                            👑 选为胜者
                        </button>
                    )}
                </div>
            )}

            <ConfirmDialog
                open={!!confirmAction}
                title={confirmAction?.title}
                message={confirmAction?.message}
                confirmText={confirmAction?.busyOnly ? '知道了' : (confirmAction?.type === 'delete' ? '删除' : '确定')}
                cancelText={confirmAction?.busyOnly ? null : '取消'}
                variant={confirmAction?.type === 'delete' ? 'danger' : 'default'}
                onConfirm={confirmAction?.busyOnly ? () => setConfirmAction(null) : handleConfirm}
                onCancel={() => setConfirmAction(null)}
            />
        </div>
    );
}
