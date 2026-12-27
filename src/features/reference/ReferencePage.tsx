import React, { useState } from 'react';
import { HalalPrinciplesPage } from '../halal/HalalPrinciplesPage';
import { EconomicsLibrary } from '../sandbox/EconomicsLibrary';
import { useTranslation } from '../../i18n/useTranslation';
import { TutorialCards } from './TutorialCards';

export const ReferencePage: React.FC = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'guide' | 'halal'>('guide');
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setTab('guide')} className={`touch-target min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${tab === 'guide' ? 'border-accent bg-accent text-accentText' : 'border-border bg-surface'}`}>{t.reference_guide}</button>
        <button type="button" onClick={() => setTab('halal')} className={`touch-target min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${tab === 'halal' ? 'border-accent bg-accent text-accentText' : 'border-border bg-surface'}`}>{t.nav_halal}</button>
      </div>
      {tab === 'guide' ? <><TutorialCards /><EconomicsLibrary /></> : <HalalPrinciplesPage />}
    </div>
  );
};
