import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SessionContext, type SessionStatus } from '@/hooks/useSession'
import { reportFailure } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { forgetShownSearch } from '@/hooks/useSearchJob'
import { forgetPages } from '@/hooks/useRemembered'
import { forgetPredictions } from '@/lib/predictedChanges'
import { applyDisplayOptions } from '@/lib/displayOptions'
import { forgetDraft } from '@/lib/addDraft'
import { loadSharedSettings } from '@/lib/sharedSettings'
import { applyTextSize } from '@/lib/textSize'
import { applyTheme } from '@/lib/theme'
import { refreshLanguage, t } from '@/i18n'

// What was typed but not saved yet. Like what's entered on Add, it's still wanted when a session
// just expires or qBittorrent restarts.
const TYPED = ['settings.edits', 'settings.cookies', 'settings.cookiesBase', 'creator.form']

// How long the pages wait for the settings kept in qBittorrent, which usually come with the answer
// about the session. After that they open with this browser's own.
const SETTINGS_WAIT = 1500

async function takeSharedSettings() {
  let late = false
  const loaded = loadSharedSettings(qbitClient, () => !late).then(async (changed) => {
    if (!changed) return
    applyTheme()
    applyTextSize()
    applyDisplayOptions()
    await refreshLanguage()
  })
  await Promise.race([loaded, new Promise(resolve => setTimeout(resolve, SETTINGS_WAIT))])
  late = true
}

// Knows whether the browser holds a qBittorrent session, and signs in and out.
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('checking')
  const queryClient = useQueryClient()

  // Forgets everything loaded, so the next sign-in starts clean: after a qBittorrent restart, old
  // log ids and search jobs mean nothing.
  const forgetAll = useCallback((except?: readonly string[]) => {
    queryClient.clear()
    forgetPredictions()
    forgetShownSearch()
    forgetPages(except)
  }, [queryClient])

  useEffect(() => {
    let active = true
    // An expired session sends the app back to the login form from any request.
    qbitClient.onUnauthorized(() => {
      forgetAll(TYPED)
      setStatus('signedOut')
    })
    // Asked together, so the settings cost no extra wait.
    const settings = takeSharedSettings()
    void qbitClient.checkSession().then(async (ok) => {
      if (ok) await settings
      if (active) setStatus(ok ? 'signedIn' : 'signedOut')
    })
    return () => {
      active = false
      qbitClient.onUnauthorized(null)
    }
  }, [forgetAll])

  const signIn = useCallback(async (username: string, password: string) => {
    if (!(await qbitClient.login(username, password))) throw new Error(t('qBittorrent didn\'t accept that username and password.'))
    await takeSharedSettings()
    setStatus('signedIn')
  }, [])

  const signOut = useCallback(async () => {
    try {
      await qbitClient.logout()
    } catch (error) {
      reportFailure(t('Couldn\'t log out'), error)
      return
    }
    forgetAll()
    // Not when a session just expires: what was entered is still wanted then.
    forgetDraft()
    setStatus('signedOut')
  }, [forgetAll])

  const value = useMemo(() => ({ status, signIn, signOut }), [status, signIn, signOut])
  return <SessionContext value={value}>{children}</SessionContext>
}

