const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

export const pln = (v) => nf0.format(Math.round(v)) + ' zł'
export const signedPln = (v) => (Math.round(v) > 0 ? '+' : '') + pln(v)
export const kpln = (v) => (Math.abs(v) >= 1e6 ? nf1.format(v / 1e6) + ' млн' : nf0.format(Math.round(v / 1000)) + ' тыс.')
export const pct = (v, sign = false) => (sign && v > 0 ? '+' : '') + nf1.format(v * 100) + '%'
export const pctRaw = (v) => nf1.format(v) + '%'

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
export const monthLabel = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4)

export function yearsWord(n) {
  const a = Math.abs(Math.floor(n)) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'лет'
  if (b === 1) return 'год'
  if (b >= 2 && b <= 4) return 'года'
  return 'лет'
}

export function contribWord(n) {
  const a = Math.abs(Math.floor(n)) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'взносов'
  if (b === 1) return 'взнос'
  if (b >= 2 && b <= 4) return 'взноса'
  return 'взносов'
}
