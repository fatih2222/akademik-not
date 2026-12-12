import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  READING_STATUSES,
  READING_STATUS_LABELS,
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  sourceCoverColor,
  sourceStatus,
  useCollections,
  useCoverUrl,
  type ReadingStatus,
  type Source,
  type SourceInput,
  type SourceType,
} from "../data";
import { fetchCoverBlob, type BookLookupResult } from "../features/bookLookup";
import { ChipListInput } from "./library/ChipListInput";
import { CoverPicker } from "./library/CoverPicker";
import { IsbnLookupPanel } from "./library/IsbnLookupPanel";
import { resizeImageToJpeg } from "./library/imageResize";
import {
  parseOptionalInt,
  validateSourceDraft,
  type SourceErrors,
} from "./library/sourceValidation";
import { TagInput } from "./TagInput";
import {
  Button,
  Checkbox,
  ChevronDownIcon,
  Chip,
  Field,
  Input,
  RatingStars,
  SearchIcon,
  Select,
  Textarea,
  useToast,
} from "./ui";
import styles from "./SourceForm.module.css";

export type SourceFormValues = SourceInput;

/** What to do with the cover on save. */
export type CoverChange =
  { kind: "none" } | { kind: "set"; blob: Blob } | { kind: "remove" };

type FieldKey =
  | "publisher"
  | "city"
  | "edition"
  | "language"
  | "isbn"
  | "translators"
  | "editors"
  | "originalYear"
  | "journal"
  | "volume"
  | "issue"
  | "pages"
  | "doi"
  | "url";

const ALL_FIELDS: FieldKey[] = [
  "publisher",
  "city",
  "edition",
  "language",
  "isbn",
  "journal",
  "volume",
  "issue",
  "pages",
  "doi",
  "url",
  "translators",
  "editors",
  "originalYear",
];

/** Fields shown directly per type; the rest live under "Daha fazla alan". */
const MAIN_FIELDS: Record<SourceType, FieldKey[]> = {
  book: ["publisher", "city", "edition", "language", "isbn"],
  article: ["journal", "volume", "issue", "pages", "doi"],
  pdf: ["publisher", "language"],
  other: ["publisher", "city", "url"],
};

const FIELD_LABELS: Record<FieldKey, string> = {
  publisher: "Yayınevi",
  city: "Yayın yeri (şehir)",
  edition: "Baskı",
  language: "Dil",
  isbn: "ISBN",
  translators: "Çevirmenler",
  editors: "Editörler",
  originalYear: "Orijinal yayın yılı",
  journal: "Dergi",
  volume: "Cilt",
  issue: "Sayı",
  pages: "Sayfa aralığı",
  doi: "DOI",
  url: "Web adresi (URL)",
};

interface Props {
  initial?: Source;
  submitLabel: string;
  onSubmit: (
    values: SourceFormValues,
    cover: CoverChange,
  ) => void | Promise<void>;
  onCancel?: () => void;
  /** Open the ISBN / title lookup panel immediately. */
  startWithLookup?: boolean;
}

const str = (v: string | number | undefined | null) =>
  v == null ? "" : String(v);
const orUndef = (v: string) => v.trim() || undefined;

/** "5", "5." and "5. baskı" are all stored as "5" (the citation adds ". baskı" once). */
const normalizeEdition = (v: string) => {
  const t = v.trim();
  const m = /^(\d+)\.?(\s*baskı\.?)?$/i.exec(t);
  return m ? m[1] : t || undefined;
};

