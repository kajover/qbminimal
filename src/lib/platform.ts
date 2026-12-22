// iPadOS can report a Mac when requesting the desktop site.
export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

// A phone, however it's held: touched, and with a screen whose short side is a phone's. The screen,
// not the window, so a tablet sharing its screen between two apps is still a tablet, and so is an
// unfolded phone.
export const isPhone = () =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600
