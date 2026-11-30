# Windows Private Player

个人用的 Windows 视频播放器。界面是简体中文。它只负责把当前这个视频播出来：不记最近播放，不记看到哪里，也不把路径、进度、音量或倍速写进磁盘、localStorage 或注册表。

需要转码时，解码在本机完成。视频不会上传。

## 环境

- Windows 10 或 Windows 11，64 位
- Node.js 20 或更新版本

安装包要在 Windows 上打包。`ffmpeg-static` 会按当前系统下载二进制；在别的系统上打包，安装包里会是错误的 ffmpeg。

开发时也可以在 macOS 或 Linux 上执行 `npm run dev`，用来看界面和播放本机文件。文件关联和安装包仍然以 Windows 上的 `npm run dist` 为准。

## 安装依赖

在项目目录打开终端：

```powershell
cd "C:\projects-claude\Windows Private Player"
npm install
```

如果下载 npm 包很慢，可以改用镜像后再安装：

```powershell
npm config set registry https://registry.npmmirror.com
npm install
```

`ffmpeg-static` 有时还会从 GitHub 拉二进制。这一步失败时，播放 MP4 / WebM 等浏览器能直接解的文件仍然可以，MKV、AVI、WMV 等需要转码的格式会提示缺少解码组件。可以自己准备一个 Windows 版 `ffmpeg.exe`，然后任选一种方式：

- 放到 `vendor\ffmpeg.exe`
- 或设置环境变量 `WPP_FFMPEG` 指向那个 `ffmpeg.exe`

开发时播放器也会使用这个路径。打包时 `npm run dist` 会把它放进安装包。

## 开发运行

```powershell
npm run dev
```

会启动桌面窗口，并在 `http://127.0.0.1:43123` 提供界面。用浏览器打开这个地址只能看界面，不能打开本机视频。

常用方式：

- 窗口里的「打开视频」，或按 `Ctrl+O`
- 把视频拖进窗口
- 开发时也可以在启动后从资源管理器把文件拖进去

打开新文件时，如果正在播别的视频，会换成新文件，并从开头播放。没有播放列表。

检查类型和播放逻辑：

```powershell
npm test
npm run typecheck
```

## 打包安装

在 Windows 上执行：

```powershell
npm run dist
```

这个命令会先编译，再把 `ffmpeg.exe` 放进安装资源，然后用 electron-builder 打 NSIS 安装包。完成后在：

```text
release\WindowsPrivatePlayer-Setup-1.0.9.exe
```

安装包只出现在项目的 `release` 目录里，不会被复制到桌面。已经装过旧版本的话，直接安装 1.0.9 即可覆盖升级。

双击安装。安装程序可以选择目录，默认是当前用户，不需要管理员。安装完成后，桌面和开始菜单都会有名为 Windows Private Player 的快捷方式。如果以前装过把快捷方式写成「私密播放器」的版本，升级时会删掉那个旧图标，并留下 Windows Private Player。

安装包没有代码签名。Windows 可能会用 SmartScreen 提示未知发布者，选择「仍要运行」即可。这是个人本地应用。

只想看未打包的程序目录时：

```powershell
npm run dist:dir
```

## 设为默认播放器

安装程序会登记这些扩展名：mp4、mkv、mov、webm、avi、wmv、m4v、flv、mpeg、mpg、ts、m2ts、3gp、ogv、vob、m2v、asf。同时会写入 `HKCU\Software\RegisteredApplications` 和 `Capabilities\FileAssociations`，这样 Windows 10/11 的「默认应用」列表里能看到 Windows Private Player。

安装后打开播放器，点标题栏的齿轮，再点「一键设为默认播放器」。它会先记下这些视频格式当前的默认播放器，再把当前用户的默认打开方式设为 Windows Private Player，一般不用再逐个格式确认。如果当时已经是本播放器，不会用自己覆盖那条记录。点「恢复系统默认播放器」会按记录改回去。没有记录时（例如以前的 1.0.5 或 1.0.6 直接设过默认），会去掉本播放器写入的用户选择，交回系统原来的打开方式。这不是 Windows 公开的做法，系统更新后可能失效。只要查询到的处理程序符合这次操作，按钮就显示成功，不会再打开「默认应用」。如果没有生效，按钮会打开「默认应用」页面，并说明没有成功。检查记录写在 `%LOCALAPPDATA%\Windows Private Player\default-app-check.log`，原来的播放器记在同目录的 `default-app-snapshot.json`。成功时的界面不会显示这些文件。

开发运行（`npm run dev`）不会改系统默认应用。请先安装打包后的 1.0.9。

也可以手动打开「设置 → 应用 → 默认应用」，搜索 Windows Private Player。资源管理器里还可以右键视频 →「打开方式」→「选择其他应用」→ Windows Private Player → 勾选「始终使用此应用」。

设好之后，双击这些视频会启动本播放器。如果播放器已经开着，新文件会替换当前视频，并从开头播放。

## 能播什么

可以直接播的常见文件：H.264 / VP8 / VP9 / AV1 的 MP4、M4V、MOV、WebM，以及常见的 AAC、MP3、Opus 音轨。这类文件保持原始分辨率，拖动进度是即时的。

其他容器或编码（例如很多 MKV、AVI、WMV、HEVC）会在本机用 ffmpeg 转成播放器能解的流。转码时宽度最高 1920，用来保证能跟上播放；开始前可能停顿一下。进度条仍然可用，松手后从新的位置重新解码。

