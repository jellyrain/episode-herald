import { contextBridge, ipcRenderer } from 'electron'
import type { AppUpdate, HongguoAPI } from '../shared/types'

const api: HongguoAPI = {
  exportBackup: (password, view) => ipcRenderer.invoke('hongguo:export-backup', password, view),
  importBackup: password => ipcRenderer.invoke('hongguo:import-backup', password),
  cacheUsage: () => ipcRenderer.invoke('hongguo:cache-usage'),
  clearCache: () => ipcRenderer.invoke('hongguo:cache-clear'),
  pushPanel: () => ipcRenderer.invoke('hongguo:push-panel'),
  saveQqPush: config => ipcRenderer.invoke('hongguo:save-qq', config),
  saveOfficialQq: config => ipcRenderer.invoke('hongguo:save-official-qq', config),
  async bindOfficialQq(config, onReady) {
    const handler = (_event: Electron.IpcRendererEvent, code: string): void => onReady(code)
    ipcRenderer.on('hongguo:official-binding-code', handler)
    try { return await ipcRenderer.invoke('hongguo:bind-official-qq', config) }
    finally { ipcRenderer.off('hongguo:official-binding-code', handler) }
  },
  cancelOfficialQqBinding: () => ipcRenderer.invoke('hongguo:cancel-official-binding'),
  checkQqConnection: channel => ipcRenderer.invoke('hongguo:check-qq', channel),
  testQqPush: channel => ipcRenderer.invoke('hongguo:test-qq', channel),
  retryQqPush: id => ipcRenderer.invoke('hongguo:retry-qq', id),
  onPushChanged(listener) {
    const handler = (): void => listener()
    ipcRenderer.on('hongguo:push-changed', handler)
    return () => ipcRenderer.off('hongguo:push-changed', handler)
  },
  appUpdateStatus: () => ipcRenderer.invoke('hongguo:app-update-status'),
  checkAppUpdate: () => ipcRenderer.invoke('hongguo:app-update-check'),
  installAppUpdate: () => ipcRenderer.invoke('hongguo:app-update-install'),
  onAppUpdate(listener) {
    const handler = (_event: Electron.IpcRendererEvent, update: AppUpdate): void => listener(update)
    ipcRenderer.on('hongguo:app-update', handler)
    return () => ipcRenderer.off('hongguo:app-update', handler)
  },
  snapshot: () => ipcRenderer.invoke('hongguo:snapshot'),
  saveTask: (task, id) => ipcRenderer.invoke('hongguo:save-task', task, id),
  removeTask: id => ipcRenderer.invoke('hongguo:remove-task', id),
  browse: (query, refresh) => ipcRenderer.invoke('hongguo:browse', query, refresh),
  searchCovers: ids => ipcRenderer.invoke('hongguo:search-covers', ids),
  filters: (genre) => ipcRenderer.invoke('hongguo:filters', genre),
  seriesCard: id => ipcRenderer.invoke('hongguo:series-card', id),
  details: (id) => ipcRenderer.invoke('hongguo:details', id),
  knownAdaptations: bookId => ipcRenderer.invoke('hongguo:known-adaptations', bookId),
  matchAdaptation: (bookId, id) => ipcRenderer.invoke('hongguo:match-adaptation', bookId, id),
  seasonStatus: id => ipcRenderer.invoke('hongguo:season-status', id),
  similarSeries: id => ipcRenderer.invoke('hongguo:similar-series', id),
  seasonHeat: id => ipcRenderer.invoke('hongguo:season-heat', id),
  follow: (id) => ipcRenderer.invoke('hongguo:follow', id),
  updateWatch: (id, changes) => ipcRenderer.invoke('hongguo:update-watch', id, changes),
  removeWatch: (id) => ipcRenderer.invoke('hongguo:remove-watch', id),
  checkNow: (id) => ipcRenderer.invoke('hongguo:check-now', id),
  markRead: watchId => ipcRenderer.invoke('hongguo:mark-read', watchId),
  saveSettings: (settings) => ipcRenderer.invoke('hongguo:save-settings', settings),
  onChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('hongguo:changed', handler)
    return () => ipcRenderer.removeListener('hongguo:changed', handler)
  },
  windowAction: (action) => ipcRenderer.send('hongguo:window-action', action)
}

contextBridge.exposeInMainWorld('hongguo', api)
