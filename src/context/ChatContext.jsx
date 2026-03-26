import { createContext, useContext, useReducer, useEffect, useCallback, useState, useRef } from 'react';
import { sendToGemini, sendToModel, hasApiKey, getActiveSelection, summarizeTitle } from '../services/gemini';
import { fetchConversations, fetchConversation, saveConversation, deleteConversation as apiDeleteConversation } from '../services/storage';
import { saveArenaRecord, getSettings } from '../services/settings';

const ChatContext = createContext(null);
export const ChatDispatchContext = createContext(null);

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

function getTimestamp() {
  const d = new Date();
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const pad = (n) => String(Math.abs(n)).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
    + '.' + String(d.getMilliseconds()).padStart(3, '0')
    + sign + pad(Math.floor(offset / 60)) + ':' + pad(offset % 60);
}

function createNewConversation() {
  return {
    id: generateId(),
    title: '新对话',
    createdAt: getTimestamp(),
    updatedAt: getTimestamp(),
    messages: [],
    _messagesLoaded: true, // new conversations don't need server fetch
  };
}

function makeInitialState() {
  const firstConvo = createNewConversation();
  return {
    conversations: [firstConvo],
    activeConversationId: firstConvo.id,
    isLoading: false,
    streamingText: '',
    streamingImages: [],
    streamingImageLoading: false,
    _loaded: false,
    activeView: 'chat',
    settingsVersion: 0,
    // Arena
    arenaMode: false,
    arenaModels: JSON.parse(localStorage.getItem('brainchat-arena-models') || '[]'),
    arenaStreaming: {},
    arenaResults: null,
    // Arena Judge
    arenaJudges: JSON.parse(localStorage.getItem('brainchat-arena-judges') || '[]'),
    arenaCriteria: ['逻辑性', '准确性', '创造性'],
    criteriaMode: localStorage.getItem('brainchat-criteria-mode') || 'system', // 'system' | 'single'
    arenaJudging: false,
    arenaJudgeResults: [],
    arenaAutoWinner: JSON.parse(localStorage.getItem('brainchat-arena-auto-winner') || 'false'),
    arenaLocalResults: null,  // { question, results: [{key, text, error}] } for re-judging
    arenaQuestion: '',
    // Panel enabled states (controls whether criteria/judges actually take effect)
    promptPanelEnabled: false,
    judgePanelEnabled: false,
    // Polling
    pollingCount: 1,
    pollingMode: 'parallel', // 'parallel' | 'serial'
    pollingStreaming: {}, // { [index]: { text, images, done, error } }
  };
}

