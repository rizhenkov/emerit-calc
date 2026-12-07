import { describe, it, expect, beforeEach } from 'bun:test'
import { nextTick } from 'vue'
import { encodePlan, applyPlanFromUrl, openedFromLink } from '../src/state/shareUrl.js'
import { weights, mode, savedYears, retire, taxOpts, accountChoice, RETIRE_DEFAULTS } from '../src/state/plan.js'
import { DEFAULT_WEIGHTS } from '../src/model/portfolio.js'

const reset = () => {
  weights.value = { ...DEFAULT_WEIGHTS }
  mode.value = 'none'
  savedYears.value = 15
  Object.assign(retire, RETIRE_DEFAULTS)
  Object.assign(taxOpts, { ikze: true, regime: 'ryczalt', rate: 0.12, income: 150000 })
  accountChoice.structure = null
}

// Простое хранилище вместо localStorage браузера
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
const DEFAULT_URL = '?' + 'w=40-25-25-10-0-0&m=none&y=15&ikze=1&tax=r12&age=60&start=25000&yr=25000&mo=4000&to=90&zus=0&za=65&wr=ike&hc=3&pi=p0&pz=p65'

describe('ссылка на план', () => {
  beforeEach(async () => {
    reset()
    await nextTick() // состояние плана пишется в хранилище асинхронно — дождаться и только потом очистить
    store.clear()
  })
  it('план по умолчанию', () => {
    expect(encodePlan()).toBe('w=40-25-25-10-0-0&m=none&y=15&ikze=1&tax=r12&age=60&start=25000&yr=25000&mo=4000&to=90&zus=0&za=65&wr=ike&hc=3&pi=p0&pz=p65')
  })
  it('туда и обратно: всё восстанавливается', () => {
    const q = '?w=20-20-20-20-10-10&m=full&y=20&ikze=0&tax=s200000&acc=alior-ikze&age=62&start=50000&yr=30000&mo=5000&to=95&zus=2000&za=60&wr=ikze&hc=6&pi=c60&pz=p70'
    expect(applyPlanFromUrl(q)).toBe(true)
    expect('?' + encodePlan()).toBe(q)
    expect(retire.ikzeMode).toBe('parts')
    expect(retire.ikzeAge).toBe(70)
    expect(taxOpts.income).toBe(200000)
  })
  it('без плана в адресе ничего не меняется', () => {
    expect(applyPlanFromUrl('?foo=1')).toBe(false)
    expect(mode.value).toBe('none')
  })
  it('неверные значения пропускаются, остальные применяются', () => {
    applyPlanFromUrl('?w=50-50&m=xxx&y=999&acc=nope&age=5&mo=3000&pi=x1')
    expect(weights.value).toEqual(DEFAULT_WEIGHTS)
    expect(mode.value).toBe('none')
    expect(savedYears.value).toBe(15)
    expect(accountChoice.structure).toBe(null)
    expect(retire.age).toBe(60)
    expect(retire.monthly).toBe(3000)
    expect(retire.ikeMode).toBe('parts')
  })

  describe('плашка «Открыт план по ссылке»', () => {
    it('обновление страницы со своим же планом — без плашки', () => {
      store.set('portfel.mode', 'none')
      applyPlanFromUrl(DEFAULT_URL)
      expect(openedFromLink).toEqual({ value: false, replaced: false })
    })
    it('первый визит, ничего не меняли, обновили страницу — без плашки', () => {
      applyPlanFromUrl(DEFAULT_URL)
      expect(openedFromLink.value).toBe(false)
    })
    it('чужой план при пустом хранилище — плашка без «заменены»', () => {
      applyPlanFromUrl(DEFAULT_URL.replace('m=none', 'm=full'))
      expect(openedFromLink).toEqual({ value: true, replaced: false })
    })
    it('чужой план поверх сохранённых настроек — плашка с «заменены»', () => {
      store.set('portfel.mode', 'none')
      applyPlanFromUrl(DEFAULT_URL.replace('mo=4000', 'mo=5000'))
      expect(openedFromLink).toEqual({ value: true, replaced: true })
    })
  })
})

describe('ссылка со своим же планом', () => {
  it('ничего не записывает в хранилище', async () => {
    reset()
    await nextTick()
    store.clear()
    applyPlanFromUrl(DEFAULT_URL)
    await nextTick()
    expect([...store.keys()]).toEqual([])
  })
})
