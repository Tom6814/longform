import { isMyGo } from 'mygo-runtime'
import { Longform } from './mygo'
import { api } from './api.js'

export const desktop = isMyGo()

export async function getLibrary() {
  return desktop ? { articles: await Longform.library() } : api('/api/library')
}

export async function getStats() {
  return desktop ? { stats: await Longform.stats() } : api('/api/stats')
}

export async function getVocabulary() {
  return desktop ? { vocabulary: await Longform.vocabulary() } : api('/api/vocabulary')
}

export async function getJobs(status = '') {
  return desktop ? { jobs: await Longform.jobs(status) } : api(`/api/jobs${status ? `?status=${encodeURIComponent(status)}` : ''}`)
}

export async function getJob(id) {
  return desktop ? { job: await Longform.job(id) } : api(`/api/jobs/${id}`)
}

export async function createImport(url) {
  return desktop ? { job: await Longform.createImport(url) } : api('/api/import', { method: 'POST', body: JSON.stringify({ url }) })
}

export async function getArticle(id) {
  return desktop ? { article: await Longform.article(id) } : api(`/api/articles/${id}`)
}

export async function updateArticle(id, patch) {
  return desktop ? { article: await Longform.updateArticle(id, patch) } : api(`/api/articles/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
}

export async function deleteArticle(id) {
  return desktop ? Longform.deleteArticle(id) : api(`/api/articles/${id}`, { method: 'DELETE' })
}

export async function saveProgress(id, progress) {
  return desktop ? { article: await Longform.saveProgress(id, progress) } : api(`/api/articles/${id}/progress`, { method: 'POST', body: JSON.stringify(progress) })
}

export function saveProgressBeacon(id, progress) {
  if (!desktop && navigator.sendBeacon) {
    const body = new Blob([JSON.stringify(progress)], { type: 'application/json' })
    if (navigator.sendBeacon(`/api/articles/${id}/progress`, body)) return true
  }
  saveProgress(id, progress).catch(console.error)
  return false
}

export async function translateText(input) {
  return desktop ? { meaning: await Longform.translate(input) } : api('/api/translate', { method: 'POST', body: JSON.stringify(input) })
}

export async function addVocabulary(input) {
  return desktop ? { item: await Longform.addVocabulary(input) } : api('/api/vocabulary', { method: 'POST', body: JSON.stringify(input) })
}

export async function getAISettings() {
  return desktop ? { settings: await Longform.aiSettings() } : api('/api/settings/ai')
}

export async function saveAISettings(input) {
  return desktop ? { settings: await Longform.saveAISettings(input) } : api('/api/settings/ai', { method: 'PUT', body: JSON.stringify(input) })
}

export async function getAppSettings() {
  return desktop ? { settings: await Longform.appSettings() } : api('/api/settings/app')
}

export async function saveAppSettings(input) {
  return desktop ? { settings: await Longform.saveAppSettings(input) } : api('/api/settings/app', { method: 'PUT', body: JSON.stringify(input) })
}