function chatReducer(state, action) {
  switch (action.type) {
    case 'LOAD_CONVERSATIONS': {
      const convos = action.conversations;
      if (!convos || convos.length === 0) {
        return { ...state, _loaded: true };
      }
      // Restore last active conversation from localStorage
      const lastId = localStorage.getItem('brainchat-last-active-conversation');
      const activeId = lastId && convos.some(c => c.id === lastId) ? lastId : convos[0].id;
      return {
        ...state,
        conversations: convos,
        activeConversationId: activeId,
        _loaded: true,
      };
    }

    case 'LOAD_CONVERSATION_MESSAGES': {
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === action.id ? { ...c, messages: action.messages, _messagesLoaded: true } : c
        ),
      };
    }

    case 'NEW_CONVERSATION': {
      const newConvo = createNewConversation();
      return {
        ...state,
        conversations: [newConvo, ...state.conversations],
        activeConversationId: newConvo.id,
        activeView: 'chat',
      };
    }

    case 'SWITCH_CONVERSATION': {
      return {
        ...state,
        activeConversationId: action.id,
        activeView: 'chat',
        arenaStreaming: {},
        arenaResults: [],
        streamingText: '',
        streamingImages: [],
        isLoading: false,
        arenaJudging: false,
        arenaJudgeResults: [],
        arenaLocalResults: null,
        arenaQuestion: '',
      };
    }

    case 'DELETE_CONVERSATION': {
      const remaining = state.conversations.filter(c => c.id !== action.id);
      if (remaining.length === 0) {
        const newConvo = createNewConversation();
        return { ...state, conversations: [newConvo], activeConversationId: newConvo.id };
      }
      return {
        ...state,
        conversations: remaining,
        activeConversationId:
          state.activeConversationId === action.id ? remaining[0].id : state.activeConversationId,
      };
    }

    case 'RENAME_CONVERSATION': {
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === action.id ? { ...c, title: action.title } : c
        ),
      };
    }

    case 'TOGGLE_PIN': {
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === action.id ? { ...c, pinned: !c.pinned } : c
        ),
      };
    }

    case 'SET_GROUP': {
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === action.id ? { ...c, group: action.group || null } : c
        ),
      };
    }

    case 'REORDER_CONVERSATION': {
      // Move dragId before/after targetId
      const { dragId, targetId, position } = action;
      const convos = [...state.conversations];
      const dragIdx = convos.findIndex(c => c.id === dragId);
      if (dragIdx === -1) return state;
      const [dragged] = convos.splice(dragIdx, 1);
      let targetIdx = convos.findIndex(c => c.id === targetId);
      if (targetIdx === -1) return state;
      if (position === 'bottom') targetIdx += 1;
      convos.splice(targetIdx, 0, dragged);
      // Assign sortIndex
      const reindexed = convos.map((c, i) => ({ ...c, sortIndex: i }));
      return { ...state, conversations: reindexed };
    }

    case 'SET_VIEW': {
      return { ...state, activeView: action.view };
    }

    case 'SETTINGS_CHANGED': {
      return { ...state, settingsVersion: (state.settingsVersion || 0) + 1 };
    }

    case 'SET_ACTIVE_CONVERSATION': {
      return {
        ...state,
        activeConversationId: action.id,
        activeView: 'chat',
        arenaStreaming: {},
        arenaResults: [],
        streamingText: '',
        streamingImages: [],
        arenaJudging: false,
        arenaJudgeResults: [],
        arenaLocalResults: null,
        arenaQuestion: '',
        isLoading: false,
      };
    }



    case 'SET_TITLE_SUMMARY_CHARS': {
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === action.id ? { ...c, lastTitleSummaryChars: action.chars } : c
        ),
      };
    }

    case 'ADD_USER_MESSAGE': {
      const { text, images, messageId } = action;
      const userMessage = {
        id: messageId,
        role: 'user',
        text,
        images: images || [],
        timestamp: getTimestamp(),
      };
      return {
        ...state,
        isLoading: true,
        streamingText: '',
        arenaStreaming: {},
        arenaJudging: false,
        arenaJudgeResults: [],
        arenaLocalResults: null,
        arenaQuestion: '',
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            const isFirst = !c.messages || c.messages.length === 0;
            return {
              ...c,
              title: isFirst ? text.substring(0, 30) + (text.length > 30 ? '...' : '') : c.title,
              updatedAt: getTimestamp(),
              messages: [...(c.messages || []), userMessage],
            };
          }
          return c;
        }),
      };
    }

    case 'STREAMING_UPDATE': {
      return { ...state, streamingText: action.text, streamingImages: action.images || [], streamingImageLoading: action.imageLoading || false };
    }

    case 'ADD_AI_MESSAGE': {
      const aiMessage = {
        id: generateId(),
        role: 'assistant',
        text: action.text,
        images: action.images || [],
        timestamp: getTimestamp(),
        provider: action.provider || '',
        model: action.model || '',
      };
      return {
        ...state,
        isLoading: false,
        streamingText: '',
        streamingImages: [],
        streamingImageLoading: false,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return { ...c, updatedAt: getTimestamp(), messages: [...(c.messages || []), aiMessage] };
          }
          return c;
        }),
      };
    }

    case 'AI_ERROR': {
      const errorMessage = {
        id: generateId(),
        role: 'assistant',
        text: `⚠️ ${action.error}`,
        images: [],
        timestamp: getTimestamp(),
        provider: action.provider || '',
        model: action.model || '',
        isError: true,
      };
      return {
        ...state,
        isLoading: false,
        streamingText: '',
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return { ...c, messages: [...(c.messages || []), errorMessage] };
          }
          return c;
        }),
      };
    }

    // --- Arena actions ---
    case 'SET_ARENA_MODE': {
      return { ...state, arenaMode: action.enabled, arenaStreaming: {}, arenaResults: null };
    }
    case 'SET_ARENA_MODELS': {
      return { ...state, arenaModels: action.models };
    }
    case 'ARENA_STREAMING_UPDATE': {
      const key = action.key;
      return {
        ...state,
        arenaStreaming: {
          ...state.arenaStreaming,
          [key]: { ...state.arenaStreaming[key], text: action.text, images: action.images || [], done: false, error: null },
        },
      };
    }
    case 'ARENA_COMPLETE': {
      const k = action.key;
      const prev = state.arenaStreaming[k] || {};
      return {
        ...state,
        arenaStreaming: {
          ...state.arenaStreaming,
          [k]: { ...prev, done: true, error: action.error || null, text: action.text ?? prev.text, images: action.images ?? prev.images ?? [] },
        },
      };
    }
    case 'ARENA_SELECT_WINNER': {
      // Save the winner message into the conversation
      const winnerMsg = {
        id: generateId(),
        role: 'assistant',
        text: action.text,
        images: action.images || [],
        timestamp: getTimestamp(),
        provider: action.providerName || '',
        model: action.modelName || '',
        arenaWinner: true,
      };
      return {
        ...state,
        isLoading: false,
        streamingText: '',
        streamingImages: [],
        arenaStreaming: {},
        arenaResults: null,
        arenaJudging: false,
        arenaJudgeResults: [],
        arenaLocalResults: null,
        arenaQuestion: '',
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return { ...c, updatedAt: getTimestamp(), messages: [...(c.messages || []), winnerMsg] };
          }
          return c;
        }),
      };
    }

    case 'TOGGLE_ARENA_JUDGE': {
      const exists = state.arenaJudges.some(j => j.providerId === action.judge.providerId && j.modelId === action.judge.modelId);
      const judges = exists
        ? state.arenaJudges.filter(j => !(j.providerId === action.judge.providerId && j.modelId === action.judge.modelId))
        : [...state.arenaJudges, action.judge];
      return { ...state, arenaJudges: judges, arenaJudgeResults: judges.length === 0 ? [] : state.arenaJudgeResults };
    }
    case 'CLEAR_ARENA_JUDGES':
      return { ...state, arenaJudges: [], arenaJudgeResults: [] };
    case 'SET_ARENA_CRITERIA':
      return { ...state, arenaCriteria: action.criteria };
    case 'SET_CRITERIA_MODE':
      return { ...state, criteriaMode: action.mode };
    case 'SET_CONVERSATION_SYSTEM_PROMPT': {
      const convos = state.conversations.map(c =>
        c.id === state.activeConversationId
          ? { ...c, systemPromptId: action.systemPromptId || '', systemPromptContent: action.systemPromptContent || '' }
          : c
      );
      return { ...state, conversations: convos };
    }
    case 'SET_PROMPT_PANEL_ENABLED':
      return { ...state, promptPanelEnabled: action.enabled };
    case 'SET_JUDGE_PANEL_ENABLED':
      return { ...state, judgePanelEnabled: action.enabled };
    case 'SET_POLLING_COUNT':
      return { ...state, pollingCount: action.count };
    case 'SET_POLLING_MODE':
      return { ...state, pollingMode: action.mode };
    case 'POLLING_STREAMING_UPDATE': {
      const ps = { ...state.pollingStreaming };
      ps[action.index] = { text: action.text, images: action.images || [], done: false, error: null };
      return { ...state, pollingStreaming: ps };
    }
    case 'POLLING_COMPLETE': {
      const ps = { ...state.pollingStreaming };
      ps[action.index] = { text: action.text, images: action.images || [], done: true, error: null };
      return { ...state, pollingStreaming: ps };
    }
    case 'POLLING_ERROR': {
      const ps = { ...state.pollingStreaming };
      ps[action.index] = { ...ps[action.index], done: true, error: action.error };
      return { ...state, pollingStreaming: ps };
    }
    case 'POLLING_RESET':
      return { ...state, pollingStreaming: {} };
    case 'POLLING_SELECT': {
      // User picks one polling result — add it as AI message and clear polling
      const conv = state.conversations.find(c => c.id === state.activeConversationId);
      if (!conv) return { ...state, pollingStreaming: {}, isLoading: false };
      const result = state.pollingStreaming[action.index];
      if (!result) return { ...state, pollingStreaming: {}, isLoading: false };
      const aiMsg = {
        id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36),
        role: 'assistant',
        text: result.text || '',
        images: result.images || [],
        timestamp: new Date().toISOString(),
        provider: action.provider || '',
        model: action.model || '',
      };
      const updatedMessages = [...(conv.messages || []), aiMsg];
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === state.activeConversationId ? { ...c, messages: updatedMessages, updatedAt: getTimestamp() } : c
        ),
        pollingStreaming: {},
        isLoading: false,
        streamingText: '',
        streamingImages: [],
      };
    }
    case 'POLLING_SELECT_ALL': {
      // Keep all successful polling results as separate AI messages
      const conv2 = state.conversations.find(c => c.id === state.activeConversationId);
      if (!conv2) return { ...state, pollingStreaming: {}, isLoading: false };
      const newMsgs = Object.values(state.pollingStreaming)
        .filter(r => r.done && !r.error)
        .map((r, i) => ({
          id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + i,
          role: 'assistant',
          text: r.text || '',
          images: r.images || [],
          timestamp: new Date().toISOString(),
          provider: action.provider || '',
          model: action.model || '',
        }));
      return {
        ...state,
        conversations: state.conversations.map(c =>
          c.id === state.activeConversationId ? { ...c, messages: [...(conv2.messages || []), ...newMsgs], updatedAt: getTimestamp() } : c
        ),
        pollingStreaming: {},
        isLoading: false,
        streamingText: '',
        streamingImages: [],
      };
    }
    case 'ARENA_JUDGE_START':
      return { ...state, arenaJudging: true, arenaJudgeResults: [], arenaTotalJudges: action.totalJudges || 0, arenaJudgeNames: action.judgeNames || [] };
    case 'ARENA_JUDGE_RESULT':
      return { ...state, arenaJudgeResults: [...state.arenaJudgeResults, action.result] };
    case 'ARENA_JUDGE_DONE':
      return { ...state, arenaJudging: false };
    case 'TOGGLE_ARENA_AUTO_WINNER':
      return { ...state, arenaAutoWinner: !state.arenaAutoWinner };
    case 'SET_ARENA_LOCAL_RESULTS':
      return { ...state, arenaLocalResults: action.data, arenaQuestion: action.question || state.arenaQuestion };

    // --- Arena persistence actions ---
    case 'ARENA_SAVE_ROUND': {
      // Pack current arena results into an arena-round message in the conversation
      const roundMsg = {
        id: action.roundId || generateId(),
        role: 'arena-round',
        timestamp: getTimestamp(),
        question: action.question || '',
        models: action.models || [],  // [{ providerId, modelId, modelName, providerName, text, error }]
        winnerId: null,
        collapsed: false,
      };
      return {
        ...state,
        // Clear live ArenaCards — persisted card replaces it
        streamingText: '',
        streamingImages: [],
        arenaStreaming: {},
        isLoading: false,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return { ...c, updatedAt: getTimestamp(), messages: [...(c.messages || []), roundMsg] };
          }
          return c;
        }),
      };
    }

    case 'ARENA_CREATE_JUDGE_MSG': {
      // Create an empty judge message (to be filled progressively)
      const judgeMsg = {
        id: action.judgeMessageId,
        role: 'arena-judge',
        timestamp: getTimestamp(),
        roundId: action.roundId || '',
        judges: [],
        totalJudges: action.totalJudges || 0,
        criteria: action.criteria || [],
        collapsed: false,
      };
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return { ...c, updatedAt: getTimestamp(), messages: [...(c.messages || []), judgeMsg] };
          }
          return c;
        }),
      };
    }

    case 'ARENA_TOGGLE_COLLAPSE': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, collapsed: !m.collapsed } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    case 'ARENA_DELETE_ROUND': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            // Delete the round and any associated judge messages
            const msgs = (c.messages || []).filter(m =>
              m.id !== action.messageId && !(m.role === 'arena-judge' && m.roundId === action.messageId)
            );
            return { ...c, updatedAt: getTimestamp(), messages: msgs };
          }
          return c;
        }),
      };
    }

    case 'ARENA_SET_WINNER': {
      // Create winner assistant message (same as ARENA_SELECT_WINNER)
      const setWinnerMsg = {
        id: generateId(),
        role: 'assistant',
        text: action.text || '',
        images: action.images || [],
        timestamp: getTimestamp(),
        provider: action.providerName || '',
        model: action.modelName || '',
        arenaWinner: true,
      };
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            const updatedMsgs = (c.messages || []).map(m => {
              // Set winner and collapse the round card
              if (m.id === action.roundId) return { ...m, winnerId: action.winnerId, collapsed: true };
              // Collapse associated judge cards
              if (m.role === 'arena-judge' && m.roundId === action.roundId) return { ...m, collapsed: true };
              return m;
            });
            // Insert winner message right after the round card (and its judge cards)
            let insertIdx = updatedMsgs.length; // fallback: end
            for (let i = 0; i < updatedMsgs.length; i++) {
              if (updatedMsgs[i].id === action.roundId) {
                // Found the round — scan forward past associated judge cards
                insertIdx = i + 1;
                while (insertIdx < updatedMsgs.length && updatedMsgs[insertIdx].role === 'arena-judge' && updatedMsgs[insertIdx].roundId === action.roundId) {
                  insertIdx++;
                }
                break;
              }
            }
            const finalMsgs = [...updatedMsgs.slice(0, insertIdx), setWinnerMsg, ...updatedMsgs.slice(insertIdx)];
            return { ...c, updatedAt: getTimestamp(), messages: finalMsgs };
          }
          return c;
        }),
      };
    }

    case 'ARENA_DELETE_JUDGE': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              updatedAt: getTimestamp(),
              messages: (c.messages || []).filter(m => m.id !== action.messageId),
            };
          }
          return c;
        }),
      };
    }

    case 'ARENA_REPLACE_JUDGE': {
      // Replace an existing judge message with new data (for regeneration)
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              updatedAt: getTimestamp(),
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, judges: action.judges, collapsed: false, regenerating: false } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    case 'ARENA_REPLACE_ROUND': {
      // Replace round message models (for regeneration), reset winnerId
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              updatedAt: getTimestamp(),
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, models: action.models, winnerId: null, collapsed: false, regenerating: false } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    // Clear round models' text for regeneration (show empty immediately)
    case 'ARENA_CLEAR_ROUND_FOR_REGEN': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, winnerId: null, collapsed: false, models: (m.models || []).map(mod => ({ ...mod, text: '', error: null, done: false })) } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    // Update a single model's result within a round message
    case 'ARENA_UPDATE_ROUND_MODEL': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              updatedAt: getTimestamp(),
              messages: (c.messages || []).map(m => {
                if (m.id !== action.messageId) return m;
                return { ...m, models: (m.models || []).map(mod =>
                  `${mod.providerId}:${mod.modelId}` === action.modelKey ? { ...mod, text: action.text, error: action.error, done: true } : mod
                )};
              }),
            };
          }
          return c;
        }),
      };
    }

    // Clear judge results for regeneration
    case 'ARENA_CLEAR_JUDGE_FOR_REGEN': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, judges: [], totalJudges: action.totalJudges || m.totalJudges || 0, collapsed: false, regenerating: false } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    // Append a single judge result to a judge message (for progressive regen)
    case 'ARENA_APPEND_JUDGE_RESULT': {
      return {
        ...state,
        conversations: state.conversations.map(c => {
          if (c.id === state.activeConversationId) {
            return {
              ...c,
              updatedAt: getTimestamp(),
              messages: (c.messages || []).map(m =>
                m.id === action.messageId ? { ...m, judges: [...(m.judges || []), action.judgeResult] } : m
              ),
            };
          }
          return c;
        }),
      };
    }

    default:
      return state;
  }
}

