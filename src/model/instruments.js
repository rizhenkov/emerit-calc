import { MARKET } from '../data/market.js'
import { RATES } from '../data/rates.js'
import { ETF_LINES } from '../data/accounts.js'
import { PRICES_PLN } from './portfolio.js'

const N = MARKET.months.length
if (RATES.months.length !== N || RATES.months.some((m, i) => m !== MARKET.months[i])) {
  throw new Error('Ставки (rates.js) и котировки (market.js) не совпадают по месяцам')
}

// Индексы в долларах: MSCI World = IWDA (EUR) → USD через кросс-курс; золото — спот в USD
const USD = {
  world: MARKET.msciWorldEur.map((p, i) => (p * MARKET.eurPln[i]) / MARKET.usdPln[i]),
  sp500: MARKET.sp500Usd,
  gold: MARKET.goldUsd,
}

/**
 * Цена в PLN для конкретной «линейки» ETF.
 *  - без хеджа: цена базового ETF × курс, минус разница TER относительно базового ETF;
 *  - PLN-хедж: месячная доходность индекса в USD + разница ставок 3M (PLN − USD) за прошлый месяц
 *    (так работает валютный форвард), минус разница TER. Курс злотого на результат не влияет.
 * TER базовых рядов уже сидит в их ценах (IWDA 0,20%, CSPX 0,07%); у золота базовый ряд — спот, TER 0.
 * fixedGap (% годовых) — вместо исторической разницы ставок взять одну постоянную (для будущего).
 */
function linePrices(assetKey, line, fixedGap = null) {
  const key = line.base || assetKey // актив-заменитель, если нужного ETF на площадке нет
  const drag = (line.ter - line.baseTer) / 100 / 12
  if (!line.hedged) {
    const base = PRICES_PLN[key]
    let f = 1
    return base.map((p, i) => {
      if (i > 0) f *= 1 - drag
      return p * f
    })
  }
  const usd = USD[key]
  const out = [PRICES_PLN[key][0]]
  for (let i = 1; i < N; i++) {
    const gap = fixedGap ?? RATES.pln3m[i - 1] - RATES.usd3m[i - 1]
    const carry = gap / 100 / 12
    out.push(out[i - 1] * (usd[i] / usd[i - 1] + carry - drag))
  }
  return out
}

/** Цены по площадкам: 'foreign' — зарубежные биржи (Alior, обычный брокер), 'gpw' — только GPW (PKO Super IKE) */
export const venuePrices = (etfLines, fixedGap = null) =>
  Object.fromEntries(
    Object.entries(etfLines).map(([venue, lines]) => [
      venue,
      Object.fromEntries(Object.entries(lines).map(([k, line]) => [k, linePrices(k, line, fixedGap)])),
    ]),
  )
export const VENUE_PRICES = venuePrices(ETF_LINES)

/*
 * Разница ставок PLN − USD сегодня: среднее за последние 12 месяцев данных, % годовых.
 * Хедж на будущее заключается по нынешним форвардам, поэтому в бутстрэпе будущего хедж приносит
 * её, а не разницу того года, который выпал (в 2002–2004 она была +4,5…7% — хедж тогда «дарил» доходность).
 */
export const CURRENT_RATE_GAP =
  RATES.pln3m.slice(-12).reduce((a, x, i) => a + x - RATES.usd3m[N - 12 + i], 0) / 12
export const VENUE_PRICES_FUTURE = venuePrices(ETF_LINES, CURRENT_RATE_GAP)

// Те же ETF на GPW, но как будто без хеджа — чтобы отделить эффект TER от эффекта валюты
export const VENUE_PRICES_NO_HEDGE = venuePrices({
  ...ETF_LINES,
  gpw: Object.fromEntries(Object.entries(ETF_LINES.gpw).map(([k, l]) => [k, { ...l, hedged: false }])),
})

// Те же площадки, но ETF на GPW с TER и без хеджа базовых рядов — «как будто там IWDA и золото без наценки»
export const VENUE_PRICES_BASE = venuePrices({
  ...ETF_LINES,
  gpw: Object.fromEntries(Object.entries(ETF_LINES.gpw).map(([k, l]) => [k, { ...l, hedged: false, ter: l.baseTer }])),
})
