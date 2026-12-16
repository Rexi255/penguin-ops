// Entry point of the browser version (ADR 0168), loaded by web.html: it chooses where the game
// keeps its files, builds the browser's desktop on it and starts the game like the desktop app.
import { startApp } from "../start-app";
import { createBrowserDesktop, inputPickFile, linkSaveFile } from "./browser-desktop";
import { chooseWebHost } from "./web-host";

const host = await chooseWebHost({
  window,
  localStorage: () => window.localStorage,
  wait: (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    }),
});
if (host.storage === "memory") {
  console.warn("PenguinOps cannot keep saves in this browser: they last until the page closes.");
}

await startApp(
  createBrowserDesktop({
    store: host.store,
    version: PENGUIN_OPS_VERSION,
    document,
    saveFile: host.saveFile ?? linkSaveFile(document),
    pickFile: inputPickFile(document),
    restart: () => {
      window.location.reload();
    },
  }),
);
