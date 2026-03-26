import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync, cpSync, statSync, renameSync } from 'fs';
import { join, resolve } from 'path';
import { execSync } from 'child_process';
import { getDataDir, setDataDir, getDefaultDataDir } from './config.mjs';

// Ensure data directory exists
function ensureDataDir() {
  const dir = getDataDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  migrateFilenames(dir);
}

// ─── Filename helpers ───

/** Sanitize title for use as filename (Windows-safe) */
function sanitizeFilename(title) {
  let name = (title || '未命名对话').trim();
  // Replace Windows-illegal chars: \ / : * ? " < > |
  name = name.replace(/[\\/:*?"<>|]/g, '_');
  // Replace control chars and leading/trailing dots/spaces
  name = name.replace(/[\x00-\x1f]/g, '');
  name = name.replace(/^[.\s]+|[.\s]+$/g, '');
  // Limit length (leave room for suffix and .md)
  if (name.length > 80) name = name.substring(0, 80).trim();
  return name || '未命名对话';
}

/** Find the .md file for a given conversation ID by scanning frontmatter */
function findFileById(id) {
  const dir = getDataDir();
  // Fast path: try legacy id-based filename first
  const legacyFile = `${id}.md`;
  if (existsSync(join(dir, legacyFile))) {
    return legacyFile;
  }
  // Scan all .md files for matching id in frontmatter
  const files = readdirSync(dir).filter(f => f.endsWith('.md'));
  for (const f of files) {
    try {
      const head = readFileSync(join(dir, f), 'utf-8').substring(0, 500);
      const idMatch = head.match(/^id:\s*(.+)$/m);
      if (idMatch && idMatch[1].trim() === id) return f;
    } catch { /* skip */ }
  }
  return null;
}

/** Find ALL .md files for a given conversation ID (for dedup cleanup) */
function findAllFilesById(id) {
  const dir = getDataDir();
  const results = [];
  const files = readdirSync(dir).filter(f => f.endsWith('.md'));
  for (const f of files) {
    try {
      const head = readFileSync(join(dir, f), 'utf-8').substring(0, 500);
      const idMatch = head.match(/^id:\s*(.+)$/m);
      if (idMatch && idMatch[1].trim() === id) results.push(f);
    } catch { /* skip */ }
  }
  return results;
}

/** Generate a unique title-based filename (handles duplicates) */
function titleToFilename(title, id, dir) {
  const base = sanitizeFilename(title);
  // Check if the filename is available (or already belongs to this ID)
  let candidate = `${base}.md`;
  const candidatePath = join(dir, candidate);
  if (!existsSync(candidatePath)) return candidate;
  // File exists — check if it's the same conversation
  try {
    const head = readFileSync(candidatePath, 'utf-8').substring(0, 500);
    const idMatch = head.match(/^id:\s*(.+)$/m);
    if (idMatch && idMatch[1].trim() === id) return candidate;
  } catch { /* ignore */ }
  // Duplicate title — append number
  for (let n = 2; n < 1000; n++) {
    candidate = `${base} (${n}).md`;
    const p = join(dir, candidate);
    if (!existsSync(p)) return candidate;
    try {
      const head = readFileSync(p, 'utf-8').substring(0, 500);
      const idMatch = head.match(/^id:\s*(.+)$/m);
      if (idMatch && idMatch[1].trim() === id) return candidate;
    } catch { /* ignore */ }
  }
  // Extreme fallback
  return `${base}_${id}.md`;
}

/** One-time migration: rename old ID-based filenames to title-based */
function migrateFilenames(dir) {
  try {
    const files = readdirSync(dir).filter(f => f.endsWith('.md'));
    for (const f of files) {
      // Only migrate files that look like random IDs (all lowercase alphanumeric)
      const basename = f.replace('.md', '');
      if (!/^[a-z0-9]+$/i.test(basename)) continue;
      try {
        const head = readFileSync(join(dir, f), 'utf-8').substring(0, 500);
        const idMatch = head.match(/^id:\s*(.+)$/m);
        const titleMatch = head.match(/^title:\s*(.+)$/m);
        if (!idMatch || !titleMatch) continue;
        const id = idMatch[1].trim();
        const title = titleMatch[1].trim();
        if (!title || title === '未命名对话') continue;
        const newFilename = titleToFilename(title, id, dir);
        if (newFilename !== f) {
          renameSync(join(dir, f), join(dir, newFilename));
        }
      } catch { /* skip individual files */ }
    }
  } catch { /* ignore migration errors */ }
}

// ─── MD ↔ JSON conversion ───

function parseFrontmatter(md) {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: md };
  const meta = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if (val === 'true') val = true;
    else if (val === 'false') val = false;
    meta[key] = val;
  }
  return { meta, body: match[2] };
}

