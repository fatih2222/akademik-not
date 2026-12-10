import { useState, type ReactNode } from 'react'
import { ScaleSwitcher, ThemeSwitcher, usePreferences } from '../components/preferences'
import {
  Badge,
  BookCover,
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Chip,
  ConfirmDialog,
  Dialog,
  DropdownMenu,
  EditIcon,
  EmptyState,
  Field,
  Grid,
  IconButton,
  Input,
  Kbd,
  LibraryIcon,
  NotesIcon,
  Page,
  PageHeader,
  PlusIcon,
  ProgressBar,
  RatingStars,
  SearchIcon,
  Section,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonText,
  Spinner,
  SplitPane,
  Stack,
  Switch,
  Tabs,
  Textarea,
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
  ToolbarSpacer,
  Tooltip,
  TrashIcon,
  useConfirm,
  usePrompt,
  useToast,
} from '../components/ui'
import styles from './DevUiGallery.module.css'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title}>
      <Card>{children}</Card>
    </Section>
  )
}

const BOOKS = [
  { title: 'Varlık ve Zaman', authors: ['Martin Heidegger'] },
  { title: 'Saf Aklın Eleştirisi', authors: ['Immanuel Kant'] },
  { title: 'Sapiens: İnsan Türünün Kısa Bir Tarihi', authors: ['Yuval Noah Harari'] },
  { title: 'Kürk Mantolu Madonna', authors: ['Sabahattin Ali'], color: '#7a2e2a' },
  { title: 'Bilimsel Devrimlerin Yapısı', authors: ['Thomas S. Kuhn'], color: '#e9d8a6' },
  { title: 'Makale: Dil ve Düşünce', authors: ['A. Yılmaz', 'B. Demir'], kind: 'Makale' },
]

