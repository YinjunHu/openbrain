import { execSync } from 'child_process';
import { writeFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tmpFile = join(__dirname, '_shortcut.ps1');
const projectDir = __dirname.replace(/\//g, '\\');

const script = `
$desktop = [Environment]::GetFolderPath('Desktop')

# Clean old shortcuts
Get-ChildItem $desktop -Filter '*.lnk' | Where-Object {
    $_.Name -match 'Gemini|绗簩|第二大脑'
} | Remove-Item -Force -ErrorAction SilentlyContinue

# Create new
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut("$desktop\\第二大脑.lnk")
$sc.TargetPath = "${projectDir}\\start.bat"
$sc.WorkingDirectory = "${projectDir}"
$sc.IconLocation = "${projectDir}\\public\\favicon.ico"
$sc.Description = "第二大脑 - AI 智能助手"
$sc.WindowStyle = 7
$sc.Save()
Write-Host "OK"
`;

// Write with UTF-8 BOM so PowerShell reads Chinese correctly
writeFileSync(tmpFile, '\uFEFF' + script, 'utf-8');

try {
    const out = execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${tmpFile}"`, { encoding: 'utf-8' });
    console.log(out.trim());
} catch (e) {
    console.error('Error:', e.message);
} finally {
    try { unlinkSync(tmpFile); } catch { }
}
