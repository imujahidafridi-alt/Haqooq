import { calculateDiscoveryScore } from '../features/search/services/algoliaService';
import { searchFiltersSchema } from '../types/schemas';

describe('discovery ranking', () => {
  it('calculates discovery score from verified ratings and review volume', () => {
    expect(calculateDiscoveryScore(4, 10)).toBe(Number((4 * Math.log10(12)).toFixed(2)));
  });

  it('does not accept experience-based sorting', () => {
    expect(searchFiltersSchema.safeParse({ sortBy: 'experience' }).success).toBe(false);
  });
});
