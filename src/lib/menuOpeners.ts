// What had the focus as each right-click menu opened. Unlike a button's menu, it doesn't name what
// it belongs to, and a dialog opened from it gives the focus back there.
export const menuOpeners = new WeakMap<Element, Element | null>()
