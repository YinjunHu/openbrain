$desktop = [Environment]::GetFolderPath('Desktop')

# Remove old shortcuts
Remove-Item "$desktop\Gemini Chat.lnk" -Force -ErrorAction SilentlyContinue
Remove-Item "$desktop\Gemini Chat.url" -Force -ErrorAction SilentlyContinue
Write-Host "Old shortcuts removed"

# Create new shortcut
$projectDir = 'e:\Aicode\project\brainchat'
$batPath = Join-Path $projectDir 'start.bat'
$icoPath = Join-Path $projectDir 'public\favicon.ico'
$shortcutPath = Join-Path $desktop '第二大脑.lnk'

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = $batPath
$sc.WorkingDirectory = $projectDir
$sc.IconLocation = $icoPath
$sc.Description = '第二大脑 - AI 智能助手'
$sc.WindowStyle = 7
$sc.Save()

Write-Host "New shortcut created: $shortcutPath"
