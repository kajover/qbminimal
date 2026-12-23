import { useState } from 'react'
import { Download, ExternalLink, RefreshCw } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { ProgressRing } from '@/components/ProgressRing'
import { ConfirmAction } from '@/components/ConfirmAction'
import { usePreferences } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { useUpdateNotice } from '@/hooks/useUpdateNotice'
import { qbitClient } from '@/lib/api'
import { canInstall, installUpdate, pageActions, UpdateError, type UpdateFailure } from '@/lib/selfUpdate'
import { checkForUpdates } from '@/lib/updateNotice'
import { cancelInstall, getInstallState, setInstallState, startInstallControl, useInstallState, installLabel, type InstallStep } from '@/lib/updateInstall'
import { countReleaseDownload, QBITTORRENT_DOWNLOADS, QBMINIMAL_RELEASES } from '@/lib/updates'
import { nameOf } from '@/lib/filePaths'
import { formatDateTime } from '@/lib/format'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'

// Asks GitHub for the newest qbminimal and qBittorrent releases: by itself, in the background after
// signing in at most every 12 hours (see Layout), or when the button is pressed. The last answer
// stays on this device until the next check.
export function UpdateCheck() {
  const notice = useUpdateNotice()
  const { data: prefs } = usePreferences()
  const [checking, setChecking] = useState(false)
  // Outside this component: the install carries on while other pages are open.
  const { percent: installing, installed, step } = useInstallState()

  const torrentUrl = notice.latest?.qbminimalTorrent
  const latestVersion = notice.latest?.qbminimal
  const installable = notice.qbminimalNewer && canInstall(prefs, torrentUrl) && !!latestVersion

  const install = async () => {
    if (!installable || !torrentUrl || !latestVersion || getInstallState().percent !== null) return
    const control = startInstallControl()
    setInstallState({ percent: 0, step: 'preparing', version: latestVersion })
    try {
      // Asked for anew: another tab may have installed it since. Its folder is the app's own then,
      // which canceling would delete.
      const { alternative_webui_path: path } = await qbitClient.getPreferences().catch(() => prefs)
      const oldPath = String(path)
      if (nameOf(oldPath.trim()) === `qbminimal-${latestVersion}`) {
        setInstallState({ percent: null, step: null, installed: true })
        return
      }
      const { oldRemoved } = await installUpdate({
        client: qbitClient, torrentUrl, version: latestVersion, currentPath: oldPath,
        onProgress: percent => setInstallState({ percent }), signal: control.signal, currentVersion: __APP_VERSION__,
        onAdded: () => countReleaseDownload(latestVersion),
        onStep: next => setInstallState(next === 'switching' ? { step: next, percent: 100 } : { step: next }),
      })
      // The download ends at 100% and "Switching to" shows while qBittorrent moves over, so the
      // notice never comes while part of the download still shows.
      setInstallState({ percent: null, step: null, installed: true })
      // Stays until it's answered, so nothing typed elsewhere is lost to a reload.
      // Short: only where the old version stays is worth saying.
      toast.success(t('Update installed'), {
        description: oldRemoved ? t('Reload to use it.') : t('Reload to use it. The old version stays in {folder}.', { folder: oldPath }),
        duration: Infinity,
        action: { label: t('Reload'), onClick: pageActions.reload },
      })
    } catch (error) {
      const messages: Record<UpdateFailure, string> = {
        add: t('Couldn\'t add the update to qBittorrent'),
        stalled: t('The update download isn\'t moving. Check that qBittorrent can reach github.com.'),
        failed: t('qBittorrent reported an error while downloading the update'),
        missing: t('The update was removed from qBittorrent before it finished'),
        switch: t('Couldn\'t switch qBittorrent to the new version'),
        canceled: t('Update canceled'),
      }
      const reason = error instanceof UpdateError ? error.reason : 'add'
      if (reason === 'canceled') toast(messages.canceled)
      // The release can always be installed by hand, so the way there comes with the error.
      else toast.error(messages[reason], {
        description: t('Download the new release from GitHub and install it by hand instead.'),
        duration: Infinity,
        action: { label: t('Download'), onClick: () => window.open(QBMINIMAL_RELEASES, '_blank', 'noopener') },
      })
      setInstallState({ percent: null, step: null })
    }
  }

  const check = async () => {
    setChecking(true)
    await checkForUpdates()
    setChecking(false)
  }

  const rows: [string, string | undefined, boolean, string][] = [
    ['qbminimal', notice.latest?.qbminimal, notice.qbminimalNewer, QBMINIMAL_RELEASES],
    ['qBittorrent', notice.latest?.qbittorrent, notice.qbittorrentNewer, QBITTORRENT_DOWNLOADS],
  ]

  return (
    <div className="mt-4 space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t('Checks GitHub for new releases by itself every 12 hours.')}</p>
        {/* Installing sits beside checking, once there's something to install. At the end, also
            when they wrap below the text on phones. */}
        <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
          {installed ? (
            <Button size="sm" onClick={pageActions.reload}><RefreshCw />{t('Reload')}</Button>
          ) : installing !== null ? (
            <>
              <InstallProgress percent={installing} step={step ?? 'preparing'} />
              {/* Once qBittorrent switches to the new version there's no way back. */}
              {step !== 'switching' && <Button variant="outline" size="sm" onClick={cancelInstall}>{t('Cancel')}</Button>}
            </>
          ) : installable && (
            <ConfirmAction
              safe
              label={t('Install update')}
              title={t('Install version {version}?', { version: latestVersion })}
              message={t('Installs it from GitHub, replacing this one.')}
              confirmLabel={t('Install')}
              buttonLabel={t('Install update')}
              buttonIcon={Download}
              onConfirm={() => void install()}
            />
          )}
          <Button variant="outline" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal" disabled={checking || installing !== null} onClick={() => void check()}>
            <RefreshCw className={checking ? 'animate-spin' : undefined} />
            {checking ? t('Checking for updates...') : t('Check for updates')}
          </Button>
        </div>
      </div>
      {notice.latest && (
        <dl className="space-y-1 text-sm" aria-live="polite">
          {rows.map(([name, latest, newer, link]) => (
            <div key={name} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="text-end">
                {latest === 'failed' || latest === undefined ? (
                  <span className="text-destructive">{t('Couldn\'t check for updates')}</span>
                ) : newer ? (
                  <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2">
                    {t('Version {version} is available', { version: latest })}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : (
                  <span className="text-green-600 dark:text-green-500">{t('Up to date')}</span>
                )}
              </dd>
            </div>
          ))}
          {/* Newer, but this setup can't install it here: say so, rather than leave only the link. */}
          {notice.qbminimalNewer && prefs && !installable && !__DEMO__ && (
            <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">
              {t('This update can\'t be installed from here.')}{' '}
              <a href={QBMINIMAL_RELEASES} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{t('Download it from GitHub')}</a>
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t('Last checked {time}', { time: formatDateTime(notice.lastChecked / 1000) })}</p>
        </dl>
      )}
    </div>
  )
}

// What the install is doing, in the Install button's place. A ring fills as the update downloads;
// before and after that it turns. While downloading it keeps the width of "100%" (an invisible copy
// sizes it), with its contents at the start, so a growing percent moves nothing.
function InstallProgress({ percent, step }: { percent: number; step: InstallStep }) {
  const face = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'w-full justify-start tabular-nums pointer-events-none')
  const downloading = step === 'downloading'
  return (
    <div role="status" className="inline-grid *:col-start-1 *:row-start-1">
      {downloading && <div aria-hidden className={cn(face, 'invisible')}><ProgressRing percent={100} className="size-4" />{installLabel(step, 100)}</div>}
      <div className={face}><ProgressRing percent={downloading ? percent : null} className="size-4" />{installLabel(step, percent)}</div>
    </div>
  )
}
