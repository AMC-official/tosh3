import { useState, useEffect } from "react"

export type CompilerStatus = "idle" | "queued" | "compiling" | "parsing" | "building" | "vm-init" | "complete" | "error"

interface CompilerLoaderProps {
  /** Whether the loader should be visible. */
  visible: boolean
  /** Current compiler status (mirrors `CompilationManager` while a build is in flight). */
  status?: CompilerStatus
  /** Called when the user taps to dismiss the loader. */
  onDismiss?: () => void
}

const STATUS_LABELS: Record<CompilerStatus, string> = {
  idle: "",
  queued: "Queued...",
  compiling: "Compiling...",
  parsing: "Parsing grammar...",
  building: "Building AST...",
  "vm-init": "Initializing VM...",
  complete: "Complete!",
  error: "Error occurred",
}

const FADE_MS = 300

/**
 * Project / compiler loading state.
 * Shown when a project is compiled (opening a .sb3, "New Project", the stage preview, Run).
 *
 * Shows the real phase the compiler reports — queued while the debounce runs, compiling while the
 * worker builds — over a purple progress bar. When status is "complete" or "error" the animation
 * stops and the final state is held until the parent dismisses the loader (auto after 2s, or on tap).
 * The whole overlay fades out rather than snapping away.
 */
export default function CompilerLoader({ visible, status = "idle", onDismiss }: CompilerLoaderProps) {
  const [progress, setProgress] = useState(0)
  const [mounted, setMounted] = useState(visible)

  // Keep the overlay in the DOM long enough to fade out after `visible` flips off.
  useEffect(() => {
    if (visible) {
      setMounted(true)
      return
    }
    const t = setTimeout(() => setMounted(false), FADE_MS)
    return () => clearTimeout(t)
  }, [visible])

  const terminal = status === "complete" || status === "error"

  // Indeterminate progress: loops while a compile is queued or running.
  useEffect(() => {
    if (!visible || terminal) return
    setProgress(0)
    const id = setInterval(() => setProgress(p => (p >= 100 ? 0 : p + 12.5)), 200)
    return () => clearInterval(id)
  }, [visible, terminal, status])

  if (!mounted) return null

  const isError = status === "error"
  const isComplete = status === "complete"
  const label = STATUS_LABELS[status]
  const barWidth = isComplete ? "100%" : isError ? "0%" : terminal ? "0%" : `${progress}%`

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Compiling project"
      onClick={onDismiss}
      // Sit at the bottom edge of the top safe area (below the status bar / cutout) instead of
      // under it, so the status text and bar are never hidden by the system UI.
      style={{ top: "var(--safe-top)" }}
      className={`fixed left-0 right-0 z-50 flex h-14 items-center bg-white/80 dark:bg-[#162036]/80 backdrop-blur-sm transition-opacity duration-300 pointer-events-auto cursor-pointer ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex items-center gap-3 px-4">
        {/* Status text */}
        <span
          className={`text-sm font-medium transition-colors duration-300 ${
            isError
              ? "text-red-600 dark:text-red-400"
              : isComplete
              ? "text-green-600 dark:text-green-400"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {label}
        </span>

        {/* Progress bar */}
        <div className="h-2 w-40 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-200 ease-out ${
              isError
                ? "bg-red-500"
                : "bg-gradient-to-r from-violet-600 to-violet-400"
            } ${terminal ? "" : "animate-pulse"}`}
            style={{ width: barWidth }}
          />
        </div>
      </div>
    </div>
  )
}
