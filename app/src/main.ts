import './style.css';
import { mergeSort, binaryInsertionSort, selectionSort, type SortEvent } from './sorts';

type Direction = 'horizontal' | 'vertical';

interface Config {
  audioUrl: string;
  imageUrl: string;
  numSlices: number;
  speedRate: number;
  algorithm: 'merge' | 'binaryInsertion' | 'selection';
  direction: Direction;
}

interface SliceData {
  originalIndex: number;
  imageData: ImageData;
}

let abortController: AbortController | null = null;

const form = document.getElementById('config-form') as HTMLFormElement;
const startBtn = document.getElementById('start-btn') as HTMLButtonElement;
const stopBtn = document.getElementById('stop-btn') as HTMLButtonElement;
const vizDiv = document.getElementById('visualization') as HTMLDivElement;
const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const statusBar = document.getElementById('status-bar') as HTMLDivElement;

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const config: Config = {
    audioUrl: (document.getElementById('audio-url') as HTMLInputElement).value,
    imageUrl: (document.getElementById('image-url') as HTMLInputElement).value,
    numSlices: parseInt((document.getElementById('num-slices') as HTMLInputElement).value),
    speedRate: parseFloat((document.getElementById('speed-rate') as HTMLSelectElement).value),
    algorithm: (document.getElementById('algorithm') as HTMLSelectElement).value as Config['algorithm'],
    direction: (document.getElementById('direction') as HTMLSelectElement).value as Direction,
  };
  await run(config);
});

stopBtn.addEventListener('click', () => {
  abortController?.abort();
});

// GitHub raw URLs (raw.githubusercontent.com) serve CORS headers natively.
// Other external URLs need proxying. In local dev we use cors8001.py; on
// Vercel we use the /api/proxy serverless function.
function proxyUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return url;
    // GitHub raw content has permissive CORS — no proxy needed
    if (u.hostname === 'raw.githubusercontent.com') return url;
    // Everything else goes through the proxy
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const proxyBase = isLocal
      ? 'http://localhost:8001/proxy?url='
      : '/api/proxy?url=';
    return proxyBase + encodeURIComponent(url);
  } catch { /* relative or invalid — use as-is */ }
  return url;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = proxyUrl(url);
  });
}

async function loadAudio(url: string, ctx: AudioContext): Promise<AudioBuffer> {
  const resp = await fetch(proxyUrl(url));
  if (!resp.ok) throw new Error(`Failed to fetch audio: ${resp.status}`);
  const arrayBuf = await resp.arrayBuffer();
  return ctx.decodeAudioData(arrayBuf);
}

function sliceImage(img: HTMLImageElement, n: number, direction: Direction): { slices: ImageData[]; canvasWidth: number; canvasHeight: number; sliceWidth: number; sliceHeight: number } {
  const offscreen = document.createElement('canvas');
  offscreen.width = img.naturalWidth;
  offscreen.height = img.naturalHeight;
  const octx = offscreen.getContext('2d')!;
  octx.drawImage(img, 0, 0);

  const slices: ImageData[] = [];
  if (direction === 'horizontal') {
    const sliceH = Math.floor(img.naturalHeight / n);
    for (let i = 0; i < n; i++) {
      slices.push(octx.getImageData(0, i * sliceH, img.naturalWidth, sliceH));
    }
    return { slices, canvasWidth: img.naturalWidth, canvasHeight: sliceH * n, sliceWidth: img.naturalWidth, sliceHeight: sliceH };
  } else {
    const sliceW = Math.floor(img.naturalWidth / n);
    for (let i = 0; i < n; i++) {
      slices.push(octx.getImageData(i * sliceW, 0, sliceW, img.naturalHeight));
    }
    return { slices, canvasWidth: sliceW * n, canvasHeight: img.naturalHeight, sliceWidth: sliceW, sliceHeight: img.naturalHeight };
  }
}

function shuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function renderSlices(
  ctx: CanvasRenderingContext2D,
  slices: SliceData[],
  sliceWidth: number,
  sliceHeight: number,
  direction: Direction,
  highlighted: Set<number>,
) {
  for (let pos = 0; pos < slices.length; pos++) {
    const x = direction === 'vertical' ? pos * sliceWidth : 0;
    const y = direction === 'horizontal' ? pos * sliceHeight : 0;
    ctx.putImageData(slices[pos].imageData, x, y);
    if (highlighted.has(pos)) {
      ctx.fillStyle = 'rgba(233, 69, 96, 0.35)';
      if (direction === 'horizontal') {
        ctx.fillRect(0, pos * sliceHeight, sliceWidth, sliceHeight);
      } else {
        ctx.fillRect(pos * sliceWidth, 0, sliceWidth, sliceHeight);
      }
    }
  }
}

