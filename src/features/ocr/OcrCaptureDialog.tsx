import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { Button, Dialog, ProgressBar, Textarea } from '../../components/ui'
import { loadImage, preprocess, renderRotated, type CropRect } from './imageUtils'
import { joinLines, parseOcrLines } from './textUtils'
import styles from './OcrCaptureDialog.module.css'

export interface OcrCaptureDialogProps {
  open: boolean
  onClose: () => void
  onUse: (text: string) => void
}

type Phase = 'pick' | 'crop' | 'working' | 'result'
interface OcrWorker {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }>
  terminate: () => Promise<unknown>
}

const NETWORK_ERROR = 'İlk kullanımda internet gerekiyor. Bağlantınızı kontrol edip yeniden deneyin.'

/** Mounted only while open, so every opening starts from a fresh state (no reset effect needed). */
export function OcrCaptureDialog(props: OcrCaptureDialogProps) {
  return props.open ? <OcrCaptureBody {...props} /> : null
}

function OcrCaptureBody({ open, onClose, onUse }: OcrCaptureDialogProps) {
  const [phase, setPhase] = useState<Phase>('pick')
  const [error, setError] = useState<string | null>(null)
  const [turns, setTurns] = useState(0)
  const [crop, setCrop] = useState<CropRect | null>(null)
  const [preview, setPreview] = useState('')
  const [progress, setProgress] = useState(0)
  const [lines, setLines] = useState<ReturnType<typeof parseOcrLines>>([])
  const [sel, setSel] = useState<[number, number] | null>(null)
  const [text, setText] = useState('')
  const imgRef = useRef<HTMLImageElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const workerRef = useRef<Promise<OcrWorker> | null>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const progressCb = useRef<(p: number) => void>(() => {})
  const runId = useRef(0)

  const terminate = useCallback(() => {
    const w = workerRef.current
    workerRef.current = null
    void w?.then((x) => x.terminate()).catch(() => {})
  }, [])

  // Free the worker and cancel any run when the dialog unmounts (it is only mounted while open).
  useEffect(
    () => () => {
      runId.current++
      terminate()
    },
    [terminate],
  )

  const refreshPreview = useCallback((t: number) => {
    const img = imgRef.current
    if (!img) return
    const canvas = renderRotated(img, t)
    canvasRef.current = canvas
    setPreview(canvas.toDataURL('image/jpeg', 0.85))
  }, [])

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      imgRef.current = await loadImage(file)
      setTurns(0)
      setCrop(null)
      refreshPreview(0)
      setPhase('crop')
    } catch {
      setError('Görsel açılamadı. Başka bir görsel deneyin.')
    }
  }

  function rotate() {
    const t = (turns + 1) % 4
    setTurns(t)
    setCrop(null)
    refreshPreview(t)
  }

  function point(e: PointerEvent) {
    const r = stageRef.current!.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    }
  }
  function onDown(e: PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = point(e)
    setCrop(null)
  }
  function onMove(e: PointerEvent) {
    const s = dragRef.current
    if (!s) return
    const p = point(e)
    setCrop({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) })
  }
  function onUp() {
    dragRef.current = null
    setCrop((c) => (c && (c.w < 0.03 || c.h < 0.03) ? null : c))
  }

  function getWorker(): Promise<OcrWorker> {
    if (!workerRef.current) {
      const p = import('tesseract.js').then(
        (m) =>
          m.createWorker(['tur', 'eng'], 1, {
            logger: (msg: { status: string; progress: number }) => {
              if (msg.status === 'recognizing text') progressCb.current(msg.progress)
            },
          }) as Promise<OcrWorker>,
      )
      p.catch(() => {
        if (workerRef.current === p) workerRef.current = null
      })
      workerRef.current = p
    }
    return workerRef.current
  }

  async function recognize() {
    const source = canvasRef.current
    if (!source) return
    const id = ++runId.current
    setError(null)
    setProgress(0)
    setPhase('working')
    progressCb.current = (p) => {
      if (id === runId.current) setProgress(Math.round(p * 100))
    }
    try {
      const input = preprocess(source, crop)
      const worker = await getWorker()
      const res = await worker.recognize(input)
      if (id !== runId.current) return
      const parsed = parseOcrLines(res.data.text)
      setLines(parsed)
      setSel(parsed.length ? [0, parsed.length - 1] : null)
      setText(joinLines(parsed))
      setPhase('result')
    } catch {
      if (id !== runId.current) return
      terminate()
      setError(navigator.onLine ? 'Metin tanınamadı. Yeniden deneyin ya da daha net bir fotoğraf çekin.' : NETWORK_ERROR)
      setPhase('crop')
    }
  }

  function select(range: [number, number] | null) {
    setSel(range)
    setText(range ? joinLines(lines.slice(range[0], range[1] + 1)) : '')
  }
  function tap(i: number) {
    if (sel && sel[0] === sel[1] && sel[0] !== i) select([Math.min(sel[0], i), Math.max(sel[0], i)])
    else select([i, i])
  }

  const selected = useMemo(() => (i: number) => !!sel && i >= sel[0] && i <= sel[1], [sel])

  const footer =
    phase === 'result' ? (
      <>
        <Button onClick={() => select(lines.length ? [0, lines.length - 1] : null)}>Tümünü seç</Button>
        <Button variant="primary" disabled={!text.trim()} onClick={() => onUse(text.trim())}>
          Alıntı olarak kullan
        </Button>
      </>
    ) : phase === 'crop' ? (
      <Button variant="primary" onClick={() => void recognize()}>
        Metni tanı
      </Button>
    ) : undefined

  return (
    <Dialog open={open} onClose={onClose} title="Fotoğraftan alıntı" size="lg" footer={footer}>
      <div className={styles.body}>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className={styles.file} onChange={(e) => void onFile(e)} />
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {phase === 'pick' && (
          <>
            <p className={styles.hint}>Kitap sayfasının fotoğrafını çekin; metin cihazınızda tanınır. İlk kullanımda dil verisi indirilir (internet gerekir).</p>
            <div className={styles.row}>
              <Button variant="primary" onClick={() => fileRef.current?.click()} data-autofocus>
                Fotoğraf çek / Görsel seç
              </Button>
            </div>
          </>
        )}
        {phase === 'crop' && preview && (
          <>
            <p className={styles.hint}>İsterseniz alıntı bölümünü parmağınızla sürükleyerek seçin; seçmezseniz tüm sayfa taranır.</p>
            <div
              ref={stageRef}
              className={styles.stage}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <img src={preview} alt="Seçilen sayfa görseli" draggable={false} />
              {crop && (
                <div
                  className={styles.crop}
                  style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
                />
              )}
            </div>
            <div className={styles.row}>
              <Button size="sm" onClick={rotate}>
                90° döndür
              </Button>
              {crop && (
                <Button size="sm" onClick={() => setCrop(null)}>
                  Seçimi temizle
                </Button>
              )}
              <Button size="sm" onClick={() => fileRef.current?.click()}>
                Başka görsel
              </Button>
            </div>
          </>
        )}
        {phase === 'working' && (
          <div role="status">
            <p className={styles.hint}>Metin tanınıyor… %{progress}</p>
            <ProgressBar value={progress} label="Metin tanıma ilerlemesi" />
          </div>
        )}
        {phase === 'result' && (
          <>
            {lines.length === 0 ? (
              <p className={styles.hint}>Metin bulunamadı. Daha net veya daha yakın bir fotoğraf deneyin.</p>
            ) : (
              <>
                <p className={styles.hint}>Satırlara dokunarak aralık seçin (iki dokunuş: başlangıç ve bitiş).</p>
                <div className={styles.lines}>
                  {lines.map((l, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={selected(i)}
                      className={`${styles.line} ${l.paragraphStart ? styles.gap : ''}`}
                      onClick={() => tap(i)}
                    >
                      {l.text}
                    </button>
                  ))}
                </div>
              </>
            )}
            <Textarea rows={5} value={text} aria-label="Alıntı metni" onChange={(e) => setText(e.target.value)} />
            <div className={styles.row}>
              <Button size="sm" onClick={() => setPhase('crop')}>
                Yeniden tara
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