function parseMessages(body, convoId) {
  const blocks = body.split(/\n---\n/).filter(b => b.trim());
  const messages = [];

  for (const block of blocks) {
    // Check for arena-round message
    const arenaRoundMatch = block.match(/^###\s+⚔️ 竞技场\s+<(\S+)\s*\|\s*([^>]+?)>/m);
    if (arenaRoundMatch) {
      const jsonMatch = block.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch) {
        try {
          const data = JSON.parse(jsonMatch[1]);
          messages.push({
            id: arenaRoundMatch[1],
            role: 'arena-round',
            timestamp: arenaRoundMatch[2].trim(),
            question: data.question || '',
            models: data.models || [],
            winnerId: data.winnerId || null,
            collapsed: data.collapsed || false,
          });
        } catch (e) { /* skip malformed */ }
      }
      continue;
    }

    // Check for arena-judge message
    const arenaJudgeMatch = block.match(/^###\s+⚖️ 裁判评分\s+<(\S+)\s*\|\s*([^>]+?)>/m);
    if (arenaJudgeMatch) {
      const jsonMatch = block.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch) {
        try {
          const data = JSON.parse(jsonMatch[1]);
          messages.push({
            id: arenaJudgeMatch[1],
            role: 'arena-judge',
            timestamp: arenaJudgeMatch[2].trim(),
            roundId: data.roundId || '',
            judges: data.judges || [],
            criteria: data.criteria || [],
            collapsed: data.collapsed || false,
          });
        } catch (e) { /* skip malformed */ }
      }
      continue;
    }

    // Regular user/assistant message
    const headerMatch = block.match(/^###\s+(👤 用户|🤖 AI)\s+<(\S+)\s*\|\s*([^|>]+?)(?:\s*\|\s*([^>]*))?>/m);
    if (!headerMatch) continue;

    const role = headerMatch[1].includes('用户') ? 'user' : 'assistant';
    const id = headerMatch[2];
    const timestamp = headerMatch[3].trim();
    const providerModel = headerMatch[4]?.trim() || '';
    const [provider, model] = providerModel.includes('/') ? providerModel.split('/', 2) : ['', providerModel];
    const isError = block.includes('⚠️');

    // Extract text (remove header line and image references)
    const lines = block.split('\n');
    const headerIdx = lines.findIndex(l => l.startsWith('### '));
    const contentLines = lines.slice(headerIdx + 1);

    const textLines = [];
    const images = [];

    for (const line of contentLines) {
      const imgMatch = line.match(/^!\[.*?\]\((.+?)\)$/);
      if (imgMatch) {
        const imgPath = imgMatch[1];
        // Load image from file as base64
        const absPath = resolve(getDataDir(), imgPath.replace(/^\.\//,  ''));
        if (existsSync(absPath)) {
          const buf = readFileSync(absPath);
          const ext = absPath.split('.').pop();
          const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/webp';
          images.push(`data:${mime};base64,${buf.toString('base64')}`);
        }
      } else {
        textLines.push(line);
      }
    }

    messages.push({
      id,
      role,
      text: textLines.join('\n').trim(),
      images,
      timestamp,
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
      ...(isError ? { isError: true } : {}),
    });
  }

  return messages;
}

function parseMd(filename) {
  const content = readFileSync(join(getDataDir(), filename), 'utf-8');
  const { meta, body } = parseFrontmatter(content);
  return {
    id: meta.id || filename.replace('.md', ''),
    title: meta.title || '未命名对话',
    createdAt: meta.createdAt || new Date().toISOString(),
    updatedAt: meta.updatedAt || new Date().toISOString(),
    pinned: meta.pinned === true,
    group: meta.group || '',
    sortIndex: meta.sortIndex != null ? Number(meta.sortIndex) : undefined,
    systemPromptId: meta.systemPromptId || '',
    systemPromptContent: meta.systemPromptContent ? meta.systemPromptContent.replace(/\\n/g, '\n') : '',
    messages: parseMessages(body, meta.id),
  };
}

function parseMdMeta(filename) {
  const content = readFileSync(join(getDataDir(), filename), 'utf-8');
  const { meta } = parseFrontmatter(content);
  return {
    id: meta.id || filename.replace('.md', ''),
    title: meta.title || '未命名对话',
    createdAt: meta.createdAt || new Date().toISOString(),
    updatedAt: meta.updatedAt || new Date().toISOString(),
    pinned: meta.pinned === true,
    group: meta.group || '',
    sortIndex: meta.sortIndex != null ? Number(meta.sortIndex) : undefined,
  };
}

function saveImageToFile(base64DataUrl, convoId, msgId, imgIdx) {
  // Parse data URL: data:image/png;base64,xxxx
  const match = base64DataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!match) return null;

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const data = Buffer.from(match[2], 'base64');
  const imgDir = join(getDataDir(), convoId);
  if (!existsSync(imgDir)) mkdirSync(imgDir, { recursive: true });

  const filename = `${msgId}_${imgIdx}.${ext}`;
  writeFileSync(join(imgDir, filename), data);
  return `./${convoId}/${filename}`;
}

function toMd(conversation) {
  const { id, title, createdAt, updatedAt, pinned, group, sortIndex, systemPromptId, systemPromptContent, messages } = conversation;

  // Frontmatter
  const fm = [
    '---',
    `id: ${id}`,
    `title: ${title}`,
    `createdAt: ${createdAt}`,
    `updatedAt: ${updatedAt}`,
    `pinned: ${!!pinned}`,
    group ? `group: ${group}` : null,
    sortIndex != null ? `sortIndex: ${sortIndex}` : null,
    systemPromptId ? `systemPromptId: ${systemPromptId}` : null,
    systemPromptContent ? `systemPromptContent: ${systemPromptContent.replace(/\n/g, '\\n')}` : null,
    '---',
  ].filter(Boolean).join('\n');

  // Messages
  const msgBlocks = (messages || []).map(msg => {
    // Arena round message
    if (msg.role === 'arena-round') {
      const header = `### ⚔️ 竞技场 <${msg.id} | ${msg.timestamp}>`;
      const data = JSON.stringify({
        question: msg.question,
        models: msg.models,
        winnerId: msg.winnerId,
        collapsed: msg.collapsed,
      });
      return `${header}\n\n\`\`\`json\n${data}\n\`\`\``;
    }

    // Arena judge message
    if (msg.role === 'arena-judge') {
      const header = `### ⚖️ 裁判评分 <${msg.id} | ${msg.timestamp}>`;
      const data = JSON.stringify({
        roundId: msg.roundId,
        judges: msg.judges,
        criteria: msg.criteria,
        collapsed: msg.collapsed,
      });
      return `${header}\n\n\`\`\`json\n${data}\n\`\`\``;
    }

    // Regular user/assistant message
    const roleLabel = msg.role === 'user' ? '👤 用户' : '🤖 AI';
    // AI messages include provider/model for traceability
    const metaParts = [msg.id, msg.timestamp];
    if (msg.role === 'assistant' && (msg.provider || msg.model)) {
      metaParts.push(`${msg.provider || ''}/${msg.model || ''}`);
    }
    const header = `### ${roleLabel} <${metaParts.join(' | ')}>`;

    const parts = [header, '', msg.text];

    // Save images and add references (user_ prefix for user-uploaded)
    if (msg.images && msg.images.length > 0) {
      parts.push('');
      const prefix = msg.role === 'user' ? 'user_' : '';
      msg.images.forEach((img, i) => {
        if (img.startsWith('data:')) {
          const relPath = saveImageToFile(img, id, `${prefix}${msg.id}`, i);
          if (relPath) parts.push(`![image](${relPath})`);
        } else {
          // Already a URL
          parts.push(`![image](${img})`);
        }
      });
    }

    return parts.join('\n');
  });

  return fm + '\n\n' + msgBlocks.join('\n\n---\n\n') + '\n';
}

// ─── API Route Handler ───

export function apiMiddleware(req, res, next) {
  ensureDataDir();

  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  // GET /api/conversations — list all (metadata only)
  if (req.method === 'GET' && path === '/api/conversations') {
    try {
      const files = readdirSync(getDataDir()).filter(f => f.endsWith('.md'));
      const convos = files.map(f => {
        try { return parseMdMeta(f); } catch { return null; }
      }).filter(Boolean);
      // Sort: pinned first, then by updatedAt desc
      convos.sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.updatedAt) - new Date(a.updatedAt);
      });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(convos));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // GET /api/conversations/:id — full conversation
  const getMatch = path.match(/^\/api\/conversations\/([^/]+)$/);
  if (req.method === 'GET' && getMatch) {
    const id = getMatch[1];
    const file = findFileById(id);
    if (!file) {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }
    try {
      const convo = parseMd(file);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(convo));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // PUT /api/conversations/:id — save/update
  const putMatch = path.match(/^\/api\/conversations\/([^/]+)$/);
  if (req.method === 'PUT' && putMatch) {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const convo = JSON.parse(body);
        convo.id = putMatch[1];
        const md = toMd(convo);
        const dir = getDataDir();
        // Determine new filename from title
        const newFilename = titleToFilename(convo.title, convo.id, dir);
        // Find and remove ALL old files with this ID (prevents duplicates)
        const oldFiles = findAllFilesById(convo.id);
        for (const oldFile of oldFiles) {
          if (oldFile !== newFilename) {
            try { rmSync(join(dir, oldFile)); } catch { /* ignore */ }
          }
        }
        writeFileSync(join(dir, newFilename), md, 'utf-8');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // DELETE /api/conversations/:id
  const delMatch = path.match(/^\/api\/conversations\/([^/]+)$/);
  if (req.method === 'DELETE' && delMatch) {
    const id = delMatch[1];
    try {
      const file = findFileById(id);
      if (file) rmSync(join(getDataDir(), file));
      // Also delete image directory (still uses ID)
      const imgDir = join(getDataDir(), id);
      if (existsSync(imgDir)) rmSync(imgDir, { recursive: true });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // GET /api/media — list all media files across conversations
  if (req.method === 'GET' && path === '/api/media') {
    try {
      const mediaItems = [];
      const files = readdirSync(getDataDir()).filter(f => f.endsWith('.md'));

      for (const f of files) {
        try {
          const meta = parseMdMeta(f);
          const convoId = meta.id;
          const imgDir = join(getDataDir(), convoId);
          if (!existsSync(imgDir)) continue;

          const imgFiles = readdirSync(imgDir).filter(name =>
            /\.(png|jpg|jpeg|webp|gif)$/i.test(name) && !name.startsWith('user_')
          );

          for (const imgFile of imgFiles) {
            mediaItems.push({
              url: `/api/media/${convoId}/${imgFile}`,
              filename: imgFile,
              conversationId: convoId,
              conversationTitle: meta.title,
              updatedAt: meta.updatedAt,
            });
          }
        } catch { /* skip broken conversations */ }
      }

      // Sort by date descending
      mediaItems.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(mediaItems));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // GET /api/media/:convoId/:filename — serve an image file
  const mediaMatch = path.match(/^\/api\/media\/([^/]+)\/([^/]+)$/);
  if (req.method === 'GET' && mediaMatch) {
    const [, convoId, filename] = mediaMatch;
    const filePath = join(getDataDir(), convoId, filename);
    if (!existsSync(filePath)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    const ext = filename.split('.').pop().toLowerCase();
    const mimeMap = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(readFileSync(filePath));
    return;
  }

  // --- Native folder picker (Windows) ---
  if (req.method === 'POST' && path === '/api/pick-folder') {
    try {
      const ps = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.FolderBrowserDialog
$f.Description = '选择资源库文件夹'
$f.ShowNewFolderButton = $true
if ($f.ShowDialog() -eq 'OK') { $f.SelectedPath } else { '' }
`.trim().replace(/\n/g, '; ');
      const result = execSync(`chcp 65001 >nul && powershell -NoProfile -Command "${ps}"`, { encoding: 'utf-8' }).trim();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ path: result || null }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // --- Providers API (read/write providers.json) ---

  const PROVIDERS_FILE = resolve(import.meta.dirname, '../../providers.json');

  // GET /api/providers — read providers config from local file
  if (req.method === 'GET' && path === '/api/providers') {
    res.setHeader('Content-Type', 'application/json');
    if (existsSync(PROVIDERS_FILE)) {
      try {
        const data = readFileSync(PROVIDERS_FILE, 'utf-8');
        res.end(data);
      } catch (e) {
        res.end(JSON.stringify(null));
      }
    } else {
      res.end(JSON.stringify(null));
    }
    return;
  }

  // PUT /api/providers — save providers config to local file
  if (req.method === 'PUT' && path === '/api/providers') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const providers = JSON.parse(body);
        writeFileSync(PROVIDERS_FILE, JSON.stringify(providers, null, 2), 'utf-8');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // --- Data Directory API ---

  // GET /api/datadir
  if (req.method === 'GET' && path === '/api/datadir') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ dataDir: getDataDir(), defaultDir: getDefaultDataDir() }));
    return;
  }

  // PUT /api/datadir — switch to a different directory (no copy)
  if (req.method === 'PUT' && path === '/api/datadir') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { dataDir } = JSON.parse(body);
        if (!dataDir) { res.statusCode = 400; res.end(JSON.stringify({ error: 'dataDir required' })); return; }
        const absPath = resolve(dataDir);
        if (!existsSync(absPath)) mkdirSync(absPath, { recursive: true });
        setDataDir(absPath);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, dataDir: absPath }));
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // POST /api/datadir/migrate — copy data to new dir then switch
  if (req.method === 'POST' && path === '/api/datadir/migrate') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { dataDir } = JSON.parse(body);
        if (!dataDir) { res.statusCode = 400; res.end(JSON.stringify({ error: 'dataDir required' })); return; }
        const absPath = resolve(dataDir);
        const oldDir = getDataDir();
        if (absPath === oldDir) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Same directory' })); return; }
        // Copy files from old dir to new dir
        if (!existsSync(absPath)) mkdirSync(absPath, { recursive: true });
        let copied = 0;
        const copyRecursive = (src, dest) => {
          const entries = readdirSync(src, { withFileTypes: true });
          if (!existsSync(dest)) mkdirSync(dest, { recursive: true });
          for (const entry of entries) {
            const srcPath = join(src, entry.name);
            const destPath = join(dest, entry.name);
            if (entry.isDirectory()) {
              copyRecursive(srcPath, destPath);
            } else {
              writeFileSync(destPath, readFileSync(srcPath));
              copied++;
            }
          }
        };
        const countFiles = (dir) => {
          let count = 0;
          for (const f of readdirSync(dir, { withFileTypes: true })) {
            count += f.isDirectory() ? countFiles(join(dir, f.name)) : 1;
          }
          return count;
        };
        const oldCount = countFiles(oldDir);
        copyRecursive(oldDir, absPath);
        if (copied < oldCount) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: `Verification failed: ${copied}/${oldCount} files copied` }));
          return;
        }
        setDataDir(absPath);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, dataDir: absPath, filesCopied: copied, oldDir }));
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // DELETE /api/datadir/old — delete old data directory
  if (req.method === 'DELETE' && path === '/api/datadir/old') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { oldDir } = JSON.parse(body);
        if (!oldDir || !existsSync(oldDir)) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Invalid oldDir' })); return; }
        // Safety: don't delete current data dir
        if (resolve(oldDir) === resolve(getDataDir())) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Cannot delete current data dir' })); return; }
        rmSync(oldDir, { recursive: true });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // POST /api/proxy — forward requests to external APIs to bypass CORS
  if (req.method === 'POST' && path === '/api/proxy') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { url, method = 'GET', headers = {}, body: reqBody } = JSON.parse(body);
        if (!url) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Missing url' })); return; }

        // Use dynamic import for node-fetch or native fetch
        const fetchOpts = { method, headers };
        if (reqBody && method !== 'GET') fetchOpts.body = typeof reqBody === 'string' ? reqBody : JSON.stringify(reqBody);

        const upstream = await fetch(url, fetchOpts);

        // Forward status and content-type
        res.statusCode = upstream.status;
        const ct = upstream.headers.get('content-type');
        if (ct) res.setHeader('Content-Type', ct);
        res.setHeader('Access-Control-Allow-Origin', '*');

        // Check if streaming response
        if (ct && ct.includes('text/event-stream')) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          // Pipe the stream
          const reader = upstream.body.getReader();
          const pump = async () => {
            while (true) {
              const { done, value } = await reader.read();
              if (done) { res.end(); break; }
              res.write(value);
            }
          };
          pump().catch(() => res.end());
        } else {
          const data = await upstream.arrayBuffer();
          res.end(Buffer.from(data));
        }
      } catch (e) {
        res.statusCode = 502;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  next();
}
