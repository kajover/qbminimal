import { useEffect, useState, type FormEvent } from 'react'
import { Download, RefreshCw, Trash2, X } from 'lucide-react'
import { ConfirmAction } from '@/components/ConfirmAction'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useSearchPluginAction, useSearchPlugins } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { t } from '@/i18n'

// qBittorrent installs and updates plugins after its response, and doesn't report the
// outcome, so the list is refreshed for a while to pick up the result.
const WATCH_INTERVAL_MS = 2000
const WATCH_DURATION_MS = 30000

export function SearchPluginsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [watchId, setWatchId] = useState(0)
  const [watching, setWatching] = useState(false)
  // Also once it's closed: the page behind it says there are no plugins until the new one is listed.
  const { data: plugins, isLoading, isError } = useSearchPlugins(watching ? WATCH_INTERVAL_MS : false)
  const action = useSearchPluginAction()
  const [source, setSource] = useState('')

  useEffect(() => {
    if (watchId === 0) return
    const timer = window.setTimeout(() => setWatching(false), WATCH_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [watchId])

  const watchForChanges = () => {
    setWatching(true)
    setWatchId(id => id + 1)
  }

  const install = (e: FormEvent) => {
    e.preventDefault()
    const target = source.trim()
    if (!target) {
      toast.error(t('Enter a plugin link'))
      return
    }
    action.mutateAsync({
      work: () => qbitClient.installSearchPlugin([target]),
      failed: t('Failed to install plugin'),
    }).then(() => {
      // What was typed meanwhile stays.
      setSource(now => (now === source ? '' : now))
      watchForChanges()
      toast.success(t('Installing plugin'), { description: t('It\'ll appear in the list when it\'s ready. If it doesn\'t, check the link.') })
    }, () => undefined)
  }

  const checkForUpdates = () => {
    action.mutateAsync({
      work: () => qbitClient.updateSearchPlugins(),
      failed: t('Failed to check for plugin updates'),
    }).then(() => {
      watchForChanges()
      toast.success(t('Checking for plugin updates'), { description: t('New versions will appear in the list.') })
    }, () => undefined)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[80vh] max-w-lg flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{t('Search plugins')}</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {isLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">{t('Loading plugins...')}</div>
          ) : isError && !plugins ? (
            <div className="py-8 text-center text-sm text-muted-foreground">{t('Couldn\'t load plugins')}</div>
          ) : !plugins?.length ? (
            <div className="py-8 text-center text-sm text-muted-foreground">{t('No plugins installed')}</div>
          ) : (
            <ul className="divide-y text-sm">
              {plugins.map(plugin => (
                <li key={plugin.name} className="flex items-center gap-2 py-2">
                  <Checkbox
                    aria-label={t('Enable {value}', { value: plugin.fullName || plugin.name })}
                    checked={plugin.enabled}
                    // Not greyed out meanwhile: the keyboard would lose its place.
                    onCheckedChange={(checked) => !action.isPending && action.mutate({
                      work: () => qbitClient.enableSearchPlugin([plugin.name], !!checked),
                      failed: t('Failed to change plugin'),
                    })}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{plugin.fullName || plugin.name}</p>
                    <p className="text-xs text-muted-foreground">{t('Version {version}', { version: plugin.version })}</p>
                  </div>
                  <ConfirmAction
                    label={t('Uninstall {value}', { value: plugin.fullName || plugin.name })}
                    title={t('Uninstall {value}?', { value: plugin.fullName || plugin.name })}
                    message={t('Searches will stop using this plugin. You can install it again from its link.')}
                    confirmLabel={t('Uninstall')}
                    disabled={action.isPending}
                    onConfirm={() => action.mutateAsync({
                      work: () => qbitClient.uninstallSearchPlugin([plugin.name]),
                      failed: t('Failed to uninstall plugin'),
                    }).then(() => { toast.success(t('Plugin uninstalled')) }, () => undefined)}
                  >
                    <Trash2 className="size-3.5" />
                  </ConfirmAction>
                </li>
              ))}
            </ul>
          )}

          <Button type="button" variant="outline" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal" disabled={action.isPending} onClick={checkForUpdates}><RefreshCw />{t('Check for updates')}</Button>

          <form onSubmit={install} className="space-y-1 border-t pt-3">
            <Label htmlFor="plugin-source" className="text-xs text-muted-foreground">{t('Install from a link to a plugin\'s .py file')}</Label>
            <div className="flex gap-2">
              <Input id="plugin-source" value={source} placeholder={t('https://example.com/plugin.py')} onChange={(e) => setSource(e.target.value)} className="h-8 text-sm" />
              <Button type="submit" size="sm" variant="outline" disabled={action.isPending}><Download />{t('Install')}</Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('Plugins run as code where qBittorrent is installed, so only install ones you trust.')}</p>
          </form>
        </div>

        <div className="flex justify-end border-t pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}><X />{t('Close')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
