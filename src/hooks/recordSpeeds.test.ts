import { notifyManager, QueryClient, QueryObserver } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { getSpeedHistory, getTorrentSpeedHistory, onSpeedHistory, watchTorrentSpeeds } from '@/lib/speedHistory'
import { recordSpeedsFrom } from './useApi'

const list = (dlspeed: number) => ({ torrents: { a: { dlspeed, upspeed: 1 } } })
const tick = () => new Promise(resolve => setTimeout(resolve, 5))

it('gives the graphs the speeds the list shows, and corrects the latest point for a change made here', async () => {
  const client = new QueryClient()
  const stop = recordSpeedsFrom(client)
  const unwatch = watchTorrentSpeeds('a')
  const key = ['torrents', 'maindata']
  await client.fetchQuery({ queryKey: key, queryFn: () => list(5) })
  await client.fetchQuery({ queryKey: key, queryFn: () => list(7) })
  await client.fetchQuery({ queryKey: ['other'], queryFn: () => list(9) })
  await tick()
  expect(getTorrentSpeedHistory('a').map(s => s.down)).toEqual([5, 7])
  client.setQueryData(key, list(0))
  await tick()
  expect(getTorrentSpeedHistory('a').map(s => s.down)).toEqual([5, 0])
  expect(getSpeedHistory().map(s => s.down)).toEqual([5, 0])
  unwatch()
  stop()
})

it('tells the graphs in the same turn as the list, so they are drawn together', async () => {
  const client = new QueryClient()
  const stop = recordSpeedsFrom(client)
  let turn = 0
  const told: Record<string, number> = {}
  const leave = onSpeedHistory(() => { told.graph = turn })
  const observer = new QueryObserver(client, { queryKey: ['torrents', 'maindata'], enabled: false })
  // As useQuery listens.
  const close = observer.subscribe(notifyManager.batchCalls(() => { told.list = turn }))
  client.setQueryData(['torrents', 'maindata'], list(3))
  turn = 1
  await tick()
  expect(told).toEqual({ graph: 1, list: 1 })
  close()
  leave()
  stop()
})
