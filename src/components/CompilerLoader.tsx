import { useState, useEffect } from "react"

type CompilerStatus = "idle" | "parsing" | "building" | "vm-init" | "complete" | "error"

interface CompilerLoaderProps {
  /** Whether the loader should be visible. */
  visible: boolean
  /** Current compiler status. */
  status?: CompilerStatus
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

/**
 * Project / compiler loading state.
 * Shown when a user opens a .sb3 file, clicks "New Project",
 * or when the compiler is actively parsing/compiling.
 *
 * Uses a non-intrusive overlay with cycling status text and a
 * smooth progress bar using purple gradient.
 * Stops animation when status is "complete" or "error".
 */
export default function CompilerLoader({ visible, status = "parsing" }: CompilerLoaderProps) {
  const [currentStatus, setCurrentStatus] = useState(status)
  const [progress, setProgress] = useState(0)
  const [isAnimating, setIsAnimating] = useState(true)

  // Stop animation when status is complete or error
  useEffect(() => {
    if (status === "complete" || status === "error") {
      setIsAnimating(false)
    } else {
      setIsAnimating(true)
    }
  }, [status])

  // Cycle through statuses while visible and animating
  useEffect(() => {
    if (!visible || !isAnimating) {
      return
    }

    let index = 0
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

  // Update currentStatus when status prop changes
  useEffect(() => {
    if (status && status !== "idle") {
      setCurrentStatus(status)
    }
  }, [status])

  if (!visible) return null

  const label = STATUS_LABELS[currentStatus]

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Compiling project"
      className="fixed top-0 left-0 right-0 z-50 flex h-14 items-center bg-white/80 dark:bg-[#162036]/80 backdrop-blur-sm transition-colors duration-300 pointer-events-none"
    >
      <div className="flex items-center gap-3 px-4">
        {/* Status text */}
        <span
          className={`text-sm font-medium transition-colors duration-300 ${
            currentStatus === "error"
              ? "text-red-600 dark:text-red-400"
              : currentStatus === "complete"
              ? "text-green-600 dark:text-green-400"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {label}
        </span>

        {/* Progress bar */}
        <div className="h-2 w-40 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-violet-600 to-violet-400 transition-all duration-200 ease-out ${
              isAnimating ? "animate-pulse" : ""
            }`}
            style={{ width: isAnimating ? `${progress}%` : currentStatus === "complete" ? "100%" : "0%" }}
          />
        </div>
      </div>
    </div>
  )
}