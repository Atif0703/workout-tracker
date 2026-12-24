import { describe, expect, it } from 'vitest'
import { toCsv } from './csv.ts'

const HEADER = 'date,start_time,exercise,set,weight_kg,reps'

function row(exercise: string, weightKg = 60, date = new Date(2026, 0, 5, 12).getTime()) {
  return { date, exercise, set: 1, weightKg, reps: 8 }
}

/** The exercise column of a one-row export whose other columns are the row() defaults. */
function exerciseField(name: string) {
  return toCsv([row(name)]).slice(`${HEADER}\r\n2026-01-05,12:00:00,`.length, -',1,60,8'.length)
}

describe('toCsv', () => {
  it('writes only the header when there are no rows', () => {
    expect(toCsv([])).toBe(HEADER)
  })

  it('separates rows with CRLF', () => {
    expect(toCsv([row('Squat'), { ...row('Bench Press'), set: 2 }])).toBe(
      `${HEADER}\r\n2026-01-05,12:00:00,Squat,1,60,8\r\n2026-01-05,12:00:00,Bench Press,2,60,8`,
    )
  })

  it('tells two workouts on one day apart by their local start time', () => {
    const starting = (hour: number, minute: number, second: number) =>
      row('Squat', 60, new Date(2026, 0, 5, hour, minute, second).getTime())

    expect(toCsv([starting(7, 5, 9), starting(18, 30, 0)])).toBe(
      `${HEADER}\r\n2026-01-05,07:05:09,Squat,1,60,8\r\n2026-01-05,18:30:00,Squat,1,60,8`,
    )
  })

  // In UTC the next test could not tell local dates from UTC ones; vite.config.ts sets the zone.
  it('runs outside UTC', () => {
    expect(new Date(2026, 2, 9).getTimezoneOffset()).not.toBe(0)
  })

  it.each([
    ['just after midnight', new Date(2026, 2, 9, 0, 30)],
    ['just before midnight', new Date(2026, 2, 9, 23, 30)],
  ])('writes the local calendar day %s', (_, date) => {
    expect(toCsv([row('Squat', 60, date.getTime())])).toContain('\r\n2026-03-09,')
  })

  it.each([
    [61.23496, '61.23'],
    [62.5, '62.5'],
    [0, '0'],
  ])('writes %d kg as %s', (weightKg, written) => {
    expect(toCsv([row('Squat', weightKg)])).toBe(`${HEADER}\r\n2026-01-05,12:00:00,Squat,1,${written},8`)
  })

  it.each([
    ['Press, "strict"', '"Press, ""strict"""'],
    ['Curl, seated', '"Curl, seated"'],
    ['The "big" lift', '"The ""big"" lift"'],
    ['Two\nlines', '"Two\nlines"'],
    ['Two\rlines', '"Two\rlines"'],
  ])('quotes the name %j', (name, field) => {
    expect(exerciseField(name)).toBe(field)
  })

  it.each([
    ['=1+1', "'=1+1"],
    ['+Press', "'+Press"],
    ['-Press', "'-Press"],
    ['@Press', "'@Press"],
    ['\tPress', "'\tPress"],
    ['\rPress', `"'\rPress"`],
    ['=HYPERLINK("x","y")', `"'=HYPERLINK(""x"",""y"")"`],
  ])('neutralises the formula-like name %j', (name, field) => {
    expect(exerciseField(name)).toBe(field)
  })

  it('leaves formula characters alone after the first position', () => {
    expect(exerciseField('Pull-up +5')).toBe('Pull-up +5')
  })
})
