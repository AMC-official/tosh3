import { useEffect, useState } from "react"

interface BootLoaderProps {
  /** Whether the boot loader should be visible. */
  visible: boolean
}

/**
 * Initial app boot loader shown while the React app hydrates and the
 * initial project/autosave loads. Full-screen, theme-aware overlay with
 * a pulsing "Tosh3" logo and animated status text.
 */
export default function BootLoader({ visible }: BootLoaderProps) {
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
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-white transition-colors duration-300 dark:bg-[#162036]"
    >
      {/* Logo */}
      <div className="relative mb-8 animate-pulse">
        <div className="text-5xl font-extrabold tracking-tight">
          <span className="text-[#4C97FF]">Tosh</span>
          <span className="text-[#FF8C1A]">3</span>
        </div>
        {/* Subtle glow */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 blur-2xl opacity-40 animate-pulse"
          style={{
            background: "radial-gradient(circle, #4C97FF 0%, #FF8C1A 100%)",
          }}
        />
      </div>

      {/* Animated status text */}
      <div className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-200">
        <span>{displayedText}</span>
        <span
          className="inline-block h-4 w-[2px] bg-[#4C97FF] animate-pulse"
          aria-hidden="true"
        />
      </div>

      {/* Subtle progress bar */}
      <div className="mt-6 h-1 w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-[#4C97FF] to-[#FF8C1A] animate-pulse" />
      </div>
    </div>
  )
}