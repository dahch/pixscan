import React, { useState, useEffect } from 'react';
import { 
  Upload, 
  Clipboard, 
  Image as ImageIcon, 
  Globe, 
  Copy, 
  Check, 
  RotateCw, 
  Cpu, 
  AlertTriangle, 
  Info, 
  X,
  FileText,
  Eye,
  Sparkles,
  MessageSquare,
  HelpCircle,
  HardDrive
} from 'lucide-react';

const LANGUAGES = [
  { code: 'Extract Only', label: 'Extract Only (OCR)' },
  { code: 'Spanish', label: 'Translate to Spanish' },
  { code: 'English', label: 'Translate to English' },
  { code: 'Portuguese', label: 'Translate to Portuguese' },
  { code: 'French', label: 'Translate to French' },
  { code: 'German', label: 'Translate to German' },
  { code: 'Italian', label: 'Translate to Italian' },
  { code: 'Chinese', label: 'Translate to Chinese' },
  { code: 'Japanese', label: 'Translate to Japanese' }
];

const VLM_PRESETS = [
  { 
    id: 'describe', 
    label: 'Detailed Description', 
    prompt: 'Describe this image in detail.' 
  },
  { 
    id: 'ui', 
    label: 'UI & Layout Analysis', 
    prompt: 'Describe the layout and elements of this image in detail.' 
  },
  { 
    id: 'objects', 
    label: 'Object Detection & Counting', 
    prompt: 'List the items you see in this image.' 
  },
  { 
    id: 'custom', 
    label: 'Custom Question...', 
    prompt: '' 
  }
];


