<template>
  <view class="fv-page">
    <file-viewer v-if="src" :src="src" :lang="lang" @ready="ready" @error="failed" />
  </view>
</template>

<script>
import FileViewer from '../../components/file-viewer/file-viewer.vue'
export default {
  components: { FileViewer },
  data() {
    return {src: '', lang: 'zh'}
  },
  onLoad() {
    this.getOpenerEventChannel().once('fileViewerOpen', ({src, lang}) => {
      this.lang = lang
      this.src = src
    })
  },
  onUnload() {
    this.getOpenerEventChannel().emit('fileViewerClose')
  },
  methods: {
    ready(data) { this.getOpenerEventChannel().emit('fileViewerReady', data) },
    failed(error) { this.getOpenerEventChannel().emit('fileViewerError', error) },
  },
}
</script>

<style scoped>
.fv-page {
  height: calc(100vh - var(--window-top, 0px) - var(--window-bottom, 0px));
}
</style>
