// Округление для эталонов: деньги — до копейки, доли — до 1e-6. Так эталон не зависит от шума плавающей точки.
export const zl = (v) => Math.round(v * 100) / 100
export const frac = (v) => Math.round(v * 1e6) / 1e6
export const last = (arr) => arr[arr.length - 1]
