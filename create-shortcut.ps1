$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$batPath = Join-Path $projectDir 'start.bat'
$icoPath = Join-Path $projectDir 'public\favicon.ico'
$desktopPath = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopPath '第二大脑.lnk'

# Remove old shortcut
if (Test-Path $shortcutPath) { Remove-Item $shortcutPath -Force }

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = $batPath
$sc.WorkingDirectory = $projectDir
$sc.IconLocation = $icoPath
$sc.Description = '第二大脑 - AI 智能助手'
$sc.WindowStyle = 7
$sc.Save()

Write-Host "Done: $shortcutPath"
