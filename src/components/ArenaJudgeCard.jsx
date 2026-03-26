import { useState, useMemo, useContext } from 'react';
import { useChatDispatch, useChat } from '../context/ChatContext';
import { ChatDispatchContext } from '../context/ChatContext';
import ConfirmDialog from './ConfirmDialog';
import './ArenaJudgeCard.css';

const MEDALS = ['🥇', '🥈', '🥉'];

// Parse judge JSON result
function parseJudgeScores(resultText) {
    try {
        let json = resultText;
        const match = resultText.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (match) json = match[1];
        const parsed = JSON.parse(json.trim());
        if (parsed.scores && Array.isArray(parsed.scores)) {
            return parsed.scores;
        }
    } catch {
        // fallback
    }
    return null;
}

export default function ArenaJudgeCard({ message, roundMessage }) {
    const dispatch = useChatDispatch();
    const [activeJudgeTab, setActiveJudgeTab] = useState(0);
    const [sortBy, setSortBy] = useState('total');
    const [confirmAction, setConfirmAction] = useState(null);
    const { id, judges = [], criteria = [], collapsed, timestamp, totalJudges = 0 } = message;

    // Get models from round message for resolving shuffle maps
    const models = useMemo(() => roundMessage?.models || [], [roundMessage]);

    // Compute average scores (must be before any early return)
    const avgScores = useMemo(() => {
        if (collapsed) return null;
        const validJudges = judges.filter(j => !j.error);
        if (validJudges.length === 0 || models.length === 0) return null;

        const allResolved = validJudges.map(jr => {
            const scores = parseJudgeScores(jr.text);
            if (!scores || !jr.shuffleMap) return null;
            return scores.map(s => {
                const origIdx = jr.shuffleMap[s.player];
                if (origIdx === undefined || !models[origIdx]) return null;
                const m = models[origIdx];
                return { ...s, modelKey: `${m.providerId}:${m.modelId}`, modelName: m.modelName };
            }).filter(Boolean);
        }).filter(Boolean);

        if (allResolved.length === 0) return null;

        const aggregated = {};
        allResolved.forEach(resolved => {
            resolved.forEach(s => {
                if (!aggregated[s.modelKey]) {
                    aggregated[s.modelKey] = { modelKey: s.modelKey, modelName: s.modelName, totals: [], criteria: {} };
                }
                const agg = aggregated[s.modelKey];
                if (typeof s.total === 'number') agg.totals.push(s.total);
                criteria.forEach(c => {
                    if (!agg.criteria[c]) agg.criteria[c] = [];
                    if (typeof s[c] === 'number') agg.criteria[c].push(s[c]);
                });
            });
        });

        const result = Object.values(aggregated).map(agg => {
            const avg = { modelKey: agg.modelKey, modelName: agg.modelName };
            avg.total = agg.totals.length > 0 ? +(agg.totals.reduce((a, b) => a + b, 0) / agg.totals.length).toFixed(1) : 0;
            criteria.forEach(c => {
                const vals = agg.criteria[c] || [];
                avg[c] = vals.length > 0 ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
            });
            return avg;
        });

        result.sort((a, b) => (b[sortBy] ?? b.total ?? 0) - (a[sortBy] ?? a.total ?? 0));
        return result;
    }, [judges, models, criteria, sortBy, collapsed]);

    const validJudges = judges.filter(j => !j.error);
    const ctx = useContext(ChatDispatchContext);
    const isLoading = useChat().isLoading;

    if (collapsed) {
        return (
            <div className="arena-judge-card collapsed" onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })}>
                <span className="arena-judge-collapsed-icon">⚖️</span>
                <span className="arena-judge-collapsed-text">
                    裁判盲选评分 · {judges.length}/{totalJudges || judges.length} 裁判
                </span>
                <span className="arena-judge-collapsed-time">{new Date(timestamp).toLocaleString()}</span>
            </div>
        );
    }

    const allJudgesDone = totalJudges > 0 && judges.length >= totalJudges;


    return (
        <div className={`arena-judge-card ${allJudgesDone ? 'all-done' : ''}`}>
            <div
                className={`arena-judge-card-header ${allJudgesDone ? 'all-done' : ''}`}
                onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })}
                style={{ cursor: 'pointer' }}
            >
                <span className="arena-judge-card-title">⚖️ 裁判盲选评分</span>
                <div className="arena-judge-card-progress">
                    {!allJudgesDone && judges.length < (totalJudges || 1) && (
                        <span className="arena-judge-progress-dot pulse" />
                    )}
                    <span className={`arena-judge-progress-text ${allJudgesDone ? 'done' : ''}`}>
                        {allJudgesDone
                            ? (judges.filter(j => j.error).length > 0
                                ? `⚠ 已完成`
                                : '✓ 全部完成')
                            : `评分中`}
                    </span>
                    <span className="arena-judge-progress-count">
                        {(() => {
                            const failCount = judges.filter(j => j.error).length;
                            const successCount = judges.length - failCount;
                            if (failCount > 0) {
                                return <><span className="judge-count-ok">✓{successCount}</span> <span className="judge-count-fail">✗{failCount}</span> / {totalJudges || judges.length}</>;
                            }
                            return `${judges.length}/${totalJudges || judges.length}`;
                        })()}
                    </span>
                </div>
                <div className="arena-judge-card-actions" onClick={e => e.stopPropagation()}>
                    {criteria.length > 0 && (
                        <select className="arena-judge-sort-select" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                            <option value="total">总分</option>
                            {criteria.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    )}
                    <button
                        className={`arena-round-action-btn ${isLoading ? 'disabled' : ''}`}
                        onClick={() => {
                            if (isLoading) { setConfirmAction({ type: 'busy', title: '请稍候', message: '竞技场正在执行中，请等待完成后再重新评分', busyOnly: true }); return; }
                            setConfirmAction({ type: 'regenerate', title: '重新评分', message: '将使用当前的裁判和评分标准配置重新评分。' });
                        }}
                        title="重新评分"
                    >🔄</button>
                    <button className="arena-round-action-btn" onClick={() => dispatch({ type: 'ARENA_TOGGLE_COLLAPSE', messageId: id })} title="折叠">−</button>
                    <button
                        className="arena-round-action-btn danger"
                        onClick={() => setConfirmAction({ type: 'delete', title: '删除裁判盲选评分', message: '确定删除此裁判评分？此操作不可撤销。' })}
                        title="删除"
                    >✕</button>
                </div>
            </div>

            {/* Judging in progress - no results yet */}
            {judges.length === 0 && totalJudges > 0 && (
                <div className="arena-judge-card-loading">
                    <div className="loading-dots"><span /><span /><span /></div>
                    <span>裁判盲选评分中...</span>
                </div>
            )}

            {/* Unified tabs: 平均分 + 各裁判 */}
            {(avgScores?.length > 0 || validJudges.length > 0) && (
                <div className="arena-judge-card-tabs">
                    {avgScores?.length > 0 && (
                        <button
                            className={`arena-judge-card-tab ${activeJudgeTab === 0 ? 'active' : ''}`}
                            onClick={() => setActiveJudgeTab(0)}
                        >
                            📊 平均分
                        </button>
                    )}
                    {validJudges.map((jr, i) => (
                        <button
                            key={i}
                            className={`arena-judge-card-tab ${activeJudgeTab === i + 1 ? 'active' : ''}`}
                            onClick={() => setActiveJudgeTab(i + 1)}
                        >
                            {jr.judgeName || `裁判 ${i + 1}`}
                        </button>
                    ))}
                </div>
            )}

            {/* Tab content: 平均分 */}
            {activeJudgeTab === 0 && avgScores?.length > 0 && (
                <div className="arena-judge-card-table-wrap">
                    <table className="arena-judge-card-table">
                        <thead>
                            <tr>
                                <th>排名</th>
                                <th>选手</th>
                                {criteria.map(c => <th key={c}>{c}</th>)}
                                <th>总分</th>
                            </tr>
                        </thead>
                        <tbody>
                            {avgScores.map((s, idx) => {
                                const rankClass = idx === 0 ? 'rank-gold' : idx === 1 ? 'rank-silver' : idx === 2 ? 'rank-bronze' : '';
                                return (
                                    <tr key={s.modelKey} className={rankClass}>
                                        <td className="arena-rank-cell">{MEDALS[idx] || idx + 1}</td>
                                        <td className="arena-player-cell"><strong>{s.modelName}</strong></td>
                                        {criteria.map(c => (
                                            <td key={c} className="arena-score-cell">{s[c] ?? '-'}</td>
                                        ))}
                                        <td className="arena-total-cell">{s.total ?? '-'}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Tab content: 各裁判 */}
            {activeJudgeTab > 0 && (() => {
                const jr = validJudges[activeJudgeTab - 1];
                if (!jr) return null;
                const scores = parseJudgeScores(jr.text);
                const resolved = scores && jr.shuffleMap ? scores.map(s => {
                    const origIdx = jr.shuffleMap[s.player];
                    if (origIdx === undefined || !models[origIdx]) return null;
                    const m = models[origIdx];
                    return { ...s, modelKey: `${m.providerId}:${m.modelId}`, modelName: m.modelName };
                }).filter(Boolean) : null;

                if (resolved && resolved.length > 0) {
                    const sorted = [...resolved].sort((a, b) => (b[sortBy] ?? b.total ?? 0) - (a[sortBy] ?? a.total ?? 0));
                    return (
                        <div className="arena-judge-card-table-wrap">
                            <table className="arena-judge-card-table">
                                <thead>
                                    <tr>
                                        <th>排名</th>
                                        <th>选手</th>
                                        {criteria.map(c => <th key={c}>{c}</th>)}
                                        <th>总分</th>
                                        <th>点评</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sorted.map((s, idx) => {
                                        const rankClass = idx === 0 ? 'rank-gold' : idx === 1 ? 'rank-silver' : idx === 2 ? 'rank-bronze' : '';
                                        return (
                                            <tr key={s.modelKey} className={rankClass}>
                                                <td className="arena-rank-cell">{MEDALS[idx] || idx + 1}</td>
                                                <td className="arena-player-cell"><strong>{s.modelName}</strong></td>
                                                {criteria.map(c => (
                                                    <td key={c} className="arena-score-cell">{s[c] ?? '-'}</td>
                                                ))}
                                                <td className="arena-total-cell">{s.total ?? '-'}</td>
                                                <td className="arena-comment-cell">{s.comment || '-'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    );
                }
                return (
                    <div className="arena-judge-card-detail">
                        <div className="arena-judge-card-detail-name">裁判: {jr.judgeName}</div>
                        <div className="arena-judge-card-detail-text">{jr.text || '无评分内容'}</div>
                    </div>
                );
            })()}

            <ConfirmDialog
                open={!!confirmAction}
                title={confirmAction?.title}
                message={confirmAction?.message}
                confirmText={confirmAction?.busyOnly ? '知道了' : (confirmAction?.type === 'delete' ? '删除' : '确定')}
                cancelText={confirmAction?.busyOnly ? null : '取消'}
                variant={confirmAction?.type === 'delete' ? 'danger' : 'default'}
                onConfirm={() => {
                    if (confirmAction?.type === 'regenerate') ctx?.regenerateJudge?.(id, roundMessage);
                    else if (confirmAction?.type === 'delete') dispatch({ type: 'ARENA_DELETE_JUDGE', messageId: id });
                    setConfirmAction(null);
                }}
                onCancel={() => setConfirmAction(null)}
            />
        </div>
    );
}
