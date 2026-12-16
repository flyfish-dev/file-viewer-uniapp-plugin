# File Viewer for uni-app

在 Vue 3 的 uni-app 页面预览文件。默认支持 PDF 和 DOCX，也可以按项目需要打包表格、演示文稿、图纸、压缩包等格式。把文件放在项目的 `static` 目录里，或在 H5 上让用户选一份本地文件。文档在当前设备上解析，不需要上传或跳转到系统阅读器。

[试用示例](https://uniapp.file-viewer.app/) · [下载插件和示例工程](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/releases/latest) · [反馈问题](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/issues)

## 接入

从 GitHub 版 0.1.0 升级时，用 `uni_modules/file-viewer` 替换旧的 `uni_modules/flyfish-fileviewer`，把 `<flyfish-fileviewer>` 改为 `<file-viewer>`。属性和事件不变。

用 HBuilderX 导入插件，或下载 Release 中的 `file-viewer-0.2.0.zip`，把压缩包里的 `uni_modules` 合并到项目根目录。CLI 工程放在 `src/` 下。保留插件内的 `static` 目录，里面有渲染器、PDF Worker、字体和许可。使用默认 easycom 配置即可，无需额外安装 npm 包。

把自己的文件放到 `static/guide.pdf`，在页面里写入以下代码。把文件名换成 `guide.docx` 即可预览 Word 文档。

```vue
<template>
  <view style="height: 80vh">
    <file-viewer src="/static/guide.pdf" @error="onError" />
  </view>
</template>

<script setup>
function onError({ message }) {
  uni.showToast({ title: message, icon: 'none' })
}
</script>
```

H5 还可以绑定一个浏览器 `File` 对象。只传入 `file` 或 `src` 其中一项。

```vue
<template>
  <button @click="choose">选择 PDF 或 DOCX</button>
  <view v-if="file" style="height: 70vh">
    <file-viewer :file="file" />
  </view>
</template>

<script setup>
import { shallowRef } from 'vue'
const file = shallowRef(null)
function choose() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.pdf,.docx'
  input.onchange = () => { file.value = input.files[0] || null }
  input.click()
}
</script>
```

## App 接入

普通 uni-app（Vue 3）建议单独开一个预览页。把下面这一项加入 `pages.json` 的 `pages` 数组。

```json
{
  "path": "uni_modules/file-viewer/pages/preview/preview",
  "style": { "navigationBarTitleText": "文档预览" }
}
```

```js
import { openFileViewer, fileViewerFormats } from '@/uni_modules/file-viewer/index.js'

if (fileViewerFormats.includes('pdf')) {
  openFileViewer({
    src: '/static/guide.pdf',
    onError: () => uni.showToast({ title: '无法打开文档', icon: 'none' })
  }).catch(() => {})
}
```

下载的文档请先由宿主保存到应用私有的 `_doc/file-viewer/` 目录，再传入例如 `_doc/file-viewer/guide.pdf`。文件的下载授权和清理由宿主管理。返回的 Promise 表示已打开页面。可选回调有 `onReady`、`onError`、`onClose`。App-vue 的 WebView 消息可能在退出时才送达，不能用作已读凭证。

**uni-app x** 可直接在原生页面内嵌组件。用 easycom 自动加载同名的 `.uvue` 文件，给父容器设置高度。当前只接受项目内 `/static/` 路径。

```html
<view style="height: 480px">
  <file-viewer src="/static/guide.pdf" />
</view>
```

两种 App 适配都通过内置 WebView 运行本地引擎。移动端建议从所需的几种格式开始。使用本地文件时，PDF 和 DOCX 会在阅读器线程内解析，较大的文件可能需要多等一会儿。

## 按格式打包

[DCloud 轻量包](https://ext.dcloud.net.cn/plugin?id=31519)预装 PDF 和 DOCX。[更多组合](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/releases/tag/v0.2.0)可直接下载，含 TXT、PDF、四种办公格式、七种常用格式和全量包。需要更多格式或只保留一种时，在本仓库的源码工程里生成定制包。最终项目直接使用生成的 `uni_modules/file-viewer`，无需安装构建工具。

```sh
npm ci
npm run setup:formats
npm run build:viewer -- --formats=pdf,docx,xlsx,pptx
npm run pack:plugin
```

在 `dist/profiles/<标识>/` 找到插件 ZIP。替换项目中的整个插件目录，避免旧引擎残留。日常开发建议把组合写进仓库根目录的 `file-viewer.config.json`，这样 `build:h5`、`build:app` 和 `dev:h5` 都会沿用同一份配置。命令行参数只影响这一次构建，也可以设置环境变量 `FILE_VIEWER_FORMATS`。

```json
{ "formats": ["pdf", "xlsx", "zip", "txt"] }
```

| 需求 | `formats` |
| --- | --- |
| 只看 PDF，无需安装扩展构建工具 | `["pdf"]` |
| Word、Excel、PPT 和 PDF | `["office", "pdf"]` |
| 文本、Markdown 和图片 | `["txt", "md", "@image"]` |
| 音视频与工程文件 | `["media", "engineering"]` |
| 全部格式，含可选和实验性渲染器 | `["all"]` |

可组合扩展名、预设（`lite`、`standard`、`office`、`engineering`、`media`）及 `@渲染器ID`。例如 `xlsx` 只放行该扩展名，`@spreadsheet-openxml` 允许同组的 XLS、CSV 等。压缩包内的文件也要单独选中。未知名称或空列表会中止构建。

`static/formats.json` 列出当前包可选的扩展名。选择时写 `input.accept = profile.formats.map(x => '.' + x).join(',')`，其中 `profile` 从插件的 `static/formats.json` 导入。请勿手改生成清单。组件会再次校验实际文件名。共享同一解析器的格式可能使用相同的代码块，打包时按渲染器和资源组裁剪，打开文档时再加载对应模块。全量配置会显著增大包体，媒体能否播放还取决于系统解码器。

## 参数和事件

| 名称 | 用法 |
| --- | --- |
| `src` | 项目内的 `/static/…` 文件路径。拒绝外部 URL、路径穿越、查询参数和片段。 |
| `file` | H5 的 File 对象。支持重新选文件切换预览。 |
| `lang` | 阅读提示语，`zh`（默认）或 `en`。 |
| `confirm-reading` | 默认关闭。开启后，在预览底部显示“我已阅读”。 |
| `@ready` | 渲染器已挂载，参数为 `{ format }`。 |
| `@error` | 文件或预览失败，参数为 `{ message }`。 |
| `@request-confirmation` | 用户点击“我已阅读”，参数为 `{ format }`。是否确认和保存由宿主决定。 |

## 支持范围

- 单个文件最大 32 MiB。请使用可信文件，受密码保护、损坏或过于复杂的文件可能无法预览。旧版 DOC 需选择 `doc` 或 `office`。扩展名可选不代表每种内容或设备都已验证。
- **Vue 3 H5** 支持静态文件和选取本地文件。网页需通过 HTTP(S) 提供，同源部署阅读器。服务端将 `.mjs` 作为 JavaScript、`.wasm` 作为 `application/wasm` 返回，允许本站 iframe 和 Worker。应用首次加载需要取得静态资源，插件不提供断网缓存。
- **App-vue 和 uni-app x** 提供免费适配。使用 HBuilderX 5.07 标准基座测试。uni-app x 在 Android 16、iOS 18.4 模拟器中打开了 PDF、DOCX、XLSX 和 PPTX 样例。App-vue 已在 iOS 模拟器验证独立页面。请用实际文件在目标真机上测试，特别是依赖 Worker、WASM 或音视频解码的格式。
- 不支持 Vue 2、nvue 和小程序。插件不申请系统权限，不采集用户信息。宿主应用及调试基座的权限由其自身配置决定。

## 许可

插件、格式选配和 App 适配免费。商业 Office 引擎需[单独授权](https://dev.flyfish.group/shop)，价格面议。公开下载包不含商业引擎。

适配代码采用 Apache-2.0。使用 File Viewer 3.4.1 公开渲染器。分发时请保留 `LICENSE`、`NOTICE.md` 和完整的 `static` 目录，包括第三方许可、源码提供说明和旧版 PPT 的内置水印。

## 从源码运行

仓库提供组件源码和示例工程，生成的引擎文件在 Release 附件中。直接下载 GitHub 自动生成的源码包时，请先构建。示例采用 Vue 3，使用 Node 24 和 npm。

```sh
npm ci
npm test
npm run build:h5
npm run build:app
npm run check:build
CHROMIUM=/path/to/chromium npm run test:browser
CHROMIUM=/path/to/chromium npm run test:bridge
npm run pack:plugin
```

默认构建还会生成 `file-viewer-uniapp-x-example-0.2.0.zip`。用 HBuilderX 打开解压后的项目，选择 Android 或 iOS 标准基座，依次打开 PDF、DOCX，再切回 PDF。确认能看到报告、正文和页数。自选格式请先执行 `npm run setup:formats` 和 `npm run test:formats`。

运行 `npm run dev:h5` 可在本机试用。DCloud 编译器依赖 Vite 5.2.8，请勿将开发服务器暴露到公网。正式环境仅部署静态资源。示例没有配置真实应用 ID 和签名，打包原生 App 时请使用自己的 DCloud 账号与证书。

## English

The default Vue 3 plugin previews PDF and DOCX. To build a custom plugin from source, run `npm ci`, `npm run setup:formats`, `npm run build:viewer -- --formats=pdf,xlsx,pptx` and `npm run pack:plugin`. Use `--formats=all` to include optional and experimental formats. Only the selected engines and their shared dependencies are packaged. The browser loads them as files open. Grab the plugin ZIP from [Releases](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/releases/latest), merge `uni_modules` into the project root (`src` for CLI projects), and use the example above. On H5, pass a local File or a project static path. The reader loads the matching engine on demand and does not upload documents. Use the dedicated page for App-vue or the inline component for uni-app x. Both free adapters run the bundled renderer in a local WebView. Our native checks use simulators. Test your files on your target devices. The commercial Office engine requires a separate license. Contact us for pricing.

The sample keeps reading requests separate from confirmation. Opening a document or going back never completes a course. To see the flow, open either sample, select **I have finished reading**, go back, then confirm in the host.
