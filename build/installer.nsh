; Registers this per-user install as a Windows Default Apps candidate.
; ProgIds themselves are written by electron-builder's fileAssociations.
; This adds RegisteredApplications + Capabilities, which Windows 10/11
; require before the app shows up under 默认应用 as Windows Private Player.

!macro customInstall
  WriteRegStr HKCU "Software\RegisteredApplications" "Windows Private Player" "Software\Windows Private Player\Capabilities"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities" "ApplicationName" "Windows Private Player"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities" "ApplicationDescription" "个人视频播放器，不保留播放记录。"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities" "ApplicationIcon" "$appExe,0"

  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".mp4" "WindowsPrivatePlayer.mp4"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".mkv" "WindowsPrivatePlayer.mkv"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".mov" "WindowsPrivatePlayer.mov"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".webm" "WindowsPrivatePlayer.webm"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".avi" "WindowsPrivatePlayer.avi"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".wmv" "WindowsPrivatePlayer.wmv"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".m4v" "WindowsPrivatePlayer.m4v"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".flv" "WindowsPrivatePlayer.flv"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".mpeg" "WindowsPrivatePlayer.mpeg"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".mpg" "WindowsPrivatePlayer.mpg"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".ts" "WindowsPrivatePlayer.ts"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".m2ts" "WindowsPrivatePlayer.m2ts"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".3gp" "WindowsPrivatePlayer.3gp"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".ogv" "WindowsPrivatePlayer.ogv"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".vob" "WindowsPrivatePlayer.vob"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".m2v" "WindowsPrivatePlayer.m2v"
  WriteRegStr HKCU "Software\Windows Private Player\Capabilities\FileAssociations" ".asf" "WindowsPrivatePlayer.asf"

  ; Older builds used this shortcut name. Leave the current English shortcut in place.
  Delete "$DESKTOP\私密播放器.lnk"
  Delete "$SMPROGRAMS\私密播放器.lnk"
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "Windows Private Player"
  DeleteRegKey HKCU "Software\Windows Private Player"
!macroend
