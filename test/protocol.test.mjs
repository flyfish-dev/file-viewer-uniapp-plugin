import test from 'node:test'
import assert from 'node:assert/strict'
import {
  staticPath,
  formatOf,
  checkFrame,
  notice,
  envelope,
} from '../src/uni_modules/flyfish-fileviewer/protocol.js'
import {
  openDocument,
  course,
  requestConfirmation,
  confirmReading,
} from '../src/lib/course.js'
const session = 'abc12345-1',
  frame = {},
  origin = 'https://reader.example'
const data = envelope('request-confirmation', session, 'pdf')
test('only a message from our own frame and origin can enter the reader', () => {
  assert.ok(checkFrame({ source: frame, origin }, frame, origin))
  for (const [source, o] of [
    [{}, origin],
    [frame, 'https://other.example'],
    [frame, 'null'],
    [null, origin],
  ]) {
    assert.equal(checkFrame({ source, origin: o }, frame, origin), false)
  }
  assert.equal(
    checkFrame({ source: frame, origin: 'null' }, frame, 'null'),
    false,
  )
})
test('reject arbitrary commands, other sessions and wrong documents', () => {
  assert.equal(notice(data, session, 'pdf'), 'request-confirmation')
  for (const item of [
    null,
    {},
    [],
    { ...data, version: 2 },
    { ...data, type: 'complete' },
    { ...data, session: 'stale-123' },
    { ...data, document: 'docx' },
    { ...data, url: 'https://other.example' },
  ]) {
    assert.equal(notice(item, session, 'pdf'), undefined)
  }
})
test('allow only static files inside the project, never a navigation URL', () => {
  assert.equal(staticPath('/static/a b.DOCX'), 'static/a%20b.DOCX')
  assert.equal(staticPath('static/中文.pdf'), 'static/%E4%B8%AD%E6%96%87.pdf')
  for (const item of [
    '',
    null,
    'file:///user/file.docx',
    'https://host/static/x.pdf',
    '//other/static/x.pdf',
    '/static/../x.docx',
    '/static/%2e./x.pdf',
    'static/foo.pdf#a',
    'static/foo.pdf?x',
    'static//foo.pdf',
    '/static/.pdf',
    '/static/a.xls',
    'static/a\\b.pdf',
  ]) {
    assert.equal(staticPath(item), undefined, String(item))
  }
  assert.equal(formatOf('业务 #1%.PDF'), 'pdf')
  assert.equal(formatOf('file.doc'), undefined)
})
test('reading is independent per session and requires explicit confirmation', () => {
  const first = openDocument('pdf'),
    second = openDocument('docx')
  requestConfirmation(first.session)
  confirmReading()
  assert.equal(course.value.confirmed, false)
  requestConfirmation(second.session)
  assert.equal(course.value.confirmed, false)
  confirmReading()
  assert.equal(course.value.confirmed, true)
  assert.throws(() => openDocument('__proto__'))
})
