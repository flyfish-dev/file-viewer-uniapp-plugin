<template>
  <view class="reader">
    <flyfish-fileviewer
      v-if="id"
      :src="'/static/field-notes.' + id"
      lang="en"
      confirm-reading
      @request-confirmation="requestConfirmation(session)"
    />
    <text v-else>Start a new reading session from the Reading room.</text>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { hasDocument } from '../../lib/protocol.js'
import { course, requestConfirmation } from '../../lib/course.js'

const id = ref('')
let session
onLoad((query) => {
  if (
    !hasDocument(query?.id) ||
    query.id !== course.value?.id ||
    query.session !== course.value?.session
  )
    return
  session = query.session
  id.value = query.id
})
</script>
<style scoped>
.reader {
  height: calc(100vh - var(--window-top, 44px));
}
</style>
