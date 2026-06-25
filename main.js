const { app, BrowserWindow, ipcMain, dialog, clipboard } = require('electron');
app.name = 'PixScan';
const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const { createWorker } = require('tesseract.js');


// Port for the local llama-server
const PORT = 50434;
const SERVER_URL = `http://127.0.0.1:${PORT}`;

let mainWindow = null;
let serverProcess = null;
let serverStatus = 'offline'; // 'offline' | 'starting' | 'running' | 'error'
let activeDownloadRequest = null;

// Determine paths inside the userData directory for self-containment
const userDataPath = app.getPath('userData');
const binDir = path.join(userDataPath, 'bin');
const modelsDir = path.join(userDataPath, 'models');
const tessdataDir = path.join(userDataPath, 'tessdata');

const serverBinaryName = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
const serverBinaryPath = path.join(binDir, serverBinaryName);

// Model and Tesseract filenames
const textModelName = 'qwen2.5-1.5b-instruct-q4_k_m.gguf';
const textModelPath = path.join(modelsDir, textModelName);

const tessdataName = 'eng.traineddata.gz';
const tessdataPath = path.join(tessdataDir, tessdataName);

// VLM (Vision-Language Model) Moondream2 filenames and URLs
const vlmTextModelName = 'moondream2-text-model-f16_ct-vicuna.gguf';
const vlmTextModelPath = path.join(modelsDir, vlmTextModelName);
const vlmTextModelUrl = 'https://huggingface.co/ggml-org/moondream2-20250414-GGUF/resolve/main/moondream2-text-model-f16_ct-vicuna.gguf';

const vlmMmprojName = 'moondream2-mmproj-f16-20250414.gguf';
const vlmMmprojPath = path.join(modelsDir, vlmMmprojName);
const vlmMmprojUrl = 'https://huggingface.co/ggml-org/moondream2-20250414-GGUF/resolve/main/moondream2-mmproj-f16-20250414.gguf';

// Ensure directories exist
if (!fs.existsSync(binDir)) fs.mkdirSync(binDir, { recursive: true });
if (!fs.existsSync(modelsDir)) fs.mkdirSync(modelsDir, { recursive: true });
if (!fs.existsSync(tessdataDir)) fs.mkdirSync(tessdataDir, { recursive: true });



function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset', // Sleek modern titlebar on Mac
    backgroundColor: '#0B0F19',
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Hide the standard menu bar
  mainWindow.setMenuBarVisibility(false);

  // In development, load the Vite dev server URL.
  // In production, load the built index.html.
  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
    // Open DevTools in dev mode
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC check setup status
ipcMain.handle('check-setup-status', () => {
  const binaryExists = fs.existsSync(serverBinaryPath);
  const textModelExists = fs.existsSync(textModelPath);
  const tessdataExists = fs.existsSync(tessdataPath);

  // Verify if a required shared library exists to prevent false positives from broken setups
  const dylibExists = process.platform === 'darwin' 
    ? fs.existsSync(path.join(binDir, 'libllama-server-impl.dylib'))
    : true; // Skip library check on other OS for now, fallback to binary check

  const isSetup = binaryExists && dylibExists && textModelExists && tessdataExists;

  return {
    binaryExists: binaryExists && dylibExists,
    textModelExists,
    tessdataExists, // reports if tesseract training data exists
    isSetup
  };
});

// IPC check VLM setup status
ipcMain.handle('check-vlm-setup-status', () => {
  const textModelExists = fs.existsSync(vlmTextModelPath);
  const mmprojExists = fs.existsSync(vlmMmprojPath);
  return {
    isSetup: textModelExists && mmprojExists
  };
});

// IPC trigger VLM setup/download
ipcMain.on('start-vlm-setup', async () => {
  try {
    // 1. Download Vision Projector if missing
    if (!fs.existsSync(vlmMmprojPath)) {
      const tempPath = vlmMmprojPath + '.tmp';
      await downloadWithProgress(vlmMmprojUrl, tempPath, 'Moondream Vision Projector (240MB)', 'vlm-setup-progress');
      fs.renameSync(tempPath, vlmMmprojPath);
    }

    // 2. Download Text Model if missing
    if (!fs.existsSync(vlmTextModelPath)) {
      const tempPath = vlmTextModelPath + '.tmp';
      await downloadWithProgress(vlmTextModelUrl, tempPath, 'Moondream Language Model (2.8GB)', 'vlm-setup-progress');
      fs.renameSync(tempPath, vlmTextModelPath);
    }

    if (mainWindow) {
      mainWindow.webContents.send('vlm-setup-complete');
    }
  } catch (err) {
    console.error('VLM Setup failed:', err);
    if (mainWindow) {
      mainWindow.webContents.send('vlm-setup-error', err.message);
    }
  }
});




