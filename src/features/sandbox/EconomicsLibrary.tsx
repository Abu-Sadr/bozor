import React, { useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import handbookMarkdown from '../../../docs/ECONOMICS_TEXTBOOK_AND_EXAM.md?raw';
import problemCollectionMarkdown from '../../../docs/ECONOMICS_100_PROBLEMS.md?raw';
import { useTranslation } from '../../i18n/useTranslation';

type LibrarySection = 'theory' | 'exams' | 'tickets';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMath(expression: string, displayMode: boolean): string {
  return katex.renderToString(expression, {
    displayMode,
    output: 'htmlAndMathml',
    strict: 'ignore',
    throwOnError: false
  });
}

function renderInline(value: string): string {
  const math: string[] = [];
  const withMathPlaceholders = value.replace(
    /\\\(([\s\S]+?)\\\)|\$([^$\n]+)\$/g,
    (_match, latex: string | undefined, dollarLatex: string | undefined) => {
      math.push(renderMath(latex ?? dollarLatex ?? '', false));
      return `__KATEX_MATH_${math.length - 1}__`;
    }
  );

  return escapeHtml(withMathPlaceholders)
    .replace(/`([^`]+)`/g, '<code class="rounded bg-surfaceAlt px-1 py-0.5">$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/__KATEX_MATH_(\d+)__/g, (_match, index: string) => math[Number(index)]);
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function splitHandbookSections(markdown: string): Record<LibrarySection, string> {
  const theoryStart = markdown.indexOf('# Часть I. Расширенное пособие');
  const examsStart = markdown.indexOf('# Часть II. Экзаменационные задания');
  const ticketsStart = markdown.indexOf('# Часть III. Демонстрационные экзаменационные билеты');

  if (theoryStart < 0 || examsStart < 0 || ticketsStart < 0) {
    throw new Error('The handbook is missing a required theory or exam section.');
  }

  return {
    theory: markdown.slice(0, examsStart),
    exams: markdown.slice(examsStart, ticketsStart),
    tickets: markdown.slice(ticketsStart)
  };
}

export function renderHandbook(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        code.push(escapeHtml(lines[index]));
        index += 1;
      }
      index += 1;
      html.push(`<pre class="my-3 overflow-x-auto rounded-xl bg-surfaceAlt p-3 text-xs"><code>${code.join('\n')}</code></pre>`);
      continue;
    }

    if (line === '\\[' || line === '$$') {
      const closing = line === '\\[' ? '\\]' : '$$';
      const formula: string[] = [];
      index += 1;
      while (index < lines.length && lines[index].trim() !== closing) {
        formula.push(lines[index].trim());
        index += 1;
      }
      index += 1;
      html.push(
        `<div class="my-3 overflow-x-auto rounded-xl border border-border bg-surfaceAlt p-3 text-sm">${renderMath(
          formula.join('\n'),
          true
        )}</div>`
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const styles = [
        '',
        'mt-7 mb-3 text-2xl font-bold',
        'mt-6 mb-3 text-xl font-bold',
        'mt-5 mb-2 text-lg font-bold',
        'mt-4 mb-2 text-base font-bold',
        'mt-3 mb-2 text-sm font-bold',
        'mt-3 mb-2 text-sm font-semibold'
      ];
      html.push(`<h${level} class="${styles[level]}">${renderInline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^(---+|\*\*\*+|___+)$/.test(line)) {
      html.push('<hr class="my-5 border-border">');
      index += 1;
      continue;
    }

    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        rows.push(tableCells(lines[index]));
        index += 1;
      }
      const hasSeparator = rows.length > 1 && rows[1].every((cell) => /^:?-{3,}:?$/.test(cell));
      const header = rows[0];
      const body = rows.slice(hasSeparator ? 2 : 1);
      html.push(
        `<div class="my-3 overflow-x-auto"><table class="w-full border-collapse text-left text-xs"><thead><tr>${header
          .map((cell) => `<th class="border border-border bg-surfaceAlt p-2 font-bold">${renderInline(cell)}</th>`)
          .join('')}</tr></thead><tbody>${body
          .map(
            (row) =>
              `<tr>${row
                .map((cell) => `<td class="border border-border p-2 align-top">${renderInline(cell)}</td>`)
                .join('')}</tr>`
          )
          .join('')}</tbody></table></div>`
      );
      continue;
    }

    if (line.startsWith('>')) {
      const quote: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith('>')) {
        quote.push(renderInline(lines[index].trim().replace(/^>\s?/, '')));
        index += 1;
      }
      html.push(`<blockquote class="my-3 border-l-4 border-accent pl-3 text-textSecondary">${quote.join('<br>')}</blockquote>`);
      continue;
    }

    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    const unordered = line.match(/^[-*+]\s+(.+)$/);
    if (ordered || unordered) {
      const orderedList = Boolean(ordered);
      const items: string[] = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(
          orderedList ? /^\d+[.)]\s+(.+)$/ : /^[-*+]\s+(.+)$/
        );
        if (!match) break;
        items.push(`<li class="my-1">${renderInline(match[1])}</li>`);
        index += 1;
      }
      const tag = orderedList ? 'ol' : 'ul';
      const style = orderedList ? 'list-decimal' : 'list-disc';
      html.push(`<${tag} class="my-3 space-y-1 pl-6 ${style}">${items.join('')}</${tag}>`);
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6}\s|---+$|\*\*\*+$|___+$|\||>|```|\\\[|\$\$|\d+[.)]\s|[-*+]\s)/.test(
        lines[index].trim()
      )
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    html.push(`<p class="my-3 leading-relaxed">${renderInline(paragraph.join(' '))}</p>`);
  }

  return html.join('\n');
}

export const EconomicsLibrary: React.FC = () => {
  const { t } = useTranslation();
  const [section, setSection] = useState<LibrarySection>('exams');
  const sections = useMemo(() => ({ ...splitHandbookSections(handbookMarkdown), exams: problemCollectionMarkdown }), []);
  const html = useMemo(() => renderHandbook(sections[section]), [sections, section]);
  const tabs: { id: LibrarySection; label: string }[] = [
    { id: 'theory', label: t.sb_library_theory },
    { id: 'exams', label: t.sb_library_exam_bank },
    { id: 'tickets', label: t.sb_library_tickets }
  ];

  return (
    <article className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <header className="mb-5 border-b border-border pb-4">
        <h2 className="text-xl font-bold">{t.sb_library_title}</h2>
        <p className="mt-1 text-xs text-textSecondary">{t.sb_library_language_note}</p>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={section === tab.id}
              onClick={() => setSection(tab.id)}
              className={`touch-target rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                section === tab.id
                  ? 'border-accent bg-accent text-accentText'
                  : 'border-border bg-surfaceAlt text-textPrimary hover:border-accent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>
      <div
        className="economics-handbook text-sm"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
};
