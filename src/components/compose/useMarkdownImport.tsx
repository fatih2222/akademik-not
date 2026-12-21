import { useCallback, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { MARKDOWN_MAX_BYTES } from '../notes/markdownNote'
import { useToast } from '../ui'
import { importMarkdownFiles, useNoteComposer } from './NoteComposer'

export function useMarkdownImport(): { pick: () => void; input: ReactNode; busy: boolean } {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const composer = useNoteComposer()
  const toast = useToast()
  const navigate = useNavigate()

  const pick = useCallback(() => {
    if (busy) return
    inputRef.current?.click()
  }, [busy])

  const onChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? [])
      e.target.value = ''
      if (files.length === 0 || busy) return

      setBusy(true)
      try {
        if (files.length === 1) {
          const file = files[0]
          if (file.size > MARKDOWN_MAX_BYTES) {
            toast.error('Dosya çok büyük (en fazla 2 MB).')
            return
          }
          try {
            const text = await file.text()
            composer.open({ initialMarkdown: text, fileName: file.name })
          } catch {
            toast.error('Dosya okunamadı.')
          }
          return
        }

        const { created, skipped } = await importMarkdownFiles(files)
        if (created > 0) {
          toast.success(`${created} not içe aktarıldı.`, {
            action: { label: 'Göster', onClick: () => navigate('/notes') },
          })
        }
        if (skipped.length > 0) {
          toast.error(`Alınamayan dosyalar: ${skipped.join(', ')}`)
        }
      } finally {
        setBusy(false)
      }
    },
    [busy, composer, navigate, toast],
  )

  const input = (
    <input
      ref={inputRef}
      type="file"
      multiple
      accept=".md,.markdown,.txt,text/markdown,text/plain"
      aria-label="İçe aktarılacak Markdown dosyaları"
      style={{ display: 'none' }}
      onChange={(e) => void onChange(e)}
    />
  )

  return { pick, input, busy }
}
