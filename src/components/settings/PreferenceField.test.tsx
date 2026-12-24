// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { ALL_PREFS } from '@/lib/preferences'
import { PreferenceField } from './PreferenceField'

it.each([['2.0.11.0', 0, false], ['2.1.0.0', 0, true], ['2.0.11.0', 4, true]])('offers pread/pwrite where libtorrent %s has it, or %s is set', (libtorrent, value, offered) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['app', 'buildInfo'], { libtorrent })
  const def = ALL_PREFS.find(pref => pref.key === 'disk_io_type')!
  render(<QueryClientProvider client={client}><PreferenceField def={def} value={value} getValue={() => undefined} onChange={() => {}} onEdit={() => {}} disabled={false} hasUnsavedChanges={false} /></QueryClientProvider>)
  expect(!!screen.queryByRole('option', { name: 'pread/pwrite' })).toBe(offered)
})
