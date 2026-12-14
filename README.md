<p align="center">
  <img src="resources/icon.png" width="80" alt="追更小报的报童">
</p>

<h1 align="center">追更小报 · Episode Herald</h1>

<p align="center">
  <strong>追完第一季，让报童替你等第二季。</strong><br>
  定时检查你在追的红果短剧，发现新集或关联新季就通过 Windows 桌面或 QQ 提醒你。<br>
  无需登录红果账号 · 追更清单保存在本机
</p>

<p align="center">
  <a href="https://github.com/jellyrain/episode-herald/releases/latest"><strong>下载 Windows x64 版</strong></a> ·
  <a href="#开始追更">快速上手</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="https://github.com/jellyrain/episode-herald/issues">反馈问题</a>
</p>

> 追更小报是独立开发的第三方工具。访问红果接口仅供个人学习和研究，使用前请阅读[免责声明](#免责声明)。

![「我的追更」在顶部展示新增集数和可预约的新季，下方列出其余追更作品](docs/images/watchlist.png)

<p align="center"><em>「我的追更」· 墨金主题 · 演示数据</em></p>

## 第二季还没开播，也能追吗？

可以。把第一季加入追更，保留默认开启的「同时留意新季」。等红果把第二季列入同一系列，报童就会自动跟进，无需单独添加。

| 追更示例 | 你会收到的提醒 |
| --- | --- |
| 加入时第一季已有 60 集 | 只记下这 60 集，不发提醒 |
| 第二季开放预约 | **新季**　发现关联新季，红果手机端可预约，正在等待开播。 |
| 第二季开播，放出 6 集 | **新集**　新增 6 集，现有 6 集。 |
| 第二季又更新了 2 集 | **新集**　新增 2 集，现有 8 集。 |

同时追了很多部？在「我的追更」点 **有更新** 只看未读，点 **可预约** 看哪些剧有新季可约。预约和观看请前往红果手机端。

## 开始追更

1. **下载并打开。** 在[最新正式版](https://github.com/jellyrain/episode-herald/releases/latest)的 Assets 中选一个包。两种版本都要放在 **C 盘以外的可写目录**，例如 `D:\Apps\episode-herald`。
   - **免安装版** `*-portable.zip` 适合先试用。完整解压后，双击 `episode-herald.exe`。
   - **安装版** `*-setup.exe` 会创建桌面快捷方式。运行安装向导，选择安装目录。
2. **选剧。** 在「发现作品」搜剧名，点 **追更**。也可以逛排行榜，按真人剧、漫剧或 AI 剧筛选，勾选多部后点 **追更所选**。
3. **等提醒。** 默认每天 **09:00** 检查，桌面通知已开启。关掉窗口后，报童会留在系统托盘。电脑休眠或程序完全退出时，错过的检查会在唤醒或下次启动后补上。

错过桌面通知，可以在「更新记录」里按剧名查找。想在手机上收消息，可以[配置 QQ 机器人](docs/guide.md#推送)，把提醒发到私聊或群聊。

[调整检查时间](docs/guide.md#调度任务) · [管理追更清单](docs/guide.md#我的追更) · [备份与换机](docs/guide.md#本地数据与备份) · [升级软件](docs/guide.md#软件更新)

## 免责声明

追更小报与红果平台无官方关联，通过非官方 SDK [openhongguo](https://github.com/beilunyang/openhongguo) 匿名查询作品目录和分集信息，用于追踪新季、新集。应用不提供视频播放或下载功能。

通过本应用访问红果接口仅供个人学习和研究。请遵守适用法律及平台使用规则，禁止用于商业用途，包括对外提供收费查询服务。请勿批量采集平台数据或从事侵犯他人权益的活动。使用前请阅读 [openhongguo 的完整免责声明](https://github.com/beilunyang/openhongguo#免责声明)。

作品、封面和简介等内容的权利归各自权利人所有。查看或缓存这些内容不代表获得转载、再分发或商业使用的授权。

更新提醒依赖平台返回的数据，可能因接口变更、匿名访问限制或网络故障而延迟或遗漏。预约状态和具体上线时间请以红果平台为准。使用者应对自己的接口访问及内容使用行为负责。

## 开发与许可

<details>
<summary>从源码运行、测试和打包</summary>

追更小报基于 Electron、React 和 TypeScript。请在 Windows 的非 C 盘目录下开发，使用 [.node-version](.node-version) 指定的 Node.js 和 [package.json](package.json) 中指定的 pnpm 版本。已安装对应版本的 Node.js 时可跳过 `fnm` 命令。

```powershell
git clone https://github.com/jellyrain/episode-herald.git
cd episode-herald
fnm use --install-if-missing
pnpm install --frozen-lockfile
pnpm dev
```

- `pnpm test` 运行离线测试。
- `pnpm build` 检查类型并编译。
- `pnpm run build:win` 在 `dist/` 生成安装包、免安装 ZIP 和更新清单。

开发数据默认位于 `.local-data/`，Electron 和打包工具的下载缓存位于 `.build-cache/`。

新增侧栏页面时，在 [App.tsx](src/renderer/src/App.tsx) 的主内容区沿用现有页面的 `section` 容器，让标题和正文共同使用窗口的可用宽度。短输入框等控件可单独限宽。Windows 打包验收会在 900、1440 和 1920 像素宽度下检查各页面的内容边界。

</details>

追更小报的原创代码采用 [MIT 许可证](LICENSE)。随项目分发的第三方组件适用各自的许可证，相关署名见 [NOTICE](NOTICE)。
