import { ref } from 'vue'
import { hasDocument } from './protocol.js'

// Scoped to this app process: never persist or submit an LMS record silently.
export const course = ref(null)
let sequence = 0
export function openDocument(id) {
  if (!hasDocument(id)) throw Error('Unknown document')
  // A correlation ID (not an authentication token); the native URL is fixed and H5 checks origin + source.
  const session = Date.now().toString(36) + '-' + (++sequence).toString(36)
  course.value = { id, session, requested: false, confirmed: false }
  return { id, session }
}
export function requestConfirmation(session) {
  if (course.value?.session === session) course.value.requested = true
}
export function confirmReading() {
  if (course.value?.requested) course.value.confirmed = true
}
