const UTC_SUFFIX_PATTERN = /(Z|[+-]00:00)$/i;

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
