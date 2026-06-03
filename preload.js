const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  runLoginAndRequest: (payload) => ipcRenderer.invoke('run-login-and-request', payload)
});
