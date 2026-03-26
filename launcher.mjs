import { spawn, execSync } from 'child_process';
import { createConnection } from 'net';
import { existsSync } from 'fs';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = 5173;
const CHROME_PATHS = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const PROFILE_DIR = process.env.TEMP + '\\gemini-chat-profile';

const chromePath = CHROME_PATHS.find(p => existsSync(p));
if (!chromePath) { console.error('Chrome not found!'); process.exit(1); }

// Start Vite via cmd /c (avoids shell:true deprecation)
console.log('[第二大脑] Starting server...');
const vite = spawn('cmd.exe', ['/c', 'npm', 'run', 'dev'], {
    cwd: __dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
});

vite.stdout.on('data', d => {
    const line = d.toString();
    if (line.includes('localhost')) console.log('[Vite]', line.trim());
});
vite.stderr.on('data', d => console.error('[Vite Error]', d.toString().trim()));

// Wait for port
function waitForPort(port, timeout = 30000) {
    const start = Date.now();
    return new Promise((resolve, reject) => {
        function tryConnect() {
            if (Date.now() - start > timeout) return reject(new Error('Server start timeout'));
            const sock = createConnection({ port, host: '127.0.0.1' }, () => {
                sock.destroy();
                resolve();
            });
            sock.on('error', () => setTimeout(tryConnect, 500));
        }
        tryConnect();
    });
}

try {
    await waitForPort(PORT);
    console.log('[第二大脑] Server ready!');

    console.log('[第二大脑] Opening app...');
    const chrome = spawn(chromePath, [
        `--app=http://localhost:${PORT}`,
        `--user-data-dir=${PROFILE_DIR}`,
        '--no-first-run',
        '--disable-default-apps',
    ], { stdio: 'ignore', detached: false });

    await new Promise(resolve => chrome.on('close', resolve));
    console.log('[第二大脑] Browser closed, stopping server...');
} catch (e) {
    console.error('[第二大脑] Error:', e.message);
} finally {
    try { process.kill(vite.pid); } catch { }
    try {
        execSync(`for /f "tokens=5" %a in ('netstat -aon ^| findstr ":${PORT}" ^| findstr "LISTENING"') do taskkill /f /pid %a`, { shell: 'cmd.exe', stdio: 'ignore' });
    } catch { }
    console.log('[第二大脑] Done!');
    process.exit(0);
}
