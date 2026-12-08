// Условия счетов и тарифы (собрано 2 декабря 2026). Проверяйте перед решением — тарифы меняются.

export const LIMITS_2027 = {
  ike: 30099,
  ikze: 12039.6,
  ikzeSelfEmployed: 18059.4,
  okiTotal: 100000, // средняя годовая стоимость, освобождённая от налога OKI
  okiSavings: 25000, // в том числе вклады и розничные облигации (EDO)
}

// Тарифы, которые использует расчёт
export const TARIFF = {
  superIke: {
    fixedYear: 60, // «Prowadzenie konta: 60,00 zł + 0,1% wartości obligacji»
    edoPctYear: 0.001,
    commission: 0.0039, // GPW через PKO supermakler, 0,39%, мин. 5 zł
    minCommission: 5,
    fx: 0,
  },
  ikzeObligacje: { fixedYear: 80 },
  alior: {
    commission: 0.0029, // стандарт для зарубежных бирж: 0,29%, мин. 5 EUR / 5 USD
    minCommission: 21, // ≈ 5 EUR
    fx: 0.002, // курсовая маржа обменника, оценка ~0,2%
    promoYears: 1, // 0 zł за ETF до 31.12.2027 — при старте в 2027 это первый взнос
  },
  oki: { rate: 0.0085 }, // налог от стоимости сверх освобождения, 2027; с 2028 — 19% ставки NBP (мин. 0,1%)
  belka: 0.19,
  ikzeExit: 0.1,
}

// Налог, от которого считается вычет IKZE
export const RYCZALT_RATES = [0.085, 0.12, 0.14, 0.15, 0.17]

// Шкала PIT (zasady ogólne): 0% до 30 000 (kwota wolna), 12% до 120 000, 32% сверх
export const SKALA = { free: 30000, threshold: 120000, low: 0.12, high: 0.32 }
export function skalaTax(income) {
  if (income <= SKALA.free) return 0
  if (income <= SKALA.threshold) return SKALA.low * (income - SKALA.free)
  return SKALA.low * (SKALA.threshold - SKALA.free) + SKALA.high * (income - SKALA.threshold)
}

/** Сколько налога вернёт взнос в IKZE при заданной форме налогообложения */
export function ikzeRefund(tax, amount) {
  if (amount <= 0) return 0
  if (tax.regime === 'ryczalt') return amount * tax.rate
  const deductible = Math.min(amount, tax.income) // вычет не больше дохода
  return skalaTax(tax.income) - skalaTax(tax.income - deductible)
}

/** Лимит IKZE: ryczałt бывает только у JDG — у неё повышенный лимит */
export const ikzeLimit = (tax) => (tax.regime === 'ryczalt' ? LIMITS_2027.ikzeSelfEmployed : LIMITS_2027.ikze)

// Какие ETF реально купить на каждой площадке (TER — % в год).
// baseTer — TER ряда котировок, из которого строится цена (он уже сидит в цене).
export const ETF_LINES = {
  foreign: {
    world: { name: 'iShares Core MSCI World (IWDA)', ter: 0.2, baseTer: 0.2, hedged: false },
    sp500: { name: 'iShares Core S&P 500 (CSPX)', ter: 0.07, baseTer: 0.07, hedged: false },
    gold: { name: 'iShares Physical Gold (IGLN)', ter: 0.12, baseTer: 0, hedged: false },
    europe: { name: 'iShares Core MSCI Europe (IMAE)', ter: 0.12, baseTer: 0.12, hedged: false },
    // Польский ETF покупается на GPW в злотых — без обмена валюты
    poland: { name: 'Beta ETF WIG20TR (ETFBW20TR)', ter: 0.5, baseTer: 0.5, hedged: false, local: true },
  },
  gpw: {
    world: { name: 'PZU ETF MSCI World (ETFPZUWORLD)', ter: 0.6, baseTer: 0.2, hedged: true },
    sp500: { name: 'Amundi Core S&P 500 Swap (ETFSP500)', ter: 0.05, baseTer: 0.07, hedged: false },
    gold: { name: 'PZU ETF Gold (ETFPZUGOLD)', ter: 0.4, baseTer: 0, hedged: true },
    // MSCI Europe на GPW нет — в Super IKE эта доля покупается как PZU ETF MSCI World
    europe: { name: 'нет на GPW → PZU ETF MSCI World', base: 'world', ter: 0.6, baseTer: 0.2, hedged: true },
    poland: { name: 'Beta ETF WIG20TR (ETFBW20TR)', ter: 0.5, baseTer: 0.5, hedged: false, local: true },
  },
}