export function SourceForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  startWithLookup,
}: Props) {
  const uid = useId();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const collections = useCollections();

  const [type, setType] = useState<SourceType>(initial?.type ?? "book");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? "");
  const [authors, setAuthors] = useState<string[]>(initial?.authors ?? []);
  const [year, setYear] = useState(str(initial?.year));
  const [text, setText] = useState<Record<FieldKey, string>>({
    publisher: initial?.publisher ?? "",
    city: initial?.city ?? "",
    edition: initial?.edition ?? "",
    language: initial?.language ?? "",
    isbn: initial?.isbn ?? "",
    translators: "",
    editors: "",
    originalYear: str(initial?.originalYear),
    journal: initial?.journal ?? "",
    volume: initial?.volume ?? "",
    issue: initial?.issue ?? "",
    pages: initial?.pages ?? "",
    doi: initial?.doi ?? "",
    url: initial?.url ?? "",
  });
  const [translators, setTranslators] = useState<string[]>(
    initial?.translators ?? [],
  );
  const [editors, setEditors] = useState<string[]>(initial?.editors ?? []);
  const [status, setStatus] = useState<ReadingStatus>(
    initial ? sourceStatus(initial) : "to-read",
  );
  const [totalPages, setTotalPages] = useState(str(initial?.totalPages));
  const [currentPage, setCurrentPage] = useState(str(initial?.currentPage));
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [favorite, setFavorite] = useState(initial?.favorite ?? false);
  const [collectionIds, setCollectionIds] = useState<string[]>(
    initial?.collectionIds ?? [],
  );
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [errors, setErrors] = useState<SourceErrors>({});
  const [saving, setSaving] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(!!startWithLookup);
  const [coverChange, setCoverChange] = useState<CoverChange>({ kind: "none" });
  const [coverBusy, setCoverBusy] = useState(false);

  const mainFields = MAIN_FIELDS[type];
  const moreFields = ALL_FIELDS.filter((f) => !mainFields.includes(f));
  // Editing a book that already has any "more" data opens with the section expanded.
  const [showMore, setShowMore] = useState(() => {
    if (!initial) return false;
    return (
      ALL_FIELDS.some((f) =>
        f === "translators"
          ? translators.length > 0
          : f === "editors"
            ? editors.length > 0
            : text[f].trim() !== "",
      ) ||
      !!(
        subtitle.trim() ||
        year.trim() ||
        currentPage.trim() ||
        initial.hasCover ||
        initial.rating ||
        initial.favorite
      ) ||
      tags.length > 0 ||
      collectionIds.length > 0 ||
      sourceStatus(initial) !== "to-read" ||
      initial.type !== "book"
    );
  });

  // Cover preview: pending blob > stored cover > generated.
  const storedUrl = useCoverUrl(initial?.hasCover ? initial.id : undefined);
  const pendingBlob = coverChange.kind === "set" ? coverChange.blob : null;
  const pendingUrl = useMemo(
    () => (pendingBlob ? URL.createObjectURL(pendingBlob) : null),
    [pendingBlob],
  );
  useEffect(() => {
    return () => {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
    };
  }, [pendingUrl]);
  const previewUrl =
    coverChange.kind === "remove" ? null : (pendingUrl ?? storedUrl);

  const setField = (key: FieldKey, value: string) =>
    setText((t) => ({ ...t, [key]: value }));

  async function pickCover(file: File) {
    setCoverBusy(true);
    try {
      setCoverChange({ kind: "set", blob: await resizeImageToJpeg(file, 600) });
    } catch {
      toast.error("Görsel okunamadı. Farklı bir dosya deneyin.");
    } finally {
      setCoverBusy(false);
    }
  }

  async function applyLookup(r: BookLookupResult, withCover: boolean) {
    setTitle(r.title);
    if (r.subtitle) setSubtitle(r.subtitle);
    if (r.authors.length) setAuthors(r.authors);
    if (r.year) setYear(String(r.year));
    if (r.totalPages) setTotalPages(String(r.totalPages));
    setText((t) => ({
      ...t,
      publisher: r.publisher ?? t.publisher,
      city: r.city ?? t.city,
      isbn: r.isbn ?? t.isbn,
      language: r.language ?? t.language,
    }));
    setErrors({});
    setLookupOpen(false);
    toast.success("Bilgiler forma aktarıldı.");
    if (withCover && r.coverUrl) {
      setCoverBusy(true);
      try {
        const blob = await fetchCoverBlob(r.coverUrl);
        if (!blob) throw new Error("no cover");
        setCoverChange({
          kind: "set",
          blob: await resizeImageToJpeg(blob, 600),
        });
      } catch {
        toast.info("Kapak indirilemedi; bilgiler yine de aktarıldı.");
      } finally {
        setCoverBusy(false);
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validateSourceDraft({
      title,
      year,
      originalYear: text.originalYear,
      totalPages,
      currentPage,
      isbn: text.isbn,
      url: text.url,
      pages: text.pages,
    });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      if (
        ["year", "originalYear", "url", "pages", "isbn", "currentPage"].some(
          (k) => k in found,
        )
      )
        setShowMore(true);
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    setSaving(true);
    try {
      await onSubmit(
        {
          type,
          title: title.trim(),
          subtitle: orUndef(subtitle),
          authors,
          year: parseOptionalInt(year) ?? undefined,
          originalYear: parseOptionalInt(text.originalYear) ?? undefined,
          publisher: orUndef(text.publisher),
          city: orUndef(text.city),
          edition: normalizeEdition(text.edition),
          language: orUndef(text.language),
          isbn: orUndef(text.isbn),
          translators: translators.length ? translators : undefined,
          editors: editors.length ? editors : undefined,
          journal: orUndef(text.journal),
          volume: orUndef(text.volume),
          issue: orUndef(text.issue),
          pages: orUndef(text.pages),
          doi: orUndef(text.doi),
          url: orUndef(text.url),
          status,
          totalPages: parseOptionalInt(totalPages) ?? undefined,
          currentPage: parseOptionalInt(currentPage) ?? undefined,
          rating: rating || undefined,
          favorite,
          collectionIds,
          tags,
        },
        coverChange,
      );
    } catch {
      toast.error("Kaydedilemedi. Lütfen yeniden deneyin.");
    } finally {
      setSaving(false);
    }
  }

  function renderField(key: FieldKey): ReactNode {
    if (key === "translators")
      return (
        <Field
          key={key}
          label={FIELD_LABELS[key]}
          hint="Her çevirmen için Enter’a basın."
        >
          <ChipListInput
            value={translators}
            onChange={setTranslators}
            label={FIELD_LABELS[key]}
          />
        </Field>
      );
    if (key === "editors")
      return (
        <Field
          key={key}
          label={FIELD_LABELS[key]}
          hint="Her editör için Enter’a basın."
        >
          <ChipListInput
            value={editors}
            onChange={setEditors}
            label={FIELD_LABELS[key]}
          />
        </Field>
      );
    const numeric = key === "originalYear";
    return (
      <Field
        key={key}
        label={FIELD_LABELS[key]}
        error={errors[key as keyof SourceErrors]}
      >
        <Input
          value={text[key]}
          inputMode={numeric ? "numeric" : key === "url" ? "url" : undefined}
          enterKeyHint="next"
          autoComplete="off"
          placeholder={
            key === "pages"
              ? "12-34"
              : key === "language"
                ? "tr, en…"
                : key === "edition"
                  ? "Örnek: 5"
                  : undefined
          }
          autoCapitalize={key === "url" || key === "doi" ? "off" : undefined}
          onChange={(e) => setField(key, e.target.value)}
        />
      </Field>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.lookupBar}>
        <Button
          variant="secondary"
          icon={<SearchIcon size={16} />}
          aria-expanded={lookupOpen}
          onClick={() => setLookupOpen((o) => !o)}
        >
          ISBN ile doldur
        </Button>
        <span className={styles.lookupHint}>
          İsteğe bağlı: bilgileri çevrimiçi getirin.
        </span>
      </div>
      {lookupOpen && (
        <IsbnLookupPanel
          autoFocus
          onApply={applyLookup}
          initialIsbn={text.isbn}
        />
      )}

      <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
        <fieldset className={styles.section}>
          <legend className={styles.legend}>Temel bilgiler</legend>
          <Field label="Başlık" required error={errors.title}>
            <Textarea
              value={title}
              rows={1}
              style={{ fieldSizing: "content", resize: "none", minHeight: 44 }}
              autoCapitalize="words"
              autoComplete="off"
              enterKeyHint="next"
              data-autofocus
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              onChange={(e) => setTitle(e.target.value.replace(/\s*\n+\s*/g, " "))}
            />
          </Field>
          <Field
            label="Yazar(lar)"
            hint="Her yazar için Enter’a basın. “Soyad, Ad” biçimi de kullanılabilir."
          >
            <ChipListInput
              value={authors}
              onChange={setAuthors}
              label="Yazarlar"
            />
          </Field>
          <div className={styles.grid2}>
            <Field label="Toplam sayfa" error={errors.totalPages}>
              <Input
                inputMode="numeric"
                enterKeyHint="next"
                autoComplete="off"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
              />
            </Field>
          </div>

          <div>
            <Button
              variant="ghost"
              size="sm"
              iconAfter={
                <ChevronDownIcon
                  size={16}
                  className={showMore ? styles.flip : undefined}
                />
              }
              aria-expanded={showMore}
              onClick={() => setShowMore((v) => !v)}
            >
              Daha fazla bilgi
            </Button>
          </div>
          {showMore && (
            <div className={styles.more}>
              <div className={styles.coverRow}>
                <CoverPicker
                  title={title}
                  authors={authors}
                  color={initial ? sourceCoverColor(initial) : undefined}
                  imageUrl={previewUrl}
                  busy={coverBusy}
                  onPick={pickCover}
                  onRemove={() =>
                    setCoverChange(
                      initial?.hasCover ? { kind: "remove" } : { kind: "none" },
                    )
                  }
                />
              </div>
              <div className={styles.grid2}>
                <Field label="Tür">
                  <Select
                    value={type}
                    disabled={initial?.type === "pdf"}
                    onChange={(e) => setType(e.target.value as SourceType)}
                  >
                    {SOURCE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {SOURCE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Yayın yılı" error={errors.year}>
                  <Input
                    inputMode="numeric"
                    enterKeyHint="next"
                    autoComplete="off"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Alt başlık">
                <Input
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                />
              </Field>
              <div className={styles.grid2}>
                {[...mainFields, ...moreFields].map(renderField)}
              </div>
              <div className={styles.grid2}>
                <Field label="Durum">
                  <Select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ReadingStatus)}
                  >
                    {READING_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {READING_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Şu anki sayfa" error={errors.currentPage}>
                  <Input
                    inputMode="numeric"
                    enterKeyHint="done"
                    autoComplete="off"
                    value={currentPage}
                    onChange={(e) => setCurrentPage(e.target.value)}
                  />
                </Field>
              </div>
              <div className={styles.rateRow}>
                <div>
                  <span className={styles.miniLabel}>Puan</span>
                  <RatingStars
                    value={rating}
                    onChange={setRating}
                    label="Puan"
                  />
                </div>
                <Checkbox
                  label="Sık kullanılanlara ekle (favori)"
                  checked={favorite}
                  onChange={(e) => setFavorite(e.target.checked)}
                />
              </div>
              <div
                role="group"
                aria-labelledby={`${uid}-shelves`}
                className={styles.stackSm}
              >
                <span id={`${uid}-shelves`} className={styles.miniLabel}>
                  Raflar
                </span>
                {collections && collections.length > 0 ? (
                  <div className={styles.chips}>
                    {collections.map((c) => (
                      <Chip
                        key={c.id}
                        color={c.color}
                        selected={collectionIds.includes(c.id)}
                        onClick={() =>
                          setCollectionIds((ids) =>
                            ids.includes(c.id)
                              ? ids.filter((x) => x !== c.id)
                              : [...ids, c.id],
                          )
                        }
                      >
                        {c.name}
                      </Chip>
                    ))}
                  </div>
                ) : (
                  <p className={styles.lookupHint}>
                    Henüz raf yok. Raflar sayfasından oluşturabilirsiniz.
                  </p>
                )}
              </div>
              <div
                role="group"
                aria-labelledby={`${uid}-tags`}
                className={styles.stackSm}
              >
                <span id={`${uid}-tags`} className={styles.miniLabel}>
                  Etiketler
                </span>
                <TagInput value={tags} onChange={setTags} />
              </div>
            </div>
          )}
        </fieldset>

        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={saving}>
            {submitLabel}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={saving}>
              Vazgeç
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
