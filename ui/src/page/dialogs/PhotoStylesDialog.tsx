import { useEffect, useState, type FormEvent } from 'react';
import { FileDown, ImageUp, Loader2, Search } from 'lucide-react';
import type { PhotoStyleRow, PhotoStylesQuery } from '../../types';
import { useI18n } from '../../i18n';
import { usePhotoStyles } from '../hooks';
import { fetchPhotoStyles } from '../api';
import { downloadBlob } from '../utils/exportPdf';
import { defaultPhotoRange, type StyleRef } from '../utils/photo';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/select';

interface PhotoStylesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Mở hộp thoại "Tải nhiều ảnh" với danh sách style đang thiếu ảnh */
  onBulkUpload: (styles: StyleRef[]) => void;
}

const PAGE_SIZE = 50;
const BUYER_ALL = '__all__';
const PAGE_WINDOW = 5;

const formatDate = (value: string): string => {
  const match: RegExpMatchArray | null = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};

const csvCell = (value: string): string => `"${value.replace(/"/g, '""')}"`;

const pageNumbers = (page: number, pages: number): number[] => {
  const start = Math.max(1, Math.min(page - 2, pages - PAGE_WINDOW + 1));
  const end = Math.min(pages, start + PAGE_WINDOW - 1);
  const list: number[] = [];
  for (let index = start; index <= end; index += 1) list.push(index);
  return list;
};

