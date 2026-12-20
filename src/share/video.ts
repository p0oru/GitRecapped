import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_MEDIUM, canEncodeVideo } from 'mediabunny'
import { timelineAt, TOTAL_STORY_MS } from '../story/model'
import { SLIDE_MS, type Recap } from '../types'
import { drawStory, type ImageSize, loadRecapAssets, newCanvas, waitForExportFonts } from './canvas'

const FPS = 24
const duration = TOTAL_STORY_MS / 1000
const recorderTypes = ['video/mp4;codecs=avc1.42001F', 'video/mp4']

export type VideoSupport = 'avc' | 'vp9' | 'recorder' | null

export async function detectVideo(size: ImageSize): Promise<VideoSupport> {
  const options = { ...size, frameRate: FPS, quality: QUALITY_MEDIUM }
  if (typeof VideoEncoder !== 'undefined') {
    if (await canEncodeVideo('avc', options).catch(() => false)) return 'avc'
    const video = document.createElement('video')
    if (video.canPlayType('video/mp4; codecs="vp09.00.10.08"') && await canEncodeVideo('vp9', options).catch(() => false)) return 'vp9'
  }
  if (typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && recorderTypes.some(type => MediaRecorder.isTypeSupported(type))) return 'recorder'
  return null
}

interface ExportOptions {
  size: ImageSize
  support: Exclude<VideoSupport, null>
  signal: AbortSignal
  onProgress: (progress: number) => void
}

const pauseForPaint = () => new Promise<void>(resolve => window.setTimeout(resolve, 0))

export async function exportVideo(recap: Recap, { size, support, signal, onProgress }: ExportOptions) {
  if (recap.privateIncluded) throw new Error('Private recaps cannot be exported.')
  const [assets] = await Promise.all([loadRecapAssets(recap), waitForExportFonts()])
  signal.throwIfAborted()
  const { canvas, ctx } = newCanvas(size)
  const paint = (time: number) => {
    const frame = timelineAt(time * 1000)
    drawStory(ctx, recap, assets, frame.index, frame)
  }
  if (support === 'recorder') return recordMp4(canvas, paint, signal, onProgress)

  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new CanvasSource(canvas, { codec: support, quality: QUALITY_MEDIUM, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: FPS })
  output.setMetadataTags({ title: `@${recap.profile.login} · ${recap.current.year} GitRecapped` })
  const frames = Math.round(duration * FPS)
  try {
    await output.start()
    for (let frame = 0; frame < frames; frame += 1) {
      signal.throwIfAborted()
      const timestamp = frame / FPS
      paint(timestamp)
      await source.add(timestamp, 1 / FPS, { keyFrame: frame % Math.round(FPS * SLIDE_MS / 1000) === 0 })
      if (frame % 12 === 0) {
        onProgress(frame / frames)
        await pauseForPaint()
      }
    }
    signal.throwIfAborted()
    await output.finalize()
    signal.throwIfAborted()
    if (!target.buffer) throw new Error('The browser encoder did not return a video.')
    onProgress(1)
    return new Blob([target.buffer], { type: 'video/mp4' })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => undefined)
    throw error
  }
}

function recordMp4(canvas: HTMLCanvasElement, paint: (time: number) => void, signal: AbortSignal, onProgress: (progress: number) => void) {
  return new Promise<Blob>((resolve, reject) => {
    signal.throwIfAborted()
    const mimeType = recorderTypes.find(type => MediaRecorder.isTypeSupported(type))
    if (!mimeType) return reject(new Error('MP4 recording is unavailable.'))
    paint(0)
    const stream = canvas.captureStream(FPS)
    const stopTracks = () => stream.getTracks().forEach(track => track.stop())
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 })
    } catch (error) {
      stopTracks()
      reject(error)
      return
    }
    const chunks: Blob[] = []
    let frame = 0
    let timer = 0
    const cleanup = () => {
      window.clearInterval(timer)
      signal.removeEventListener('abort', cancel)
      stopTracks()
    }
    function cancel() {
      if (recorder.state !== 'inactive') recorder.stop()
      cleanup()
      reject(signal.reason)
    }
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.onerror = () => {
      if (recorder.state !== 'inactive') recorder.stop()
      cleanup()
      reject(new Error('The browser could not record this MP4.'))
    }
    recorder.onstop = () => {
      cleanup()
      if (signal.aborted) return reject(signal.reason)
      if (!chunks.length) return reject(new Error('The browser recorder did not return a video.'))
      onProgress(1)
      resolve(new Blob(chunks, { type: 'video/mp4' }))
    }
    try {
      recorder.start(1000)
    } catch (error) {
      cleanup()
      reject(error)
      return
    }
    const start = performance.now()
    signal.addEventListener('abort', cancel, { once: true })
    timer = window.setInterval(() => {
      const time = (performance.now() - start) / 1000
      if (time >= duration) {
        window.clearInterval(timer)
        recorder.stop()
        return
      }
      paint(Math.floor(time * FPS) / FPS)
      if (frame++ % 8 === 0) onProgress(time / duration)
    }, 1000 / FPS)
  })
}
