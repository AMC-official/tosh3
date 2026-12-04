/**
 * Android: the WebView normally reports the status bar and display cutout as
 * env(safe-area-inset-*) once the page is edge-to-edge (viewport-fit=cover).
 * A Tauri Android shell can lay the page out edge-to-edge without passing
 * WindowInsets to the WebView, so those insets silently read 0px and the
 * toolbar ends up under the status bar (tauri#14240). When that happens, fall
 * back to the usual 24dp (= 24 CSS px) status bar height so the app stays
 * below it; a build that does report the inset keeps the exact value.
 */
export function installSafeAreaFallback() {
  if (!/Android/i.test(navigator.userAgent) || !("__TAURI_INTERNALS__" in window)) return
  const root = document.documentElement
  const inset = (name: string) => parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0
  const top = inset("--safe-top")
  if (top > 0) return
  // 24px is a status bar without a cutout; the padding is still better than
  // drawing the toolbar over the clock and the notification icons.
  root.style.setProperty("--safe-top", "24px")
  console.info("[safe-area] env(safe-area-inset-top) was 0px; falling back to 24px")
}
