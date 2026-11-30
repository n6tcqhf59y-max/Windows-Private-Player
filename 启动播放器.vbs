' Double-click to launch Windows Private Player with NO console window.
' (Content kept ASCII-only: wscript reads .vbs as ANSI and chokes on UTF-8 Chinese.)
' Already running? The app holds a single-instance lock and focuses the existing window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")

appDir  = fso.GetParentFolderName(WScript.ScriptFullName)
elecExe = appDir & "\node_modules\electron\dist\electron.exe"
mainJs  = appDir & "\dist-electron\main.js"

If Not fso.FileExists(elecExe) Then
    MsgBox "electron.exe not found. Dependencies are missing." & vbCrLf & elecExe, 48, "Launch failed"
    WScript.Quit 1
End If

If Not fso.FileExists(mainJs) Then
    MsgBox "The app has not been built yet. Run 'npm run build' in the project folder first." & vbCrLf & mainJs, 48, "Launch failed"
    WScript.Quit 1
End If

sh.CurrentDirectory = appDir
' arg2 = 1 (SW_SHOWNORMAL), not 0: passing 0 can keep the window hidden.
extra = ""
For Each a In WScript.Arguments
    extra = extra & " """ & a & """"
Next
sh.Run """" & elecExe & """ """ & appDir & """" & extra, 1, False
