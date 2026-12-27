import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n/useTranslation';

export const GAME_GUIDE_TARGETS = ['round', 'price', 'quantity', 'advertising', 'quality', 'confirm', 'map', 'chart', 'navigation'] as const;
type Bounds = { left: number; top: number; width: number; height: number };

interface GameIntroGuideProps {
  step: number;
  live: boolean;
  onStepChange: (step: number) => void;
  onClose: () => void;
  steps?: readonly { target: string; title: string; detail: string }[];
}

export const GameIntroGuide: React.FC<GameIntroGuideProps> = ({ step, live, onStepChange, onClose, steps }) => {
  const { lang } = useTranslation();
  const uz = lang === 'uz';
  const gameTarget = GAME_GUIDE_TARGETS[step] ?? 'round';
  const target = steps?.[step]?.target ?? gameTarget;
  const stepCount = steps?.length ?? GAME_GUIDE_TARGETS.length;
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [calloutHeight, setCalloutHeight] = useState(230);
  const calloutRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const copy = {
    title: uz ? "O‘yin bo‘yicha yo‘l-yo‘riq" : 'Подсказки по игре',
    skip: uz ? "Yopish" : 'Закрыть',
    back: uz ? 'Orqaga' : 'Назад',
    next: uz ? 'Keyingi' : 'Далее',
    done: uz ? 'Tushunarli' : 'Понятно',
    steps: uz ? {
      "round": [
        "Raund va vaqt",
        "Bu yerda joriy bosqich va qolgan vaqt ko‘rsatiladi. Qarorlarni vaqt tugashidan oldin kiriting."
      ],
      "price": [
        "Sotish narxi",
        "Mahsulotni qaysi narxda sotishingizni belgilang. Uni boshqa korxonalar narxlari bilan solishtiring."
      ],
      "quantity": [
        "Ishlab chiqarish",
        "Mahsulot hajmini tanlang. Uni quvvat va mablag‘ cheklaydi."
      ],
      "advertising": [
        "Reklama byudjeti",
        "Reklama xarajatini belgilang va sotuv hamda xarajatlar prognozini kuzating."
      ],
      "quality": [
        "Sifat",
        "Haqiqiy va reklamada va’da qilingan sifatni belgilang. Ular farq qilishi mumkin."
      ],
      "confirm": [
        "Tasdiqlash",
        "Qaror tayyor bo‘lgach uni tasdiqlang. O‘zgarishlarni ham qayta tasdiqlang."
      ],
      "map": [
        "Xarita",
        "Korxonani bosib narx va qoldiqni ko‘ring. Tugmalar bilan masshtab va yo‘nalishni o‘zgartiring."
      ],
      "chart": [
        "Grafik",
        "Grafikda bozor ko‘rsatkichlarining o‘zgarishini kuzating. Natijalar raund oxirida hisoblanadi."
      ],
      "navigation": [
        "Bo‘limlar",
        "Menyu orqali bozor, Islom banki va hokimiyatga o‘ting. O‘qituvchi bo‘limi kirish huquqiga bog‘liq."
      ]
    } : {
      "round": [
        "Раунд и таймер",
        "Здесь видны текущая фаза и оставшееся время. Примите решение до окончания таймера."
      ],
      "price": [
        "Цена продажи",
        "Ползунком задайте цену товара. Сравнивайте её с ценами других предприятий."
      ],
      "quantity": [
        "Выпуск",
        "Выберите объём производства. Доступный объём ограничен мощностью и деньгами."
      ],
      "advertising": [
        "Реклама",
        "Укажите бюджет на рекламу и следите за прогнозом продаж и затрат."
      ],
      "quality": [
        "Качество",
        "Задайте фактическое качество и качество, обещанное в рекламе. Они могут различаться."
      ],
      "confirm": [
        "Подтверждение",
        "Подтвердите готовность, когда решение принято. После изменений подтвердите их ещё раз."
      ],
      "map": [
        "Карта",
        "Нажмите на предприятие, чтобы увидеть цену и остаток. Кнопки карты меняют масштаб и направление обзора."
      ],
      "chart": [
        "График",
        "Следите за изменением показателей рынка на графике. Итоги будут рассчитаны в конце раунда."
      ],
      "navigation": [
        "Разделы",
        "Через меню открываются рынок, исламский банк и мэрия. Доступ к разделу преподавателя зависит от роли."
      ]
    }
  };

  useLayoutEffect(() => {
    let frame = 0;
    let attempts = 0;
    let observed: Element | null = null;
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule());
    const measure = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const anchor = live ? document.querySelector<HTMLElement>(`[data-game-guide="${target}"]`) : null;
      const element = target === "chart" ? anchor?.querySelector<HTMLElement>("h2") ?? anchor : anchor;
      if (!element || !element.getClientRects().length) {
        setBounds(null);
        if (live && attempts++ < 30) schedule();
        return;
      }
      if (observed !== element) {
        resizeObserver?.disconnect();
        observed = element;
        resizeObserver?.observe(element);
        element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      const rect = element.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) {
        setBounds(null);
        return;
      }
      const left = Math.max(4, rect.left - 4);
      const top = Math.max(4, rect.top - 4);
      const right = Math.min(window.innerWidth - 4, rect.right + 4);
      const bottom = Math.min(window.innerHeight - 4, rect.bottom + 4);
      setBounds({ left, top, width: right - left, height: bottom - top });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [live, target]);

  useLayoutEffect(() => {
    const element = calloutRef.current;
    if (!element) return;
    const measure = () => setCalloutHeight(element.getBoundingClientRect().height);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [step, bounds]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === 'Tab') {
        const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
        if (event.shiftKey && document.activeElement === buttons[0]) {
          event.preventDefault();
          buttons[buttons.length - 1]?.focus();
        } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
          event.preventDefault();
          buttons[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previous?.focus();
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;
  const width = Math.min(360, Math.max(240, viewport.width - 24));
  const gap = 14;
  const below = bounds ? viewport.height - bounds.top - bounds.height - gap >= calloutHeight
    || bounds.top < calloutHeight + gap : true;
  const center = bounds ? bounds.left + bounds.width / 2 : viewport.width / 2;
  const left = Math.max(12, Math.min(center - width / 2, viewport.width - width - 12));
  const proposedTop = bounds
    ? below ? bounds.top + bounds.height + gap : bounds.top - calloutHeight - gap
    : (viewport.height - calloutHeight - 72) / 2 + 36;
  const top = Math.max(12, Math.min(proposedTop, viewport.height - calloutHeight - 12));
  const arrowX = Math.max(18, Math.min(width - 18, center - left));
  const [heading, detail] = steps?.[step]
    ? [steps[step].title, steps[step].detail]
    : copy.steps[gameTarget];

  return createPortal(
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={copy.title} className="fixed inset-0 z-[100]">
      <div className={bounds ? 'absolute inset-0' : 'absolute inset-0 bg-black/60'} />
      {bounds && <div aria-hidden="true" className="pointer-events-none fixed rounded-xl border-2 border-emerald-300"
        style={{ ...bounds, boxShadow: '0 0 0 9999px rgba(0, 0, 0, .58), 0 0 18px #6ee7b7' }} />}
      {!bounds && <div aria-hidden="true" className="fixed left-1/2 -translate-x-1/2 rounded-lg border-2 border-emerald-300 bg-surfaceAlt px-4 py-2 text-sm font-semibold text-accent"
        style={{ top: Math.max(8, top - 50) }}>{heading}</div>}
      <div ref={calloutRef} className="fixed rounded-2xl border border-accent bg-surface p-4 text-textPrimary shadow-xl"
        style={{ left, top, width, maxHeight: 'min(55dvh, 420px)' }}>
        <div aria-hidden="true" className="absolute h-3 w-5 bg-accent"
          style={{ left: arrowX - 10, ...(below || !bounds ? { top: -11, clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }
            : { bottom: -11, clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }) }} />
        <div className="max-h-[min(50dvh,380px)] overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-accent">{copy.title} · {step + 1}/{stepCount}</span>
            <button ref={closeRef} type="button" onClick={onClose} className="touch-target rounded-lg px-2 text-xs text-textSecondary">{copy.skip}</button>
          </div>
          <div aria-live="polite">
            <h2 className="mt-1 text-lg font-bold">{heading}</h2>
            <p className="mt-1 text-sm text-textSecondary">{detail}</p>
          </div>
          <div className="mt-3 flex justify-between gap-2">
            <button type="button" disabled={step === 0} onClick={() => onStepChange(step - 1)} className="touch-target rounded-xl border border-border px-3 text-sm disabled:opacity-40">{copy.back}</button>
            <button type="button" onClick={() => step === stepCount - 1 ? onClose() : onStepChange(step + 1)}
              className="touch-target rounded-xl bg-accent px-4 text-sm font-semibold text-accentText">{step === stepCount - 1 ? copy.done : copy.next}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
