import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';

interface GameIntroGuideProps {
  onClose: () => void;
}

export const GameIntroGuide: React.FC<GameIntroGuideProps> = ({ onClose }) => {
  const { t, lang } = useTranslation();
  const [step, setStep] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const copy = lang === 'uz' ? {
    heading: "O'yin bo'yicha qo'llanma",
    skip: "O'tkazib yuborish",
    back: 'Orqaga',
    next: 'Keyingi',
    done: 'Tushunarli',
    step: 'Qadam',
    steps: [
      {
        title: 'Raund qanday ishlaydi',
        items: [
          ['Raund va vaqt', "Yuqorida shahar, faol bosqich va qolgan vaqt ko‘rsatiladi. Qarorlarni vaqt tugashidan oldin kiriting."],
          ['Bosqichlar', "Avval biznes qarorlarini belgilang, keyin bozordagi takliflarni ko‘rib chiqing. Raund oxirida natijalar hisoblanadi."]
        ]
      },
      {
        title: t.game_tab_controls,
        items: [
          [t.game_price_slider, "Mahsulotni qancha narxda sotishingizni belgilang."],
          [t.game_qty_slider, "Qancha mahsulot ishlab chiqarishni tanlang. Mablag‘ va quvvat miqdorni cheklaydi."],
          [t.game_ad_slider, "Reklamaga ajratiladigan mablag‘ni belgilang."]
        ]
      },
      {
        title: "Sifat va tasdiqlash",
        items: [
          [t.game_quality_slider, "Haqiqiy sifat ishlab chiqarish xarajatlariga ta’sir qiladi."],
          [t.game_declared_quality_slider, "Xaridorlarga qanday sifat va’da qilayotganingizni bildiradi."],
          [t.game_btn_submit_biz, "Qaroringizni tasdiqlang. O‘zgarishlar bo‘lsa, ularni ham tasdiqlang."]
        ]
      },
      {
        title: t.game_tab_map,
        items: [
          [t.game_buy_from_others, "Korxonani bosing. Kartochkada narx, qoldiq va mavjud amallarni ko‘rasiz."],
          [t.game_map_pan_hint, "Xaritani suring, yaqinlashtiring yoki aylantiring."],
          [t.game_map_event_feed, "Bozor yangiliklari, narx o‘zgarishi va tanqislikni kuzating."]
        ]
      },
      {
        title: t.game_tab_chart,
        items: [
          [t.game_live_metrics, "Talab, sotuv, tushum va foyda taxminlarini kuzating. Yakuniy natija raund hisoblangach ma’lum bo‘ladi."],
          [t.game_btn_to_sandbox, "Qaror variantini kalkulyatorda tekshirish uchun uni u yerga yuboring."]
        ]
      },
      {
        title: 'Boshqa bo‘limlar',
        items: [
          [t.nav_bank, "Moliyalashtirish va islomiy moliya shartnomalarini ko‘ring."],
          [t.nav_mayor, "Shahar siyosati va soliqlar haqidagi ma’lumotlarni kuzating."],
          [t.nav_teacher, "O‘qituvchi uchun boshqaruv vositalari. Oddiy o‘yinchi uchun kirish cheklanishi mumkin."]
        ]
      }
    ]
  } : {
    heading: 'Гид по игре',
    skip: 'Пропустить',
    back: 'Назад',
    next: 'Далее',
    done: 'Понятно',
    step: 'Шаг',
    steps: [
      {
        title: 'Как проходит раунд',
        items: [
          ['Раунд и таймер', 'Вверху указаны город, текущая фаза и оставшееся время. Успейте принять решение до окончания таймера.'],
          ['Фазы игры', 'Сначала задайте решения бизнеса, затем изучите предложения рынка. В конце раунда появятся результаты.']
        ]
      },
      {
        title: t.game_tab_controls,
        items: [
          [t.game_price_slider, 'Укажите, по какой цене будете продавать товар.'],
          [t.game_qty_slider, 'Выберите объём выпуска. Его ограничивают деньги и производственная мощность.'],
          [t.game_ad_slider, 'Укажите, сколько потратить на рекламу.']
        ]
      },
      {
        title: 'Качество и подтверждение',
        items: [
          [t.game_quality_slider, 'Фактическое качество влияет на затраты производства.'],
          [t.game_declared_quality_slider, 'Это качество, которое вы обещаете покупателям в рекламе.'],
          [t.game_btn_submit_biz, 'Подтвердите решение. Если изменили его, подтвердите изменения.']
        ]
      },
      {
        title: t.game_tab_map,
        items: [
          [t.game_buy_from_others, 'Нажмите на предприятие. В карточке видны цена, остаток и доступные действия.'],
          [t.game_map_pan_hint, 'Перетаскивайте карту, меняйте масштаб или поворачивайте её.'],
          [t.game_map_event_feed, 'Следите за изменениями цен, дефицитом и новостями рынка.']
        ]
      },
      {
        title: t.game_tab_chart,
        items: [
          [t.game_live_metrics, 'Здесь показаны предварительные оценки спроса, продаж, выручки и прибыли. Итог станет известен после расчёта раунда.'],
          [t.game_btn_to_sandbox, 'Передайте вариант решения в калькулятор, чтобы проверить расчёты.']
        ]
      },
      {
        title: 'Другие разделы',
        items: [
          [t.nav_bank, 'Изучите варианты финансирования и исламские финансовые договоры.'],
          [t.nav_mayor, 'Следите за городской политикой и налогами.'],
          [t.nav_teacher, 'Инструменты управления для преподавателя. Доступ игрока может быть ограничен.']
        ]
      }
    ]
  };

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const buttons = Array.from(dialogRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previousFocus?.focus();
    };
  }, [onClose]);

  const current = copy.steps[step];
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-border bg-surface p-4 text-textPrimary shadow-xl sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-accent">{copy.heading}</span>
          <button ref={closeRef} type="button" onClick={onClose} className="touch-target rounded-lg px-3 text-sm text-textSecondary hover:bg-surfaceAlt">
            {copy.skip}
          </button>
        </div>
        <div className="mt-3 text-xs text-textSecondary">{copy.step} {step + 1} / {copy.steps.length}</div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surfaceAlt" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${((step + 1) / copy.steps.length) * 100}%` }} />
        </div>
        <div className="mt-4" aria-live="polite">
          <h2 id={titleId} className="text-lg font-bold">{current.title}</h2>
          <ul className="mt-3 space-y-3">
            {current.items.map(([label, detail]) => (
              <li key={label} className="rounded-xl border border-border bg-surfaceAlt p-3">
                <div className="text-sm font-semibold text-accent">{label}</div>
                <p className="mt-1 text-sm text-textPrimary">{detail}</p>
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-5 flex justify-between gap-2">
          <button type="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)} className="touch-target rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-40">
            {copy.back}
          </button>
          <button type="button" onClick={() => step === copy.steps.length - 1 ? onClose() : setStep((value) => value + 1)} className="touch-target rounded-xl bg-accent px-5 text-sm font-semibold text-accentText hover:bg-accentHover">
            {step === copy.steps.length - 1 ? copy.done : copy.next}
          </button>
        </div>
      </div>
    </div>
  );
};
