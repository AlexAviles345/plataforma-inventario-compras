import { buildPaginationMeta } from './api-response';

describe('buildPaginationMeta', () => {
  it.each([
    [1, 20, 37, 2],
    [1, 20, 0, 0],
    [3, 10, 30, 3],
  ])('page %i limit %i total %i → %i pages', (page, limit, total, pages) => {
    expect(buildPaginationMeta(page, limit, total)).toEqual({
      page,
      limit,
      total,
      totalPages: pages,
    });
  });
});