const PhotoStylesDialog = ({
  open,
  onOpenChange,
  onBulkUpload,
}: PhotoStylesDialogProps) => {
  const { t, locale } = useI18n();
  const [range, setRange] = useState(defaultPhotoRange);
  const [searchText, setSearchText] = useState('');
  const [q, setQ] = useState('');
  const [buyer, setBuyer] = useState(BUYER_ALL);
  const [tab, setTab] = useState<'missing' | 'with'>('missing');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRange(defaultPhotoRange());
    setSearchText('');
    setQ('');
    setBuyer(BUYER_ALL);
    setTab('missing');
    setPage(1);
  }, [open]);

  const query: PhotoStylesQuery = {
    from: range.from,
    to: range.to,
    q,
    buyer: buyer === BUYER_ALL ? '' : buyer,
    tab,
    page,
    pageSize: PAGE_SIZE,
  };

  const { data, isFetching, error } = usePhotoStyles(query, open);

  const rows: PhotoStyleRow[] = data?.rows ?? [];
  const buyers: string[] = data?.buyers ?? [];
  const counts = data?.counts;

  /* Khách đã chọn có thể không còn dòng nào sau khi đổi khoảng ngày/từ khoá. */
  useEffect(() => {
    if (!data || buyer === BUYER_ALL) return;
    if (!data.buyers.includes(buyer)) setBuyer(BUYER_ALL);
  }, [data, buyer]);
  const pages: number = data?.pages ?? 1;
  const total: number = data?.total ?? 0;
  const firstRow: number = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow: number = Math.min(page * PAGE_SIZE, total);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQ(searchText.trim());
    setPage(1);
  };

  const handleRangeChange = (key: 'from' | 'to', value: string) => {
    setRange((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  /* Xuất Excel luôn lấy toàn bộ danh sách của bộ lọc hiện tại (mọi trang). */
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const all = await fetchPhotoStyles({
        from: range.from,
        to: range.to,
        q,
        buyer: buyer === BUYER_ALL ? '' : buyer,
        tab,
        pageSize: 'all',
      });
      const header: string[] = [
        t('colStyle'),
        t('colSeason'),
        t('colCustomer'),
        t('colPo1No'),
        t('colPo1Date'),
      ];
      if (tab === 'with') header.push(t('colPhoto'));
      const lines: string[] = [header.map(csvCell).join(',')];
      all.rows.forEach((row: PhotoStyleRow) => {
        const cells: string[] = [
          row.styleCode,
          row.season,
          row.buyer,
          row.po1No,
          formatDate(row.po1Date),
        ];
        if (tab === 'with') {
          cells.push(
            row.photoUrl.startsWith('/')
              ? `${window.location.origin}${row.photoUrl}`
              : row.photoUrl,
          );
        }
        lines.push(cells.map(csvCell).join(','));
      });
      downloadBlob(
        new Blob([`\ufeff${lines.join('\r\n')}`], {
          type: 'text/csv;charset=utf-8;',
        }),
        `style-${tab === 'with' ? 'da-co-anh' : 'chua-co-anh'}-${range.from}_${range.to}.csv`,
      );
    } catch {
      window.alert(t('photoStylesLoadFailed'));
    } finally {
      setExporting(false);
    }
  };

  const handleBulkUpload = () => {
    const refs: StyleRef[] = [];
    const seen = new Set<string>();
    rows.forEach((row) => {
      if (seen.has(row.styleCode)) return;
      seen.add(row.styleCode);
      refs.push({ code: row.styleCode, name: row.season });
    });
    onBulkUpload(refs);
  };

  const openPhoto = (row: PhotoStyleRow) => {
    if (!row.photoUrl) return;
    window.open(row.photoUrl, '_blank', 'noopener');
  };

  const numbers: number[] = pageNumbers(page, pages);
  const showLastPage: boolean = pages > PAGE_WINDOW;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="po-dialog po-dialog--photos" showCloseButton={false}>
        <DialogTitle asChild>
          <div className="po-dialog-head ps-head">
            <h2>
              {tab === 'with' ? t('photoStylesTitleWith') : t('photoStylesTitle')}
            </h2>
            <DialogClose asChild>
              <button
                type="button"
                className="po-dialog-x"
                aria-label={t('close')}
                onClick={() => onOpenChange(false)}
              >
                ×
              </button>
            </DialogClose>
          </div>
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('photoStylesHint')}
        </DialogDescription>

        <div className="ps-body">
          <form className="ps-filters" onSubmit={handleSubmit}>
            <label className="ps-field">
              <span className="ps-label">{t('photoFromDate')}</span>
              <input
                className="ps-input"
                type="date"
                lang={locale}
                value={range.from}
                max={range.to}
                onChange={(event) => handleRangeChange('from', event.target.value)}
              />
            </label>
            <label className="ps-field">
              <span className="ps-label">{t('photoToDate')}</span>
              <input
                className="ps-input"
                type="date"
                lang={locale}
                value={range.to}
                min={range.from}
                onChange={(event) => handleRangeChange('to', event.target.value)}
              />
            </label>
            <div className="ps-field ps-field--search">
              <span className="ps-label">{t('photoStylesSearchLabel')}</span>
              <div className="ps-search-wrap">
                <Search size={13} className="ps-search-icon" />
                <input
                  className="ps-input ps-input--search"
                  placeholder={t('photoStylesSearchPlaceholder')}
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="ps-field ps-field--customer">
              <span className="ps-label">{t('colCustomer')}</span>
              <Select
                value={buyer}
                onValueChange={(value: string) => {
                  setBuyer(value);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  className="ps-input ps-select"
                  aria-label={t('colCustomer')}
                >
                  <SelectValue placeholder={t('photoCustomerAll')} />
                </SelectTrigger>
                <SelectContent className="ps-menu rounded-[8px]">
                  <SelectItem value={BUYER_ALL}>{t('photoCustomerAll')}</SelectItem>
                  {buyers.map((option: string) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <button type="submit" className="ps-submit">
              {isFetching ? (
                <Loader2 size={14} className="upload-spin" />
              ) : (
                <Search size={14} />
              )}
              {t('search')}
            </button>
          </form>

          <div className="ps-tabbar">
            <div className="ps-tabs">
              <button
                type="button"
                className={tab === 'missing' ? 'ps-tab ps-tab--active' : 'ps-tab'}
                onClick={() => {
                  setTab('missing');
                  setPage(1);
                }}
              >
                {t('photoTabMissing')}
                <span className="ps-tab-count">{counts?.missingRows ?? 0}</span>
              </button>
              <button
                type="button"
                className={tab === 'with' ? 'ps-tab ps-tab--active' : 'ps-tab'}
                onClick={() => {
                  setTab('with');
                  setPage(1);
                }}
              >
                {t('photoTabWith')}
                <span className="ps-tab-count">{counts?.withRows ?? 0}</span>
              </button>
            </div>
          </div>

          {error ? (
            <p className="ps-note ps-note--error" role="alert">
              {t('photoStylesLoadFailed')}
            </p>
          ) : null}

          {data && !data.dirOk ? (
            <p className="ps-note" role="status">
              {t('photoStylesDirMissing')}
            </p>
          ) : null}

          <div className="ps-table">
            <div
              className={
                tab === 'with'
                  ? 'ps-row ps-row--head ps-row--with'
                  : 'ps-row ps-row--head'
              }
            >
              <span>{t('colStyle')}</span>
              <span>{t('colSeason')}</span>
              <span>{t('colCustomer')}</span>
              <span>{t('colPo1No')}</span>
              <span>{t('colPo1Date')}</span>
              {tab === 'with' ? (
                <>
                  <span>{t('colPhoto')}</span>
                  <span>{t('colAction')}</span>
                </>
              ) : null}
            </div>

            {rows.length === 0 ? (
              <div className="ps-empty">
                {isFetching ? t('photoStylesLoading') : t('photoStylesEmpty')}
              </div>
            ) : (
              rows.map((row: PhotoStyleRow) => (
                <div
                  key={`${row.styleCode}|${row.season}|${row.po1No}`}
                  className={tab === 'with' ? 'ps-row ps-row--with' : 'ps-row'}
                >
                  <span className="ps-c-code" title={row.styleCode}>
                    {row.styleCode}
                  </span>
                  <span className="ps-c-season">{row.season || '-'}</span>
                  <span className="ps-c-buyer" title={row.buyer}>
                    {row.buyer || '-'}
                  </span>
                  <span className="ps-c-po">{row.po1No}</span>
                  <span className="ps-c-date">{formatDate(row.po1Date)}</span>
                  {tab === 'with' ? (
                    <>
                      <span className="ps-c-photo">
                        {row.photoUrl ? (
                          <button
                            type="button"
                            className="ps-thumb"
                            onClick={() => openPhoto(row)}
                            title={t('viewPhoto')}
                          >
                            <img
                              src={row.photoUrl}
                              alt={row.styleCode}
                              loading="lazy"
                            />
                          </button>
                        ) : (
                          <span className="ps-c-empty">—</span>
                        )}
                      </span>
                      <span>
                        <button
                          type="button"
                          className="ps-view"
                          disabled={!row.photoUrl}
                          onClick={() => openPhoto(row)}
                        >
                          {t('viewPhoto')}
                        </button>
                      </span>
                    </>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className="ps-foot">
            <span className="ps-count">
              {total === 0
                ? '0 / 0'
                : t('photoStylesRange', { from: firstRow, to: lastRow, total })}
            </span>
            <div className="ps-pager">
              <button
                type="button"
                className="ps-page ps-page--nav"
                disabled={page <= 1}
                onClick={() => setPage(Math.max(1, page - 1))}
                aria-label={t('photoStylesPrev')}
              >
                ‹
              </button>
              {numbers.map((value: number) => (
                <button
                  key={value}
                  type="button"
                  className={value === page ? 'ps-page ps-page--active' : 'ps-page'}
                  onClick={() => setPage(value)}
                >
                  {value}
                </button>
              ))}
              {showLastPage ? (
                <>
                  <span className="ps-page-gap">…</span>
                  <button
                    type="button"
                    className={pages === page ? 'ps-page ps-page--active' : 'ps-page'}
                    onClick={() => setPage(pages)}
                  >
                    {pages}
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="ps-page ps-page--nav"
                disabled={page >= pages}
                onClick={() => setPage(Math.min(pages, page + 1))}
                aria-label={t('photoStylesNext')}
              >
                ›
              </button>
            </div>
            <div className="ps-actions">
              <button
                type="button"
                className="ps-btn ps-btn--excel"
                disabled={rows.length === 0 || exporting}
                onClick={handleExport}
              >
                {exporting ? <Loader2 size={14} className="ps-spin" /> : <FileDown size={14} />}
                {t('exportExcel')}
              </button>
              <button
                type="button"
                className="ps-btn ps-btn--upload"
                disabled={tab === 'with' || rows.length === 0}
                onClick={handleBulkUpload}
              >
                <ImageUp size={14} />
                {t('bulkUpload')}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PhotoStylesDialog;
