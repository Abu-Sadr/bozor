import { describe, expect, it } from 'vitest';
import { containsProhibitedDealTerms } from '../dealProposals';

describe('containsProhibitedDealTerms', () => {
  it('rejects interest and monetary penalty terms but permits explicit prohibitions', () => {
    expect(containsProhibitedDealTerms('Начислить пеню при просрочке')).toBe(true);
    expect(containsProhibitedDealTerms('Условия без риба и штрафов')).toBe(false);
    expect(containsProhibitedDealTerms('Charge interest at 5% per year')).toBe(true);
    expect(containsProhibitedDealTerms('Interest-free agreement')).toBe(false);
    expect(containsProhibitedDealTerms('No interest, but charge a late penalty')).toBe(true);
    expect(containsProhibitedDealTerms('Ссудный процент запрещён условиями')).toBe(true);
    expect(containsProhibitedDealTerms('Profit share: 30% от фактической прибыли')).toBe(false);
  });
});
