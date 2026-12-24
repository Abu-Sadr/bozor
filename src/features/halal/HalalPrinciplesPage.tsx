import React from 'react';
import { IconShieldCheck } from '../../components/Icons';
import { useTranslation } from '../../i18n/useTranslation';

export const HalalPrinciplesPage: React.FC = () => {
  const { t } = useTranslation();

  const sections = [
    { title: t.halal_riba_title, text: t.halal_riba_text },
    { title: t.halal_gharar_title, text: t.halal_gharar_text },
    { title: t.halal_industries_title, text: t.halal_industries_text },
    { title: t.halal_honest_title, text: t.halal_honest_text },
    { title: t.halal_adab_title, text: t.halal_adab_text }
  ];

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <IconShieldCheck className="w-6 h-6 text-accent" />
          <h1 className="text-xl font-bold">{t.halal_title}</h1>
        </div>
        <div className="p-3.5 rounded-xl bg-surfaceAlt border border-warning/50 text-xs sm:text-sm font-medium">
          {t.halal_not_fatwa}
        </div>
      </div>

      <div className="space-y-3">
        {sections.map((sec) => (
          <div key={sec.title} className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-2">
            <h2 className="font-bold text-base text-accent">{sec.title}</h2>
            <p className="text-sm text-textSecondary leading-relaxed">{sec.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
};