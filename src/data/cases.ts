import type { CityId, IndustryId, RulerPreset } from '../engine/types';

export type CaseId =
  | 'free_market'
  | 'raw_spike'
  | 'tourist_season'
  | 'price_ceiling'
  | 'monopoly_muhtasib'
  | 'demand_slump';

export interface LobbyCasePreset {
  id: CaseId;
  defaultCityId: CityId;
  defaultIndustryId: IndustryId;
  defaultRuler: RulerPreset;
  initialPriceCeiling: number | null;
  titleRu: string;
  titleUz: string; // TODO: проверить носителем
  goalRu: string;
  goalUz: string; // TODO: проверить носителем
  questionsRu: string[];
  questionsUz: string[]; // TODO: проверить носителем
}

export const LOBBY_CASES: Record<CaseId, LobbyCasePreset> = {
  free_market: {
    id: 'free_market',
    defaultCityId: 'tashkent',
    defaultIndustryId: 'bakery',
    defaultRuler: 'neoclassic',
    initialPriceCeiling: null,
    titleRu: 'Свободный рынок (базовый сценарий)',
    titleUz: "Erkin bozor (asosiy ssenariy)", // TODO: проверить носителем
    goalRu: 'Освоить ценообразование, безубыточность и конкуренцию без внешних шоков.',
    goalUz: "Tashqi shoklarsiz narx belgilash, zararsizlik va raqobatni o'rganish.", // TODO: проверить носителем
    questionsRu: [
      'Как изменится ваша маржа при входе 8–10 конкурентов?',
      'Когда реклама перестаёт окупаться из-за убывающей отдачи?'
    ],
    questionsUz: [
      "8-10 raqobatchi kirganda marjangiz qanday o'zgaradi?",
      'Kamayuvchi qaytim tufayli reklama qachon foyda keltirmay qoladi?'
    ]
  },
  raw_spike: {
    id: 'raw_spike',
    defaultCityId: 'fergana',
    defaultIndustryId: 'bakery',
    defaultRuler: 'neoclassic',
    initialPriceCeiling: null,
    titleRu: 'Кейс 1: Скачок цен на сырьё (+45%)',
    titleUz: 'Keys 1: Xomashyo narxining keskin oshishi (+45%)', // TODO: проверить носителем
    goalRu: 'Увидеть сдвиг точки безубыточности и переложить/оптимизировать издержки с учётом эластичности.',
    goalUz: "Zararsizlik nuqtasi siljishini ko'rish va elastiklikni hisobga olib xarajatlarni moslashtirish.", // TODO: проверить носителем
    questionsRu: [
      'Почему при росте AVC нельзя просто поднять цену на ту же величину?',
      'Как Мурабаха помогает пережить скачок стоимости закупки без кассового разрыва?'
    ],
    questionsUz: [
      "AVC oshganda nima uchun narxni shunchaki shunchaga ko'tarib bo'lmaydi?",
      'Murobaha kassa uzilishisiz xarid narxi sakrashidan o‘tishga qanday yordam beradi?'
    ]
  },
  tourist_season: {
    id: 'tourist_season',
    defaultCityId: 'samarkand',
    defaultIndustryId: 'ceramics',
    defaultRuler: 'neoclassic',
    initialPriceCeiling: null,
    titleRu: 'Кейс 2: Туристический сезон и волны спроса',
    titleUz: "Keys 2: Turizm mavsumi va talab to'lqinlari", // TODO: проверить носителем
    goalRu: 'Управлять мощностью K и запасами при сезонных колебаниях ±40%, избегая 15% порчи.',
    goalUz: "±40% mavsumiy tebranishda K quvvati va zaxirani boshqarish, 15% buzilishdan qochish.", // TODO: проверить носителем
    questionsRu: [
      'Сколько стоит излишний оптимизм на спаде волны спроса?',
      'Как заранее расширить сбыт или договориться о слиянии Мушарака?'
    ],
    questionsUz: [
      "Talab pasayganda ortiqcha ishlab chiqarish qanchaga tushadi?",
      "Musharaka birlashuvi orqali bozor xavfini qanday kamaytirish mumkin?"
    ]
  },
  price_ceiling: {
    id: 'price_ceiling',
    defaultCityId: 'tashkent',
    defaultIndustryId: 'bakery',
    defaultRuler: 'keynesian',
    initialPriceCeiling: 4_200,
    titleRu: 'Кейс 3: Потолок цен → видимый дефицит',
    titleUz: 'Keys 3: Narx shifti -> ko‘rinadigan taqchillik', // TODO: проверить носителем
    goalRu: 'Наблюдать переток 70% неудовлетворённого спроса и 30% чистого дефицита при жёстком потолке.',
    goalUz: "Qat'iy narx shiftida 70% oqim va 30% sof taqchillikni kuzatish.", // TODO: проверить носителем
    questionsRu: [
      'Кто выигрывает и кто проигрывает от потолка цен ниже равновесия?',
      'Почему при потолке цен важно мнение исламских учёных о тас’ир?'
    ],
    questionsUz: [
      "Muvozanatdan past narx shiftidan kim yutadi va kim yutqazadi?",
      "Nima uchun narx shiftida tas'ir haqidagi fikrlar muhim?"
    ]
  },
  monopoly_muhtasib: {
    id: 'monopoly_muhtasib',
    defaultCityId: 'bukhara',
    defaultIndustryId: 'textiles',
    defaultRuler: 'neoclassic',
    initialPriceCeiling: null,
    titleRu: 'Кейс 4: Монополия, M&A и Мухтасиб',
    titleUz: 'Keys 4: Monopoliya, M&A va Muhtasib', // TODO: проверить носителем
    goalRu: 'Изучить концентрацию HHI, слияние Мушарака, выкуп и антимонопольные санкции без пени.',
    goalUz: "HHI konsentratsiyasi, Musharaka birlashuvi va jarimasiz Muhtasib nazoratini o'rganish.", // TODO: проверить носителем
    questionsRu: [
      'Почему доля рынка > 50% и рост HHI привлекают внимание Мухтасиба?',
      'В чём отличие честной Мушараки от ценового сговора в чате?'
    ],
    questionsUz: [
      'Nima uchun 50% dan yuqori ulush va HHI o‘sishi Muhtasib e’tiborini tortadi?',
      'Halol Musharaka bilan chatdagi narx kelishuvining farqi nimada?'
    ]
  },
  demand_slump: {
    id: 'demand_slump',
    defaultCityId: 'bukhara',
    defaultIndustryId: 'dried_fruits',
    defaultRuler: 'keynesian',
    initialPriceCeiling: null,
    titleRu: 'Кейс 5: Спад спроса — субсидии vs снижение налога',
    titleUz: 'Keys 5: Talab pasayishi - subsidiya va soliq kamayishi', // TODO: проверить носителем
    goalRu: 'Сравнить кейнсианскую поддержку кошелька жителей и неоклассическое снижение налоговой нагрузки.',
    goalUz: "Aholi hamyonini subsidiyalash va soliq yukini kamaytirishni solishtirish.", // TODO: проверить носителем
    questionsRu: [
      'Что быстрее восстанавливает ВВП города: субсидии или снижение налога на прибыль?',
      'Как меняется индекс Джини при адресных субсидиях?'
    ],
    questionsUz: [
      'Shahar YAIMini nima tezroq tiklaydi: subsidiya yoki foyda solig‘ini pasaytirish?',
      'Manzilli subsidiyalarda Jini indeksi qanday o‘zgaradi?'
    ]
  }
};

export const LOBBY_CASE_LIST: LobbyCasePreset[] = Object.values(LOBBY_CASES);