悬停或按住拖动进度条时，进度条和圆点都会马上变大，指针上方显示时间和一帧小图。小图跟着指针走；播放画面不会为了预览来回跳，松手后才跳到那个位置。指针离开进度条后，预览消失，进度条恢复原来的大小。小图只留在内存里。

打不开时会说明原因：文件不存在、里面没有视频，或编码不受支持、文件损坏。

## 快捷键

| 按键 | 作用 |
| --- | --- |
| 空格 | 播放 / 暂停 |
| ← / → | 后退 / 前进 10 秒 |
| ↑ / ↓ | 音量加减 |
| M | 静音 |
| F 或 F11 | 全屏 |
| Esc | 退出全屏。倍速面板开着时，先关掉面板 |
| Ctrl+O | 打开文件 |

左右方向键始终快进或快退 10 秒，进度条、音量或倍速滑块正被选中时也一样，不会只把滑块挪一小步。播放和暂停时都可以用。到头或到尾时停在视频两端。

点画面播放或暂停，双击画面进入或退出全屏。滚轮调节音量。

倍速是一条连续滑块，范围 0.1× 到 4.0×，不是只有几个固定挡。靠近 1.0× 时会吸过去，面板里也可以直接点 0.5、1.0、1.25、1.5、2.0，或按「回到 1.0×」。音量和倍速只留在这一次打开的窗口里，关掉就忘。

## 隐私

播放器不保存：

- 最近文件
- 观看历史
- 某个视频的播放进度
- 某个视频的音量或倍速
- 进度条预览图，或按视频路径保存的缩略图

每次打开一个视频都从 0 秒开始。界面上看到的当前文件名只存在于这一次播放，不会写成列表。

Electron 运行时需要一个临时目录。它放在系统临时文件夹里，退出时删掉，里面不记录你打开过哪些视频。

唯一会把视频路径写到磁盘上的操作，是你自己点「总结视频」。那是交给旁边的 Grok Bot 员工的任务单，不是播放历史。播放器之后不会再读这些文件，也不会在界面里列出它们。

Windows 自己的「打开文件」对话框，有时会把你选中的文件放进系统的「最近使用的项目」。那是系统对话框的行为，播放器没有最近列表。

安装程序写入的注册表，只用来登记文件关联和卸载信息，不记录播放进度。

## 总结视频

播放器里没有本地模型，也不会编一段假的总结。

当前有视频时，点「总结视频」会写一个 JSON 任务文件，并显示：

> 正在生成总结，完成后会放到桌面

报告由 Grok Bot 员工「视频总结」稍后写到桌面。还没打开视频时，会提示「请先打开一个视频」。

任务目录：

```text
%APPDATA%\Windows Private Player\summary-jobs\
```

在 Windows 上通常是：

```text
C:\Users\你的用户名\AppData\Roaming\Windows Private Player\summary-jobs\
```

每个任务一个文件，文件名是任务 id，例如 `2f1c0e4a-0b7a-4f1e-9c2d-6a5b4c3d2e1f.json`。内容只有路径和元数据，没有视频副本。编码是 UTF-8。

### 任务文件格式

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `version` | `1` | 格式版本，方便以后接 Grok Bot |
| `id` | 字符串 | UUID，也是文件名 |
| `videoPath` | 字符串 | 视频的绝对路径 |
| `fileName` | 字符串 | 文件名，不含目录 |
| `durationSeconds` | 数字或 `null` | 时长（秒）。读不到时长时是 `null` |
| `timestampSeconds` | 数字 | 按下按钮时的播放位置（秒），从开头算起 |
| `createdAt` | 字符串 | 写入时间，ISO 8601 |

示例：

```json
{
  "version": 1,
  "id": "2f1c0e4a-0b7a-4f1e-9c2d-6a5b4c3d2e1f",
  "videoPath": "D:\\影片\\示例.mkv",
  "fileName": "示例.mkv",
  "durationSeconds": 3720.5,
  "timestampSeconds": 128.2,
  "createdAt": "2026-11-27T21:40:00.000Z"
}
```

员工「视频总结」之后可以监视 `summary-jobs`。读到新的 JSON 后，用其中的绝对路径处理原文件，再把报告放到桌面。播放器不上传视频，也没有云端后端。处理完的任务文件可以由员工自己删除；播放器不会把它显示成历史记录。

在 macOS / Linux 上开发时，同样的目录位于 Electron 的 appData 下，一般是：

```text
~/.config/Windows Private Player/summary-jobs/
```

## 常见问题

**安装之后双击视频没有用本播放器。**  
文件关联已经登记，但 Windows 仍要你在「默认应用」里确认一次。见上面的步骤。

**MKV 或 WMV 提示缺少解码组件。**  
打包时没有找到 `ffmpeg.exe`。把 Windows 版 ffmpeg 放到 `vendor\ffmpeg.exe`，重新执行 `npm run dist` 并安装新的包。

**转码时风扇转得比较响。**  
正常。浏览器解不了的编码会在本机即时转换，只影响这一次播放，不会留下转码文件。

**卸载会不会删掉还没处理的总结任务？**  
不会。任务不在安装目录里，安装程序也没有把这个目录标成随卸载删除。