// Build judge prompt and run multiple judges
function buildJudgePrompt(arenaModels, arenaCriteria, localResults, question) {
  const labels = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // Fisher-Yates shuffle for fair blind evaluation
  const indices = arenaModels.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  // shuffleMap: { "A": originalIndex, "B": originalIndex, ... }
  const shuffleMap = {};
  let responsesBlock = '';
  indices.forEach((origIdx, shuffledIdx) => {
    const m = arenaModels[origIdx];
    const key = `${m.providerId}:${m.modelId}`;
    const r = localResults[key] || localResults.find?.(x => x.key === key);
    const label = labels[shuffledIdx] || `选手${shuffledIdx + 1}`;
    shuffleMap[label] = origIdx;
    const text = r?.text || (typeof r === 'object' && r?.text) || '';
    const hasError = r?.error;
    responsesBlock += hasError ? `### 选手 ${label}\n[回复失败]\n\n` : `### 选手 ${label}\n${text}\n\n`;
  });

  const hasCriteria = arenaCriteria.length > 0;
  const criteriaList = hasCriteria ? arenaCriteria.map(c => `- ${c}`).join('\n') : '';

  let scoringInstructions;
  if (hasCriteria) {
    scoringInstructions = `## 评分指标\n${criteriaList}\n\n请严格按以下JSON格式输出，不要输出其他内容：\n{\n  "scores": [\n    { "player": "A", ${arenaCriteria.map(c => `"${c}": 分数`).join(', ')}, "total": 总分, "comment": "简短点评" },\n    ...\n  ]\n}\n\n注意：total 是所有指标的平均分（保留1位小数）。每个指标分数为0-100的整数。`;
  } else {
    scoringInstructions = `## 评分方式\n请对每个回复进行整体质量评估，综合考虑准确性、完整性、表达清晰度等方面给出0-100的总分。\n\n请严格按以下JSON格式输出，不要输出其他内容：\n{\n  "scores": [\n    { "player": "A", "total": 总分, "comment": "简短点评" },\n    ...\n  ]\n}\n\n注意：total 为0-100的整数。`;
  }

  const prompt = `你是一个AI回答质量评审专家。以下是用户的问题，以及多个AI助手的匿名回复。\n请根据评分要求对每个回复打分（0-100分），并给出简短点评。\n\n## 用户问题\n${question}\n\n${scoringInstructions}\n\n## 回复内容\n${responsesBlock}`;
  return { prompt, shuffleMap };
}

