import test from 'node:test'
import assert from 'node:assert/strict'
import { bikeTrends, formatRideDuration, isBikeRide, rideDuration } from '../src/bike.ts'

const ride = (id, date, miles, durationSeconds) => ({ id, date, miles, durationSeconds })

test('MM:SS supports fractional-minute rides and durations beyond an hour', () => {
  assert.equal(rideDuration('02','05'), 125)
  assert.equal(rideDuration('','30'), 30)
  assert.equal(rideDuration('75',''), 4500)
  assert.equal(formatRideDuration(4507), '75:07')
  for (const [m,s] of [['',''], ['0','0'], ['10','60'], ['-1','30'], ['2.5','15'], ['7','abc']]) {
    assert.equal(rideDuration(m,s), null)
  }
})

test('ride records require a real calendar date, positive miles and whole seconds', () => {
  const valid = ride('a','2028-02-29',0.25,61)
  assert.ok(isBikeRide(valid))
  for (const changes of [{ date:'2027-02-29' }, { miles:0 }, { miles:Infinity }, { durationSeconds:0 }, { durationSeconds:6.4 }, { id:'' }]) {
    assert.equal(isBikeRide({ ...valid, ...changes }), false)
  }
})

test('bike trends use Sunday weeks, include quiet weeks and weight average speed by total time', () => {
  const rides = [
    ride('old','2026-11-28',18,3600),
    ride('first','2026-11-29',2,1200),
    ride('second','2026-11-29',10,1800),
    ride('this','2026-12-20',3,600),
    ride('future','2026-12-23',50,7200),
  ]
  const stats = bikeTrends(rides,'2026-12-22',4)
  assert.equal(stats.count,3)
  assert.equal(stats.miles,15)
  assert.equal(stats.seconds,3600)
  assert.equal(stats.mph,15)
  assert.deepEqual(stats.periods.map(({date,miles}) => [date,miles]), [
    ['2026-12-20',3], ['2026-12-13',0], ['2026-12-06',0], ['2026-11-29',12],
  ])
  assert.equal(bikeTrends(rides,'2026-12-22',12).count,4)
})

test('all-time history includes older rides and keeps the same month in different years separate', () => {
  const stats = bikeTrends([ride('x','2025-12-31',4,900),ride('y','2026-12-01',6,1200)],'2026-12-01','all')
  assert.deepEqual(stats.periods.map(p=>p.date), ['2026-12-01', '2025-12-01'])
  assert.equal(stats.seconds,2100)
  assert.equal(bikeTrends([], '2026-12-01', 4).mph, null)
})
