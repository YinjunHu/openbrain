// Storage service — communicates with /api/conversations endpoints

const API = '/api/conversations';

/** Fetch all conversations (metadata only, no messages) */
export async function fetchConversations() {
    const res = await fetch(API);
    if (!res.ok) throw new Error('Failed to fetch conversations');
    return res.json(); // [{ id, title, createdAt, updatedAt, pinned }]
}

/** Fetch a full conversation with messages */
export async function fetchConversation(id) {
    const res = await fetch(`${API}/${id}`);
    if (!res.ok) throw new Error('Failed to fetch conversation');
    return res.json();
}

/** Save/update a conversation (creates MD + image files) */
export async function saveConversation(conversation) {
    const res = await fetch(`${API}/${conversation.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(conversation),
    });
    if (!res.ok) throw new Error('Failed to save conversation');
}

/** Delete a conversation and its images */
export async function deleteConversation(id) {
    const res = await fetch(`${API}/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete conversation');
}
