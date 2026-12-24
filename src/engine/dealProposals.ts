const prohibitedTerm =
  String.raw`(?:риба|ссудн[а-яё]*\s+процент|процентн[а-яё]*\s+ставк|штраф[а-яё]*|пен[яиюей][а-яё]*|неустойк[а-яё]*|interest|late fees?|penalt(?:y|ies)|foiz stavkasi|kechikish uchun jarima|penya)`;

export function containsProhibitedDealTerms(value: string): boolean {
  const noChargeList = new RegExp(
    String.raw`(?:без|without|no)\s+${prohibitedTerm}(?:\s*(?:и|или|and|or|,)\s*${prohibitedTerm})*`,
    'gi'
  );
  const notCharged = new RegExp(
    String.raw`(?:не\s+(?:предусматр[а-яё]*|примен[а-яё]*|начисл[а-яё]*|взыск[а-яё]*|допуск[а-яё]*)|not\s+(?:applied|allowed|charged))\s+${prohibitedTerm}|${prohibitedTerm}\s+(?:не\s+(?:применя[а-яё]*|начисля[а-яё]*|взыскива[а-яё]*)|not\s+(?:applied|allowed|charged))`,
    'gi'
  );
  const remainingTerms = value
    .replace(noChargeList, ' ')
    .replace(notCharged, ' ')
    .replace(/interest[- ]free/gi, ' ');

  return new RegExp(prohibitedTerm, 'i').test(remainingTerms);
}
