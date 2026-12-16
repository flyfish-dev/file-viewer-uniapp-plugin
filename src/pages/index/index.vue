<template>
  <view class="panel">
    <text class="eyebrow">FLYFISH / FILE VIEWER</text>
    <text class="title">Reading room</text>
    <text class="intro"
      >Read a sample inside the app. No system reader or upload.</text
    >
    <button v-for="(label, id) in samples" :key="id" @click="open(id)">
      Open {{ label }}
    </button>
    <!-- #ifdef APP-PLUS -->
    <button v-if="samples.pdf" @click="openPreview">Preview PDF in app</button>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <button class="pick" @click="selectFile">Open a local file</button>
    <view v-if="local" style="height: 58vh">
      <file-viewer :file="local" lang="en" />
    </view>
    <!-- #endif -->
    <view v-if="course" class="record">
      <text>{{
        course.confirmed
          ? 'Reading confirmed in this demo.'
          : course.requested
            ? 'You asked to confirm this reading.'
            : 'Reading has not been confirmed.'
      }}</text>
      <button
        v-if="course.requested && !course.confirmed"
        class="primary"
        @click="confirmReading"
      >
        Confirm I finished reading
      </button>
    </view>
  </view>
</template>
<script setup>
import { shallowRef } from 'vue'
import profile from '../../uni_modules/file-viewer/static/formats.json'
// #ifdef APP-PLUS
import { openFileViewer } from '../../uni_modules/file-viewer/index.js'
function openPreview() {
  openFileViewer({ src: '/static/field-notes.pdf', lang: 'en' })
}
// #endif
const samples = Object.fromEntries(Object.entries(documents).filter(([id]) => profile.formats.includes(id)))
const local = shallowRef(null)
// #ifdef H5
function selectFile() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = profile.formats.map(ext => '.' + ext).join(',')
  input.onchange = () => {
    local.value = input.files[0] || null
  }
  input.click()
}
// #endif
import { documents } from '../../lib/protocol.js'
import { course, openDocument, confirmReading } from '../../lib/course.js'
function open(id) {
  const { session } = openDocument(id)
  uni.navigateTo({
    url: '/pages/reader/reader?id=' + id + '&session=' + session,
  })
}
</script>
<style scoped>
.pick {
  display: block;
  margin: 20px 0;
}
.panel {
  max-width: 600px;
  padding: 36px 24px;
  margin: auto;
}
.eyebrow,
.title,
.intro {
  display: block;
}
.eyebrow {
  font-size: 12px;
  letter-spacing: 2px;
  color: #00767a;
}
.title {
  font-size: 34px;
  font-weight: 700;
  margin: 12px 0;
}
.intro,
.record {
  line-height: 1.6;
}
.record {
  margin-top: 28px;
  padding: 16px;
  background: white;
  border-radius: 12px;
}
</style>
