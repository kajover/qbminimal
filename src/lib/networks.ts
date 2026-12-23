// Whether qBittorrent can read this as an address or network, as Qt does: 192.168.0.0/24,
// 192.168.0.0/255.255.255.0, a shortened 192.168, fd00::/8.
function isNetwork(text: string): boolean {
  const [address, mask, more] = text.split('/')
  if (more !== undefined) return false
  const upTo = (most: number) => mask === undefined || (/^\d{1,3}$/.test(mask) && Number(mask) <= most)
  if (address.includes(':')) return URL.canParse(`http://[${address}]`) && upTo(128)
  const isIp4 = (value: string, parts: number) => {
    const bytes = value.split('.')
    return bytes.length >= parts && bytes.length <= 4 && bytes.every(byte => /^\d{1,3}$/.test(byte) && Number(byte) <= 255)
  }
  return isIp4(address, 1) && (upTo(32) || isIp4(mask, 4))
}

// A list of them, one per line or with commas. qBittorrent drops a line it can't read without a word.
export const areNetworks = (value: unknown): boolean => String(value ?? '').split(/[\n,]/).map(line => line.trim()).filter(Boolean).every(isNetwork)
