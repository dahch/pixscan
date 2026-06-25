const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  checkSetupStatus: () => ipcRenderer.invoke('check-setup-status'),
  startSetup: () => ipcRenderer.send('start-setup'),
  onSetupProgress: (callback) => ipcRenderer.on('setup-progress', (event, data) => callback(data)),
  onSetupComplete: (callback) => ipcRenderer.on('setup-complete', (event) => callback()),
  onSetupError: (callback) => ipcRenderer.on('setup-error', (event, err) => callback(err)),
  
  processImage: (base64Image, targetLanguage) => ipcRenderer.invoke('process-image', { base64Image, targetLanguage }),
  readClipboardImage: () => ipcRenderer.invoke('read-clipboard-image'),
  selectImageFile: () => ipcRenderer.invoke('select-image-file'),
  copyToClipboard: (text) => ipcRenderer.invoke('copy-to-clipboard', text),
  
  getServerStatus: () => ipcRenderer.invoke('get-server-status'),
  onServerStatusChange: (callback) => ipcRenderer.on('server-status-change', (event, status) => callback(status)),

  // VLM (Vision Model) Specific APIs
  checkVlmSetupStatus: () => ipcRenderer.invoke('check-vlm-setup-status'),
  startVlmSetup: () => ipcRenderer.send('start-vlm-setup'),
  onVlmSetupProgress: (callback) => ipcRenderer.on('vlm-setup-progress', (event, data) => callback(data)),
  onVlmSetupComplete: (callback) => ipcRenderer.on('vlm-setup-complete', (event) => callback()),
  onVlmSetupError: (callback) => ipcRenderer.on('vlm-setup-error', (event, err) => callback(err)),
  analyzeImage: (base64Image, prompt) => ipcRenderer.invoke('analyze-image', { base64Image, prompt })
});