// IPC read clipboard image
ipcMain.handle('read-clipboard-image', () => {
  const img = clipboard.readImage();
  if (img.isEmpty()) {
    return null;
  }
  // Return base64 string with proper data URI prefix
  return img.toDataURL();
});

// IPC copy to clipboard
ipcMain.handle('copy-to-clipboard', (event, text) => {
  clipboard.writeText(text);
  return true;
});

// IPC select image file
ipcMain.handle('select-image-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const filePath = result.filePaths[0];
  const fileBuffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const mimeType = ext === 'jpg' ? 'jpeg' : ext;
  
  return {
    name: path.basename(filePath),
    dataUrl: `data:image/${mimeType};base64,${fileBuffer.toString('base64')}`
  };
});

// IPC get server status
ipcMain.handle('get-server-status', () => {
  return serverStatus;
});

function updateServerStatus(status) {
  serverStatus = status;
  if (mainWindow) {
    mainWindow.webContents.send('server-status-change', status);
  }
}

// IPC process image (inference via Tesseract OCR + local Translation model)
ipcMain.handle('process-image', async (event, { base64Image, targetLanguage }) => {
  // 1. Run local high-resolution Tesseract OCR
  let extractedText = '';
  try {
    const worker = await createWorker('eng', 1, {
      cachePath: tessdataDir,
      gzip: true,
      logger: (m) => console.log(`[Tesseract] ${m.status}: ${Math.round(m.progress * 100)}%`)
    });
    const result = await worker.recognize(base64Image);
    await worker.terminate();
    extractedText = result.data.text || '';
  } catch (err) {
    console.error('Tesseract OCR failed:', err);
    throw new Error('Failed to extract text from image: ' + err.message);
  }

  // Trim whitespace
  extractedText = extractedText.trim();

  // If extraction is empty, stop early
  if (!extractedText) {
    return 'No readable text was found in the image.';
  }

  // If Extract Only, return the text directly (no LLM translation needed!)
  if (!targetLanguage || targetLanguage === 'Extract Only') {
    return extractedText;
  }

  // 2. If translation is requested, ensure local Qwen2.5 translation model is loaded
  try {
    await ensureServerType('qwen');
  } catch (err) {
    throw new Error('Failed to load translation model: ' + err.message);
  }


  const requestBody = JSON.stringify({
    model: 'qwen2.5-1.5b-instruct',
    messages: [
      {
        role: 'system',
        content: 'You are a professional translator. Translate the user\'s text into the requested language. Maintain the formatting, layout, code syntax, line breaks, and indentation exactly as in the original. Output ONLY the translation, without any introduction, greetings, or explanation.'
      },
      {
        role: 'user',
        content: `Translate the following text into ${targetLanguage}:\n\n${extractedText}`
      }
    ],
    max_tokens: 2048,
    temperature: 0.1, // Low temperature for consistent translation
    stream: false
  });

  return new Promise((resolve, reject) => {
    const url = new URL(`${SERVER_URL}/v1/chat/completions`);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`Server returned code ${res.statusCode}: ${data}`));
          return;
        }

        try {
          const json = JSON.parse(data);
          const text = json.choices[0].message.content;
          resolve(text.trim());
        } catch (e) {
          reject(new Error('Failed to parse server response: ' + e.message));
        }
      });
    });

    req.on('error', (err) => {
      reject(new Error('Communication with server failed: ' + err.message));
    });

    req.write(requestBody);
    req.end();
  });
});

