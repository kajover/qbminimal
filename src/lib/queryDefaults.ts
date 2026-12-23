import type { DefaultOptions } from '@tanstack/react-query'

// Asked for even when the browser says it's offline: qBittorrent may run on this computer, or answer
// in a network without internet. Otherwise the list froze and changes waited unsent, without a word.
export const QUERY_DEFAULTS: DefaultOptions = {
  queries: { staleTime: 5000, retry: 1, networkMode: 'always' },
  mutations: { networkMode: 'always' },
}