function playSlice(
  audioCtx: AudioContext,
  gainNode: GainNode,
  audioBuffer: AudioBuffer,
  sliceIndex: number,
  numSlices: number,
  durationMs: number,
) {
  const sliceDuration = audioBuffer.duration / numSlices;
  const startTime = sliceIndex * sliceDuration;
  const playDur = Math.min(durationMs / 1000, sliceDuration);

  const source = audioCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(gainNode);
  source.start(0, startTime, playDur);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run(config: Config) {
  abortController?.abort();
  abortController = new AbortController();
  const signal = abortController.signal;

  startBtn.disabled = true;
  stopBtn.disabled = false;
  vizDiv.style.display = 'block';
  statusBar.textContent = 'Loading resources...';

  try {
    const audioCtx = new AudioContext();
    const gainNode = audioCtx.createGain();
    gainNode.connect(audioCtx.destination);
    const volumeEl = document.getElementById('volume') as HTMLInputElement;
    gainNode.gain.value = parseFloat(volumeEl.value);
    volumeEl.addEventListener('input', () => {
      gainNode.gain.value = parseFloat(volumeEl.value);
    });

    const [img, audioBuffer] = await Promise.all([
      loadImage(config.imageUrl),
      loadAudio(config.audioUrl, audioCtx),
    ]);

    if (signal.aborted) return;

    const { slices: imageSlices, canvasWidth, canvasHeight, sliceWidth, sliceHeight } = sliceImage(img, config.numSlices, config.direction);
    const n = config.numSlices;
    const dir = config.direction;

    // At 1x, each slice plays for its natural duration so the check pass = full audio in real time
    const speed = (audioBuffer.duration * 1000 / n) / config.speedRate;

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d')!;

    const sliceData: SliceData[] = imageSlices.map((data, i) => ({
      originalIndex: i,
      imageData: data,
    }));
    shuffle(sliceData);

    renderSlices(ctx, sliceData, sliceWidth, sliceHeight, dir, new Set());
    statusBar.textContent = 'Shuffled. Sorting...';
    await sleep(500);
    if (signal.aborted) return;

    const cmp = (a: SliceData, b: SliceData) => a.originalIndex - b.originalIndex;

    const sortName = {
      merge: 'Merge Sort',
      binaryInsertion: 'Binary Insertion Sort',
      selection: 'Selection Sort',
    }[config.algorithm];

    let gen: AsyncGenerator<SortEvent>;
    switch (config.algorithm) {
      case 'merge':
        gen = mergeSort(sliceData, cmp);
        break;
      case 'binaryInsertion':
        gen = binaryInsertionSort(sliceData, cmp);
        break;
      case 'selection':
        gen = selectionSort(sliceData, cmp);
        break;
    }

    let opCount = 0;
    for await (const event of gen) {
      if (signal.aborted) return;

      const highlighted = new Set([event.posA, event.posB]);
      playSlice(audioCtx, gainNode, audioBuffer, sliceData[event.posA].originalIndex, n, speed);
      playSlice(audioCtx, gainNode, audioBuffer, sliceData[event.posB].originalIndex, n, speed);

      renderSlices(ctx, sliceData, sliceWidth, sliceHeight, dir, highlighted);

      opCount++;
      if (opCount % 10 === 0) {
        statusBar.textContent = `${sortName}: ${opCount} ops`;
      }

      await sleep(speed);
    }

    // Verification pass: sweep through all slices in order, flashing each one
    statusBar.textContent = 'Verifying...';
    const checkSpeed = Math.max(20, Math.floor(speed / 2));
    for (let i = 0; i < n; i++) {
      if (signal.aborted) return;
      const highlighted = new Set([i]);
      playSlice(audioCtx, gainNode, audioBuffer, sliceData[i].originalIndex, n, checkSpeed);
      renderSlices(ctx, sliceData, sliceWidth, sliceHeight, dir, highlighted);
      await sleep(checkSpeed);
    }

    renderSlices(ctx, sliceData, sliceWidth, sliceHeight, dir, new Set());
    statusBar.textContent = `${sortName} complete! ${opCount} operations.`;
    audioCtx.close();
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      statusBar.textContent = `Error: ${err.message}`;
      console.error(err);
    }
  } finally {
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
}
