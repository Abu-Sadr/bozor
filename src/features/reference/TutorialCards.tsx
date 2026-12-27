import React from 'react';
import { useTranslation } from '../../i18n/useTranslation';

export const TutorialCards: React.FC = () => {
  const { t, lang } = useTranslation();
  const labels = lang === 'ru'
    ? ['Простыми словами', 'Как считать', 'Частая ошибка', 'Примечание']
    : ["Oddiy so'zlar bilan", 'Qanday hisoblash', 'Ko\'p uchraydigan xato', 'Eslatma'];
  const cards = [
    [t.tut_card1_title, t.tut_card1_gist, t.tut_card1_formula, t.tut_card1_mistake],
    [t.tut_card2_title, t.tut_card2_gist, t.tut_card2_formula, t.tut_card2_mistake],
    [t.tut_card3_title, t.tut_card3_gist, t.tut_card3_formula, t.tut_card3_mistake],
    [t.tut_card4_title, t.tut_card4_gist, t.tut_card4_formula, t.tut_card4_mistake]
  ];
  return <section className="space-y-4" aria-label={t.tut_tab_guide}>
    {cards.map(([title, gist, formula, mistake], index) => {
      const [error, note] = index === 2 ? mistake.split('. ', 2) : [mistake, ''];
      return <article key={title} className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6">
        <h3 className="mb-4 text-lg font-bold text-textPrimary">{title}</h3>
        <div className="space-y-3 text-sm leading-relaxed">
          <section className="rounded-xl bg-surfaceAlt p-3 sm:p-4">
            <h4 className="mb-1 font-semibold text-accent">{labels[0]}</h4>
            {index === 3 ? <ul className="list-disc space-y-2 pl-5">{gist.split('\n').map(line => <li key={line}>{line}</li>)}</ul> : <p>{gist}</p>}
          </section>
          <section className="rounded-xl border border-border p-3 sm:p-4">
            <h4 className="mb-1 font-semibold text-accent">{labels[1]}</h4>
            <p className="tabular-nums">{formula}</p>
          </section>
          <section className="rounded-xl border border-border p-3 sm:p-4">
            <h4 className="mb-1 font-semibold text-warning">{labels[2]}</h4><p>{error}</p>
          </section>
          {note && <p className="text-xs text-textSecondary">{labels[3]} · {note}. {mistake.slice(error.length + note.length + 3)}</p>}
        </div>
      </article>;
    })}
  </section>;
};
