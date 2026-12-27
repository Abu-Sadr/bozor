import React, { useCallback, useState } from 'react';
import { GameIntroGuide } from '../features/game/GameIntroGuide';
import { useTranslation } from '../i18n/useTranslation';
type Entry = readonly [string, string, string, string, string];
type Section = 'bank' | 'mayor' | 'teacher';
const entries: Record<Section, readonly Entry[]> = {
  bank: [
    ['bank-murabaha', 'Мурабаха', 'Покупка товара с известной наценкой. Выберите объём и число платежей.', 'Murabaha', 'Tovarni ma’lum ustama bilan xarid qilish. Miqdor va to‘lovlar sonini tanlang.'],
    ['bank-mudaraba', 'Мудараба', 'Инвестиции с распределением прибыли. Можно вложить средства в бизнес или личный счёт.', 'Mudaraba', 'Foyda taqsimlanadigan investitsiya. Biznesga yoki shaxsiy hisobga mablag‘ kiriting.'],
    ['bank-qard', 'Кард хасан', 'Беспроцентный заём с возвратом основной суммы. Доступность зависит от условий игры.', 'Qard hasan', 'Asosiy summa qaytariladigan foizsiz qarz. Mavjudligi o‘yin shartlariga bog‘liq.'],
    ['bank-ijara', 'Иджара', 'Аренда оборудования увеличивает мощность на срок договора. За аренду нужно платить.', 'Ijara', 'Uskuna ijarasi shartnoma davomida quvvatni oshiradi. Ijara uchun to‘lov qilinadi.'],
    ['bank-salam', 'Салам', 'Предоплата за будущую поставку товара. Проверьте объём и сумму перед подтверждением.', 'Salam', 'Kelajakdagi tovar uchun oldindan to‘lov. Miqdor va summani tekshiring.'],
    ['bank-rahn', 'Рахн', 'Товар передаётся в залог. Проверьте доступный остаток перед оформлением.', 'Rahn', 'Tovar garovga qo‘yiladi. Mavjud qoldiqni tekshiring.'],
    ['bank-compare', 'Сравнение', 'Откройте раздел для сравнения условий банковских инструментов.', 'Taqqoslash', 'Bank vositalari shartlarini taqqoslash uchun bo‘limni oching.']
  ],
  mayor: [
    ['mayor-policy', 'Политика города', 'Здесь показаны действующие налоги, субсидии и ограничение цены.', 'Shahar siyosati', 'Amaldagi soliqlar, subsidiyalar va narx chegarasi shu yerda.'],
    ['mayor-election', 'Выборы', 'Во время голосования выберите кандидата и нажмите кнопку голосования.', 'Saylov', 'Ovoz berish paytida nomzodni tanlab, tugmani bosing.'],
    ['mayor-controls', 'Кабинет мэра', 'Мэр может изменить налоги, субсидии, потолок цены и параметры банковских инструментов.', 'Hokim kabineti', 'Hokim soliqlar, subsidiyalar, narx chegarasi va bank vositalari parametrlarini o‘zgartirishi mumkin.'],
    ['mayor-apply', 'Применить', 'Сохраните выбранную политику для следующего раунда.', 'Qo‘llash', 'Tanlangan siyosatni keyingi raund uchun saqlang.']
  ],
  teacher: [
    ['teacher-pause', 'Пауза', 'Остановите или продолжите игровой таймер для участников.', 'Pauza', 'Ishtirokchilar uchun o‘yin vaqtini to‘xtating yoki davom ettiring.'],
    ['teacher-csv', 'Отчёт CSV', 'Скачайте результаты завершённых раундов для анализа.', 'CSV hisobot', 'Yakunlangan raundlar natijalarini tahlil uchun yuklab oling.'],
    ['teacher-shock', 'Рыночный шок', 'Выберите изменение стоимости сырья или спроса и примените к следующему раунду. Шок можно отменить.', 'Bozor shoki', 'Keyingi raund uchun xomashyo narxi yoki talab o‘zgarishini tanlang. Shokni bekor qilish mumkin.'],
    ['teacher-summary', 'Сводка', 'Сравнивайте показатели экономики по завершённым раундам.', 'Umumiy jadval', 'Yakunlangan raundlar bo‘yicha iqtisodiy ko‘rsatkichlarni taqqoslang.']
  ]
};
export const SectionGuide: React.FC<{ section: Section; exclude?: readonly string[] }> = ({ section, exclude = [] }) => {
  const { lang } = useTranslation();
  const [step, setStep] = useState<number | null>(null);
  const close = useCallback(() => setStep(null), []);
  const steps = entries[section].filter(([target]) => !exclude.includes(target)).map(([target, ruTitle, ruDetail, uzTitle, uzDetail]) => ({
    target, title: lang === 'uz' ? uzTitle : ruTitle, detail: lang === 'uz' ? uzDetail : ruDetail
  }));
  return <>
    <button type="button" onClick={() => setStep(0)} className="touch-target rounded-xl border border-accent bg-accentSoft px-3 text-sm font-semibold text-accentSoftText">
      {lang === 'uz' ? 'Qanday foydalanish' : 'Как пользоваться'}
    </button>
    {step !== null && steps[step] && <GameIntroGuide step={step} live steps={steps} onStepChange={setStep} onClose={close} />}
  </>;
};