// Структуры счетов. edo / market — где лежит каждая часть портфеля.
//  edo:    'ike' (Super IKE) | 'ikze' (IKZE-Obligacje) | 'oki' | 'taxable'
//  market: 'pko' (ETF с GPW в Super IKE) | 'alior' (Alior IKE) | 'taxable' (обычный брокерский счёт)
export const STRUCTURES = [
  {
    key: 'superike',
    name: 'PKO Super IKE — всё в одном',
    edo: 'ike',
    market: 'pko',
    accounts: ['PKO Super IKE: EDO + ETF с GPW (PZU ETF MSCI World, Amundi S&P 500, PZU ETF Gold)'],
    pros: [
      'Один счёт: открыл и доливаешь, всё без налога',
      'Можно ребалансировать полностью: продать ETF и купить EDO внутри одного IKE',
      'EDO при выводе из IKE выкупаются без комиссии',
    ],
    cons: [
      'Только GPW: MSCI World и золото — лишь PZU ETF с PLN-хеджем (TER ~0,6% и 0,4% против 0,20% у IWDA); S&P 500 — Amundi без хеджа (0,05%)',
      'Хедж выключает защиту от падения злотого для 35% портфеля (MSCI World + золото)',
      '60 zł в год + 0,1% от стоимости облигаций — растёт вместе с портфелем',
      'Комиссия 0,39% (мин. 5 zł) за каждую покупку ETF',
    ],
  },
  {
    key: 'alior-ikze',
    ikze: true,
    name: 'Alior IKE (ETF) + PKO IKZE-Obligacje (EDO)',
    edo: 'ikze',
    market: 'alior',
    accounts: ['Alior IKE: MSCI World, S&P 500, золото', 'PKO IKZE-Obligacje: EDO'],
    pros: [
      'Вычет с каждого взноса в IKZE — сэкономленный налог реинвестируется',
      'Оригинальные IWDA и CSPX без хеджа, TER 0,07–0,20%',
      'Оба счёта без налога Белки',
    ],
    cons: [
      'IKZE: деньги заблокированы до 65 лет, при выводе 10% со всей суммы',
      'Лимит IKZE 12–18 тыс. в год — больше EDO туда не положить',
      'Ребалансировка между счетами — только через взносы',
      'Два счёта, 80 zł в год за IKZE-Obligacje',
    ],
  },
  {
    key: 'superike-ikze',
    ikze: true,
    name: 'PKO Super IKE (EDO + часть ETF) + Alior IKZE (ETF)',
    edo: 'ike',
    market: 'ikze+pko',
    accounts: [
      'Alior IKZE: зарубежные ETF и золото до лимита IKZE (12–18 тыс. в год)',
      'PKO Super IKE: EDO + остаток ETF с GPW (PZU ETF с хеджем, Amundi S&P 500)',
    ],
    pros: [
      'Вычет с максимального взноса в IKZE',
      'EDO без налога и без лимита IKZE: в IKE помещается весь EDO',
      'Большая часть ETF — зарубежные (IWDA, CSPX) без комиссии в Alior',
      'Внутри Super IKE можно перекладывать между EDO и ETF с GPW',
    ],
    cons: [
      'IKZE: ETF заблокированы до 65 лет, при выводе 10% со всей выросшей суммы',
      'Два счёта и ETF в двух местах — сложнее следить за долями',
      'Сборы Super IKE (60 zł + 0,1% от EDO) никуда не деваются',
    ],
  },
  {
    key: 'alior-oki',
    name: 'Alior IKE (ETF) + OKI (EDO)',
    edo: 'oki',
    market: 'alior',
    accounts: ['Alior IKE: MSCI World, S&P 500, золото', 'OKI (с 2027): EDO'],
    pros: [
      'OKI без блокировки: деньги доступны в любой момент',
      'Первые 25 тыс. zł в облигациях — без налога',
      'Любые зарубежные ETF в IKE',
    ],
    cons: [
      'Сверх 25 тыс. — налог 0,85% в год со стоимости (с 2028 — 19% от ставки NBP)',
      'Новый закон, практики ещё нет; при досрочном выкупе EDO — комиссия',
      'Ребалансировка между счетами — только через взносы',
    ],
  },
  {
    key: 'alior-taxable',
    name: 'Alior IKE (ETF) + EDO на обычном счёте',
    edo: 'taxable',
    market: 'alior',
    accounts: ['Alior IKE: MSCI World, S&P 500, золото', 'Обычный счёт obligacji: EDO'],
    pros: ['Просто и гибко: EDO доступны в любой момент', 'Любые зарубежные ETF в IKE'],
    cons: ['Налог Белки 19% с процентов EDO при каждом погашении и выкупе', 'Комиссия за досрочный выкуп EDO при выводе'],
  },
  {
    key: 'taxable',
    name: 'Без IKE: всё на обычных счетах',
    edo: 'taxable',
    market: 'taxable',
    accounts: ['Обычный брокерский счёт: ETF', 'Обычный счёт obligacji: EDO'],
    pros: ['Полная гибкость, нет лимитов'],
    cons: ['19% с прибыли ETF при продаже и с процентов EDO'],
  },
]

