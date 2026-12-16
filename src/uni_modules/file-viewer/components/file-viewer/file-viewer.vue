<template>
  <view class="fv-host">
    <text v-if="failed" class="fv-error" role="alert">{{ errorText }}</text>
    <!-- #ifdef H5 -->
    <iframe
      v-else-if="url"
      :key="session"
      ref="frame"
      :src="url"
      class="fv-reader"
      :title="title"
      referrerpolicy="no-referrer"
      @error="fail"
    />
    <!-- #endif -->
    <!-- #ifdef APP-PLUS -->
    <web-view
      v-else-if="url"
      :key="session"
      :src="url"
      :update-title="false"
      @message="onNativeMessage"
    />
    <!-- #endif -->
  </view>
</template>

<script setup>
import profile from '../../static/formats.json'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  MAX_BYTES,
  privatePath,
  staticPath,
  formatOf,
  notice,
  checkFrame,
  envelope,
} from '../../protocol.js'

// #ifdef APP-PLUS
import { openAndroidReader } from '../../app-android.js'
let closeAndroid
// #endif
const props = defineProps({
  src: { type: String, default: '' },
  file: { type: Object, default: null },
  confirmReading: Boolean,
  lang: { type: String, default: 'zh' },
})
const emit = defineEmits(['ready', 'error', 'request-confirmation'])
const frame = ref(null),
  url = ref(''),
  failed = ref(false),
  title = ref('')
const errorText = computed(() =>
  props.lang === 'en'
    ? 'Cannot preview this file. Check the included formats, file path and 32 MiB limit.'
    : '无法预览，请检查是否已打包该格式、路径是否正确，或文件是否超过 32 MiB。',
)
let session,
  format,
  sequence = 0,
  ready,
  requested,
  delivered
function fail() {
  if (failed.value) return
  failed.value = true
  url.value = ''
  emit('error', { message: errorText.value })
}
function open() {
  // #ifdef APP-PLUS
  closeAndroid?.()
  // #endif
  session = Date.now().toString(36) + '-' + (++sequence).toString(36)
  ready = requested = delivered = failed.value = false
  let src = staticPath(props.src, profile.formats)
  // #ifdef APP-PLUS
  src ||= privatePath(props.src, profile.formats)
  // #endif
  title.value = props.file ? props.file.name : props.src.split('/').pop()
  format = formatOf(title.value, profile.formats)
  if (!format || (props.file ? !!props.src : !src)) return fail()
  const path = 'uni_modules/file-viewer/static/index.html'
  let root = ''
  // #ifdef H5
  if (
    props.file &&
    (!(props.file instanceof File) ||
      !props.file.size ||
      props.file.size > MAX_BYTES)
  )
    return fail()
  root = new URL(path, document.baseURI).href
  // #endif
  // #ifdef APP-PLUS
  if (props.file) return fail()
  root = '/' + path
  // #endif
  if (!root) return fail()
  const query =
    'session=' +
    session +
    '&doc=' +
    format +
    '&lang=' +
    (props.lang === 'en' ? 'en' : 'zh') +
    '&confirm=' +
    (props.confirmReading ? '1' : '0') +
    (src ? '&src=' + encodeURIComponent(props.src) : '')
  // #ifdef APP-PLUS
  if (plus.os.name === 'Android') {
    const pages = getCurrentPages()
    const host = pages[pages.length - 1]?.$getAppWebview()
    try {
      closeAndroid = openAndroidReader({
        host, session, format, formats: profile.formats, src: props.src, query, receive, fail,
      })
    } catch { fail() }
    return
  }
  // #endif
  url.value = root + '#' + query
}
function receive(data, sender) {
  if (failed.value) return
  const type = notice(data, session, format, profile.formats)
  if (type === 'error') return fail()
  if (type === 'ready' && !ready) {
    ready = true
    emit('ready', { format })
  }
  if (type === 'request-confirmation' && props.confirmReading && ready) {
    if (!requested) {
      requested = true
      emit('request-confirmation', { format })
    }
    // #ifdef H5
    sender.postMessage(envelope('accepted', session, format), location.origin)
    // #endif
  }
  // #ifdef H5
  if (type === 'need-file' && props.file && !delivered) {
    delivered = true
    sender.postMessage(
      { ...envelope('file', session, format), file: props.file },
      location.origin,
    )
  }
  // #endif
}
// #ifdef H5
function onMessage(event) {
  if (checkFrame(event, frame.value?.contentWindow, location.origin))
    receive(event.data, event.source)
}
// #endif
// #ifdef APP-PLUS
function onNativeMessage(event) {
  const list = event?.detail?.data
  if (Array.isArray(list) && list.length <= 32)
    list.forEach((data) => receive(data))
}
// #endif
onMounted(() => {
  // #ifdef H5
  window.addEventListener('message', onMessage)
  // #endif
  open()
})
watch(() => [props.src, props.file, props.confirmReading, props.lang], open)
onUnmounted(() => {
  // #ifdef APP-PLUS
  closeAndroid?.()
  // #endif
  // #ifdef H5
  window.removeEventListener('message', onMessage)
  // #endif
})
</script>

<style scoped>
.fv-host {
  width: 100%;
  height: 100%;
  min-height: 240px;
  background: #edf2f1;
}
.fv-reader {
  display: block;
  border: 0;
  width: 100%;
  height: 100%;
}
.fv-error {
  display: block;
  padding: 20px;
  font-size: 16px;
  line-height: 1.6;
  color: #823015;
}
</style>
