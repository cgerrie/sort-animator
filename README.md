# Sort Animator

Slices an image and audio into N pieces, shuffles them, then animates a sorting algorithm with synchronized audio playback.

## Setup

Place audio/image files (e.g. `sample.mp3`, `sample.jpg`) in this directory, then:

```bash
# Terminal 1 — serve media files with CORS
python cors8001.py

# Terminal 2 — run the app
cd app
npm install
npm run dev
```

Open the Vite dev server URL (default `http://localhost:5173`).
