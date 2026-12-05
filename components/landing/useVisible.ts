'use client'

// useVisible — tracks whether an element currently intersects the viewport,
// toggling both ways. Unlike useInView (one-shot entrance), this is for state
// that must react to leaving and returning, such as pausing an auto-playing
// animation while its element is off screen.
import { useEffect, useRef, useState } from 'react'

export function useVisible<T extends Element>(rootMargin = '0px') {
  const ref = useRef<T>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => setVisible(entries[entries.length - 1].isIntersecting),
      { rootMargin }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [rootMargin])

  return { ref, visible }
}
