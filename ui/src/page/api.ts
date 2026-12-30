import type {
  LatestStyle,
  PhotoStylesQuery,
  PhotoStylesResponse,
  PoCostDetail,
  StyleDetail,
  UpdatePoCostRequest,
} from '../types';
import { apiRequest } from '../lib/http';
import { logger } from '../lib/logger';

const baseUrl = '/bom';

const seasonQuery = (season?: string): string =>
  season ? `?season=${encodeURIComponent(season)}` : '';

const detailQuery = (
  season?: string,
  sizeGroup?: string,
  soSeason?: string,
): string => {
  const params = new URLSearchParams();
  if (season) params.set('season', season);
  if (sizeGroup) params.set('sizeGroup', sizeGroup);
  if (soSeason) params.set('soSeason', soSeason);
  const text = params.toString();
  return text ? `?${text}` : '';
};

export const fetchLatestStyle = async (): Promise<LatestStyle> => {
  try {
    return await apiRequest<LatestStyle>(`${baseUrl}/latest-style`);
  } catch (error) {
    logger.error('Failed to load latest style', error);
    throw error;
  }
};

export const fetchStyle = async (
  code: string,
  season?: string,
  sizeGroup?: string,
  soSeason?: string,
): Promise<StyleDetail> => {
  try {
    return await apiRequest<StyleDetail>(
      `${baseUrl}/styles/${encodeURIComponent(code)}${detailQuery(season, sizeGroup, soSeason)}`,
    );
  } catch (error) {
    logger.error('Failed to load style detail', error);
    throw error;
  }
};

export const patchPoCost = async (
  code: string,
  poNo: string,
  body: UpdatePoCostRequest,
  season?: string,
): Promise<PoCostDetail> => {
  try {
    return await apiRequest<PoCostDetail>(
      `${baseUrl}/styles/${encodeURIComponent(code)}/pos/${encodeURIComponent(poNo)}${seasonQuery(season)}`,
      { method: 'PATCH', body },
    );
  } catch (error) {
    logger.error('Failed to update PO cost', error);
    throw error;
  }
};

const photoStylesParams = (query: PhotoStylesQuery): string => {
  const params = new URLSearchParams();
  params.set('from', query.from);
  params.set('to', query.to);
  if (query.q) params.set('q', query.q);
  if (query.buyer) params.set('buyer', query.buyer);
  if (query.tab) params.set('tab', query.tab);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  return params.toString();
};

/** Danh sách phiếu PO1 kèm trạng thái ảnh (chưa có ảnh / đã có ảnh). */
export const fetchPhotoStyles = async (
  query: PhotoStylesQuery,
): Promise<PhotoStylesResponse> => {
  try {
    return await apiRequest<PhotoStylesResponse>(
      `${baseUrl}/photos/styles?${photoStylesParams(query)}`,
    );
  } catch (error) {
    logger.error('Failed to load styles without photos', error);
    throw error;
  }
};
