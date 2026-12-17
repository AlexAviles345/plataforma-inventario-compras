import Decimal from 'decimal.js';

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
