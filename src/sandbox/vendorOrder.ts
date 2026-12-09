/** Boot order for the Scratch vendor bundles. Must match public/sandbox/index.html. */
export const VENDOR_BOOT_ORDER = [
  "vendor/scratch-storage.js",
  "vendor/scratch-svg-renderer.js",
  "vendor/scratch-vm.js",
  "vendor/scratch-render.js",
] as const
