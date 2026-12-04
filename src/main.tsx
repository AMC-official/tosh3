import { createRoot } from "react-dom/client"
import App from "./App"
import "./index.css"
import { installSafeAreaFallback } from "./safe-area"

installSafeAreaFallback()
createRoot(document.getElementById("root")!).render(<App />)
