import { useSyncExternalStore } from 'react'
import { t } from '@/i18n'
// Where an update install stands. Kept outside the Settings page, which unmounts when another page
// opens while the install carries on, so coming back shows its progress, not the Install button.
export interface InstallState {
  // The percent downloaded while an update installs, null otherwise.
  percent: number | null
  // Set once qBittorrent serves the new version; the page reloads when asked, not by itself.
  installed: boolean
  // Which part of the install is under way, null otherwise.
  step: InstallStep | null
  // The version being installed.
  version?: string
}

// Adding the update to qBittorrent, downloading it, then pointing qBittorrent at the new folder.
export type InstallStep = 'preparing' | 'downloading' | 'switching'

// The install's state for a component, kept up to date on any page.
export const useInstallState = () => useSyncExternalStore(subscribeInstall, getInstallState)

const IDLE: InstallState = { percent: null, installed: false, step: null }
let state = IDLE
let control: AbortController | null = null
const listeners = new Set<() => void>()

export const getInstallState = () => state
export function subscribeInstall(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function setInstallState(next: Partial<InstallState>) {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}

// Starts a new install's cancel handle.
export function startInstallControl() {
  control = new AbortController()
  return control
}
export const cancelInstall = () => control?.abort()

// For tests.
export function resetInstallState() {
  control = null
  setInstallState(IDLE)
}

// What the install is doing, in words, for the button and the pages list.
export function installLabel(step: InstallStep, percent: number) {
  if (step === 'preparing') return t('Preparing update...')
  if (step === 'switching') return t('Switching to {version}...', { version: state.version ?? '' })
  return t('Installing update {percent}%', { percent })
}
