import { describe, expect, it } from 'vitest';
import { renderHandbook, splitHandbookSections } from './EconomicsLibrary';

describe('economics handbook reader', () => {
  it('renders TeX formulas as typeset math instead of showing TeX syntax', () => {
    const html = renderHandbook(String.raw`\[
\varepsilon = \frac{\Delta Q}{\Delta P}
\]`);

    expect(html).toContain('class="katex"');
    expect(html).toContain('katex-mathml');
    expect(html).toContain('<mfrac>');
  });

  it('separates the 25-question exam bank and both sample tickets', () => {
    const sections = splitHandbookSections(
      '# Part I. Theory\nTheory\n# Часть I. Расширенное пособие\nTheory\n# Часть II. Экзаменационные задания\n### Задача 1\n### Задача 25\n# Часть III. Демонстрационные экзаменационные билеты\n## Билет A\n## Билет B'
    );

    expect(sections.exams).toContain('### Задача 1');
    expect(sections.exams).toContain('### Задача 25');
    expect(sections.tickets).toContain('## Билет A');
    expect(sections.tickets).toContain('## Билет B');
  });
});
