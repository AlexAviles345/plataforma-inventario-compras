export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  error: false;
  statusCode: number;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export interface FieldErrorDetail {
  field?: string;
  code: string;
  message: string;
}

export interface ApiErrorResponse {
  error: true;
  statusCode: number;
  code: string;
  message: string;
  source: string;
  details?: FieldErrorDetail[];
}
