import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { app, nativeImage } from 'electron'

interface DecodedCover { width: number; height: number; data: Uint8ClampedArray }

function createWorker(): Worker {
  const script = app.isPackaged
    ? join(process.resourcesPath, 'cover-decoder', 'decode-cover.mjs')
    : fileURLToPath(new URL('../../scripts/decode-cover.mjs', import.meta.url))
  return new Worker(script, { workerData: { packaged: app.isPackaged } })
}

// Keep libheif warm while scrolling, then release its WASM heap when idle.
class Decoder {
  private worker?: Worker
  private timer?: NodeJS.Timeout
  private reject?: (error: Error) => void

  private start(): Worker {
    const worker = createWorker()
    const stop = (error: Error): void => {
      if (this.worker !== worker) return
      this.worker = undefined
      this.reject?.(error)
    }
    worker.once('error', stop)
    worker.once('exit', () => stop(new Error('封面解码进程已结束')))
    return worker
  }

  async decode(bytes: Buffer): Promise<DecodedCover> {
    clearTimeout(this.timer)
    const worker = this.worker ??= this.start()
    worker.ref()
    const timeout = setTimeout(() => { void worker.terminate() }, 15_000)
    try {
      return await new Promise<DecodedCover>((resolve, reject) => {
        this.reject = reject
        worker.once('message', resolve)
        worker.postMessage(bytes)
      })
    } catch (error) {
      this.worker = undefined
      void worker.terminate()
      throw error
    } finally {
      clearTimeout(timeout)
      this.reject = undefined
      if (this.worker) {
        worker.unref()
        this.timer = setTimeout(() => {
          this.worker = undefined
          void worker.terminate()
        }, 10_000).unref()
      }
    }
  }
}

const available = Array.from({ length: 3 }, () => new Decoder())
const waiting: ((decoder: Decoder) => void)[] = []

export async function decodeCover(bytes: Buffer): Promise<Buffer> {
  const decoder = available.pop() ?? await new Promise<Decoder>(resolve => {
    waiting.push(resolve)
  })
  try {
    const { data, width, height } = await decoder.decode(bytes)
    const raster = nativeImage.createFromBitmap(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { width, height })
    const scale = Math.min(1, 400 / width, 600 / height)
    const thumbnail = scale < 1 ? raster.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }) : raster
    if (thumbnail.isEmpty()) throw new Error('封面解码失败')
    return thumbnail.toJPEG(87)
  } finally {
    const next = waiting.shift()
    if (next) next(decoder)
    else available.push(decoder)
  }
}
