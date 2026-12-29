import "./index.css";
import "./styles/transitions.css";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { assetsReady } from "./game/assetFolders";

const rootElement = document.querySelector<HTMLDivElement>("#root")!;

// Until then the root holds index.html's loading screen, so no game begins without its drawings.
// If they can't be had the app opens too, and says why
void assetsReady.finally(() => createRoot(rootElement).render(<App />));
