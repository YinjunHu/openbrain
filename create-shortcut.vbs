Set WshShell = CreateObject("WScript.Shell")
Set Shortcut = WshShell.CreateShortcut(WshShell.SpecialFolders("Desktop") & "\Gemini Chat.lnk")
Shortcut.TargetPath = "c:\Users\Administrator\.gemini\antigravity\playground\harmonic-kilonova\start.bat"
Shortcut.WorkingDirectory = "c:\Users\Administrator\.gemini\antigravity\playground\harmonic-kilonova"
Shortcut.IconLocation = "shell32.dll,14"
Shortcut.Description = "启动 Gemini Chat"
Shortcut.Save
WScript.Echo "桌面快捷方式已创建！"
