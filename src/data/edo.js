// Январские серии EDO (10-летние облигации, индексированные инфляцией).
// Источник: листы эмиссионные и страницы серий на obligacjeskarbowe.pl.
// firstYear — ставка 1-го года, margin — маржа в годы 2–10 (ставка = инфляция + маржа).
// EDO появились только в октябре 2004 (EDO1014: 1-й год 7,1%, маржа 3,5%), поэтому 2002–2004 экстраполированы
// по модели EDO (инфляция прошлого ноября + маржа 3,5% от EDO1014). 2005–2011 — реальные январские серии EDO0115–EDO0121.
export const EDO_SERIES = {
  2002: { code: 'EDO~02', firstYear: 7.1, margin: 3.5, extrapolated: true },
  2003: { code: 'EDO~03', firstYear: 4.4, margin: 3.5, extrapolated: true },
  2004: { code: 'EDO~04', firstYear: 5.1, margin: 3.5, extrapolated: true },
  2005: { code: 'EDO0115', firstYear: 7.0, margin: 3.0 },
  2006: { code: 'EDO0116', firstYear: 5.0, margin: 2.25 },
  2007: { code: 'EDO0117', firstYear: 5.5, margin: 2.5 },
  2008: { code: 'EDO0118', firstYear: 6.75, margin: 2.75 },
  2009: { code: 'EDO0119', firstYear: 7.0, margin: 2.75 },
  2010: { code: 'EDO0120', firstYear: 6.75, margin: 2.75 },
  2011: { code: 'EDO0121', firstYear: 5.25, margin: 3.0 },
  2012: { code: 'EDO0122', firstYear: 5.75, margin: 3.0 },
  2013: { code: 'EDO0123', firstYear: 5.0, margin: 1.75 },
  2014: { code: 'EDO0124', firstYear: 4.0, margin: 1.5 },
  2015: { code: 'EDO0125', firstYear: 3.0, margin: 1.5 },
  2016: { code: 'EDO0126', firstYear: 2.5, margin: 1.5 },
  2017: { code: 'EDO0127', firstYear: 2.7, margin: 1.5 },
  2018: { code: 'EDO0128', firstYear: 2.7, margin: 1.5 },
  2019: { code: 'EDO0129', firstYear: 2.7, margin: 1.5 },
  2020: { code: 'EDO0130', firstYear: 2.7, margin: 1.5 },
  2021: { code: 'EDO0131', firstYear: 1.7, margin: 1.0 },
  2022: { code: 'EDO0132', firstYear: 1.7, margin: 1.0 },
  2023: { code: 'EDO0133', firstYear: 7.25, margin: 1.25 },
  2024: { code: 'EDO0134', firstYear: 6.9, margin: 1.5 },
  2025: { code: 'EDO0135', firstYear: 6.55, margin: 2.0 },
  2026: { code: 'EDO0136', firstYear: 5.6, margin: 2.0 },
}

// Инфляция CPI в Польше (GUS), ноябрь к ноябрю прошлого года, %.
// Именно ноябрьская инфляция определяет ставку EDO на период, начинающийся в январе.
// Сверено с официальными таблицами процентов: EDO0122 → 156,01 zł за 100 zł к погашению,
// EDO0123 — 9,55% в 10-м году, EDO0124 — 19,00% в 10-м году; 2001–2011 сверено с FRED CPALTT01PLM659N.
// 2026 — флэш-оценка GUS.
export const CPI_NOV = {
  2001: 3.6,
  2002: 0.9,
  2003: 1.6,
  2004: 4.5,
  2005: 1.0,
  2006: 1.4,
  2007: 3.6,
  2008: 3.7,
  2009: 3.3,
  2010: 2.7,
  2011: 4.8,
  2012: 2.8,
  2013: 0.6,
  2014: -0.6,
  2015: -0.6,
  2016: 0.0,
  2017: 2.5,
  2018: 1.3,
  2019: 2.6,
  2020: 3.0,
  2021: 7.8,
  2022: 17.5,
  2023: 6.6,
  2024: 4.7,
  2025: 2.5,
  2026: 3.1,
}

// Комиссия за досрочный выкуп одной облигации (100 zł номинала), не больше начисленных процентов.
// Листы эмиссионные: до EDO0120 — 1,00 zł, с EDO0121 до EDO0134 — 2,00 zł, с EDO0135 — 3,00 zł.
export const edoEarlyFee = (year) => (year >= 2025 ? 3.0 : year >= 2011 ? 2.0 : 1.0)

// Ставка EDO серии года `year` в периоде k (0 — первый год).
// По листу эмиссионному отрицательная инфляция принимается за 0.
export function cpiNov(year) {
  const cpi = CPI_NOV[year]
  if (cpi === undefined) throw new Error(`Нет CPI за ноябрь ${year} — добавьте его в CPI_NOV`)
  return cpi
}

export function edoRate(year, k) {
  const s = EDO_SERIES[year]
  if (!s) throw new Error(`Нет параметров серии EDO ${year} — добавьте её в EDO_SERIES`)
  if (k === 0) return s.firstYear / 100
  return (Math.max(cpiNov(year + k - 1), 0) + s.margin) / 100
}