async function runJudges(dispatch, judges, arenaModels, arenaCriteria, localResults, question) {
  dispatch({ type: 'ARENA_JUDGE_START', totalJudges: judges.length, judgeNames: judges.map(j => j.modelName) });

  // Convert localResults to dict if array
  let resultsDict = localResults;
  if (Array.isArray(localResults)) {
    resultsDict = {};
    localResults.forEach(r => { resultsDict[r.key] = r; });
  }

  const { prompt, shuffleMap } = buildJudgePrompt(arenaModels, arenaCriteria, resultsDict, question);

  const judgeResultsCollected = [];
  const judgePromises = judges.map(async (judge) => {
    try {
      const result = await sendToModel(
        judge.providerId, judge.modelId,
        [], prompt, [], null
      );
      const jr = { judgeName: judge.modelName, text: result.text, shuffleMap };
      judgeResultsCollected.push(jr);
      dispatch({ type: 'ARENA_JUDGE_RESULT', result: jr });
    } catch (err) {
      const jr = { judgeName: judge.modelName, text: `裁判评分失败: ${err.message}`, error: true, shuffleMap };
      judgeResultsCollected.push(jr);
      dispatch({ type: 'ARENA_JUDGE_RESULT', result: jr });
    }
  });
  await Promise.allSettled(judgePromises);
  dispatch({ type: 'ARENA_JUDGE_DONE' });

  // Auto-save arena record
  try {
    const record = {
      id: Date.now().toString(36) + Math.random().toString(36).substring(2, 8),
      timestamp: new Date().toISOString(),
      question,
      models: arenaModels.map(m => ({ providerId: m.providerId, modelId: m.modelId, providerName: m.providerName, modelName: m.modelName })),
      results: Array.isArray(localResults) ? localResults : Object.values(resultsDict),
      judgeResults: judgeResultsCollected,
      criteria: arenaCriteria,
      judges: judges.map(j => ({ providerId: j.providerId, modelId: j.modelId, modelName: j.modelName })),
    };
    saveArenaRecord(record);
  } catch (e) {
    console.error('Failed to save arena record:', e);
  }
  return judgeResultsCollected;
}

