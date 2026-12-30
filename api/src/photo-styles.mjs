/**
 * Màn "Style chưa có ảnh": mỗi dòng là một cặp style × season kèm phiếu PO1
 * mới nhất của cặp đó, và trạng thái đã có ảnh hay chưa.
 *
 * - Có ảnh hay không lấy từ tên file trong PHOTO_DIR, không dùng bảng audit
 *   (audit chỉ có dữ liệu từ lúc bật tính năng nên sẽ báo thiếu sai).
 * - Toàn bộ dòng của một bộ lọc được cache ngắn rồi chia trang trong bộ nhớ:
 *   12 tháng chỉ vài nghìn dòng nên rẻ hơn nhiều lần so với phân trang SQL.
 * - Danh sách khách (buyers) và bộ lọc khách đều tính trên dữ liệu đã tải,
 *   nên ô chọn khách chỉ có những khách thực sự có dòng trong khoảng đang xem.
 */
import { createTtlCache } from './cache.mjs';
import { query } from './db.mjs';
import { getPhotoIndex, photoKeyFor } from './photo-store.mjs';
import { SQL_PHOTO_STYLE_ROWS } from './sql.mjs';

const cache = createTtlCache({ ttlMs: 30_000, maxEntries: 8, name: 'photo-styles' });

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (value) => String(value).padStart(2, '0');

const isoToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const asIso = (value, fallback) => {
  const text = String(value ?? '').trim();
  return ISO_DATE.test(text) ? text : fallback;
};

const parseIso = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

const isoOf = (date) => date.toISOString().slice(0, 10);

const shiftDays = (value, days) => {
  const date = parseIso(value);
  date.setUTCDate(date.getUTCDate() + days);
  return isoOf(date);
};

/** Lùi `months` tháng, giữ nguyên ngày nếu tháng đích có ngày đó. */
const shiftMonths = (value, months) => {
  const [year, month, day] = value.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return isoOf(target);
};

const buildDataset = async ({ from, to, q }) => {
  const rows = await query(SQL_PHOTO_STYLE_ROWS, {
    date_from: from,
    date_to: shiftDays(to, 1),
    q,
  });
  const { dirOk, files } = await getPhotoIndex();

  const items = rows.map((row) => {
    const styleCode = String(row.style_code ?? '').trim();
    const fileName = files.get(photoKeyFor(styleCode)) || '';
    return {
      styleCode,
      buyer: String(row.buyer ?? '').trim(),
      season: String(row.season ?? '').trim(),
      po1No: String(row.po1_no ?? '').trim(),
      po1Date: String(row.po1_date ?? '').trim(),
      hasPhoto: Boolean(fileName),
      photoUrl: fileName
        ? `/api/bom/styles/${encodeURIComponent(styleCode)}/photo?v=${encodeURIComponent(fileName)}`
        : '',
    };
  });

  items.sort(
    (a, b) =>
      b.po1Date.localeCompare(a.po1Date) ||
      a.styleCode.localeCompare(b.styleCode) ||
      a.season.localeCompare(b.season),
  );

  const buyers = [...new Set(items.map((item) => item.buyer))]
    .filter((value) => value !== '')
    .sort((a, b) => a.localeCompare(b));

  return {
    dirOk,
    from,
    to,
    items,
    buyers,
  };
};

/** Tách danh sách thiếu ảnh / đã có ảnh + đếm, sau khi áp bộ lọc khách hàng. */
const summarize = (items) => {
  const missing = items.filter((item) => !item.hasPhoto);
  const withPhoto = items.filter((item) => item.hasPhoto);
  const distinctStyles = (list) => new Set(list.map((item) => item.styleCode)).size;
  return {
    missing,
    withPhoto,
    counts: {
      missingRows: missing.length,
      withRows: withPhoto.length,
      missingStyles: distinctStyles(missing),
      withStyles: distinctStyles(withPhoto),
    },
  };
};

const loadDataset = (options) => {
  const to = asIso(options?.to, isoToday());
  const fromRaw = asIso(options?.from, shiftMonths(to, -12));
  const from = fromRaw > to ? to : fromRaw;
  const q = String(options?.q ?? '').trim();
  return cache.load(`${from}|${to}|${q}`, () => buildDataset({ from, to, q }));
};

export const getPhotoStyles = async (options = {}) => {
  const data = await loadDataset(options);
  const buyer = String(options?.buyer ?? '').trim();
  /* Lọc khách hàng trong bộ nhớ để danh sách chọn vẫn giữ đủ mọi khách
     đang có dòng trong khoảng ngày/từ khoá hiện tại. */
  const scoped = buyer
    ? data.items.filter((item) => item.buyer === buyer)
    : data.items;
  const { missing, withPhoto, counts } = summarize(scoped);
  const tab = options.tab === 'with' ? 'with' : 'missing';
  const list = tab === 'with' ? withPhoto : missing;
  /* Xuất Excel cần toàn bộ danh sách, không chỉ trang đang xem. */
  if (String(options.pageSize ?? '') === 'all') {
    return {
      dirOk: data.dirOk,
      from: data.from,
      to: data.to,
      buyers: data.buyers,
      counts,
      tab,
      page: 1,
      pageSize: list.length,
      pages: 1,
      total: list.length,
      rows: list,
    };
  }
  const pageSize = Math.min(Math.max(Number(options.pageSize) || 50, 1), 200);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(Math.max(Number(options.page) || 1, 1), pages);
  const offset = (page - 1) * pageSize;
  return {
    dirOk: data.dirOk,
    from: data.from,
    to: data.to,
    buyers: data.buyers,
    counts,
    tab,
    page,
    pageSize,
    pages,
    total: list.length,
    rows: list.slice(offset, offset + pageSize),
  };
};

export const clearPhotoStyleCache = () => {
  cache.clear();
};
