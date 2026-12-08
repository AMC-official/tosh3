import { useState, useEffect } from "react"

type CompilerStatus = "idle" | "parsing" | "building" | "vm-init" | "complete" | "error"

interface CompilerLoaderProps {
  /** Whether the loader should be visible. */
  visible: boolean
  /** Current compiler status. */
  status?: CompilerStatus
  /** Called when the user taps to dismiss the loader. */
  onDismiss?: () => void
}

const STATUS_LABELS: Record<CompilerStatus, string> = {
  idle: "",
  parsing: "Parsing grammar...",
  building: "Building AST...",
  "vm-init": "Initializing VM...",
  complete: "Complete!",
  error: "Error occurred",
}

const CYCLING_STATUSES: CompilerStatus[] = ["parsing", "building", "vm-init"]

const FADE_MS = 300

/**
 * Project / compiler loading state.
 * Shown when a user opens a .sb3 file, clicks "New Project",
 * or when the compiler is actively parsing/compiling.
 *
 * Uses a non-intrusive overlay with cycling status text and a
 * smooth purple progress bar. When status is "complete" or "error"
 * the animation stops and the final state is held until the parent
 * dismisses the loader (auto after 2s, or on tap). The whole overlay
 * fades out rather than snapping away.
 */
export default function CompilerLoader({ visible, status = "parsing", onDismiss }: CompilerLoaderProps) {
  const [currentStatus, setCurrentStatus] = useState(status)
  const [progress, setProgress] = useState(0)
  const [isAnimating, setIsAnimating] = useState(true)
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

  // Stop the cycling animation once a terminal state is reached.
  useEffect(() => {
    setIsAnimating(status !== "complete" && status !== "error")
  }, [status])

  // Cycle through statuses while visible and still animating.
  useEffect(() => {
    if (!visible || !isAnimating) return

    let index = 0
    setProgress(0)
    setCurrentStatus(CYCLING_STATUSES[0])

    const statusInterval = setInterval(() => {
      index = (index + 1) % CYCLING_STATUSES.length
      setCurrentStatus(CYCLING_STATUSES[index])
    }, 800)

    const progressInterval = setInterval(() => {
      setProgress((p) => (p >= 100 ? 0 : p + 12.5))
    }, 200)

    return () => {
      clearInterval(statusInterval)
      clearInterval(progressInterval)
    }
  }, [visible, isAnimating])

  // Reflect the parent's status prop on terminal states.
  useEffect(() => {
    if (status && status !== "idle") setCurrentStatus(status)
  }, [status])

  if (!mounted) return null

  const label = STATUS_LABELS[currentStatus]
  const isError = currentStatus === "error"
  const isComplete = currentStatus === "complete"
  const barWidth = isAnimating ? `${progress}%` : isComplete ? "100%" : "0%"

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Compiling project"
      onClick={onDismiss}
      className={`fixed top-0 left-0 right-0 z-50 flex h-14 items-center bg-white/80 dark:bg-[#162036]/80 backdrop-blur-sm transition-opacity duration-300 pointer-events-auto cursor-pointer ${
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
            } ${isAnimating ? "animate-pulse" : ""}`}
            style={{ width: barWidth }}
          />
        </div>
      </div>
    </div>
  )
}