export const ACCOUNT_FACTS = [
  {
    title: 'ETF на GPW — не те же самые',
    text: 'IWDA и CSPX на основном рынке GPW нет. IWDA торгуется на GlobalConnect, но PKO BP к нему доступа не даёт. Поэтому в Super IKE: MSCI World — PZU ETF MSCI World (PLN-хедж, 0,4% за управление, TER ~0,6%), золото — PZU ETF Gold (PLN-хедж, 0,4%), S&P 500 — Amundi Core S&P 500 Swap (ETFSP500, без хеджа, 0,05%). Хедж убирает курс злотого из результата и приносит разницу ставок PLN − USD. MSCI Europe на GPW нет — в Super IKE эта доля в расчёте покупается как PZU ETF MSCI World. Польские акции (Beta ETF WIG20TR, ~0,5% в год) есть на GPW и доступны с любого счёта.',
  },
  {
    title: 'IKE может быть только одно',
    text: 'Одновременно можно иметь одно IKE и одно IKZE. Поэтому «Alior IKE для ETF + PKO IKE для EDO» невозможно: второй счёт для EDO — это IKZE, OKI или обычный счёт.',
  },
  {
    title: 'Лимиты 2027',
    text: 'IKE — 30 099 zł в год, IKZE — 12 039,60 zł (для JDG — 18 059,40 zł). Неиспользованный лимит на следующий год не переносится.',
  },
  {
    title: 'OKI — с 1 января 2027',
    text: 'Нет налога Белки, нет блокировки. Без налога — средняя стоимость до 100 000 zł, из них не больше 25 000 zł во вкладах и розничных облигациях (EDO). Зарубежные ETF (IWDA, CSPX) не освобождаются: с них 0,85% в год со всей стоимости. Поэтому для портфеля из мировых ETF OKI почти бесполезно, а для EDO — только на первые 25 тыс.',
  },
  {
    title: 'IKZE: вычет сейчас, 10% потом',
    text: 'Взнос вычитается из дохода в PIT — возврат по вашей ставке. На ryczałcie вычет тоже есть: взнос вычитается из przychodu (приложение PIT/O к PIT-28), экономия = взнос × ставка ryczałtu. Уйти под порог 32% можно только на шкале. При выводе после 65 лет — 10% со всей суммы, включая прирост. Сама по себе IKZE выгоднее IKE, только если ставка вычета выше 10%. Поэтому в IKZE держат медленно растущее (EDO), а быстро растущее (акции) — в IKE, где налога при выводе нет совсем.',
  },
  {
    title: 'Акция Alior не навсегда',
    text: '0 zł комиссии за ETF на IKE/IKZE — до 31.12.2027. В расчёте акция действует на первый взнос (2027), дальше стандарт: 0,29%, но не меньше 5 EUR за сделку, плюс курсовая маржа ~0,2%. Акция экономит около 60 zł — на выбор счёта не влияет.',
  },
  {
    title: 'Переезд позже возможен',
    text: 'IKE можно перенести к другому провайдеру (wypłata transferowa). В Alior в первые 12 месяцев это стоит 150 zł. ETF обычно продаются и покупаются заново — без налога, но с комиссией и курсовой маржой (~0,5% от суммы). EDO при переносе выкупаются досрочно: серия с хорошей маржой теряется. Поэтому выбор счёта для EDO важнее, чем для ETF.',
  },
]