// IPC process image description / visual question answering (VLM)
ipcMain.handle('analyze-image', async (event, { base64Image, prompt }) => {
  try {
    await ensureServerType('moondream');
  } catch (err) {
    throw new Error('Failed to load local vision model: ' + err.message);
  }

  const promptText = prompt || 'Describe this image in detail.';

  const requestBody = JSON.stringify({
    model: 'moondream2',
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: base64Image
            }
          },
          {
            type: 'text',
            text: promptText
          }
        ]
      }
    ],
    max_tokens: 1024,
    temperature: 0.2, // Low temperature to reduce hallucination and improve deterministic description
    repeat_penalty: 1.1, // Soft repetition penalty to prevent looping without distorting vocab probability
    stream: false
  });

  return new Promise((resolve, reject) => {
    const url = new URL(`${SERVER_URL}/v1/chat/completions`);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`Server returned code ${res.statusCode}: ${data}`));
          return;
        }

        try {
          const json = JSON.parse(data);
          const text = json.choices[0].message.content || '';
          resolve(text.trim());
        } catch (e) {
          reject(new Error('Failed to parse server response: ' + e.message));
        }
      });
    });

    req.on('error', (err) => {
      reject(new Error('Communication with server failed: ' + err.message));
    });

    req.write(requestBody);
    req.end();
  });
});



