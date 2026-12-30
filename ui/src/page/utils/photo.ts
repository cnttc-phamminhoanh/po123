export interface StyleRef {
  code: string;
  name: string;
}

export const styleCodeFromFileName = (fileName: string): string => {
  const base: string = fileName.replace(/\.[^.]+$/, '');
  return base.trim();
};

export const matchStyle = (
  fileName: string,
  styleList: StyleRef[],
): StyleRef | undefined => {
  const code: string = styleCodeFromFileName(fileName).toUpperCase();
  return styleList.find((style: StyleRef) => style.code.toUpperCase() === code);
};

const pad = (value: number): string => String(value).padStart(2, '0');

const isoOf = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Khoảng ngày mặc định của màn "Style chưa có ảnh": 12 tháng gần nhất. */
export const defaultPhotoRange = (): { from: string; to: string } => {
  const to = new Date();
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  return { from: isoOf(from), to: isoOf(to) };
};
