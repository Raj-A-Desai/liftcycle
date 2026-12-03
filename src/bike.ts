import { shiftDay, weekday } from './rhythm.ts'
import type { BikeRide } from './types.ts'

export function rideDuration(minutes: string, seconds: string): number | null {
  if (!/^\d*$/.test(minutes) || !/^\d{0,2}$/.test(seconds) || Number(seconds) >= 60) return null
  const total = Number(minutes) * 60 + Number(seconds)
  return Number.isSafeInteger(total) && total > 0 ? total : null
}

export function formatRideDuration(seconds: number) {
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

const distanceFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })
export function formatMiles(miles: number) {
  return miles > 0 && miles < 0.001 ? '<0.001' : distanceFormat.format(miles)
}

export function isBikeRide(value: unknown): value is BikeRide {
  if (!value || typeof value !== 'object') return false
  const ride = value as Partial<BikeRide>
  if (!ride.id || typeof ride.id !== 'string' || typeof ride.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ride.date)) return false
  const day = new Date(ride.date + 'T12:00:00Z')
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === ride.date
    && typeof ride.miles === 'number' && Number.isFinite(ride.miles) && ride.miles > 0
    && typeof ride.durationSeconds === 'number' && Number.isSafeInteger(ride.durationSeconds) && ride.durationSeconds > 0
}

export type RideRange = 4 | 12 | 'all'
interface RideTotals { count: number; miles: number; seconds: number }

export function bikeTrends(rides: BikeRide[], today: string, range: RideRange) {
  const weekly = range !== 'all'
  const currentWeek = shiftDay(today, -weekday(today))
  const start = weekly ? shiftDay(currentWeek, -7 * (range - 1)) : ''
  const buckets = new Map<string, RideTotals>()
  if (weekly) {
    for (let week = 0; week < range; week++) {
      buckets.set(shiftDay(start, week * 7), { count: 0, miles: 0, seconds: 0 })
    }
  }
  const totals: RideTotals = { count: 0, miles: 0, seconds: 0 }
  for (const ride of rides) {
    if (ride.date < start || ride.date > today) continue
    const period = weekly ? shiftDay(ride.date, -weekday(ride.date)) : ride.date.slice(0, 7) + '-01'
    const bucket = buckets.get(period) ?? { count: 0, miles: 0, seconds: 0 }
    bucket.count++
    bucket.miles += ride.miles
    bucket.seconds += ride.durationSeconds
    buckets.set(period, bucket)
    totals.count++
    totals.miles += ride.miles
    totals.seconds += ride.durationSeconds
  }
  const periods = [...buckets].sort(([a], [b]) => b.localeCompare(a)).map(([date, values]) => ({ date, ...values }))
  return { ...totals, mph: totals.seconds ? totals.miles * 3600 / totals.seconds : null, periods }
}
