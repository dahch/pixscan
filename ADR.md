# Architecture Decision Record (ADR)

## Context
We need to build a desktop offline application to convert and translate text in images to plain text, powered by local open-source AI models.
In our first implementation, we used a local Vision-Language Model (Moondream2 1.6B VLM) running inside `llama.cpp` to perform both OCR and translation.
However, during testing we discovered that:
1. **Resolution Downscaling Limit**: `llama.cpp`'s vision encoder resizes images to a fixed small dimension (e.g. `378x378` or `756x756`). This makes dense documents (like specifications or code blocks of 20+ lines) pixelated and completely unreadable to the VLM, resulting in truncated text, hallucinations, and poor OCR quality.
2. **Context truncation**: Omitting explicit token limit parameters caused the model's generation to stop prematurely.

We need a solution that:
1. Performs 100% accurate OCR on dense documents at their native image resolution.
2. Performs high-quality offline translations.
3. Keeps a small download footprint and low dependency count.

## Decision
We choose the following refined architecture:
1. **OCR Engine**: **Tesseract.js** (WebAssembly version) running locally within Node.js.
   - *Rationale*: Tesseract.js is a dedicated OCR engine. It processes images at their native resolution, providing 100% accurate text extraction for long, dense documents (including correct spelling of HTML, CSS, JavaScript, etc.). It runs completely offline and uses local training data files (e.g., `eng.traineddata.gz` which is only ~4MB).
2. **Translation Engine**: **llama.cpp** (`llama-server`) running a local text-only LLM: **Qwen2.5-1.5B-Instruct-GGUF** (q4_k_m quantization, ~980MB).
   - *Rationale*: For translation, a text-only LLM is highly specialized and performs much better than a VLM. Qwen2.5-1.5B has a 32K context window and superior language understanding, allowing it to translate entire documents while maintaining layout, indentation, and formatting.
3. **Refined Auto-Containment**:
   - If the user selects "Extract Only", the app uses Tesseract.js (running fully offline in JS) to perform OCR and returns the text instantly.
   - If the user selects a translation language (e.g., Spanish), the app runs Tesseract.js first to get the text, and then sends a translation request to the local `llama-server` process running Qwen2.5-1.5B.
   - The setup manager handles downloading the precompiled `llama-server` binary, the Qwen2.5 GGUF model, and the Tesseract language file, reducing the download size from 3.1 GB to **~1.0 GB**.

## Consequences
- **Pros**:
  - Near 100% accuracy on document OCR of any length and layout (resolves downsampling limit).
  - High-fidelity translations maintaining layout and formatting (code indentation, lists).
  - 3x smaller download size (1.0 GB total) and faster setup time.
  - OCR works even if the local AI server is offline or starting up.
- **Cons**:
  - Requires maintaining the Tesseract language data file cache path alongside GGUF models.

---

## Amendment: Optional Vision Analyzer Tab (Lazy-Loaded VLM)

### Context
The user wants to analyze and describe general image context (VLM capabilities) without affecting the lightweight default download (~1.0 GB) and the core OCR/Translation flow.

### Decision
1. **Segregated tab**: We added a "Vision Analyzer" tab.
2. **Lazy-loaded weight download**: If the user goes to this tab, they are presented with an educational prompt detailing that a Vision-Language Model (Moondream2, ~3.0 GB download) is required. They can choose to download it to unlock this feature.
3. **Dynamic model swapping**: The backend `ensureServerType` dynamically swaps between the text model (`qwen`) and the vision model (`moondream`) inside the single `llama.cpp` process port to optimize memory and run completely local.

---

## Amendment: Rebranding to PixScan, Caching Fix, and Multiplatform Packaging

### Context
1. **App Branding**: The application was renamed from "images-to-text" to **PixScan** for clean user-facing packaging.
2. **Vision Analyzer Cache Corruption**: Small Vision-Language Models (like Moondream2 1.6B) suffer from context corruption inside the `llama-server` slot when a new request is sent with the same image or dynamic prompt presets, because the server attempts to reuse KV cache slot contexts that don't support multi-turn image swap correctly.
3. **Multiplatform Requirements**: The application must package and run seamlessly on Windows, Linux, and macOS.

### Decision
1. **Global Rebranding**: Set `app.name = 'PixScan'` at startup to ensure Electron creates and manages the user data directories under `PixScan` for all operating systems. Updated titles in standard header screens and HTML configurations.
2. **Prompt Cache Disabling for VLM**: Added `--no-cache-prompt` to Moondream2 startup arguments in `main.js` to ensure the slot's KV cache is completely discarded and evaluated from scratch for every request, resolving the issue where the VLM could no longer "see" the image.
3. **Cross-Platform Installer Packaging**: 
   - Dynamically select download URLs and binary names (`llama-server.exe` on Windows, `llama-server` on macOS/Linux).
   - Use the native `tar -xf` utility (natively present on macOS, Linux, and Windows 10/11) to handle `.zip` and `.tar.gz` extraction without external Node dependencies.
   - Separate Vite build outputs (`dist/`) and Electron packaging outputs (`dist_electron/`) in `package.json` to prevent conflicts that cause blank render windows in packaged applications.
