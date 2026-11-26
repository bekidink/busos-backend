// Ethiopian calendar next to the Gregorian one. Pure arithmetic via the
// Julian Day Number, so it works in every runtime without ICU's `ethiopic`
// calendar.
//
// The Ethiopian year has 12 months of 30 days and a 13th month (Pagume) of 5
// days, or 6 in the year before a Gregorian-style leap (Ethiopian year % 4 ===
// 3). New year (Meskerem 1) falls on 11 September, or 12 September before a
// Gregorian leap year.

export interface EthiopianDate {
  year: number;
  /** 1-13 (13 = Pagume). */
  month: number;
  day: number;
}

/** Julian Day Number of Meskerem 1, year 1 (Amete Mihret epoch). */
const ETHIOPIAN_EPOCH = 1_724_221;

export const ETHIOPIAN_MONTHS = {
  en: ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miyazya', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'],
  am: ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜን'],
} as const;

export const isEthiopianLeapYear = (year: number) => ((year % 4) + 4) % 4 === 3;

export function ethiopianMonthLength(year: number, month: number): number {
  if (month < 13) return 30;
  return isEthiopianLeapYear(year) ? 6 : 5;
}

function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32_045;
}

function jdnToGregorian(jdn: number): { year: number; month: number; day: number } {
  const a = jdn + 32_044;
  const b = Math.floor((4 * a + 3) / 146_097);
  const c = a - Math.floor((146_097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    day: e - Math.floor((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * Math.floor(m / 10),
    year: 100 * b + d - 4800 + Math.floor(m / 10),
  };
}

function ethiopianToJdn({ year, month, day }: EthiopianDate): number {
  return newYearJdn(year) + 30 * (month - 1) + day - 1;
}

const newYearJdn = (year: number) => ETHIOPIAN_EPOCH + 365 * (year - 1) + Math.floor(year / 4);

function jdnToEthiopian(jdn: number): EthiopianDate {
  let year = Math.floor(((jdn - ETHIOPIAN_EPOCH) * 4) / 1461) + 1;
  while (newYearJdn(year) > jdn) year--;
  while (newYearJdn(year + 1) <= jdn) year++;
  const n = jdn - newYearJdn(year);
  return { year, month: Math.floor(n / 30) + 1, day: (n % 30) + 1 };
}

/** The Ethiopian date of a calendar day. Uses the date's UTC fields unless a time zone is given. */
export function toEthiopian(date: Date, timeZone?: string): EthiopianDate {
  const { year, month, day } = calendarFields(date, timeZone);
  return jdnToEthiopian(gregorianToJdn(year, month, day));
}

/** Midnight UTC of the Gregorian day matching an Ethiopian date. Throws on an impossible date. */
export function fromEthiopian(date: EthiopianDate): Date {
  if (!isValidEthiopianDate(date)) throw new RangeError(`Invalid Ethiopian date ${date.year}-${date.month}-${date.day}`);
  const g = jdnToGregorian(ethiopianToJdn(date));
  return new Date(Date.UTC(g.year, g.month - 1, g.day));
}

export function isValidEthiopianDate({ year, month, day }: EthiopianDate): boolean {
  return Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day) && year >= 1 && month >= 1 && month <= 13 && day >= 1 && day <= ethiopianMonthLength(year, month);
}

function calendarFields(date: Date, timeZone?: string) {
  if (!timeZone) return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

/** e.g. "Meskerem 1, 2018" / "መስከረም 1 2018 ዓ.ም." */
export function formatEthiopian(date: Date | EthiopianDate, locale: 'en' | 'am' = 'en', timeZone = 'Africa/Addis_Ababa'): string {
  const e = date instanceof Date ? toEthiopian(date, timeZone) : date;
  const month = ETHIOPIAN_MONTHS[locale][e.month - 1];
  return locale === 'am' ? `${month} ${e.day} ${e.year} ዓ.ም.` : `${month} ${e.day}, ${e.year}`;
}

// Ethiopia runs on a 12-hour clock offset from the Gregorian one by 6 hours:
// 1:00 "Ethiopian time" is 07:00 Gregorian (sunrise-anchored).
export function toEthiopianTime(date: Date, timeZone = 'Africa/Addis_Ababa'): { hour: number; minute: number; period: 'day' | 'night' } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const gregorianHour = get('hour');
  const minute = get('minute');
  const ethiopianHour = ((gregorianHour - 6 + 24) % 24) % 12 || 12;
  return { hour: ethiopianHour, minute, period: gregorianHour >= 6 && gregorianHour < 18 ? 'day' : 'night' };
}
