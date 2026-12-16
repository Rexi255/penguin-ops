// Entry point of the desktop app's renderer, loaded by index.html: it starts the game on the
// desktop API of the Electron preload script (ADR 0014, ADR 0033).
import { getDesktopApi } from "./desktop-bridge";
import { startApp } from "./start-app";

await startApp(getDesktopApi());