export default function App() {
  // Setup states
  const [isSetup, setIsSetup] = useState(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [setupProgress, setSetupProgress] = useState(null);
  const [setupError, setSetupError] = useState(null);
  
  // VLM Setup states
  const [isVlmSetup, setIsVlmSetup] = useState(null);
  const [isVlmDownloading, setIsVlmDownloading] = useState(false);
  const [vlmSetupProgress, setVlmSetupProgress] = useState(null);
  const [vlmSetupError, setVlmSetupError] = useState(null);

  // Navigation state
  const [activeTab, setActiveTab] = useState('ocr'); // 'ocr' | 'vision'

  // App states
  const [serverStatus, setServerStatus] = useState('offline');
  const [image, setImage] = useState(null); // { name: string, dataUrl: string }
  const [targetLanguage, setTargetLanguage] = useState('Extract Only');
  const [processing, setProcessing] = useState(false);
  const [outputText, setOutputText] = useState('');
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // VLM App states
  const [vlmPreset, setVlmPreset] = useState('describe'); // preset ID
  const [customPromptText, setCustomPromptText] = useState('');
  const [vlmProcessing, setVlmProcessing] = useState(false);
  const [vlmOutputText, setVlmOutputText] = useState('');
  const [vlmCopied, setVlmCopied] = useState(false);
  const [vlmErrorMessage, setVlmErrorMessage] = useState(null);

  useEffect(() => {
    // 1. Check if model and binary are set up
    window.electronAPI.checkSetupStatus().then((status) => {
      setIsSetup(status.isSetup);
    });

    // 2. Fetch initial server status
    window.electronAPI.getServerStatus().then((status) => {
      setServerStatus(status);
    });

    // 3. Listen to status changes from main process
    window.electronAPI.onServerStatusChange((status) => {
      setServerStatus(status);
    });

    // 4. Setup download listeners
    window.electronAPI.onSetupProgress((progress) => {
      setSetupProgress(progress);
    });

    window.electronAPI.onSetupComplete(() => {
      setIsDownloading(false);
      setIsSetup(true);
      setSetupProgress(null);
    });

    window.electronAPI.onSetupError((err) => {
      setIsDownloading(false);
      setSetupError(err);
      setSetupProgress(null);
    });

    // 4.5 VLM Setup status check & listeners
    window.electronAPI.checkVlmSetupStatus().then((status) => {
      setIsVlmSetup(status.isSetup);
    });

    window.electronAPI.onVlmSetupProgress((progress) => {
      setVlmSetupProgress(progress);
    });

    window.electronAPI.onVlmSetupComplete(() => {
      setIsVlmDownloading(false);
      setIsVlmSetup(true);
      setVlmSetupProgress(null);
    });

    window.electronAPI.onVlmSetupError((err) => {
      setIsVlmDownloading(false);
      setVlmSetupError(err);
      setVlmSetupProgress(null);
    });

    // 5. Global paste event listener (Cmd+V / Ctrl+V)
    const handlePaste = async (e) => {
      // Don't paste if we are actively focused on a text output and trying to paste text,
      // but since the output text is read-only, we can safely paste images anytime.
      const clipboardData = await window.electronAPI.readClipboardImage();
      if (clipboardData) {
        setImage({
          name: `clipboard-${new Date().toLocaleTimeString().replace(/:/g, '-')}.png`,
          dataUrl: clipboardData
        });
        setErrorMessage(null);
        setVlmErrorMessage(null);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, []);

  // Trigger setup downloads
  const handleStartSetup = () => {
    setIsDownloading(true);
    setSetupError(null);
    window.electronAPI.startSetup();
  };

  // Trigger VLM setup downloads
  const handleStartVlmSetup = () => {
    setIsVlmDownloading(true);
    setVlmSetupError(null);
    window.electronAPI.startVlmSetup();
  };

  // Clipboard paste button click
  const handlePasteClick = async () => {
    const clipboardData = await window.electronAPI.readClipboardImage();
    if (clipboardData) {
      setImage({
        name: `clipboard-${new Date().toLocaleTimeString().replace(/:/g, '-')}.png`,
        dataUrl: clipboardData
      });
      setErrorMessage(null);
      setVlmErrorMessage(null);
    } else {
      setErrorMessage("No image found in clipboard. Copy an image or take a screenshot first.");
      setVlmErrorMessage("No image found in clipboard. Copy an image or take a screenshot first.");
      setTimeout(() => {
        setErrorMessage(null);
        setVlmErrorMessage(null);
      }, 4000);
    }
  };

  // File upload selection
  const handleFileSelect = async () => {
    const file = await window.electronAPI.selectImageFile();
    if (file) {
      setImage(file);
      setErrorMessage(null);
      setVlmErrorMessage(null);
    }
  };

  // Drag and drop handling
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const isImage = file.type.match('image.*');
      
      if (!isImage) {
        setErrorMessage("Unsupported file type. Please drop a .png, .jpg or .jpeg image.");
        setVlmErrorMessage("Unsupported file type. Please drop a .png, .jpg or .jpeg image.");
        setTimeout(() => {
          setErrorMessage(null);
          setVlmErrorMessage(null);
        }, 4000);
        return;
      }

      // Read file to base64
      const reader = new FileReader();
      reader.onload = (event) => {
        setImage({
          name: file.name,
          dataUrl: event.target.result
        });
        setErrorMessage(null);
        setVlmErrorMessage(null);
      };
      reader.readAsDataURL(file);
    }
  };

  // Run OCR / Translation
  const handleProcessImage = async () => {
    if (!image) return;
    setProcessing(true);
    setOutputText('');
    setErrorMessage(null);

    try {
      const result = await window.electronAPI.processImage(image.dataUrl, targetLanguage);
      setOutputText(result);
    } catch (err) {
      console.error(err);
      setErrorMessage(err.message || "An error occurred during inference.");
    } finally {
      setProcessing(false);
    }
  };

  // Copy output to clipboard
  const handleCopyToClipboard = async () => {
    if (!outputText) return;
    await window.electronAPI.copyToClipboard(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Run Vision VLM Analysis
  const handleAnalyzeImage = async () => {
    if (!image) return;
    setVlmProcessing(true);
    setVlmOutputText('');
    setVlmErrorMessage(null);

    // Get the prompt based on selection
    let promptToSend = '';
    if (vlmPreset === 'custom') {
      promptToSend = customPromptText.trim();
      if (!promptToSend) {
        setVlmErrorMessage("Please enter a custom question/prompt.");
        setVlmProcessing(false);
        return;
      }
    } else {
      const selected = VLM_PRESETS.find(p => p.id === vlmPreset);
      promptToSend = selected ? selected.prompt : 'Describe this image in detail.';
    }

    try {
      const result = await window.electronAPI.analyzeImage(image.dataUrl, promptToSend);
      setVlmOutputText(result);
    } catch (err) {
      console.error(err);
      setVlmErrorMessage(err.message || "An error occurred during vision analysis.");
    } finally {
      setVlmProcessing(false);
    }
  };

  // Copy VLM output to clipboard
  const handleCopyVlmToClipboard = async () => {
    if (!vlmOutputText) return;
    await window.electronAPI.copyToClipboard(vlmOutputText);
    setVlmCopied(true);
    setTimeout(() => setVlmCopied(false), 2000);
  };

  const handleClear = () => {
    setImage(null);
    setOutputText('');
    setVlmOutputText('');
    setErrorMessage(null);
    setVlmErrorMessage(null);
  };

  // Loading state during setup check
  if (isSetup === null) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-brand-bg text-brand-text">
        <RotateCw className="w-10 h-10 animate-spin text-brand-accent mb-4" />
        <p className="text-brand-textMuted text-sm font-medium">Verifying application files...</p>
      </div>
    );
  }

  // Render Setup Screen
  if (!isSetup) {
    return (
      <div className="flex flex-col h-screen bg-brand-bg text-brand-text overflow-hidden select-none select-none">
        {/* Custom titlebar spacer */}
        <div className="h-10 w-full flex items-center justify-center border-b border-brand-border bg-brand-bg/50" style={{ WebkitAppRegion: 'drag' }}>
          <span className="text-xs font-semibold text-brand-textMuted select-none">Setup - PixScan</span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-lg mx-auto text-center">
          <div className="w-16 h-16 rounded-2xl bg-brand-accent/10 flex items-center justify-center mb-6 border border-brand-accent/20">
            <Cpu className="w-8 h-8 text-brand-accent animate-pulse" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight mb-2">Local Intelligence Setup</h1>
          <p className="text-brand-textMuted text-sm mb-6 leading-relaxed">
            This application is fully offline and runs models directly on your hardware. 
            On the first launch, we need to download the high-resolution <strong className="text-brand-text">Tesseract OCR</strong> engine and the <strong className="text-brand-text">Qwen2.5 (1.5B)</strong> translation model.
          </p>

          {!isDownloading ? (
            <div className="w-full">
              <button
                onClick={handleStartSetup}
                className="w-full py-3 px-4 rounded-xl bg-brand-accent hover:bg-brand-accentHover text-white font-medium text-sm transition-all shadow-lg shadow-brand-accent/20 flex items-center justify-center gap-2"
              >
                <span>Download Assets (~1.0 GB)</span>
              </button>
              
              <div className="mt-4 p-3 rounded-xl bg-brand-card/50 border border-brand-border flex items-start gap-2.5 text-left">
                <Info className="w-4 h-4 text-brand-accent mt-0.5 shrink-0" />
                <p className="text-xs text-brand-textMuted leading-normal">
                  Downloading from secure servers (GitHub and Hugging Face). Requires around 3.2 GB of disk space. Once set up, the app will work completely offline.
                </p>
              </div>
            </div>
          ) : (
            <div className="w-full space-y-4">
              <div className="p-4 rounded-xl bg-brand-card/70 border border-brand-border text-left">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-medium text-brand-text">
                    {setupProgress?.label || 'Initializing download...'}
                  </span>
                  <span className="text-xs font-semibold text-brand-accent">
                    {setupProgress?.percent ? `${setupProgress.percent}%` : '0%'}
                  </span>
                </div>
                
                {/* Progress bar container */}
                <div className="w-full bg-brand-border h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-brand-accent h-full transition-all duration-200" 
                    style={{ width: `${setupProgress?.percent || 0}%` }}
                  />
                </div>

                {setupProgress && (
                  <div className="flex justify-between items-center mt-3 text-[11px] text-brand-textMuted">
                    <span>
                      {((setupProgress.downloaded || 0) / (1024 * 1024 * 1024)).toFixed(2)} GB / 
                      {((setupProgress.total || 0) / (1024 * 1024 * 1024)).toFixed(2)} GB
                    </span>
                    <span className="font-semibold text-brand-text">{setupProgress.speed || 'Calculating...'}</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-brand-textMuted animate-pulse">Downloading files... Please do not close the application.</p>
            </div>
          )}

          {setupError && (
            <div className="mt-4 p-3 rounded-xl bg-red-950/20 border border-red-800/40 flex items-start gap-2 text-left">
              <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-red-400">Download Error</p>
                <p className="text-[11px] text-red-300/80 leading-normal">{setupError}</p>
                <button 
                  onClick={handleStartSetup} 
                  className="mt-2 text-xs font-bold text-red-400 hover:text-red-300 underline"
                >
                  Retry Setup
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Render Main Dashboard
  return (
    <div className="flex flex-col h-screen bg-brand-bg text-brand-text overflow-hidden select-none select-none">
      {/* Title bar draggable spacer */}
      <div 
        className="h-12 w-full flex items-center justify-between border-b border-brand-border bg-brand-bg/50 px-4 shrink-0" 
        style={{ WebkitAppRegion: 'drag' }}
      >
        <div className="flex items-center gap-2 pl-14" style={{ WebkitAppRegion: 'no-drag' }}>
          <FileText className="w-4 h-4 text-brand-accent" />
          <span className="text-xs font-bold tracking-wide text-brand-text">PixScan</span>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-brand-bg border border-brand-border p-1 rounded-xl" style={{ WebkitAppRegion: 'no-drag' }}>
          <button 
            onClick={() => setActiveTab('ocr')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wide transition-all flex items-center gap-1.5 ${
              activeTab === 'ocr' 
                ? 'bg-brand-accent text-white shadow-sm' 
                : 'text-brand-textMuted hover:text-brand-text hover:bg-brand-card/30'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>OCR & Translation</span>
          </button>
          <button 
            onClick={() => setActiveTab('vision')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wide transition-all flex items-center gap-1.5 ${
              activeTab === 'vision' 
                ? 'bg-brand-accent text-white shadow-sm' 
                : 'text-brand-textMuted hover:text-brand-text hover:bg-brand-card/30'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Vision Analyzer</span>
          </button>
        </div>

        {/* Server status indicator */}
        <div className="flex items-center gap-2 text-xs" style={{ WebkitAppRegion: 'no-drag' }}>
          <span className="text-[11px] text-brand-textMuted">Local Server:</span>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-card border border-brand-border">
            <span className={`w-2 h-2 rounded-full ${
              serverStatus === 'running' ? 'bg-emerald-500 shadow-md shadow-emerald-500/50' :
              serverStatus === 'starting' ? 'bg-amber-500 animate-pulse' :
              serverStatus === 'error' ? 'bg-red-500' : 'bg-gray-500'
            }`} />
            <span className="text-[10px] font-semibold text-brand-text capitalize">
              {serverStatus === 'running' ? 'Ready (GPU Accelerated)' : 
               serverStatus === 'starting' ? 'Initializing...' : 
               serverStatus === 'error' ? 'Failed to start' : 'Offline'}
            </span>
          </div>
        </div>
      </div>

      {/* Main workspace layout */}
      {activeTab === 'vision' && !isVlmSetup ? (
        /* Render VLM Setup view */
        <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-xl mx-auto text-center overflow-y-auto">
          <div className="w-16 h-16 rounded-2xl bg-brand-accent/10 flex items-center justify-center mb-6 border border-brand-accent/20">
            <Sparkles className="w-8 h-8 text-brand-accent animate-pulse" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight mb-2">Vision Analyzer Setup</h1>
          <p className="text-brand-textMuted text-sm mb-6 leading-relaxed">
            Describe scenes, identify UI elements, and ask questions about your images completely offline. 
            To activate this feature, we need to download the local Vision-Language Model (<strong className="text-brand-text">Moondream2</strong>).
          </p>

          {!isVlmDownloading ? (
            <div className="w-full">
              <button
                onClick={handleStartVlmSetup}
                className="w-full py-3 px-4 rounded-xl bg-brand-accent hover:bg-brand-accentHover text-white font-medium text-sm transition-all shadow-lg shadow-brand-accent/20 flex items-center justify-center gap-2"
              >
                <HardDrive className="w-4 h-4" />
                <span>Download VLM Model (~3.0 GB)</span>
              </button>
              
              <div className="mt-4 p-4 rounded-xl bg-brand-card/50 border border-brand-border text-left">
                <div className="flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-brand-accent mt-0.5 shrink-0" />
                  <div className="text-xs leading-normal">
                    <p className="font-semibold text-brand-text mb-0.5">Model Files to Download:</p>
                    <ul className="list-disc pl-4 space-y-1 text-brand-textMuted mt-1">
                      <li>Moondream Vision Projector <span className="text-brand-text font-medium">(240 MB)</span></li>
                      <li>Moondream Language Model <span className="text-brand-text font-medium">(2.8 GB)</span></li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full space-y-4">
              <div className="p-4 rounded-xl bg-brand-card/70 border border-brand-border text-left">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-medium text-brand-text">
                    {vlmSetupProgress?.label || 'Initializing download...'}
                  </span>
                  <span className="text-xs font-semibold text-brand-accent">
                    {vlmSetupProgress?.percent ? `${vlmSetupProgress.percent}%` : '0%'}
                  </span>
                </div>
                
                {/* Progress bar container */}
                <div className="w-full bg-brand-border h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-brand-accent h-full transition-all duration-200" 
                    style={{ width: `${vlmSetupProgress?.percent || 0}%` }}
                  />
                </div>

                {vlmSetupProgress && (
                  <div className="flex justify-between items-center mt-3 text-[11px] text-brand-textMuted">
                    <span>
                      {((vlmSetupProgress.downloaded || 0) / (1024 * 1024 * 1024)).toFixed(2)} GB / 
                      {((vlmSetupProgress.total || 0) / (1024 * 1024 * 1024)).toFixed(2)} GB
                    </span>
                    <span className="font-semibold text-brand-text">{vlmSetupProgress.speed || 'Calculating...'}</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-brand-textMuted animate-pulse">Downloading files... Please do not close the application.</p>
            </div>
          )}

          {vlmSetupError && (
            <div className="mt-4 p-3 rounded-xl bg-red-950/20 border border-red-800/40 flex items-start gap-2 text-left w-full">
              <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-red-400">Download Error</p>
                <p className="text-[11px] text-red-300/80 leading-normal">{vlmSetupError}</p>
                <button 
                  onClick={handleStartVlmSetup} 
                  className="mt-2 text-xs font-bold text-red-400 hover:text-red-300 underline"
                >
                  Retry Setup
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Render normal columns depending on the active tab */
        <div className="flex-1 flex overflow-hidden">
          {/* Left Control Column */}
          <div className="w-[45%] border-r border-brand-border flex flex-col p-4 space-y-4 overflow-y-auto">
            
            {/* File input region */}
            <div 
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              className={`relative flex-1 min-h-[220px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-4 transition-all duration-300 ${
                dragActive 
                  ? 'border-brand-accent bg-brand-accent/5' 
                  : 'border-brand-border bg-brand-card/30 hover:bg-brand-card/50'
              }`}
            >
              {image ? (
                <div className="absolute inset-0 p-3 flex flex-col">
                  <div className="relative flex-1 rounded-lg overflow-hidden border border-brand-border bg-black/40">
                    <img 
                      src={image.dataUrl} 
                      alt="Preview" 
                      className="w-full h-full object-contain"
                    />
                    <button 
                      onClick={handleClear}
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black text-brand-text hover:text-white transition-all shadow-md"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-brand-textMuted px-1">
                    <span className="truncate max-w-[200px]" title={image.name}>{image.name}</span>
                    <button onClick={handleClear} className="text-brand-accent hover:underline">Clear</button>
                  </div>
                </div>
              ) : (
                <div className="text-center pointer-events-none flex flex-col items-center">
                  <div className="w-12 h-12 rounded-xl bg-brand-card flex items-center justify-center mb-3 border border-brand-border">
                    <Upload className="w-5 h-5 text-brand-textMuted" />
                  </div>
                  <p className="text-xs font-semibold text-brand-text mb-1">Drag and drop your image here</p>
                  <p className="text-[10px] text-brand-textMuted mb-3">Supports .png, .jpg, .jpeg</p>
                  <div className="flex gap-2">
                    <button 
                      onClick={handleFileSelect}
                      className="pointer-events-auto py-1.5 px-3 rounded-lg bg-brand-card hover:bg-brand-border border border-brand-border text-xs font-medium text-brand-text transition-all"
                    >
                      Browse Files
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Clipboard convert box */}
            <div className="p-3.5 rounded-2xl bg-brand-card border border-brand-border flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-brand-accent/10 flex items-center justify-center border border-brand-accent/20">
                  <Clipboard className="w-4 h-4 text-brand-accent" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-brand-text">Convert Clipboard Image</p>
                  <p className="text-[10px] text-brand-textMuted">Pastes screenshots or images directly</p>
                </div>
              </div>
              <button
                onClick={handlePasteClick}
                className="py-1.5 px-3 rounded-lg bg-brand-accent/10 hover:bg-brand-accent/20 border border-brand-accent/30 text-brand-accent text-xs font-semibold transition-all flex items-center gap-1.5"
              >
                <span>Paste (Cmd+V)</span>
              </button>
            </div>

            {activeTab === 'ocr' ? (
              /* OCR & Translation Tab Controls */
              <>
                {/* Settings Section */}
                <div className="space-y-3.5 p-4 rounded-2xl bg-brand-card border border-brand-border">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-brand-accent" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text">Action / Translation</h3>
                  </div>
                  
                  <div className="relative">
                    <select
                      value={targetLanguage}
                      onChange={(e) => setTargetLanguage(e.target.value)}
                      className="w-full bg-brand-bg border border-brand-border rounded-xl py-2 px-3 text-xs text-brand-text focus:outline-none focus:border-brand-accent transition-all appearance-none cursor-pointer"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code} className="bg-brand-card">
                          {lang.label}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-brand-textMuted text-[10px]">
                      ▼
                    </div>
                  </div>
                </div>

                {/* Submit button */}
                <button
                  onClick={handleProcessImage}
                  disabled={!image || processing || serverStatus !== 'running'}
                  className={`w-full py-3 px-4 rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 shadow-lg ${
                    !image || processing || serverStatus !== 'running'
                      ? 'bg-brand-card border border-brand-border text-brand-textMuted cursor-not-allowed'
                      : 'bg-brand-accent hover:bg-brand-accentHover text-white shadow-brand-accent/20 hover:scale-[1.01]'
                  }`}
                >
                  {processing ? (
                    <>
                      <RotateCw className="w-4 h-4 animate-spin" />
                      <span>Processing with Local AI...</span>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-4 h-4" />
                      <span>Convert Image</span>
                    </>
                  )}
                </button>

                {/* Error Banner */}
                {errorMessage && (
                  <div className="p-3 rounded-xl bg-red-950/20 border border-red-800/40 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                    <p className="text-xs text-red-300 leading-normal">{errorMessage}</p>
                  </div>
                )}
              </>
            ) : (
              /* Vision Analyzer Tab Controls */
              <>
                {/* Prompt Presets Selection */}
                <div className="space-y-3.5 p-4 rounded-2xl bg-brand-card border border-brand-border">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-brand-accent" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text">Analysis Prompt</h3>
                  </div>
                  
                  <div className="relative">
                    <select
                      value={vlmPreset}
                      onChange={(e) => setVlmPreset(e.target.value)}
                      className="w-full bg-brand-bg border border-brand-border rounded-xl py-2 px-3 text-xs text-brand-text focus:outline-none focus:border-brand-accent transition-all appearance-none cursor-pointer"
                    >
                      {VLM_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id} className="bg-brand-card">
                          {preset.label}
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-brand-textMuted text-[10px]">
                      ▼
                    </div>
                  </div>

                  {vlmPreset === 'custom' && (
                    <textarea
                      value={customPromptText}
                      onChange={(e) => setCustomPromptText(e.target.value)}
                      placeholder="e.g., What text is written on the billboard? What components are on this screen?"
                      rows={3}
                      className="w-full bg-brand-bg border border-brand-border rounded-xl py-2 px-3 text-xs text-brand-text placeholder:text-brand-textMuted focus:outline-none focus:border-brand-accent transition-all resize-none mt-2"
                    />
                  )}
                </div>

                {/* Submit button */}
                <button
                  onClick={handleAnalyzeImage}
                  disabled={!image || vlmProcessing || serverStatus !== 'running'}
                  className={`w-full py-3 px-4 rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 shadow-lg ${
                    !image || vlmProcessing || serverStatus !== 'running'
                      ? 'bg-brand-card border border-brand-border text-brand-textMuted cursor-not-allowed'
                      : 'bg-brand-accent hover:bg-brand-accentHover text-white shadow-brand-accent/20 hover:scale-[1.01]'
                  }`}
                >
                  {vlmProcessing ? (
                    <>
                      <RotateCw className="w-4 h-4 animate-spin" />
                      <span>VLM is analyzing image...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Analyze Image</span>
                    </>
                  )}
                </button>

                {/* Error Banner */}
                {vlmErrorMessage && (
                  <div className="p-3 rounded-xl bg-red-950/20 border border-red-800/40 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                    <p className="text-xs text-red-300 leading-normal">{vlmErrorMessage}</p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Output Column */}
          {activeTab === 'ocr' ? (
            /* OCR & Translation Tab Output */
            <div className="w-[55%] flex flex-col p-4 bg-brand-bg">
              <div className="flex-1 flex flex-col rounded-2xl bg-brand-card border border-brand-border overflow-hidden">
                {/* Header of output panel */}
                <div className="h-12 border-b border-brand-border px-4 flex items-center justify-between bg-brand-card/50 shrink-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-text">Plain Text Output</span>
                  {outputText && (
                    <button
                      onClick={handleCopyToClipboard}
                      className="py-1 px-2.5 rounded-md hover:bg-brand-border border border-brand-border text-[11px] font-semibold text-brand-text transition-all flex items-center gap-1.5"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-500">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Text</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Output contents */}
                <div className="flex-1 p-4 overflow-y-auto">
                  {processing ? (
                    <div className="w-full h-full flex flex-col items-center justify-center space-y-3">
                      <div className="w-full max-w-sm space-y-2.5">
                        <div className="h-4 w-3/4 rounded shimmer-loader" />
                        <div className="h-4 w-full rounded shimmer-loader" />
                        <div className="h-4 w-5/6 rounded shimmer-loader" />
                        <div className="h-4 w-2/3 rounded shimmer-loader" />
                      </div>
                      <p className="text-xs text-brand-textMuted animate-pulse mt-2">OCR model is translating image context...</p>
                    </div>
                  ) : outputText ? (
                    <pre className="text-xs font-mono text-brand-text whitespace-pre-wrap selection:bg-brand-accent selection:text-white leading-relaxed">
                      {outputText}
                    </pre>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center text-brand-textMuted">
                      <div className="w-12 h-12 rounded-xl bg-brand-bg flex items-center justify-center mb-3 border border-brand-border">
                        <FileText className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-medium">No conversion results yet</p>
                      <p className="text-[10px] mt-1 max-w-[240px] leading-relaxed">
                        Upload an image or paste a screenshot from clipboard and click "Convert Image" to process.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Vision Analyzer Tab Output */
            <div className="w-[55%] flex flex-col p-4 bg-brand-bg">
              <div className="flex-1 flex flex-col rounded-2xl bg-brand-card border border-brand-border overflow-hidden">
                {/* Header of output panel */}
                <div className="h-12 border-b border-brand-border px-4 flex items-center justify-between bg-brand-card/50 shrink-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-text">Image Analysis</span>
                  {vlmOutputText && (
                    <button
                      onClick={handleCopyVlmToClipboard}
                      className="py-1 px-2.5 rounded-md hover:bg-brand-border border border-brand-border text-[11px] font-semibold text-brand-text transition-all flex items-center gap-1.5"
                    >
                      {vlmCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-500">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Text</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Output contents */}
                <div className="flex-1 p-4 overflow-y-auto">
                  {vlmProcessing ? (
                    <div className="w-full h-full flex flex-col items-center justify-center space-y-3">
                      <div className="w-full max-w-sm space-y-2.5">
                        <div className="h-4 w-3/4 rounded shimmer-loader" />
                        <div className="h-4 w-full rounded shimmer-loader" />
                        <div className="h-4 w-5/6 rounded shimmer-loader" />
                        <div className="h-4 w-2/3 rounded shimmer-loader" />
                      </div>
                      <p className="text-xs text-brand-textMuted animate-pulse mt-2">Vision model is describing image context...</p>
                    </div>
                  ) : vlmOutputText ? (
                    <pre className="text-xs text-brand-text whitespace-pre-wrap selection:bg-brand-accent selection:text-white leading-relaxed font-sans">
                      {vlmOutputText}
                    </pre>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center text-brand-textMuted">
                      <div className="w-12 h-12 rounded-xl bg-brand-bg flex items-center justify-center mb-3 border border-brand-border">
                        <Eye className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-medium">No analysis results yet</p>
                      <p className="text-[10px] mt-1 max-w-[240px] leading-relaxed">
                        Upload an image or paste a screenshot from clipboard, select a prompt and click "Analyze Image".
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