export const ACCOUNT_SOURCES = [
  { label: 'obligacjeskarbowe.pl — IKE-Obligacje (ведёт PKO Bank Polski)', url: 'https://www.obligacjeskarbowe.pl/ike' },
  { label: 'obligacjeskarbowe.pl — IKZE-Obligacje (ведёт BM PKO BP)', url: 'https://www.obligacjeskarbowe.pl/ikze' },
  { label: 'Analizy — PZU ETF MSCI World (Hedged PLN): 0,4% за управление, TER ~0,6%', url: 'https://www.analizy.pl/tylko-u-nas/39626/pzu-etf-msci-world-portfelowy-fiz-debiutuje-na-gpw' },
  { label: 'PZU — ETF PZU Gold на GPW', url: 'https://in.pzu.pl/aktualnosci/szczegoly/etf-pzu-gold-zadebiutowal-na-gpw' },
  { label: 'Analizy — Amundi Core S&P 500 Swap (ETFSP500)', url: 'https://www.analizy.pl/etf/LU0496786574/amundi-core-s-p-500-swap-ucits-etf-dis-eur' },
  { label: 'SII — GlobalConnect: какие брокеры дают доступ', url: 'https://www.sii.org.pl/19292/analizy/newsroom/spacex-od-dzis-na-gpw-globalconnect-rosnie-ale-wciaz-raczkuje.html' },
  { label: 'Moneteo — тарифы BM Alior Banku (IKE/IKZE)', url: 'https://moneteo.com/analizy/konto-maklerskie-ike-ikze-bm-aliorbank' },
  { label: 'FRED — ставки 3M Польша и США (OECD)', url: 'https://fred.stlouisfed.org/series/IR3TIB01PLM156N' },
  { label: 'PKO BM — SUPER IKE (условия и тарифы)', url: 'https://www.bm.pkobp.pl/oferta/konta-emerytalne/super-ike' },
  { label: 'PKO — IKZE-Obligacje', url: 'https://www.pkobp.pl/lpkdm/ikze-obligacje/' },
  { label: 'Money.pl — 0 zł за ETF в Alior IKE/IKZE до конца 2027', url: 'https://direct.money.pl/artykuly/porady/0-zl-prowizji-za-etf-y-w-alior-banku-oferta-na-ike-i-ikze-potrwa-do-konca-2027-roku' },
  { label: 'Alior — IKE и IKZE с зарубежными ETF', url: 'https://www.aliorbank.pl/aktualnosci/2026-04-28-ike-ikze-z-dostepem-do-etfow-i-akcji-zagranicznych.html' },
  { label: 'Bankier — OKI от 2027', url: 'https://www.bankier.pl/wiadomosc/OKI-od-2027-roku-Co-sie-zmieni-w-oszczedzaniu-i-inwestowaniu-Polakow-9209518.html' },
  { label: 'Inwestomat — как будет работать OKI', url: 'https://inwestomat.eu/jak-ma-dzialac-osobiste-konto-inwestycyjne-oki/' },
  { label: 'Finwire — лимиты IKE/IKZE 2027', url: 'https://finwire.pl/artykuly/limit-ike-ikze-oipe-2027-30099-zl-12039-60-zl-wzrost-6-5-proc' },
  { label: 'Листы эмиссионные EDO — комиссия за досрочный выкуп', url: 'https://www.obligacjeskarbowe.pl/listy-emisyjne/' },
]