// Helper: Download a file with progress reporting
function downloadWithProgress(url, destPath, fileLabel, ipcEventName = 'setup-progress') {
  return new Promise((resolve, reject) => {
    let fileStream = null;
    let requestObj = null;

    function startDownload(downloadUrl) {
      const parsedUrl = new URL(downloadUrl);
      const protocol = parsedUrl.protocol === 'https:' ? https : http;

      requestObj = protocol.get(downloadUrl, (response) => {
        // Handle HTTP redirects (GitHub/HF use them heavily)
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          startDownload(response.headers.location);
          return;
        }

        if (response.statusCode !== 200) {
          reject(new Error(`Server responded with status ${response.statusCode} for ${fileLabel}`));
          return;
        }

        const totalBytes = parseInt(response.headers['content-length'], 10) || 0;
        let downloadedBytes = 0;
        let lastReportTime = Date.now();
        let lastReportBytes = 0;

        fileStream = fs.createWriteStream(destPath);
        response.pipe(fileStream);

        response.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          
          const now = Date.now();
          if (now - lastReportTime >= 200 || downloadedBytes === totalBytes) {
            const timeDelta = (now - lastReportTime) / 1000; // in seconds
            const bytesDelta = downloadedBytes - lastReportBytes;
            const speedBytesPerSec = timeDelta > 0 ? (bytesDelta / timeDelta) : 0;
            
            // Format speed
            let speedStr = '';
            if (speedBytesPerSec > 1024 * 1024) {
              speedStr = `${(speedBytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
            } else if (speedBytesPerSec > 1024) {
              speedStr = `${(speedBytesPerSec / 1024).toFixed(0)} KB/s`;
            } else {
              speedStr = `${speedBytesPerSec.toFixed(0)} B/s`;
            }

            if (mainWindow) {
              mainWindow.webContents.send(ipcEventName, {
                label: fileLabel,
                percent: totalBytes > 0 ? Math.round((downloadedBytes / totalBytes) * 100) : 0,
                downloaded: downloadedBytes,
                total: totalBytes,
                speed: speedStr
              });
            }


            lastReportTime = now;
            lastReportBytes = downloadedBytes;
          }
        });

        fileStream.on('finish', () => {
          fileStream.close();
          resolve();
        });

        fileStream.on('error', (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
      });

      requestObj.on('error', (err) => {
        reject(err);
      });
    }

    startDownload(url);
  });
}

// Recursive helper to search a directory for a specific file
function findFileRecursive(dir, filename) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      const found = findFileRecursive(fullPath, filename);
      if (found) return found;
    } else if (file === filename) {
      return fullPath;
    }
  }
  return null;
}

// Helper: Copy all files in a directory to another directory recursively
function copyFolderContentsSync(srcDir, destDir) {
  const files = fs.readdirSync(srcDir);
  for (const file of files) {
    const srcPath = path.join(srcDir, file);
    const destPath = path.join(destDir, file);
    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      if (!fs.existsSync(destPath)) fs.mkdirSync(destPath, { recursive: true });
      copyFolderContentsSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      // If it's a binary or library, make it executable and remove quarantine on macOS
      const isExecutableOrLib = file.endsWith('.dylib') || file.endsWith('.so') || file.startsWith('llama-') || file === 'llama';
      if ((process.platform === 'darwin' || process.platform === 'linux') && isExecutableOrLib) {
        try {
          fs.chmodSync(destPath, '755');
          if (process.platform === 'darwin') {
            exec(`xattr -d com.apple.quarantine "${destPath}"`);
          }
        } catch (e) {
          // Ignore
        }
      }
    }
  }
}

// IPC trigger setup/download
ipcMain.on('start-setup', async () => {
  try {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    
    let binaryUrl = '';
    let archiveName = '';
    
    if (process.platform === 'darwin') {
      archiveName = 'llama-temp.tar.gz';
      binaryUrl = `https://github.com/ggml-org/llama.cpp/releases/download/b9789/llama-b9789-bin-macos-${arch}.tar.gz`;
    } else if (process.platform === 'win32') {
      archiveName = 'llama-temp.zip';
      binaryUrl = `https://github.com/ggml-org/llama.cpp/releases/download/b9789/llama-b9789-bin-win-cpu-${arch}.zip`;
    } else {
      // Linux / Ubuntu
      archiveName = 'llama-temp.tar.gz';
      binaryUrl = `https://github.com/ggml-org/llama.cpp/releases/download/b9789/llama-b9789-bin-ubuntu-${arch}.tar.gz`;
    }

    const textModelUrl = `https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/${textModelName}`;
    const tessdataUrl = `https://tessdata.projectnaptha.com/4.0.0/${tessdataName}`;

    // Verify if binary or any dylibs are missing
    const binaryExists = fs.existsSync(serverBinaryPath);
    const dylibExists = process.platform === 'darwin' ? fs.existsSync(path.join(binDir, 'libllama-server-impl.dylib')) : true;

    // 1. Download llama.cpp server binary and libraries if missing
    if (!binaryExists || !dylibExists) {
      const archivePath = path.join(binDir, archiveName);
      await downloadWithProgress(binaryUrl, archivePath, 'llama.cpp Server binary');

      // Extract server binary from archive
      const extractTempDir = path.join(binDir, 'extract_temp');
      if (!fs.existsSync(extractTempDir)) fs.mkdirSync(extractTempDir, { recursive: true });

      await new Promise((resolve, reject) => {
        exec(`tar -xf "${archivePath}" -C "${extractTempDir}"`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      // Find the extracted subdirectory (if exists, otherwise use root extractTempDir)
      const subdirs = fs.readdirSync(extractTempDir).filter(f => fs.statSync(path.join(extractTempDir, f)).isDirectory());
      const srcFolder = subdirs.length > 0 ? path.join(extractTempDir, subdirs[0]) : extractTempDir;

      // Copy all contents of the subfolder into binDir
      copyFolderContentsSync(srcFolder, binDir);

      // Cleanup temp files
      fs.rmSync(extractTempDir, { recursive: true, force: true });
      fs.unlinkSync(archivePath);
    }


    // 2. Download Text LLM Model if missing
    if (!fs.existsSync(textModelPath)) {
      const tempPath = textModelPath + '.tmp';
      await downloadWithProgress(textModelUrl, tempPath, 'Qwen2.5 1.5B Translation Model (980MB)');
      fs.renameSync(tempPath, textModelPath);
    }

    // 3. Download Tesseract Language Data if missing
    if (!fs.existsSync(tessdataPath)) {
      const tempPath = tessdataPath + '.tmp';
      await downloadWithProgress(tessdataUrl, tempPath, 'Tesseract English OCR Data (4MB)');
      fs.renameSync(tempPath, tessdataPath);
    }

    if (mainWindow) {
      mainWindow.webContents.send('setup-complete');
    }

    // Auto start server after successful setup
    startLlamaServer();

  } catch (err) {
    console.error('Setup failed:', err);
    if (mainWindow) {
      mainWindow.webContents.send('setup-error', err.message);
    }
  }
});


// Helper: Kill any process running on the specified port
function killProcessOnPort(port) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      exec(`netstat -ano | findstr :${port}`, (err, stdout) => {
        if (stdout) {
          const lines = stdout.split('\n');
          for (const line of lines) {
            const parts = line.trim().split(/\s+/);
            if (parts.length >= 5 && parts[1].endsWith(`:${port}`)) {
              const pid = parts[4];
              exec(`taskkill /F /PID ${pid}`, () => resolve());
              return;
            }
          }
        }
        resolve();
      });
    } else {
      // macOS / Linux
      exec(`lsof -t -i :${port} | xargs kill -9`, () => {
        resolve();
      });
    }
  });
}

// Helper: Ensure a specific model type is loaded on the local llama-server
let currentModelType = null; // 'qwen' | 'moondream'

async function ensureServerType(type) {
  if (serverStatus === 'running' && currentModelType === type) {
    return;
  }
  
  await startLlamaServer(type);
  
  // Wait until server status transitions to running
  return new Promise((resolve, reject) => {
    let checkCount = 0;
    const interval = setInterval(() => {
      if (serverStatus === 'running' && currentModelType === type) {
        clearInterval(interval);
        resolve();
      } else if (serverStatus === 'error') {
        clearInterval(interval);
        reject(new Error('Failed to start local AI server. Check logs.'));
      } else {
        checkCount++;
        if (checkCount >= 30) { // 30s timeout
          clearInterval(interval);
          reject(new Error('Server start timed out.'));
        }
      }
    }, 1000);
  });
}

// Start the background llama-server process with a specific model configuration
async function startLlamaServer(modelType = 'qwen') {
  if (serverProcess && currentModelType === modelType) {
    console.log(`Server already running ${modelType}...`);
    return;
  }

  updateServerStatus('starting');
  console.log(`Starting llama-server for ${modelType}...`);
  
  // Kill any existing server and clean up port
  killServerProcess(true);
  await killProcessOnPort(PORT);

  // Re-confirm starting state after port cleaning
  updateServerStatus('starting');

  let args = [];
  if (modelType === 'qwen') {
    args = [
      '-m', textModelPath,
      '--port', PORT.toString(),
      '--host', '127.0.0.1',
      '-ngl', '99', // GPU layers offloading
      '-c', '4096', // Context size
      '-np', '1' // Limit to 1 slot to save memory and avoid multi-slot overhead
    ];
  } else if (modelType === 'moondream') {
    args = [
      '-m', vlmTextModelPath,
      '--mmproj', vlmMmprojPath,
      '--port', PORT.toString(),
      '--host', '127.0.0.1',
      '-ngl', '99', // GPU layers offloading
      '-c', '2048', // Context size
      '-np', '1', // Single slot to prevent slot mismatch/overlap
      '--no-cache-prompt', // Disable slot prompt/KV caching to prevent image context corruption across different images
      '--no-jinja' // Disable Jinja template for multimodal VLM
    ];
  }

  // Prepare server log file in userData
  const logPath = path.join(userDataPath, 'llama-server.log');
  fs.writeFileSync(logPath, `--- Server Start (${modelType}): ${new Date().toISOString()} ---\n`);
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });

  serverProcess = spawn(serverBinaryPath, args);
  currentModelType = modelType;

  serverProcess.stdout.on('data', (data) => {
    logStream.write(data);
    console.log(`[llama-server] ${data}`);
  });

  serverProcess.stderr.on('data', (data) => {
    logStream.write(data);
    console.error(`[llama-server-error] ${data}`);
  });


  serverProcess.on('close', (code) => {
    console.log(`llama-server process exited with code ${code}`);
    serverProcess = null;
    updateServerStatus('offline');
  });

  // Poll server health
  let pollAttempts = 0;
  const maxPollAttempts = 30; // 30 seconds max startup timeout

  function pollServerHealth() {
    if (!serverProcess) return;

    const req = http.get(`${SERVER_URL}/health`, (res) => {
      if (res.statusCode === 200) {
        console.log('llama-server is healthy and listening!');
        updateServerStatus('running');
      } else {
        scheduleNextPoll();
      }
    });

    req.on('error', () => {
      scheduleNextPoll();
    });

    req.end();
  }

  function scheduleNextPoll() {
    pollAttempts++;
    if (pollAttempts >= maxPollAttempts) {
      console.error('llama-server failed to start within timeout.');
      updateServerStatus('error');
      killServerProcess();
    } else {
      setTimeout(pollServerHealth, 1000);
    }
  }

  setTimeout(pollServerHealth, 1500); // Wait 1.5s before first check
}

function killServerProcess(keepStartingState = false) {
  if (serverProcess) {
    console.log('Killing llama-server process...');
    serverProcess.removeAllListeners('close');
    serverProcess.kill('SIGTERM');
    serverProcess = null;
    if (!keepStartingState) {
      updateServerStatus('offline');
    }
  }
}

// App lifecycle hooks
app.whenReady().then(() => {
  createWindow();

  // Check setup on startup and auto start server if ready
  const binaryExists = fs.existsSync(serverBinaryPath);
  const textModelExists = fs.existsSync(textModelPath);
  const tessdataExists = fs.existsSync(tessdataPath);

  if (binaryExists && textModelExists && tessdataExists) {
    startLlamaServer('qwen');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  killServerProcess();
  app.quit(); // Quit unconditionally to prevent background processes from running
});

app.on('will-quit', () => {
  killServerProcess();
});
