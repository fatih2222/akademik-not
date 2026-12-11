import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NoteList } from '../components/NoteList'
import { renameTag, useTagData } from '../components/notes/noteData'
import { SourceCover } from '../components/notes/SourceMini'
import { canonicalTag, normalizeTag, sameTag } from '../components/notes/tags'
import { useTagGroups } from '../components/useCounts'
import {
  Button,
  Chip,
  EditIcon,
  EmptyState,
  Grid,
  Page,
  PageHeader,
  PlusIcon,
  Section,
  Skeleton,
  TagIcon,
  useConfirm,
  usePrompt,
  useToast,
} from '../components/ui'
import { createNote, useSources } from '../data'
import { ConceptDescription } from '../features/editor'
import styles from './TagPage.module.css'

export function TagPage() {
  // react-router has already decoded the URL parameter: decoding again breaks tags containing "%".
  const { tag: param = '' } = useParams()
  const tag = param
  const data = useTagData(tag)
  const groups = useTagGroups()
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const prompt = usePrompt()

  const allSources = useSources()
  // Sources carrying the tag plus the sources that the tagged notes belong to.
  const relatedSources = useMemo(() => {
    if (!data) return []
    const byId = new Map(data.sources.map((s) => [s.id, s]))
    const lookup = new Map((allSources ?? []).map((s) => [s.id, s]))
    for (const n of data.notes) {
      const s = n.sourceId ? lookup.get(n.sourceId) : undefined
      if (s && !byId.has(s.id)) byId.set(s.id, s)
    }
    return [...byId.values()]
  }, [data, allSources])

  const noteCount = data?.notes.length ?? 0
  const sourceCount = relatedSources.length

  async function rename() {
    if (!data) return
    const typed = await prompt({
      title: 'Etiketi yeniden adlandır',
      message: 'Bu etiket tüm notlarda ve kaynaklarda güncellenir. Var olan bir etiketin adını yazarsanız etiketler birleştirilir.',
      label: 'Etiket adı',
      defaultValue: tag,
      confirmLabel: 'Kaydet',
      validate: (v) => (normalizeTag(v) ? null : 'Etiket adı boş olamaz.'),
    })
    if (typed === null) return
    const others = (groups ?? []).filter((g) => !g.variants.some((v) => sameTag(v, tag))).map((g) => g.tag)
    const target = canonicalTag(typed, others)
    if (!target || target === tag) return
    const merging = others.some((o) => sameTag(o, target))
    if (merging) {
      const ok = await confirm({
        title: 'Etiketler birleştirilsin mi?',
        message: `“${target}” etiketi zaten var. “${tag}” etiketi taşıyan notlar ve kaynaklar “${target}” etiketine geçecek.`,
        confirmLabel: 'Birleştir',
      })
      if (!ok) return
    }
    try {
      await renameTag(data.variants, target)
      toast.success(merging ? 'Etiketler birleştirildi.' : 'Etiket yeniden adlandırıldı.')
      navigate(`/tags/${encodeURIComponent(target)}`, { replace: true })
    } catch {
      toast.error('Etiket güncellenemedi. Lütfen tekrar deneyin.')
    }
  }

  return (
    <Page>
      <PageHeader
        breadcrumbs={[{ label: 'Tüm Notlar', to: '/notes' }, { label: `#${tag}` }]}
        leading={<TagIcon size={28} aria-hidden="true" className={styles.icon} />}
        title={
          <Chip tag className={styles.titleChip}>
            {tag}
          </Chip>
        }
        subtitle={data ? `${noteCount} not · ${sourceCount} kaynak` : undefined}
        actions={
          <>
            <Button icon={<EditIcon size={18} />} disabled={!data} onClick={() => void rename()}>
              Yeniden adlandır / birleştir
            </Button>
            <Button
              variant="primary"
              icon={<PlusIcon size={18} />}
              onClick={async () => navigate(`/notes/${(await createNote({ tags: [tag] })).id}`)}
            >
              Not ekle
            </Button>
          </>
        }
      />

      <ConceptDescription key={tag} tag={tag} />

      {data === undefined ? (
        <Skeleton height={96} />
      ) : noteCount === 0 && sourceCount === 0 ? (
        <EmptyState
          icon={TagIcon}
          title="Bu etiketle kayıt yok"
          text="Etiket artık hiçbir not ya da kaynakta kullanılmıyor."
          action={
            <Button variant="primary" onClick={() => navigate('/notes')}>
              Tüm notlara dön
            </Button>
          }
        />
      ) : (
        <>
          {sourceCount > 0 && (
            <Section title="Kaynaklar">
              <Grid minItemWidth={120} gap="md" as="ul">
                {relatedSources.map((s) => (
                  <li key={s.id}>
                    <Link to={`/sources/${s.id}`} className={styles.book}>
                      <SourceCover source={s} size="md" />
                      <span className={styles.bookTitle}>{s.title}</span>
                      {s.authors.length > 0 && <span className={styles.bookAuthor}>{s.authors.join(', ')}</span>}
                    </Link>
                  </li>
                ))}
              </Grid>
            </Section>
          )}
          {noteCount > 0 && (
            <Section title="Notlar">
              <NoteList notes={data.notes} emptyText="Bu etiketle not yok." />
            </Section>
          )}
        </>
      )}
    </Page>
  )
}