/** Dev-only component gallery at /dev/ui. Not linked from the sidebar. */
export function DevUiGallery() {
  const toast = useToast()
  const confirm = useConfirm()
  const prompt = usePrompt()
  const { resolvedTheme } = usePreferences()
  const [seg, setSeg] = useState('a')
  const [tab, setTab] = useState('one')
  const [sw, setSw] = useState(true)
  const [checked, setChecked] = useState(true)
  const [rating, setRating] = useState(3)
  const [dlg, setDlg] = useState(false)
  const [cfm, setCfm] = useState(false)
  const [chip, setChip] = useState(true)
  const [chips, setChips] = useState(['felsefe', 'kant', 'etik'])

  return (
    <Page width="wide">
      <PageHeader
        breadcrumbs={[{ label: 'Ana Sayfa', to: '/' }, { label: 'Geliştirici' }, { label: 'UI Kit' }]}
        title="UI Kit"
        subtitle={`Tüm bileşenler ve durumları · aktif tema: ${resolvedTheme}`}
        actions={
          <>
            <ThemeSwitcher icons size="md" />
            <ScaleSwitcher />
          </>
        }
      />

      <Block title="Button">
        <Stack>
          <div className={styles.row}>
            <Button variant="primary">Birincil</Button>
            <Button>İkincil</Button>
            <Button variant="ghost">Hayalet</Button>
            <Button variant="danger">Sil</Button>
            <Button variant="primary" icon={<PlusIcon size={18} />}>
              İkonlu
            </Button>
            <Button loading variant="primary">
              Yükleniyor
            </Button>
            <Button disabled>Devre dışı</Button>
          </div>
          <div className={styles.row}>
            <Button size="sm">Küçük</Button>
            <Button size="md">Orta</Button>
            <Button size="lg" variant="primary">
              Büyük
            </Button>
            <ButtonLink to="/sources" variant="secondary" icon={<LibraryIcon size={18} />}>
              Router bağlantısı
            </ButtonLink>
          </div>
          <div className={styles.row}>
            <IconButton label="Düzenle" icon={<EditIcon size={18} />} />
            <IconButton label="Ara" icon={<SearchIcon size={18} />} variant="secondary" />
            <IconButton label="Ekle" icon={<PlusIcon size={18} />} variant="primary" />
            <IconButton label="Sil" icon={<TrashIcon size={18} />} variant="danger" />
            <IconButton label="Basılı" icon={<EditIcon size={18} />} pressed />
            <Spinner />
            <Kbd>Ctrl K</Kbd>
            <Tooltip content="İpucu metni">
              <Button size="sm">Üzerine gel</Button>
            </Tooltip>
          </div>
        </Stack>
      </Block>

      <Block title="Form">
        <div className={styles.formGrid}>
          <Field label="Başlık" required hint="Kaynağın tam adı.">
            <Input placeholder="Örn. Varlık ve Zaman" />
          </Field>
          <Field label="Arama">
            <Input leading={<SearchIcon size={16} />} placeholder="Ara…" />
          </Field>
          <Field label="Hatalı alan" error="Bu alan zorunludur.">
            <Input defaultValue="x" />
          </Field>
          <Field label="Tür">
            <Select defaultValue="book">
              <option value="book">Kitap</option>
              <option value="pdf">PDF</option>
              <option value="article">Makale</option>
            </Select>
          </Field>
          <Field label="Devre dışı">
            <Input disabled defaultValue="Düzenlenemez" />
          </Field>
          <Field label="Açıklama">
            <Textarea placeholder="Notunuzu yazın…" />
          </Field>
          <Checkbox label="Seçili kutu" description="Ek açıklama satırı" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <Switch label="Otomatik yedekle" description="Her gün" checked={sw} onChange={setSw} />
          <SegmentedControl
            aria-label="Görünüm"
            value={seg}
            onChange={setSeg}
            options={[
              { value: 'a', label: 'Izgara' },
              { value: 'b', label: 'Liste' },
              { value: 'c', label: 'Raf' },
            ]}
          />
        </div>
      </Block>

      <Block title="Tabs · Badge · Chip · Rating · Progress">
        <Stack>
          <Tabs
            aria-label="Örnek sekmeler"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'one', label: 'Notlar', count: 12, content: <p>Notlar sekmesinin içeriği.</p> },
              { id: 'two', label: 'Alıntılar', count: 3, content: <p>Alıntılar sekmesinin içeriği.</p> },
              { id: 'three', label: 'PDF', content: <p>PDF sekmesinin içeriği.</p> },
            ]}
          />
          <div className={styles.row}>
            <Badge>Nötr</Badge>
            <Badge tone="primary">Birincil</Badge>
            <Badge tone="accent">Alıntı</Badge>
            <Badge tone="success">Okundu</Badge>
            <Badge tone="danger">Hata</Badge>
            <Badge tone="info">Bilgi</Badge>
            <Badge color="#7a2e2a">Raf rengi</Badge>
            <Badge count>24</Badge>
          </div>
          <div className={styles.row}>
            <Chip selected={chip} onClick={() => setChip(!chip)}>
              Filtre
            </Chip>
            <Chip onClick={() => undefined}>Seçili değil</Chip>
            <Chip color="#2f5d62">Raf</Chip>
            {chips.map((c) => (
              <Chip key={c} tag onRemove={() => setChips(chips.filter((x) => x !== c))} removeLabel={`${c} kaldır`}>
                {c}
              </Chip>
            ))}
          </div>
          <div className={styles.row}>
            <RatingStars value={rating} onChange={setRating} />
            <RatingStars value={4} readOnly size={16} />
          </div>
          <ProgressBar value={64} label="Okuma ilerlemesi" showValue />
          <ProgressBar value={30} label="İnce" size="sm" tone="accent" />
        </Stack>
      </Block>

      <Section title="BookCover" description="Kapak görseli yoksa otomatik üretilir.">
        <Card>
          <div className={styles.covers}>
            {BOOKS.map((b) => (
              <BookCover key={b.title} {...b} size="lg" />
            ))}
            <BookCover title="Küçük" authors={['A. Yazar']} size="sm" />
            <BookCover title="Orta boy kapak" authors={['A. Yazar']} size="md" />
          </div>
        </Card>
      </Section>

      <Section title="Grid / Raf">
        <Grid minItemWidth={150} gap="lg">
          {BOOKS.map((b) => (
            <Card key={b.title} to="/sources" padding="sm">
              <Stack gap="sm">
                <BookCover {...b} size={120} />
                <strong>{b.title}</strong>
                <span className={styles.muted}>{b.authors.join(', ')}</span>
              </Stack>
            </Card>
          ))}
        </Grid>
      </Section>

      <Block title="Toolbar · DropdownMenu · SplitPane">
        <Stack>
          <Toolbar aria-label="Örnek araç çubuğu">
            <ToolbarGroup>
              <IconButton label="Düzenle" icon={<EditIcon size={18} />} />
              <IconButton label="Notlar" icon={<NotesIcon size={18} />} />
            </ToolbarGroup>
            <ToolbarSeparator />
            <ToolbarGroup>
              <IconButton label="Sil" icon={<TrashIcon size={18} />} variant="danger" />
            </ToolbarGroup>
            <ToolbarSpacer />
            <DropdownMenu
              label="Diğer işlemler"
              items={[
                { label: 'Düzenle', icon: <EditIcon size={16} />, onSelect: () => toast.info('Düzenle seçildi') },
                { label: 'Ara', icon: <SearchIcon size={16} />, hint: 'Ctrl K', to: '/search' },
                { type: 'separator' },
                { label: 'Sil', icon: <TrashIcon size={16} />, danger: true, onSelect: () => toast.error('Silinemedi') },
              ]}
            />
          </Toolbar>
          <SplitPane
            start={<Card>Sol panel (ana içerik)</Card>}
            end={<Card>Sağ panel (ayrıntılar)</Card>}
            endWidth={280}
          />
        </Stack>
      </Block>

      <Block title="Feedback · Dialogs">
        <div className={styles.row}>
          <Button onClick={() => toast.success('Kaydedildi')}>Toast: başarılı</Button>
          <Button onClick={() => toast.error('Bir şeyler ters gitti')}>Toast: hata</Button>
          <Button onClick={() => toast.info('Not çöp kutusuna taşındı', { action: { label: 'Geri al', onClick: () => toast.success('Geri alındı') } })}>
            Toast: geri al
          </Button>
          <Button onClick={() => setDlg(true)}>Dialog</Button>
          <Button onClick={() => setCfm(true)}>ConfirmDialog</Button>
          <Button
            variant="danger"
            onClick={async () => {
              const ok = await confirm({ title: 'Notu sil?', message: 'Not çöp kutusuna taşınır.', tone: 'danger', confirmLabel: 'Sil' })
              toast.info(ok ? 'Onaylandı' : 'Vazgeçildi')
            }}
          >
            useConfirm()
          </Button>
          <Button
            onClick={async () => {
              const name = await prompt({ title: 'Yeni raf', label: 'Raf adı', placeholder: 'Örn. Felsefe' })
              toast.info(name ? `Girilen: ${name}` : 'İptal edildi')
            }}
          >
            usePrompt()
          </Button>
        </div>
      </Block>

      <Block title="Loading · Empty">
        <Stack>
          <SkeletonText lines={3} />
          <div className={styles.row}>
            <Skeleton variant="circle" width={40} height={40} />
            <Skeleton width={160} height={40} />
          </div>
          <EmptyState
            icon={NotesIcon}
            title="Henüz not yok"
            text="İlk notunu ekleyerek kütüphaneni oluşturmaya başla."
            action={
              <Button variant="primary" icon={<PlusIcon size={18} />}>
                Yeni not
              </Button>
            }
          />
        </Stack>
      </Block>

      <Dialog
        open={dlg}
        onClose={() => setDlg(false)}
        title="Örnek pencere"
        description="Odak tuzağı, Esc ile kapanma ve arka plan tıklaması destekler."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDlg(false)}>
              Kapat
            </Button>
            <Button variant="primary" onClick={() => setDlg(false)}>
              Kaydet
            </Button>
          </>
        }
      >
        <Field label="Ad">
          <Input />
        </Field>
      </Dialog>
      <ConfirmDialog
        open={cfm}
        title="Kaynağı sil?"
        message="Bu kaynağa bağlı notlar korunur."
        tone="danger"
        confirmLabel="Sil"
        onConfirm={() => setCfm(false)}
        onCancel={() => setCfm(false)}
      />
    </Page>
  )
}
