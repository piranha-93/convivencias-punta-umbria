const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

/**
 * Normalizes a DNI/NIE string: trims, uppercases, removes spaces, hyphens, dots, and underscores.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeDni(raw) {
  if (raw == null) return '';
  return String(raw)
    .trim()
    .toUpperCase()
    .replace(/[\s.\-_]/g, '');
}

/**
 * Extracts the base numeric/NIE part without trailing control letter if present.
 * E.g. "12345678A" -> "12345678", "X1234567L" -> "X1234567", "12345678" -> "12345678".
 * @param {string} normalized
 * @returns {string}
 */
export function extractDniBase(normalized) {
  const clean = normalizeDni(normalized);
  const match = clean.match(/^([XYZ]?\d+)[A-Z]$/);
  return match ? match[1] : clean;
}

/**
 * Computes the expected Spanish control letter for an 8-digit DNI or NIE (X/Y/Z + 7 digits).
 * Returns null if not a standard DNI/NIE format.
 * @param {string} base
 * @returns {string | null}
 */
export function computeSpanishDniLetter(base) {
  let numericStr = base;
  if (/^[XYZ]\d{7}$/.test(base)) {
    const prefixMap = { X: '0', Y: '1', Z: '2' };
    numericStr = prefixMap[base[0]] + base.slice(1);
  }
  if (!/^\d{7,8}$/.test(numericStr)) return null;
  const num = Number.parseInt(numericStr, 10);
  return DNI_LETTERS[num % 23] ?? null;
}

/**
 * Checks whether an input DNI matches a stored DNI record.
 * Accepts DNI with or without letter if compatible.
 * @param {string} inputRaw
 * @param {string} storedNormalized
 * @param {string} storedBase
 * @returns {boolean}
 */
export function dniMatches(inputRaw, storedNormalized, storedBase) {
  const inputNorm = normalizeDni(inputRaw);
  if (!inputNorm) return false;
  if (inputNorm === storedNormalized) return true;

  const inputBase = extractDniBase(inputNorm);
  const inputHasLetter = inputNorm !== inputBase;
  const storedHasLetter = storedNormalized !== storedBase;

  if (inputBase !== storedBase) return false;

  // User omitted letter and DB has letter (or vice versa)
  if (!inputHasLetter) return true;
  if (!storedHasLetter) {
    const expected = computeSpanishDniLetter(storedBase);
    // If standard Spanish DNI/NIE, verify letter matches; otherwise allow base match
    return expected ? inputNorm.endsWith(expected) : true;
  }

  // Both have letters and they differed -> already returned false above
  return false;
}

/**
 * Extracts numeric day order from strings like "Día 1", "Dia 2 - Sábado", "3".
 * @param {string} dia
 * @returns {number}
 */
export function extractDayOrder(dia) {
  const match = String(dia ?? '').match(/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 99;
}

/**
 * Formats an Excel numeric time serial (fraction of a day) to HH:MM.
 * @param {number} serial
 * @returns {string}
 */
export function excelTimeToHHMM(serial) {
  const totalMinutes = Math.round((serial % 1) * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Parses a Hora cell like "10:00", "10:00 - 12:30", "10:00 a 12:30", or Excel decimal time.
 * @param {string | number} rawHora
 * @param {string | number} [rawHoraFin]
 * @returns {{ horaInicio: string, horaFin: string }}
 */
export function parseTimeRange(rawHora, rawHoraFin = '') {
  let horaInicio = '';
  let horaFin = '';

  if (typeof rawHora === 'number' && !Number.isNaN(rawHora)) {
    horaInicio = excelTimeToHHMM(rawHora);
  } else {
    const str = String(rawHora ?? '').trim();
    const rangeMatch = str.match(/(\d{1,2}:\d{2})\s*(?:-|–|—|a|hasta)\s*(\d{1,2}:\d{2})/i);
    if (rangeMatch) {
      horaInicio = padTime(rangeMatch[1]);
      horaFin = padTime(rangeMatch[2]);
    } else {
      const singleMatch = str.match(/(\d{1,2}:\d{2})/);
      horaInicio = singleMatch ? padTime(singleMatch[1]) : str || '09:00';
    }
  }

  if (!horaFin && rawHoraFin !== undefined && rawHoraFin !== null && String(rawHoraFin).trim() !== '') {
    if (typeof rawHoraFin === 'number' && !Number.isNaN(rawHoraFin)) {
      horaFin = excelTimeToHHMM(rawHoraFin);
    } else {
      const m = String(rawHoraFin).trim().match(/(\d{1,2}:\d{2})/);
      horaFin = m ? padTime(m[1]) : String(rawHoraFin).trim();
    }
  }

  return { horaInicio, horaFin };
}

function padTime(t) {
  const [h, m] = t.split(':');
  return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
}

/**
 * Parses boolean-like Spanish/Excel values ("Sí", "Si", "YES", "1", "true", "X").
 * @param {unknown} val
 * @returns {boolean}
 */
export function parseSpanishBoolean(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  const s = String(val ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return ['si', 'yes', 'true', '1', 'x', 'necesito'].includes(s);
}
