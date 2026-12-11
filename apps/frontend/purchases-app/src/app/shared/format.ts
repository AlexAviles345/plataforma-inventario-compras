import Decimal from 'decimal.js';

const UTC_SUFFIX_PATTERN = /(Z|[+-]00:00)$/i;

export function formatMxn(value: string): string {
  const normalized = new Decimal(value).toFixed(2);
  const [integer, fraction] = normalized.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${grouped}.${fraction} MXN`;
}

export function toMoneyString(value: Decimal.Value): string {
  return new Decimal(value).toDecimalPlaces(2).toFixed(2);
}

export function multiplyMoney(
  quantity: number,
  unitPrice: Decimal.Value,
): Decimal {
  return new Decimal(unitPrice).times(quantity).toDecimalPlaces(2);
}

export function sumMoney(values: Decimal.Value[]): Decimal {
  return values
    .reduce<Decimal>((total, value) => total.plus(value), new Decimal(0))
    .toDecimalPlaces(2);
}

export function formatUtcDateTime(value: string): string {
  if (!UTC_SUFFIX_PATTERN.test(value)) {
    throw new RangeError('La fecha debe declarar UTC');
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError('Fecha UTC inválida');
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
