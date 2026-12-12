import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useNoteComposer } from '../../components/compose'
import { usePdfUpload } from '../../components/library/usePdfUpload'
import { ButtonLink, EmptyState, HomeIcon, Page, Spinner } from '../../components/ui'
import { BookOpenIcon } from '../../components/ui/icons'
import { takeSharePayload, type SharePayload } from './sharePayload'
import { buildShareNote, hasSharedText } from './shareText'

type Phase = 'loading' | 'empty' | 'working'

/** Landing page of the Android share sheet (POST handled by the service worker, GET as fallback). */
export function SharePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const composer = useNoteComposer()
  const single = useRef(false)
  const { upload } = usePdfUpload({
    onSingleAdded: (id) => {
      single.current = true
      navigate(`/sources/${id}`, { replace: true })
    },
  })
  const [phase, setPhase] = useState<Phase>('loading')
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      const id = params.get('id')
      let payload: SharePayload | null = null
      if (id) payload = await takeSharePayload(id).catch(() => null)
      else if (params.has('title') || params.has('text') || params.has('url')) {
        payload = { title: params.get('title') ?? '', text: params.get('text') ?? '', url: params.get('url') ?? '', files: [] }
      }
      if (!payload || (!hasSharedText(payload) && payload.files.length === 0)) {
        setPhase('empty')
        return
      }
      setPhase('working')
      if (hasSharedText(payload)) {
        navigate('/', { replace: true })
        composer.open({ initialText: buildShareNote(payload) })
      }
      if (payload.files.length > 0) {
        await upload(payload.files)
        if (!single.current) navigate('/sources', { replace: true })
      }
    })()
  }, [params, navigate, composer, upload])

  if (phase === 'empty') {
    return (
      <Page width="narrow">
        <EmptyState
          icon={BookOpenIcon}
          title="Paylaşılan içerik bulunamadı"
          text="İçerik süresi dolmuş ya da hiç ulaşmamış olabilir. Paylaşımı tekrar deneyin."
          action={
            <ButtonLink to="/" variant="primary" icon={<HomeIcon size={18} />}>
              Ana Sayfa
            </ButtonLink>
          }
        />
      </Page>
    )
  }
  return (
    <Page width="narrow">
      <EmptyState icon={BookOpenIcon} title="Paylaşılan içerik işleniyor…" text={<Spinner />} />
    </Page>
  )
}
