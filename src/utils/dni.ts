const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

export function normalizeDni(raw: unknown): string {
  if (raw == null) return '';
  return String(raw)
    .trim()
    .toUpperCase()
    .replace(/[\s.\-_]/g, '');
}

export function extractDniBase(normalized: string): string {
  const clean = normalizeDni(normalized);
  const match = clean.match(/^([XYZ]?\d+)[A-Z]$/);
  return match ? match[1] : clean;
}

export function computeSpanishDniLetter(base: string): string | null {
  let numericStr = base;
  if (/^[XYZ]\d{7}$/.test(base)) {
    const prefixMap: Record<string, string> = { X: '0', Y: '1', Z: '2' };
    numericStr = prefixMap[base[0]] + base.slice(1);
  }
  if (!/^\d{7,8}$/.test(numericStr)) return null;
  const num = Number.parseInt(numericStr, 10);
  return DNI_LETTERS[num % 23] ?? null;
}

export function dniMatches(
  inputRaw: string,
  storedNormalized: string,
  storedBase: string,
): boolean {
  const inputNorm = normalizeDni(inputRaw);
  if (!inputNorm) return false;
  if (inputNorm === storedNormalized) return true;

  const inputBase = extractDniBase(inputNorm);
  const inputHasLetter = inputNorm !== inputBase;
  const storedHasLetter = storedNormalized !== storedBase;

  if (inputBase !== storedBase) return false;

  if (!inputHasLetter) return true;
  if (!storedHasLetter) {
    const expected = computeSpanishDniLetter(storedBase);
    return expected ? inputNorm.endsWith(expected) : true;
  }

  return false;
}

export function extractDayOrder(dia: unknown): number {
  const match = String(dia ?? '').match(/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 99;
}

function padTime(t: string): string {
  const [h, m] = t.split(':');
  return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
}

export function excelTimeToHHMM(serial: number): string {
  const totalMinutes = Math.round((serial % 1) * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function parseTimeRange(
  rawHora: unknown,
  rawHoraFin: unknown = '',
): { horaInicio: string; horaFin: string } {
  let horaInicio = '';
  let horaFin = '';

  if (typeof rawHora === 'number' && !Number.isNaN(rawHora)) {
    horaInicio = excelTimeToHHMM(rawHora);
  } else {
    const str = String(rawHora ?? '').trim();
    const rangeMatch = str.match(
      /(\d{1,2}:\d{2})\s*(?:-|–|—|a|hasta)\s*(\d{1,2}:\d{2})/i,
    );
    if (rangeMatch) {
      horaInicio = padTime(rangeMatch[1]);
      horaFin = padTime(rangeMatch[2]);
    } else {
      const singleMatch = str.match(/(\d{1,2}:\d{2})/);
      horaInicio = singleMatch ? padTime(singleMatch[1]) : str || '09:00';
    }
  }

  if (
    !horaFin &&
    rawHoraFin !== undefined &&
    rawHoraFin !== null &&
    String(rawHoraFin).trim() !== ''
  ) {
    if (typeof rawHoraFin === 'number' && !Number.isNaN(rawHoraFin)) {
      horaFin = excelTimeToHHMM(rawHoraFin);
    } else {
      const m = String(rawHoraFin).trim().match(/(\d{1,2}:\d{2})/);
      horaFin = m ? padTime(m[1]) : String(rawHoraFin).trim();
    }
  }

  return { horaInicio, horaFin };
}

export function parseSpanishBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  const s = String(val ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return ['si', 'yes', 'true', '1', 'x', 'necesito'].includes(s);
}
