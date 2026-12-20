import { timeZone } from './server/receipts'
const number = new Intl.NumberFormat('id-ID')
const dates = new Intl.DateTimeFormat('id-ID', { timeZone, day: 'numeric', month: 'long', year: 'numeric' })
const times = new Intl.DateTimeFormat('id-ID', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const rupiah = (value: number) => 'Rp' + number.format(value)
export const dateLabel = (at: Date) => dates.format(at)
export const timeLabel = (at: Date | string) => times.format(new Date(at)) + ' WIB'
