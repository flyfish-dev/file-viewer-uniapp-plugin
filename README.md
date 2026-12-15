# File Viewer for uni-app

在 Vue 3 的 uni-app 页面里打开 PDF 和 DOCX。把文件放在项目的 `static` 目录里，或在 H5 上让用户选一份本地文件。文档在当前设备上解析，不需要上传或跳转到系统阅读器。

[试用示例](https://uniapp.file-viewer.app/) · [下载插件和示例工程](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/releases/latest) · [反馈问题](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/issues)

## 接入

从 GitHub 版 0.1.0 升级时，用 `uni_modules/file-viewer` 替换旧的 `uni_modules/flyfish-fileviewer`，把 `<flyfish-fileviewer>` 改为 `<file-viewer>`。属性和事件不变。

用 HBuilderX 导入插件，或下载 Release 中的 `file-viewer-0.1.1.zip`，把压缩包里的 `uni_modules` 合并到项目根目录。CLI 工程放在 `src/` 下。保留插件内的 `static` 目录，里面有渲染器、PDF Worker、字体和许可。使用默认 easycom 配置即可，无需额外安装 npm 包。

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

- 单个 PDF 或 DOCX 最大 32 MiB。请使用可信文件，受密码保护、损坏或过于复杂的文件可能无法预览。旧版 DOC 及其他格式不在此版本范围内。
- **Vue 3 H5** 支持静态文件和选取本地文件。网页需通过 HTTP(S) 提供，同源部署阅读器。服务端将 `.mjs` 作为 JavaScript、`.wasm` 作为 `application/wasm` 返回，允许本站 iframe 和 Worker。应用首次加载需要取得静态资源，插件不提供断网缓存。
- **App-vue** 仅提供内置 WebView 的静态文件接入示例。资源已通过编译校验，Android、iOS 真机未验收。建议使用独立页面，WebView 会覆盖页面，消息可能在退出时才送达。请单独验证 Worker、文件访问和返回事件。详见 [DCloud web-view 文档](https://uniapp.dcloud.net.cn/component/web-view.html)。
- 当前未支持 Vue 2、nvue、小程序、uni-app x。组件不会收集数据、保存阅读记录或申请系统权限，接入方自行处理业务授权和持久化。

## 许可

适配代码采用 Apache-2.0。File Viewer 3.4.1 的 PDF 和 Word 渲染器分别按需加载。依赖版本、第三方声明和 PDF 资源许可随插件提供，分发请保留 `LICENSE`、`NOTICE.md`、`static/licenses` 与 `static/pdf`。

## 从源码运行

仓库提供组件源码和示例工程，生成的引擎文件在 Release 附件中。直接下载 GitHub 自动生成的源码包时，请先构建。示例采用 Vue 3，使用 Node 24 和 npm。

```sh
npm ci
npm test
npm run build:h5
npm run build:app
npm run check:build
CHROMIUM=/path/to/chromium npm run test:browser
npm run pack:plugin
```

运行 `npm run dev:h5` 可在本机试用。DCloud 编译器依赖 Vite 5.2.8，请勿将开发服务器暴露到公网。正式环境仅部署静态资源。示例没有配置真实应用 ID 和签名，打包原生 App 时请使用自己的 DCloud 账号与证书。

## English

Preview PDF and DOCX in a Vue 3 uni-app project. Grab the plugin ZIP from [Releases](https://github.com/flyfish-dev/file-viewer-uniapp-plugin/releases/latest), merge `uni_modules` into the project root (`src` for CLI projects), and use the example above. On H5, pass a local File or a project static path. The reader loads the matching engine on demand and does not upload documents. The App-vue static-file example has been compiled, but has not been qualified on physical devices. Mini programs, nvue, Vue 2 and uni-app x are outside this release.

The sample keeps reading requests separate from confirmation. Opening a document or going back never completes a course. To see the flow, open either sample, select **I have finished reading**, go back, then confirm in the host.
