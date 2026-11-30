const MOVEMENT_SLOP = 8
const REFRESH_DISTANCE = 72
const SYSTEM_BACK_EDGE = 24

export function listenForPullToRefresh(
  scroll: HTMLElement,
  {
    onPull,
    onRefresh
  }: { onPull: (distance: number, ready: boolean) => void; onRefresh: () => void }
): () => void {
  let pull: { id: number; x: number; y: number; claimed: boolean } | null = null

  const cancel = () => {
    if (pull?.claimed) {
      onPull(0, false)
    }
    pull = null
  }
  const start = (event: TouchEvent) => {
    cancel()
    const touch = event.touches[0]
    const viewportWidth = scroll.ownerDocument.documentElement.clientWidth
    if (
      event.touches.length !== 1 ||
      scroll.scrollTop > 0 ||
      touch.clientX < SYSTEM_BACK_EDGE ||
      touch.clientX > viewportWidth - SYSTEM_BACK_EDGE
    ) {
      return
    }
    pull = { id: touch.identifier, x: touch.clientX, y: touch.clientY, claimed: false }
  }
  const move = (event: TouchEvent) => {
    if (!pull) {
      return
    }
    const touch = event.touches[0]
    if (event.touches.length !== 1 || touch.identifier !== pull.id || !event.cancelable) {
      cancel()
      return
    }
    const dx = Math.abs(touch.clientX - pull.x)
    const dy = touch.clientY - pull.y
    if (!pull.claimed) {
      if (Math.max(dx, Math.abs(dy)) < MOVEMENT_SLOP) {
        return
      }
      if (dy < dx * 1.5 || dy <= 0 || scroll.scrollTop > 0) {
        cancel()
        return
      }
      pull.claimed = true
    }
    event.preventDefault()
    onPull(Math.max(0, dy), dy >= REFRESH_DISTANCE)
  }
  const end = (event: TouchEvent) => {
    if (!pull?.claimed) {
      cancel()
      return
    }
    const touch = Array.from(event.changedTouches).find((point) => point.identifier === pull?.id)
    const ready = touch !== undefined && touch.clientY - pull.y >= REFRESH_DISTANCE
    cancel()
    if (ready) {
      onRefresh()
    }
  }

  scroll.addEventListener('touchstart', start, { passive: true })
  scroll.addEventListener('touchmove', move, { passive: false })
  scroll.addEventListener('touchend', end, { passive: true })
  scroll.addEventListener('touchcancel', cancel, { passive: true })
  return () => {
    scroll.removeEventListener('touchstart', start)
    scroll.removeEventListener('touchmove', move)
    scroll.removeEventListener('touchend', end)
    scroll.removeEventListener('touchcancel', cancel)
  }
}
