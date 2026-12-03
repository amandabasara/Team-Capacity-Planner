const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Vault } = require("./vault.cjs");

protocol.registerSchemesAsPrivileged([{ scheme: "alignment", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const userDataDirectory = app.commandLine.getSwitchValue("user-data-dir");
if (userDataDirectory) app.setPath("userData", userDataDirectory);
const vault = new Vault(path.join(app.getPath("userData"), "alignment-vault.json"));
let mainWindow;

function assertTrusted(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame || !event.senderFrame.url.startsWith("alignment://app/")) {
    throw new Error("Untrusted vault request.");
  }
}

function result(operation) {
  try { return { ok: true, value: operation() }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : "The vault operation failed." }; }
}

ipcMain.handle("vault-status", (event) => result(() => { assertTrusted(event); return vault.exists(); }));
ipcMain.handle("vault-initialize", (event, password, data) => result(() => { assertTrusted(event); vault.initialize(password, data); }));
ipcMain.handle("vault-unlock", (event, password) => result(() => { assertTrusted(event); vault.unlock(password); }));
ipcMain.on("vault-storage", (event, action, payload) => {
  event.returnValue = result(() => {
    assertTrusted(event);
    if (action === "get") return vault.getItem(payload);
    if (action === "set") return vault.setItems(payload);
    throw new Error("Invalid vault operation.");
  });
});

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (!["https:", "http:", "mailto:"].includes(parsed.protocol)) return;
    void shell.openExternal(parsed.href).catch((error) => console.error("Could not open external link:", error));
  } catch (error) {
    console.error("Invalid external link:", error);
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    title: "Alignment Hub",
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: path.join(__dirname, "preload.cjs") },
  });
  mainWindow = window;
  window.webContents.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) vault.lock();
  });
  window.on("closed", () => { vault.lock(); mainWindow = undefined; });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("alignment://app/")) return;
    event.preventDefault();
    openExternal(url);
  });
  void window.loadURL("alignment://app/").catch((error) => {
    console.error("Could not load the desktop application:", error);
    dialog.showErrorBox("Alignment Hub", "Could not load the desktop application. Please reinstall it.");
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });
  app.whenReady().then(() => {
    const root = path.join(app.getAppPath(), "dist");
    protocol.handle("alignment", async (request) => {
      const url = new URL(request.url);
      if (url.hostname !== "app") return new Response("Not found", { status: 404 });
      let filename;
      try {
        filename = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
      } catch {
        return new Response("Invalid path", { status: 400 });
      }
      if (!filename.startsWith(`${root}${path.sep}`)) return new Response("Not found", { status: 404 });
      const response = await net.fetch(pathToFileURL(filename).href);
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'");
      return new Response(response.body, { status: response.status, headers });
    });
    session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (_details, callback) => callback({ cancel: true }));
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  }).catch((error) => {
    console.error("Could not start Alignment Hub:", error);
    dialog.showErrorBox("Alignment Hub", "Could not start the desktop application.");
    app.quit();
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
