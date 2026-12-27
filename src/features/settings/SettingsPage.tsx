import React, { useState } from 'react';
import { IconGear } from '../../components/Icons';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';

interface SettingsPageProps {
  onOpenGuide: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onOpenGuide }) => {
  const { t, lang } = useTranslation();
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const setSfxEnabled = useAppStore((s) => s.setSfxEnabled);
  const resetAllData = useAppStore((s) => s.resetAllData);

  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="bg-surface border border-border rounded-2xl p-5 flex items-center justify-between">
        <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
          <IconGear className="w-5 h-5 text-accent" />
          <span>{t.set_title}</span>
        </h1>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{t.set_language}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLanguage('ru')}
              className={`touch-target px-4 rounded-xl border text-xs font-bold ${
                lang === 'ru' ? 'bg-accent text-accentText border-accent' : 'bg-surfaceAlt border-border'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => setLanguage('uz')}
              className={`touch-target px-4 rounded-xl border text-xs font-bold ${
                lang === 'uz' ? 'bg-accent text-accentText border-accent' : 'bg-surfaceAlt border-border'
              }`}
            >
              UZ
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-sm font-medium">{t.set_appearance}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`touch-target px-3.5 rounded-xl border text-xs font-semibold ${
                theme === 'light' ? 'bg-accent text-accentText border-accent' : 'bg-surfaceAlt border-border'
              }`}
            >
              {t.theme_light}
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`touch-target px-3.5 rounded-xl border text-xs font-semibold ${
                theme === 'dark' ? 'bg-accent text-accentText border-accent' : 'bg-surfaceAlt border-border'
              }`}
            >
              {t.theme_dark}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-sm font-medium">{t.set_sound}</span>
          <button
            type="button"
            onClick={() => {
              const next = !sfxEnabled;
              setSfxEnabled(next);
              if (next) playSfx('confirm', true);
            }}
            className={`touch-target px-4 rounded-xl border text-xs font-semibold ${
              sfxEnabled ? 'bg-accent text-accentText border-accent' : 'bg-surfaceAlt border-border'
            }`}
          >
            {sfxEnabled ? t.sfx_on : t.sfx_off}
          </button>
        </div>

      </div>

      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
        <h2 className="font-bold text-sm">{lang === 'uz' ? "O‘yin qo‘llanmasi" : 'Гид по игре'}</h2>
        <p className="text-xs text-textSecondary">{lang === 'uz' ? "O‘yin tugmalari va bo‘limlarini yana ko‘rib chiqing." : 'Повторно изучите кнопки и разделы игры.'}</p>
        <button type="button" onClick={onOpenGuide} className="touch-target rounded-xl border border-accent bg-accentSoft px-4 py-2 text-sm font-semibold text-accentSoftText hover:border-accentHover">
          {lang === 'uz' ? "Qo‘llanmani ochish" : 'Открыть гид'}
        </button>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <h2 className="font-bold text-sm">{t.set_community_title}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <a
            href="#support"
            onClick={(e) => e.preventDefault()}
            className="touch-target px-3 py-2 rounded-xl border border-border bg-surfaceAlt text-xs font-medium flex items-center justify-center hover:border-accent"
          >
            {t.set_support_btn}
          </a>
          <a
            href="#feedback"
            onClick={(e) => e.preventDefault()}
            className="touch-target px-3 py-2 rounded-xl border border-border bg-surfaceAlt text-xs font-medium flex items-center justify-center hover:border-accent"
          >
            {t.set_feedback_btn}
          </a>
          <a
            href="#donate"
            onClick={(e) => e.preventDefault()}
            className="touch-target px-3 py-2 rounded-xl border border-border bg-surfaceAlt text-xs font-medium flex items-center justify-center hover:border-accent"
          >
            {t.set_donate_btn}
          </a>
        </div>
        <p className="text-xs text-textSecondary">{t.set_donate_note}</p>
      </div>

      <div className="bg-surface border border-danger/40 rounded-2xl p-4 space-y-3">
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="w-full touch-target px-4 py-2.5 rounded-xl border border-danger text-danger font-semibold text-sm hover:bg-surfaceAlt"
          >
            {t.set_reset_btn}
          </button>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-medium text-danger">{t.set_reset_confirm}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  resetAllData();
                  setConfirmReset(false);
                }}
                className="touch-target px-4 rounded-xl bg-danger text-white font-semibold text-xs"
              >
                {t.common_yes}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="touch-target px-4 rounded-xl border border-border bg-surfaceAlt font-semibold text-xs"
              >
                {t.common_cancel}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};