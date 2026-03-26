import { useState, useRef, useEffect, useMemo } from 'react';
import './ArenaCards.css';

function renderText(text) {
    return text.split(/(\*\*.*?\*\*)/g).map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
}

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

// Resolve shuffled labels back to original model indices
function resolveScores(scores, shuffleMap, arenaModels) {
    if (!scores || !shuffleMap) return null;
    return scores.map(s => {
        const origIdx = shuffleMap[s.player];
        if (origIdx === undefined) return null;
        const m = arenaModels[origIdx];
        if (!m) return null;
        const key = `${m.providerId}:${m.modelId}`;
        return { ...s, modelKey: key, modelName: m.modelName };
    }).filter(Boolean);
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function ArenaCards({
    arenaStreaming, arenaModels, onSelectWinner,
    arenaJudging, arenaJudgeResults = [], arenaCriteria,
    arenaJudges = [], arenaLocalResults, onReJudge,
    arenaTotalJudges = 0, arenaJudgeNames = [],
}) {
    const [activeTab, setActiveTab] = useState(0);
    const [sortBy, setSortBy] = useState('total');
    const [activeJudgeTab, setActiveJudgeTab] = useState(0);
    const contentRef = useRef(null);

    useEffect(() => {
        if (contentRef.current) {
            contentRef.current.scrollTop = contentRef.current.scrollHeight;
        }
    });

    const entries = useMemo(() =>
        arenaModels.map((m, i) => {
            const key = `${m.providerId}:${m.modelId}`;
            const data = arenaStreaming[key] || { text: '', images: [], done: false, error: null };
            const labels = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
            return { ...m, key, ...data, label: labels[i] || `${i + 1}` };
        }),
    [arenaModels, arenaStreaming]);

    const allDone = entries.every(e => e.done);
    const active = entries[activeTab] || entries[0];

    // === Compute average scores across all completed judges ===
    const avgScores = useMemo(() => {
        const validResults = arenaJudgeResults.filter(jr => !jr.error);
        if (validResults.length === 0) return null;

        // Parse and resolve each judge's scores
        const allResolved = validResults.map(jr => {
            const scores = parseJudgeScores(jr.text);
            return resolveScores(scores, jr.shuffleMap, arenaModels);
        }).filter(Boolean);

        if (allResolved.length === 0) return null;

        // Aggregate by model key
        const aggregated = {};
        allResolved.forEach(resolved => {
            resolved.forEach(s => {
                if (!aggregated[s.modelKey]) {
                    aggregated[s.modelKey] = { modelKey: s.modelKey, modelName: s.modelName, totals: [], criteria: {} };
                }
                const agg = aggregated[s.modelKey];
                if (typeof s.total === 'number') agg.totals.push(s.total);
                arenaCriteria.forEach(c => {
                    if (!agg.criteria[c]) agg.criteria[c] = [];
                    if (typeof s[c] === 'number') agg.criteria[c].push(s[c]);
                });
            });
        });

        // Compute averages
        const result = Object.values(aggregated).map(agg => {
            const avg = { modelKey: agg.modelKey, modelName: agg.modelName };
            avg.total = agg.totals.length > 0 ? +(agg.totals.reduce((a, b) => a + b, 0) / agg.totals.length).toFixed(1) : 0;
            arenaCriteria.forEach(c => {
                const vals = agg.criteria[c] || [];
                avg[c] = vals.length > 0 ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
            });
            return avg;
        });

        result.sort((a, b) => {
            const sa = a[sortBy] ?? a.total ?? 0;
            const sb = b[sortBy] ?? b.total ?? 0;
            return sb - sa;
        });

        return result;
    }, [arenaJudgeResults, arenaModels, arenaCriteria, sortBy]);

    // === Ranked entries for tab and card ordering ===
    const rankedEntries = useMemo(() => {
        if (!avgScores || avgScores.length === 0) return null;
        const ranked = entries.map(entry => {
            const avg = avgScores.find(a => a.modelKey === entry.key);
            return { ...entry, avgScore: avg };
        });
        ranked.sort((a, b) => {
            const sa = a.avgScore?.[sortBy] ?? a.avgScore?.total ?? 0;
            const sb = b.avgScore?.[sortBy] ?? b.avgScore?.total ?? 0;
            return sb - sa;
        });
        return ranked;
    }, [avgScores, entries, sortBy]);

    const getRankClass = (entry) => {
        if (!rankedEntries) return '';
        const idx = rankedEntries.findIndex(r => r.key === entry.key);
        if (idx === 0) return 'rank-gold';
        if (idx === 1) return 'rank-silver';
        if (idx === 2) return 'rank-bronze';
        return '';
    };

    const getMedal = (entry) => {
        if (!rankedEntries) return null;
        const idx = rankedEntries.findIndex(r => r.key === entry.key);
        return MEDALS[idx] || null;
    };

    // === Judge status tracking ===
    const completedJudgeNames = arenaJudgeResults.filter(jr => !jr.error).map(jr => jr.judgeName);
    const failedJudgeNames = arenaJudgeResults.filter(jr => jr.error).map(jr => jr.judgeName);
    const finishedNames = new Set([...completedJudgeNames, ...failedJudgeNames]);
    const pendingJudgeNames = arenaJudgeNames.filter(n => !finishedNames.has(n));
    const allJudgesDone = !arenaJudging && arenaJudgeResults.length >= arenaTotalJudges && arenaTotalJudges > 0;

    // Current single-judge result (for per-judge tab)
    const activeJudgeResult = arenaJudgeResults.filter(jr => !jr.error)[activeJudgeTab] || null;
    const activeJudgeSingleScores = useMemo(() => {
        if (!activeJudgeResult?.text) return null;
        const scores = parseJudgeScores(activeJudgeResult.text);
        return resolveScores(scores, activeJudgeResult.shuffleMap, arenaModels);
    }, [activeJudgeResult, arenaModels]);

    const hasJudgeContent = arenaJudging || arenaJudgeResults.length > 0;

    // === Sorted tab entries based on ranking ===
    const tabEntries = useMemo(() => {
        if (allJudgesDone && rankedEntries) return rankedEntries;
        // 失败的模型排到末尾
        const ok = entries.filter(e => !e.error);
        const failed = entries.filter(e => e.error);
        return [...ok, ...failed];
    }, [allJudgesDone, rankedEntries, entries]);

    return (
        <div className="arena-cards">
            {/* Tab bar — sorted by avg score when all judges done */}
            <div className="arena-tabs">
                {tabEntries.map((entry) => (
                    <button
                        key={entry.key}
                        className={`arena-tab ${entries.indexOf(entry) === activeTab ? 'active' : ''} ${entry.done ? (entry.error ? 'error' : 'done') : (entry.text ? 'streaming' : 'waiting')} ${getRankClass(entry)}`}
                        onClick={() => setActiveTab(entries.indexOf(entry))}
                    >
                        {getMedal(entry) && <span className="arena-tab-medal">{getMedal(entry)}</span>}
                        <span className="arena-tab-name">{entry.modelName}</span>
                        {avgScores && (
                            <span className="arena-tab-score">
                                {avgScores.find(a => a.modelKey === entry.key)?.total ?? '-'}
                            </span>
                        )}
                        <span className="arena-tab-status">
                            {entry.done ? (entry.error ? '✗' : '✓') : (entry.text ? '⟳' : '⏳')}
                        </span>
                        {!entry.done && entry.text && (
                            <span className="arena-tab-chars">{entry.text.length}</span>
                        )}
                    </button>
                ))}
            </div>

            {/* Active card content */}
            {active && (
                <div className={`arena-card ${getRankClass(active)}`} ref={contentRef}>
                    <div className="arena-card-header">
                        <span className="arena-card-model">
                            {getMedal(active)} {active.providerName} · {active.modelName}
                        </span>
                        {!active.done && (
                            <span className="arena-card-streaming">
                                {active.text ? `接收中 · ${active.text.length} 字` : '等待回复...'}
                            </span>
                        )}
                    </div>

                    {active.error ? (
                        <div className="arena-card-error">⚠️ {active.error}</div>
                    ) : (
                        <>
                            {active.text && (
                                <div className="arena-card-text">{renderText(active.text)}</div>
                            )}
                            {active.images && active.images.length > 0 && (
                                <div className="arena-card-images">
                                    {active.images.map((img, idx) => (
                                        <img key={idx} src={img} alt={`图片 ${idx + 1}`} className="arena-card-image" />
                                    ))}
                                </div>
                            )}
                            {!active.done && !active.text && (
                                <div className="arena-card-loading">
                                    <div className="loading-dots"><span /><span /><span /></div>
                                    <span className="arena-card-loading-text">等待模型回复...</span>
                                </div>
                            )}
                        </>
                    )}

                    {/* Winner button */}
                    {allDone && !active.error && (
                        <button
                            className="arena-winner-btn"
                            onClick={() => onSelectWinner(active)}
                        >
                            👑 选为胜者
                        </button>
                    )}
                </div>
            )}

            {/* Judge scoring panel */}
            {hasJudgeContent && (
                <div className="arena-judge-panel">
                    <div className="arena-judge-header">
                        <span>⚖️ 裁判盲选评分</span>
                        <div className="arena-judge-header-actions">
                            {allDone && arenaJudges.length > 0 && arenaLocalResults && !arenaJudging && (
                                <button className="arena-rejudge-btn" onClick={onReJudge} title="重新评分">
                                    🔄 重新评分
                                </button>
                            )}
                            {avgScores && arenaCriteria.length > 0 && (
                                <div className="arena-sort-bar">
                                    <span className="arena-sort-label">排序:</span>
                                    <select
                                        className="arena-sort-select"
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                    >
                                        <option value="total">总分</option>
                                        {arenaCriteria.map(c => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* === Judge Status Overview Card === */}
                    {(arenaJudging || arenaJudgeResults.length > 0) && arenaTotalJudges > 0 && (
                        <div className="arena-judge-status-card">
                            <div className="arena-judge-status-header">
                                <span className="arena-judge-progress">
                                    评分进度: {arenaJudgeResults.length}/{arenaTotalJudges}
                                </span>
                                {arenaJudging && (
                                    <span className="arena-judge-status-badge judging">
                                        <span className="status-dot pulse" /> 评分中...
                                    </span>
                                )}
                                {allJudgesDone && (
                                    <span className="arena-judge-status-badge done">✓ 全部完成</span>
                                )}
                            </div>
                            <div className="arena-judge-status-list">
                                {completedJudgeNames.map(n => (
                                    <span key={n} className="judge-status-chip completed">✓ {n}</span>
                                ))}
                                {pendingJudgeNames.map(n => (
                                    <span key={n} className="judge-status-chip pending">⟳ {n}</span>
                                ))}
                                {failedJudgeNames.map(n => (
                                    <span key={n} className="judge-status-chip failed">✗ {n}</span>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* === Real-time Average Scores Table === */}
                    {avgScores && avgScores.length > 0 && (
                        <div className="arena-judge-table-wrap">
                            <div className="arena-judge-name">
                                📊 {allJudgesDone ? '最终平均分排行' : `实时平均分 (${completedJudgeNames.length} 位裁判)`}
                            </div>
                            <table className="arena-judge-table">
                                <thead>
                                    <tr>
                                        <th>排名</th>
                                        <th>选手</th>
                                        {arenaCriteria.map(c => <th key={c}>{c}</th>)}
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
                                                {arenaCriteria.map(c => (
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

                    {/* === Per-judge detail tabs === */}
                    {arenaJudgeResults.filter(jr => !jr.error).length > 0 && (
                        <>
                            <div className="arena-judge-tabs">
                                {arenaJudgeResults.filter(jr => !jr.error).map((jr, i) => (
                                    <button
                                        key={i}
                                        className={`arena-judge-tab-btn ${activeJudgeTab === i ? 'active' : ''}`}
                                        onClick={() => setActiveJudgeTab(i)}
                                    >
                                        {jr.judgeName || `裁判 ${i + 1}`}
                                    </button>
                                ))}
                            </div>

                            {activeJudgeResult && activeJudgeSingleScores ? (
                                <div className="arena-judge-table-wrap">
                                    <div className="arena-judge-name">裁判: {activeJudgeResult.judgeName}</div>
                                    <table className="arena-judge-table">
                                        <thead>
                                            <tr>
                                                <th>排名</th>
                                                <th>选手</th>
                                                {arenaCriteria.map(c => <th key={c}>{c}</th>)}
                                                <th>总分</th>
                                                <th>点评</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[...activeJudgeSingleScores]
                                                .sort((a, b) => (b[sortBy] ?? b.total ?? 0) - (a[sortBy] ?? a.total ?? 0))
                                                .map((s, idx) => {
                                                    const rankClass = idx === 0 ? 'rank-gold' : idx === 1 ? 'rank-silver' : idx === 2 ? 'rank-bronze' : '';
                                                    return (
                                                        <tr key={s.modelKey} className={rankClass}>
                                                            <td className="arena-rank-cell">{MEDALS[idx] || idx + 1}</td>
                                                            <td className="arena-player-cell"><strong>{s.modelName}</strong></td>
                                                            {arenaCriteria.map(c => (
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
                            ) : activeJudgeResult ? (
                                <div className="arena-judge-raw">
                                    <div className="arena-judge-name">裁判: {activeJudgeResult.judgeName}</div>
                                    {renderText(activeJudgeResult.text || '')}
                                </div>
                            ) : null}
                        </>
                    )}

                    {/* Loading indicator when judging and no results yet */}
                    {arenaJudging && arenaJudgeResults.length === 0 && (
                        <div className="arena-judge-loading">
                            <div className="loading-dots"><span /><span /><span /></div>
                            <span>裁判盲选评分中...</span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
