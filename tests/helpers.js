import { expect } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'

// Округление для эталонов: деньги — до копейки, доли — до 1e-6. Так эталон не зависит от шума плавающей точки.
export const zl = (v) => Math.round(v * 100) / 100
export const frac = (v) => Math.round(v * 1e6) / 1e6
export const last = (arr) => arr[arr.length - 1]

/*
 * Эталон в tests/golden/<name>.json. Нет файла — тест падает (а не создаёт его молча).
 * Обновить эталоны после намеренного изменения расчётов: bun run test:update (UPDATE_GOLDEN=1), затем посмотреть git diff.
 */
const DIR = path.join(import.meta.dir, 'golden')
export function matchGolden(name, actual) {
  const file = path.join(DIR, `${name}.json`)
  const data = JSON.parse(JSON.stringify(actual)) // как в файле: без undefined, с обычными числами
  if (process.env.UPDATE_GOLDEN) {
    fs.mkdirSync(DIR, { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
    return
  }
  if (!fs.existsSync(file)) throw new Error(`Нет эталона ${path.relative(process.cwd(), file)} — создайте: bun run test:update`)
  expect(data).toEqual(JSON.parse(fs.readFileSync(file, 'utf8')))
}