// Exported for re-judging from UI
export async function reJudge(dispatch, state) {
  if (!state.arenaLocalResults || state.arenaJudges.length === 0 || state.arenaCriteria.length === 0) return;
  await runJudges(dispatch, state.arenaJudges, state.arenaModels, state.arenaCriteria, state.arenaLocalResults, state.arenaQuestion);
}

// Debounced save - saves active conversation to file
let saveTimer = null;
function debouncedSave(conversation) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (conversation && conversation.messages && conversation.messages.length > 0) {
      saveConversation(conversation).catch(e => console.error('Save failed:', e));
    }
  }, 500);
}

export function ChatProvider({ children }) {
  const [state, dispatch] = useReducer(chatReducer, null, makeInitialState);
  const [initialLoading, setInitialLoading] = useState(true);
  const abortRef = useRef(null);
  const streamingTextRef = useRef('');

  // Initial load from file system
  useEffect(() => {
    fetchConversations()
      .then(convos => {
        if (convos && convos.length > 0) {
          dispatch({ type: 'LOAD_CONVERSATIONS', conversations: convos.map(c => ({ ...c, messages: [] })) });
          // Load the last active conversation (or first one)
          const lastId = localStorage.getItem('brainchat-last-active-conversation');
          const targetId = lastId && convos.some(c => c.id === lastId) ? lastId : convos[0].id;
          return fetchConversation(targetId).then(full => {
            dispatch({ type: 'LOAD_CONVERSATION_MESSAGES', id: full.id, messages: full.messages });
          });
        } else {
          dispatch({ type: 'LOAD_CONVERSATIONS', conversations: [] });
        }
      })
      .catch(e => {
        console.error('Failed to load conversations:', e);
        dispatch({ type: 'LOAD_CONVERSATIONS', conversations: [] });
      })
      .finally(() => setInitialLoading(false));
  }, []);

  // Load messages when switching conversations
  useEffect(() => {
    if (!state.activeConversationId || !state._loaded) return;
    const convo = state.conversations.find(c => c.id === state.activeConversationId);
    if (convo && !convo._messagesLoaded && convo.messages?.length === 0) {
      fetchConversation(convo.id)
        .then(full => dispatch({ type: 'LOAD_CONVERSATION_MESSAGES', id: full.id, messages: full.messages }))
        .catch(() => { }); // 404 for new conversations is ok
    }
  }, [state.activeConversationId, state._loaded]);

  // Remember last active conversation in localStorage
  useEffect(() => {
    if (state.activeConversationId && state._loaded) {
      localStorage.setItem('brainchat-last-active-conversation', state.activeConversationId);
    }
  }, [state.activeConversationId, state._loaded]);

  // Persist arena selections to localStorage
  useEffect(() => {
    localStorage.setItem('brainchat-arena-models', JSON.stringify(state.arenaModels));
  }, [state.arenaModels]);
  useEffect(() => {
    localStorage.setItem('brainchat-arena-judges', JSON.stringify(state.arenaJudges));
  }, [state.arenaJudges]);
  useEffect(() => {
    localStorage.setItem('brainchat-arena-auto-winner', JSON.stringify(state.arenaAutoWinner));
  }, [state.arenaAutoWinner]);
  useEffect(() => {
    localStorage.setItem('brainchat-criteria-mode', state.criteriaMode);
  }, [state.criteriaMode]);

  // Save active conversation to file when it changes
  useEffect(() => {
    if (!state._loaded) return;
    const active = state.conversations.find(c => c.id === state.activeConversationId);
    if (active && !state.isLoading) {
      debouncedSave(active);
    }
  }, [state.conversations, state.activeConversationId, state.isLoading, state._loaded]);

  const abortRequest = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const sendMessage = useCallback(async (text, images = []) => {
    const trimmed = text.trim();
    if (!trimmed && images.length === 0) return;

    const messageId = generateId();
    dispatch({ type: 'ADD_USER_MESSAGE', text: trimmed, images, messageId });

    if (!hasApiKey()) {
      dispatch({
        type: 'AI_ERROR',
        error: '请先点击左下角设置按钮配置 API Key。你可以在 Google AI Studio (aistudio.google.com) 免费获取。',
      });
      return;
    }

    const activeConvo = state.conversations.find(c => c.id === state.activeConversationId);
    const history = activeConvo ? (activeConvo.messages || []).filter(m => !m.isError) : [];

    // Resolve per-conversation system prompt (snapshot global default for new conversations)
    let convoSystemPrompt = activeConvo?.systemPromptContent || '';
    if (!convoSystemPrompt && !activeConvo?.systemPromptId) {
      // New conversation: snapshot current global system prompt
      const globalSp = getSettings().systemPrompt || '';
      if (globalSp) {
        convoSystemPrompt = globalSp;
        dispatch({ type: 'SET_CONVERSATION_SYSTEM_PROMPT', systemPromptId: '__global__', systemPromptContent: globalSp });
      }
    }

    // Create AbortController for this request
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    // --- Arena mode: parallel calls ---
    if (state.arenaMode && state.arenaModels.length > 0) {
      const initStreaming = {};
      state.arenaModels.forEach(m => { initStreaming[`${m.providerId}:${m.modelId}`] = { text: '', images: [], done: false, error: null }; });
      dispatch({ type: 'STREAMING_UPDATE', text: '__arena__', images: [] });

      // Collect results locally for judge use
      const localResults = {};
      // Build criteria prompt based on mode (only when prompt panel is enabled)
      const criteriaText = state.promptPanelEnabled && state.arenaCriteria.length > 0
        ? `请在回答时重点关注以下维度：\n${state.arenaCriteria.map(c => `- ${c}`).join('\n')}`
        : '';
      const contestantPrompt = state.criteriaMode === 'single' && criteriaText
        ? `${criteriaText}\n\n${trimmed}` : trimmed;
      const contestantCriteriaPrompt = state.criteriaMode === 'system' ? criteriaText : '';

      const promises = state.arenaModels.map(async (m) => {
        const key = `${m.providerId}:${m.modelId}`;
        try {
          const result = await sendToModel(
            m.providerId, m.modelId, history, contestantPrompt, images,
            (chunk) => dispatch({ type: 'ARENA_STREAMING_UPDATE', key, text: chunk.text, images: chunk.images }),
            { signal, criteriaPrompt: contestantCriteriaPrompt, systemPrompt: convoSystemPrompt },
          );
          localResults[key] = { text: result.text, error: null };
          dispatch({ type: 'ARENA_COMPLETE', key, text: result.text, images: result.images });
        } catch (err) {
          localResults[key] = { text: '', error: err.message || '请求失败' };
          dispatch({ type: 'ARENA_COMPLETE', key, error: err.message || '请求失败' });
        }
      });

      await Promise.allSettled(promises);

      // Save local results for re-judging
      const localResultsArray = state.arenaModels.map(m => {
        const key = `${m.providerId}:${m.modelId}`;
        return { key, modelName: m.modelName, providerName: m.providerName, text: localResults[key]?.text || '', error: localResults[key]?.error || null };
      });
      dispatch({ type: 'SET_ARENA_LOCAL_RESULTS', data: localResultsArray, question: trimmed });

      // Auto-save round to conversation as persistent message
      const roundId = Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
      const roundModels = state.arenaModels.map(m => {
        const key = `${m.providerId}:${m.modelId}`;
        return {
          providerId: m.providerId, modelId: m.modelId,
          modelName: m.modelName, providerName: m.providerName,
          text: localResults[key]?.text || '', error: localResults[key]?.error || null,
        };
      });
      dispatch({ type: 'ARENA_SAVE_ROUND', roundId, question: trimmed, models: roundModels });

      // --- Judge scoring (only auto-trigger when autoWinner is enabled) ---
      if (state.judgePanelEnabled && state.arenaAutoWinner && state.arenaJudges.length > 0) {
        // Create empty judge message first for progressive display
        const judgeMessageId = generateId();
        dispatch({ type: 'ARENA_CREATE_JUDGE_MSG', judgeMessageId, roundId, criteria: state.arenaCriteria, totalJudges: state.arenaJudges.length });

        // Run judges — each result appends progressively
        const { prompt, shuffleMap } = buildJudgePrompt(state.arenaModels, state.arenaCriteria, localResults, trimmed);
        const judgeResultsCollected = [];
        const judgePromises = state.arenaJudges.map(async (judge) => {
          try {
            const result = await sendToModel(judge.providerId, judge.modelId, [], prompt, [], null);
            const jr = { judgeName: judge.modelName, text: result.text, shuffleMap };
            judgeResultsCollected.push(jr);
            dispatch({ type: 'ARENA_JUDGE_RESULT', result: jr });
            dispatch({ type: 'ARENA_APPEND_JUDGE_RESULT', messageId: judgeMessageId, judgeResult: jr });
          } catch (err) {
            const jr = { judgeName: judge.modelName, text: `裁判评分失败: ${err.message}`, error: true, shuffleMap };
            judgeResultsCollected.push(jr);
            dispatch({ type: 'ARENA_JUDGE_RESULT', result: jr });
            dispatch({ type: 'ARENA_APPEND_JUDGE_RESULT', messageId: judgeMessageId, judgeResult: jr });
          }
        });
        await Promise.allSettled(judgePromises);
        dispatch({ type: 'ARENA_JUDGE_DONE' });

        // === Auto-select champion if enabled ===
        if (state.arenaAutoWinner && judgeResultsCollected.length > 0) {
          try {
            // Parse scores using same JSON format as ArenaJudgeCard.parseJudgeScores
            const parseScores = (text) => {
              try {
                let json = text;
                const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
                if (m) json = m[1];
                const parsed = JSON.parse(json.trim());
                if (parsed.scores && Array.isArray(parsed.scores)) return parsed.scores;
              } catch { /* fallback */ }
              return null;
            };

            // Compute average total score per model
            const modelTotals = {};
            const modelCounts = {};
            for (const jr of judgeResultsCollected) {
              if (jr.error) continue;
              const scores = parseScores(jr.text);
              if (!scores) continue;
              for (const s of scores) {
                const origIdx = jr.shuffleMap?.[s.player];
                if (origIdx === undefined || !state.arenaModels[origIdx]) continue;
                const m = state.arenaModels[origIdx];
                const key = `${m.providerId}:${m.modelId}`;
                if (typeof s.total === 'number') {
                  modelTotals[key] = (modelTotals[key] || 0) + s.total;
                  modelCounts[key] = (modelCounts[key] || 0) + 1;
                }
              }
            }
            // Find best model
            let bestKey = null, bestAvg = -1;
            for (const [key, total] of Object.entries(modelTotals)) {
              const avg = total / (modelCounts[key] || 1);
              if (avg > bestAvg) { bestAvg = avg; bestKey = key; }
            }
            if (bestKey) {
              const bestModel = state.arenaModels.find(m => `${m.providerId}:${m.modelId}` === bestKey);
              const bestResult = localResults[bestKey];
              if (bestModel && bestResult) {
                dispatch({
                  type: 'ARENA_SET_WINNER',
                  roundId,
                  winnerId: bestKey,
                  text: bestResult.text || '',
                  images: bestResult.images || [],
                  providerName: bestModel.providerName,
                  modelName: bestModel.modelName,
                });
              }
            }
          } catch (e) {
            console.error('Auto-select winner failed:', e);
          }
        }

        // Auto-save arena record
        try {
          const record = {
            id: Date.now().toString(36) + Math.random().toString(36).substring(2, 8),
            timestamp: new Date().toISOString(),
            question: trimmed,
            models: state.arenaModels.map(m => ({ providerId: m.providerId, modelId: m.modelId, providerName: m.providerName, modelName: m.modelName })),
            results: Object.values(localResults),
            judgeResults: judgeResultsCollected,
            criteria: state.arenaCriteria,
            judges: state.arenaJudges.map(j => ({ providerId: j.providerId, modelId: j.modelId, modelName: j.modelName })),
          };
          saveArenaRecord(record);
        } catch (e) {
          console.error('Failed to save arena record:', e);
        }
      }
      // Stay in isLoading=true state — user must pick a winner to continue
      return;
    }

    // --- Normal mode ---
    try {
      const { provider, model } = getActiveSelection();
      const providerName = provider?.name || '';
      const modelName = model?.name || '';
      // Build criteria prompt based on mode (only when prompt panel is enabled)
      const criteriaText = state.promptPanelEnabled && state.arenaCriteria.length > 0
        ? `请在回答时重点关注以下维度：\n${state.arenaCriteria.map(c => `- ${c}`).join('\n')}`
        : '';
      const normalPrompt = state.criteriaMode === 'single' && criteriaText
        ? `${criteriaText}\n\n${trimmed}` : trimmed;
      const normalCriteriaPrompt = state.criteriaMode === 'system' ? criteriaText : '';

      // --- Polling mode (pollingCount > 1) ---
      if (state.pollingCount > 1) {
        dispatch({ type: 'POLLING_RESET' });
        dispatch({ type: 'STREAMING_UPDATE', text: '__polling__', images: [] });

        const runOne = async (index) => {
          try {
            const controller = new AbortController();
            const result = await sendToGemini(
              history, normalPrompt, images,
              (chunk) => dispatch({ type: 'POLLING_STREAMING_UPDATE', index, text: chunk.text, images: chunk.images }),
              { signal: controller.signal, criteriaPrompt: normalCriteriaPrompt, systemPrompt: convoSystemPrompt },
            );
            dispatch({ type: 'POLLING_COMPLETE', index, text: result.text, images: result.images });
          } catch (err) {
            dispatch({ type: 'POLLING_ERROR', index, error: err.message || '请求失败' });
          }
        };

        if (state.pollingMode === 'parallel') {
          await Promise.all(Array.from({ length: state.pollingCount }, (_, i) => runOne(i)));
        } else {
          for (let i = 0; i < state.pollingCount; i++) {
            await runOne(i);
          }
        }
        // Stay in loading state — user picks a result via POLLING_SELECT action
        return;
      }

      // --- Normal single request ---
      const result = await sendToGemini(
        history,
        normalPrompt,
        images,
        (chunk) => { streamingTextRef.current = chunk.text; dispatch({ type: 'STREAMING_UPDATE', text: chunk.text, images: chunk.images, imageLoading: chunk.imageLoading }); },
        { signal, criteriaPrompt: normalCriteriaPrompt, systemPrompt: convoSystemPrompt },
      );
      abortRef.current = null;
      streamingTextRef.current = '';
      dispatch({ type: 'ADD_AI_MESSAGE', text: result.text, images: result.images, provider: providerName, model: modelName });

      // --- Title auto-summary ---
      const updatedConvo = state.conversations.find(c => c.id === state.activeConversationId);
      if (updatedConvo) {
        const allMessages = [...(updatedConvo.messages || []), { role: 'user', text: trimmed }, { role: 'assistant', text: result.text }];
        const totalChars = allMessages.reduce((sum, m) => sum + (m.text || '').length, 0);
        const lastSummaryAt = updatedConvo.lastTitleSummaryChars || 0;

        const shouldSummarize = totalChars >= 1000 && (
          lastSummaryAt === 0 ||
          Math.floor(Math.log10(totalChars)) > Math.floor(Math.log10(lastSummaryAt))
        );

        if (shouldSummarize) {
          summarizeTitle(allMessages).then(title => {
            if (title) {
              dispatch({ type: 'RENAME_CONVERSATION', id: state.activeConversationId, title });
              dispatch({ type: 'SET_TITLE_SUMMARY_CHARS', id: state.activeConversationId, chars: totalChars });
            }
          });
        }
      }
    } catch (err) {
      abortRef.current = null;
      if (err.name === 'AbortError') {
        // User aborted — save partial streaming text as message
        const { provider, model } = getActiveSelection();
        const partialText = streamingTextRef.current || '';
        if (partialText) {
          dispatch({ type: 'ADD_AI_MESSAGE', text: partialText + '\n\n⏹️ *已中止*', images: [], provider: provider?.name || '', model: model?.name || '' });
        } else {
          dispatch({ type: 'SET_LOADING', isLoading: false });
        }
        return;
      }
      const { provider, model } = getActiveSelection();
      console.error('Gemini API error:', err);
      dispatch({
        type: 'AI_ERROR',
        error: err.message || '请求失败，请检查 API Key 和网络连接。',
        provider: provider?.name || '',
        model: model?.name || '',
      });
    }
  }, [state.conversations, state.activeConversationId, state.arenaMode, state.arenaModels, state.arenaJudges, state.arenaCriteria, state.arenaAutoWinner, state.criteriaMode, state.pollingCount, state.pollingMode, state.promptPanelEnabled, state.judgePanelEnabled]);

  // Wrap dispatch to handle side effects (delete file, rename+save, pin+save, reorder+save)
  const wrappedDispatch = useCallback((action) => {
    if (action.type === 'DELETE_CONVERSATION') {
      apiDeleteConversation(action.id).catch(e => console.error('Delete failed:', e));
    }
    dispatch(action);
    // For pin/group changes, immediately save the target conversation
    if (action.type === 'TOGGLE_PIN' || action.type === 'SET_GROUP') {
      setTimeout(() => {
        const convo = state.conversations.find(c => c.id === action.id);
        if (convo) {
          const updated = { ...convo };
          if (action.type === 'TOGGLE_PIN') updated.pinned = !convo.pinned;
          if (action.type === 'SET_GROUP') updated.group = action.group;
          saveConversation(updated).catch(e => console.error('Save failed:', e));
        }
      }, 0);
    }
    // For reorder, save all affected conversations with their new sortIndex
    if (action.type === 'REORDER_CONVERSATION') {
      setTimeout(() => {
        state.conversations.forEach((c, i) => {
          saveConversation({ ...c, sortIndex: i }).catch(() => {});
        });
      }, 0);
    }
  }, [state.conversations]);

  if (initialLoading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text-tertiary)' }}>加载中...</div>;
  }

  // Regenerate judge evaluation for a persisted round
  const regenerateJudge = async (judgeMessageId, roundMessage) => {
    if (state.isLoading) return;
    if (!roundMessage || state.arenaJudges.length === 0 || state.arenaCriteria.length === 0) return;

    // Immediately clear old judge results
    dispatch({ type: 'ARENA_CLEAR_JUDGE_FOR_REGEN', messageId: judgeMessageId, totalJudges: state.arenaJudges.length });

    // Build localResults dict from round message models
    const localResults = {};
    (roundMessage.models || []).forEach(m => {
      localResults[`${m.providerId}:${m.modelId}`] = { text: m.text || '', error: m.error || null };
    });

    // Run judges — each result dispatches progressively via ARENA_JUDGE_RESULT
    // But we also need to append to the persisted judge message
    const { prompt, shuffleMap } = buildJudgePrompt(roundMessage.models || [], state.arenaCriteria, localResults, roundMessage.question || '');
    const judgePromises = state.arenaJudges.map(async (judge) => {
      try {
        const result = await sendToModel(judge.providerId, judge.modelId, [], prompt, [], null);
        const jr = { judgeName: judge.modelName, text: result.text, shuffleMap };
        dispatch({ type: 'ARENA_APPEND_JUDGE_RESULT', messageId: judgeMessageId, judgeResult: jr });
      } catch (err) {
        const jr = { judgeName: judge.modelName, text: `裁判评分失败: ${err.message}`, error: true, shuffleMap };
        dispatch({ type: 'ARENA_APPEND_JUDGE_RESULT', messageId: judgeMessageId, judgeResult: jr });
      }
    });
    await Promise.allSettled(judgePromises);
  };

  // Regenerate arena round — re-send to all contestants, update each as it finishes
  const regenerateRound = async (roundMessageId, roundMessage) => {
    if (state.isLoading) return;
    const question = roundMessage?.question;
    const models = roundMessage?.models;
    if (!question || !models || models.length === 0) return;

    // Immediately clear all model texts
    dispatch({ type: 'ARENA_CLEAR_ROUND_FOR_REGEN', messageId: roundMessageId });
    dispatch({ type: 'SET_LOADING', isLoading: true });

    const promises = models.map(async (m) => {
      const key = `${m.providerId}:${m.modelId}`;
      try {
        const result = await sendToModel(m.providerId, m.modelId, [], question, [], null);
        dispatch({ type: 'ARENA_UPDATE_ROUND_MODEL', messageId: roundMessageId, modelKey: key, text: result.text, error: null });
      } catch (err) {
        dispatch({ type: 'ARENA_UPDATE_ROUND_MODEL', messageId: roundMessageId, modelKey: key, text: '', error: err.message });
      }
    });
    await Promise.allSettled(promises);
    dispatch({ type: 'SET_LOADING', isLoading: false });
  };

  return (
    <ChatContext.Provider value={state}>
      <ChatDispatchContext.Provider value={{ dispatch: wrappedDispatch, sendMessage, abortRequest, regenerateJudge, regenerateRound }}>
        {children}
      </ChatDispatchContext.Provider>
    </ChatContext.Provider>
  );
}

export function useChat() {
  const state = useContext(ChatContext);
  if (!state) throw new Error('useChat must be inside ChatProvider');
  return state;
}

export function useChatDispatch() {
  const ctx = useContext(ChatDispatchContext);
  if (!ctx) throw new Error('useChatDispatch must be inside ChatProvider');
  return ctx.dispatch;
}

export function useSendMessage() {
  const ctx = useContext(ChatDispatchContext);
  if (!ctx) throw new Error('useSendMessage must be inside ChatProvider');
  return ctx.sendMessage;
}

export function useAbortRequest() {
  const ctx = useContext(ChatDispatchContext);
  if (!ctx) throw new Error('useAbortRequest must be inside ChatProvider');
  return ctx.abortRequest;
}

export function useActiveConversation() {
  const { conversations, activeConversationId } = useChat();
  return conversations.find(c => c.id === activeConversationId) || null;
}
