export const documents = Object.freeze({
  pdf: 'PDF field notes',
  docx: 'DOCX field notes',
})
export const hasDocument = id => typeof id === 'string' && Object.hasOwn(documents, id)
