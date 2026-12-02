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
    commission: 0.0029, // стандарт после акции; до 31.12.2027 ETF — 0 zł
    minCommission: 0,
    fx: 0.002, // курсовая маржа обменника, оценка ~0,2%
  },
  oki: { rate: 0.0085 }, // налог от стоимости сверх освобождения, 2027; с 2028 — 19% ставки NBP (мин. 0,1%)
  belka: 0.19,
  ikzeExit: 0.1,
}

export const PIT_RATES = [
  { value: 0.085, label: '8,5%', hint: 'ryczałt 8,5%' },
  { value: 0.12, label: '12%', hint: 'шкала, 1-й порог / ryczałt 12%' },
  { value: 0.19, label: '19%', hint: 'линейный' },
  { value: 0.32, label: '32%', hint: 'шкала, 2-й порог' },
]

// Структуры счетов. edo / market — где лежит каждая часть портфеля.
//  edo:    'ike' (Super IKE) | 'ikze' (IKZE-Obligacje) | 'oki' | 'taxable'
//  market: 'pko' (ETF с GPW в Super IKE) | 'alior' (Alior IKE) | 'taxable' (обычный брокерский счёт)
export const STRUCTURES = [
  {
    key: 'superike',
    name: 'PKO Super IKE — всё в одном',
    edo: 'ike',
    market: 'pko',
    accounts: ['PKO Super IKE: EDO + ETF с GPW'],
    pros: [
      'Один счёт: открыл и доливаешь, всё без налога',
      'Можно ребалансировать полностью: продать ETF и купить EDO внутри одного IKE',
      'EDO при выводе из IKE выкупаются без комиссии',
    ],
    cons: [
      'Только GPW: вместо IWDA/CSPX — их аналоги на GPW (PZU ETF MSCI World, S&P 500 от Amundi, PZU ETF Gold); выбор меньше, спреды шире',
      '60 zł в год + 0,1% от стоимости облигаций — растёт вместе с портфелем',
      'Комиссия 0,39% (мин. 5 zł) за каждую покупку ETF',
    ],
  },
  {
    key: 'alior-ikze',
    name: 'Alior IKE (ETF) + PKO IKZE-Obligacje (EDO)',
    edo: 'ikze',
    market: 'alior',
    accounts: ['Alior IKE: MSCI World, S&P 500, золото', 'PKO IKZE-Obligacje: EDO'],
    pros: [
      'Возврат PIT с каждого взноса в IKZE — реинвестируется',
      'Любые зарубежные ETF без комиссии (акция до конца 2027)',
      'Оба счёта без налога Белки',
    ],
    cons: [
      'IKZE: деньги заблокированы до 65 лет, при выводе 10% со всей суммы',
      'Лимит IKZE ~12 тыс. в год — EDO больше не положить',
      'Ребалансировка между счетами — только через взносы',
      'Два счёта, 80 zł в год за IKZE-Obligacje',
    ],
  },
  {
    key: 'superike-ikze',
    name: 'PKO Super IKE (EDO + часть ETF) + Alior IKZE (ETF)',
    edo: 'ike',
    market: 'ikze+pko',
    accounts: [
      'Alior IKZE: зарубежные ETF и золото до лимита (~12 тыс. в год)',
      'PKO Super IKE: EDO + остаток ETF с GPW (~3 тыс. в год)',
    ],
    pros: [
      'Возврат PIT с ~12 тыс. в год — максимум того, что даёт IKZE',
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
    title: 'IKE может быть только одно',
    text: 'Одновременно можно иметь одно IKE и одно IKZE. Поэтому «Alior IKE для ETF + PKO IKE для EDO» невозможно: второй счёт для EDO — это IKZE, OKI или обычный счёт.',
  },
  {
    title: 'Лимиты 2027',
    text: 'IKE — 30 099 zł в год, IKZE — 12 039,60 zł (для JDG — 18 059,40 zł). Взнос 25 000 zł целиком помещается в IKE. Неиспользованный лимит на следующий год не переносится.',
  },
  {
    title: 'OKI — с 1 января 2027',
    text: 'Нет налога Белки, нет блокировки. Без налога — средняя стоимость до 100 000 zł, из них не больше 25 000 zł во вкладах и розничных облигациях (EDO). Зарубежные ETF (IWDA, CSPX) не освобождаются: с них 0,85% в год со всей стоимости. Поэтому для портфеля из мировых ETF OKI почти бесполезно, а для EDO — только на первые 25 тыс.',
  },
  {
    title: 'IKZE: вычет сейчас, 10% потом',
    text: 'Взнос вычитается из дохода в PIT — возврат по вашей ставке. При выводе после 65 лет — 10% со всей суммы, включая прирост. Поэтому в IKZE выгоднее держать медленно растущее (EDO), а быстро растущее (акции) — в IKE, где налога при выводе нет совсем.',
  },
  {
    title: 'Акция Alior не навсегда',
    text: '0 zł комиссии за ETF на IKE/IKZE действует до 31.12.2027. В расчёте заложен стандартный тариф 0,29% и курсовая маржа ~0,2% — то есть без акции.',
  },
  {
    title: 'Переезд позже возможен',
    text: 'IKE можно перенести к другому провайдеру (wypłata transferowa). Но EDO при этом выкупаются досрочно: серия с хорошей маржой теряется. Поэтому выбор счёта для EDO важнее, чем для ETF.',
  },
]

export const ACCOUNT_SOURCES = [
  { label: 'PKO BM — SUPER IKE (условия и тарифы)', url: 'https://www.bm.pkobp.pl/oferta/konta-emerytalne/super-ike' },
  { label: 'PKO — IKZE-Obligacje', url: 'https://www.pkobp.pl/lpkdm/ikze-obligacje/' },
  { label: 'Money.pl — 0 zł за ETF в Alior IKE/IKZE до конца 2027', url: 'https://direct.money.pl/artykuly/porady/0-zl-prowizji-za-etf-y-w-alior-banku-oferta-na-ike-i-ikze-potrwa-do-konca-2027-roku' },
  { label: 'Alior — IKE и IKZE с зарубежными ETF', url: 'https://www.aliorbank.pl/aktualnosci/2026-04-28-ike-ikze-z-dostepem-do-etfow-i-akcji-zagranicznych.html' },
  { label: 'Bankier — OKI от 2027', url: 'https://www.bankier.pl/wiadomosc/OKI-od-2027-roku-Co-sie-zmieni-w-oszczedzaniu-i-inwestowaniu-Polakow-9209518.html' },
  { label: 'Inwestomat — как будет работать OKI', url: 'https://inwestomat.eu/jak-ma-dzialac-osobiste-konto-inwestycyjne-oki/' },
  { label: 'Finwire — лимиты IKE/IKZE 2027', url: 'https://finwire.pl/artykuly/limit-ike-ikze-oipe-2027-30099-zl-12039-60-zl-wzrost-6-5-proc' },
  { label: 'Листы эмиссионные EDO — комиссия за досрочный выкуп', url: 'https://www.obligacjeskarbowe.pl/listy-emisyjne/' },
]
