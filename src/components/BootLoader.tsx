import { useEffect, useState } from "react"

interface BootLoaderProps {
  /** Whether the boot loader should be visible. */
  visible: boolean
  /** Called when the user taps to dismiss the loader. */
  onDismiss?: () => void
}

/**
 * Initial app boot loader shown while the React app hydrates and the
 * initial project/autosave loads. Full-screen, theme-aware overlay with
 * a pulsing "Tosh3" logo and animated status text.
 */
export default function BootLoader({ visible, onDismiss }: BootLoaderProps) {
  const [displayedText, setDisplayedText] = useState("")

  const fullText = "Initializing IDE..."

  useEffect(() => {
    if (!visible) {
      setDisplayedText("")
      return
    }
    let i = 0
    const interval = setInterval(() => {
      setDisplayedText(fullText.slice(0, i + 1))
      i++
      if (i >= fullText.length) clearInterval(interval)
    }, 60)
    return () => clearInterval(interval)
  }, [visible])

  if (!visible) return null

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Tosh3"
      onClick={onDismiss}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-white transition-colors duration-300 dark:bg-[#162036] cursor-pointer"
    >
      {/* Logo */}
      <div className="relative mb-8 animate-pulse">
        <div className="text-5xl font-extrabold tracking-tight">
          <span className="text-violet-600 dark:text-violet-400">Tosh</span>
          <span className="text-violet-700 dark:text-violet-300">3</span>
        </div>
        {/* Subtle glow */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 blur-2xl opacity-40 animate-pulse"
          style={{
            background: "radial-gradient(circle, #7c3aed 0%, #a78bfa 100%)",
          }}
        />
      </div>

      {/* Animated status text */}
      <div className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
        <span>{displayedText}</span>
        <span
          className="inline-block h-4 w-[2px] bg-violet-600 dark:bg-violet-400 animate-pulse"
          aria-hidden="true"
        />
      </div>

      {/* Subtle progress bar */}
      <div className="mt-6 h-1 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-violet-600 to-violet-400 animate-pulse" />
      </div>
    </div>
  )
}