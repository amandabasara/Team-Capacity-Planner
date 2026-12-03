const { contextBridge, ipcRenderer } = require("electron");

function callStorage(action, payload) {
  const result = ipcRenderer.sendSync("vault-storage", action, payload);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

async function callVault(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

contextBridge.exposeInMainWorld("desktopVault", {
  status: () => callVault("vault-status"),
  initialize: (password, data) => callVault("vault-initialize", password, data),
  unlock: (password) => callVault("vault-unlock", password),
  getItem: (key) => callStorage("get", key),
  setItems: (values) => callStorage("set", values),
});
