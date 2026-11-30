// Import planów treningowych z wklejonego tekstu, CSV i XLSX — zero zależności.
// XLSX to ZIP z XML; wpisy DEFATE rozpakowujemy wbudowanym DecompressionStream.
import { EXERCISE_DATABASE } from './data.js';

const DAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const DEFAULT_SETS = 3;
const DEFAULT_REPS_MIN = 8;
const DEFAULT_REPS_MAX = 12;
const DEFAULT_REST = 90;

// ---- Normalizacja i dopasowanie nazw ćwiczeń ----
function normalizeName(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[ąа]/g, 'a').replace(/[ćc]/g, 'c').replace(/[ęе]/g, 'e')
    .replace(/[łl]/g, 'l').replace(/[ńn]/g, 'n').replace(/[óo]/g, 'o')
    .replace(/[śs]/g, 's').replace(/[źżz]/g, 'z')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const DB_NORM = new Map(EXERCISE_DATABASE.map(item => [normalizeName(item.name), item]));

const STOPWORD_FIRST = /^(na|do|z|ze|o|w|u|po|za|od|dla|przy|i|oraz|the|a|an|on|with|to)$/i;

// Dokładne trafienie → wpis z bazy; jedno zawierające się → baza
// (ale krótkie zapytania od przyimka, np. "na plecach", są za mało
// jednoznaczne); w innym razie dopasowanie po wspólnych słowach.
export function findDbEntry(rawName) {
  const query = normalizeName(rawName);
  if (!query) return null;
  if (DB_NORM.has(query)) return DB_NORM.get(query);
  let single = null;
  if (!STOPWORD_FIRST.test(query.split(' ')[0])) {
    for (const [norm, entry] of DB_NORM) {
      if (norm.includes(query) || query.includes(norm)) {
        if (single && single !== entry) return null;
        single = entry;
      }
    }
  }
  if (single) return single;

  const queryTokens = query.split(' ');
  let best = null;
  let bestScore = 0;
  let secondScore = 0;
  for (const [norm, entry] of DB_NORM) {
    const entryTokens = new Set(norm.split(' '));
    let shared = 0;
    for (const token of queryTokens) if (entryTokens.has(token)) shared += 1;
    const score = shared ? Math.min(shared / queryTokens.length, shared / entryTokens.size) : 0;
    if (score > bestScore) {
      secondScore = bestScore;
      best = entry;
      bestScore = score;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }
  if (best && bestScore >= 0.75 && bestScore - secondScore >= 0.1) return best;
  return null;
}

export function matchExerciseName(rawName) {
  const entry = findDbEntry(rawName);
  return entry ? entry.name : String(rawName || '').trim();
}

// Domyślne tempo/przerwę/krok progresji bierzemy z bazy, gdy ćwiczenie pasuje.
function withDbDefaults(exercise) {
  const entry = findDbEntry(exercise.name);
  if (!entry) return exercise;
  return {
    ...exercise,
    name: entry.name,
    tempo: exercise.tempo || entry.tempo || null,
    rest: exercise.rest === DEFAULT_REST && entry.rest ? entry.rest : exercise.rest,
    step: entry.step ?? 2.5,
  };
}

// ---- Linia nagłówka dnia: "Trening A", "DZIEŃ 2", "Workout C:", "Training 1" ----
const DAY_HEADER_RE = /^[\s>*#•▪-]*(?:trening|training|workout|dzie[ńn]|day|plan)\s*(?:nr\.?\s*)?([a-e1-9])\b.{0,20}$/i;

function dayNameFromHeader(line, match) {
  const token = match[1].toUpperCase();
  const letter = /[A-E]/.test(token) ? token : DAY_LETTERS[parseInt(token, 10) - 1] || token;
  return `TRENING ${letter}`;
}

export function isDayHeader(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 30) return false;
  if (/\d\s*[x×]\s*\d/.test(trimmed)) return false;
  return DAY_HEADER_RE.test(trimmed);
}

// ---- Nagłówek sekcji rozgrzewki (kolorowe plany często mają ją nad treningami) ----
const WARMUP_HEADER_RE = /^[\s>*#•▪-]*(?:rozgrzewka|rozgrzewkę|warm\s?-?\s?up|warmup)\b[\s:–—-]*.{0,40}$/i;

export function isWarmupHeader(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 45) return false;
  if (/\d\s*[x×]\s*\d/.test(trimmed)) return false;
  return WARMUP_HEADER_RE.test(trimmed);
}

// ---- Nagłówki sekcji z opisami, które nie są treningami ----
// Instrukcje, progresja, uwagi — po nich następują zdania, które OCR i parser
// brały wcześniej za ćwiczenia. Pomijamy całą sekcję do najbliższego
// nagłówka treningu.
const SKIP_SECTION_RE = /^[\s>*#•▪-]*(?:instrukcj\w*|progresj\w*|uwag\w*|notatk\w*|zasad\w*|objaśnien\w*|wyjaśnien\w*|opis planu)\b[\s:–—-]*.{0,40}$/i;

export function isSkipSectionHeader(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 45) return false;
  if (/\d\s*[x×]\s*\d/.test(trimmed)) return false;
  return SKIP_SECTION_RE.test(trimmed);
}

// ---- Parsowanie jednej linii opisującej ćwiczenie ----
// Zwraca { name, sets, repsMin, repsMax, rest, tempo, timed, step } albo null.
export function parseExerciseLine(rawLine) {
  let line = String(rawLine || '')
    .replace(/^[^a-ząćęłńóśźż0-9]+/i, '')
    .replace(/^(?:\(?[\d]{1,2}[a-bA-B]?\s*[).\]:\s]+)+/, '')
    .replace(/^\(?[A-Ea-e][).\]:]\s+/, '')
    .trim();
  if (!line) return null;

  let timed = false;
  let sets = null;
  let repsMin = null;
  let repsMax = null;
  let rest = null;
  let tempo = null;
  let repsMaxIsMax = false;

  const consume = re => {
    const match = re.exec(line);
    if (!match) return null;
    line = (line.slice(0, match.index) + ' ' + line.slice(match.index + match[0].length)).replace(/\s{2,}/g, ' ').trim();
    return match;
  };

  // Serie × powtórzenia: "3x8-12", "4 × 6", "3x45s", "3serie po 8-12", "3x max"
  const xr = consume(/(\d{1,2})\s*(?:[x×*]|serii|serie|serie|sets)\s*(?:po)?\s*(max|\d{1,3})\s*(s\b|sek\b|sec\b)?(?:\s*[-–—]\s*(\d{1,3})\s*(s\b|sek\b|sec\b)?)?/i);
  // Sanityka pod OCR: serie > 12 i powtórzenia > 30 to prawie zawsze śmieci
  // z sąsiednich kolumn (np. ciężar albo tydzień), nie trening.
  if (xr) {
    const parsedSets = parseInt(xr[1], 10);
    if (parsedSets >= 1 && parsedSets <= 12) sets = parsedSets;
    if (/max/i.test(xr[2])) {
      repsMaxIsMax = true;
      repsMin = DEFAULT_REPS_MIN;
    } else {
      const parsedMin = parseInt(xr[2], 10);
      if (parsedMin >= 1 && parsedMin <= 30) {
        repsMin = parsedMin;
        const parsedMax = xr[4] ? parseInt(xr[4], 10) : parsedMin;
        repsMax = parsedMax >= 1 && parsedMax <= 30 ? parsedMax : parsedMin;
      }
    }
    timed = Boolean(xr[3] || xr[5]);
  }

  // Przerwa: "przerwa 120 s", "rest 2 min", "90s", "pauza 120 sekund"
  const restMatch = consume(/(?:przerwa|pauza|rest)[^\d]{0,8}(\d{1,3})\s*(sek(?:und)?|s\b|min)?/i)
    || consume(/(\d{1,3})\s*min\b/i)
    || consume(/(\d{1,3})\s*(?:sekund|sek|s)\b/i);
  if (restMatch) {
    const value = parseInt(restMatch[1], 10);
    rest = /min/i.test(restMatch[0]) || /min/i.test(restMatch[2] || '') ? value * 60 : value;
  }

  // Tempo: czterocyfrowe, np. 2010 (słowo "tempo" zjadamy razem z numerem)
  const tempoMatch = consume(/(?:tempo\s*)?\b(\d{4})\b/i);
  if (tempoMatch) tempo = tempoMatch[1];

  // Nazwa: to co zostało, bez separatorów i jednostek
  const name = line
    .replace(/\b\d+([.,]\d+)?\s*kg\b/gi, '')
    .replace(/(?:\s*[,;:.\-–—])+\s*/g, ' ')
    .replace(/^[,;:.\-–—\s]+|[,;:.\-–—\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!name) return null;

  // Filtry śmieci z OCR: linia musi zawierać sensowną nazwę (słowo ≥3 liter),
  // a wiersze-nagłówki tabeli ("Ćwiczenie | Liczba serii | Powtórzenia…") pomijamy.
  const words = name.split(' ').filter(Boolean);
  const letterCount = (name.match(/[a-ząćęłńóśźż]/gi) || []).length;
  const hasLongWord = words.some(word => (word.match(/[a-ząćęłńóśźż]/gi) || []).length >= 3);
  const headerKeywords = (name.match(/(ćwiczen|ćwiczenie|cwiczen|liczba|powtórz|powtórze|powtoz|tydz|tygodni|tempo|serii|serie)/gi) || []).length;
  if (headerKeywords >= 2) return null;
  if (!hasLongWord || letterCount < 3) {
    if (!findDbEntry(name)) return null;
  }
  const isHeaderOnly = /^(liczba|powt[oó]rz|ćwiczenie|ćwiczen|tydz|tydzień|tempo|serii|serie|arkusz)/i.test(name) && name.length <= 26;
  if (isHeaderOnly) return null;

  // Fragment z OCR (np. urwany koniec nazwy) — bez żadnych liczb, bez
  // trafienia w bazę i z krótką nazwą to prawie zawsze śmieci, nie ćwiczenie.
  const hasNumbers = Boolean(xr || restMatch || tempoMatch);
  if (!hasNumbers && !findDbEntry(name) && (words.length < 3 || letterCount < 12)) return null;

  // Rozgrzewka wpleciona w dzień treningowy ("Na stojąco rozgrzewka szyji…")
  // to nie ćwiczenie właściwego treningu.
  if (/rozgrzewk/i.test(name)) return null;

  // Zdania z instrukcji/opisów planów (sekcje "Instrukcja", "Progresja", "Uwagi")
  // potrafią być długie i udawać ćwiczenia — żaden przepis na ćwiczenie tak nie brzmi.
  if (/wykonujesz|używasz|wliczasz|zwiększa(?:j|nie|nie j)|nie zmieniaj|nie zmieniaj|co tydzień|zacznij\b|musisz|powinieneś|możesz zacząć|od razu|w miarę możliwości/i.test(name)) return null;

  // Długa proza bez żadnych liczb (serii/powtórzeń/przerwy) — nie ćwiczenie.
  if (!hasNumbers && !findDbEntry(name) && (words.length > 8 || letterCount > 60)) return null;

  return withDbDefaults({
    name,
    sets: sets || DEFAULT_SETS,
    repsMin: repsMin || (timed ? 30 : DEFAULT_REPS_MIN),
    repsMax: repsMaxIsMax ? 'MAX' : (repsMax || (timed ? 45 : DEFAULT_REPS_MAX)),
    rest: rest || DEFAULT_REST,
    tempo: tempo || null,
    timed,
  });
}

// ---- Tekst (wklejony / z PDF / z txt) → dni z ćwiczeniami ----
// Numer wiodący wiersza ("1.", "5a.") — używany do wykrywania restartu dnia.
// Na screenach Excela/OCR przed numerem ćwiczenia trafia się numer wiersza
// ("2  1.Przysiad…", "19. 1.Pompki…") — bierzemy ostatnią liczbę w zakresie 1-12.
function leadingNumber(line) {
  let rest = String(line || '').trim().replace(/^[^a-ząćęłńóśźż0-9]+/i, '');
  const found = [];
  for (let i = 0; i < 3; i++) {
    const match = /^(\d{1,2})([a-bA-B])?(?=$|[\s).\]:])/.exec(rest);
    if (!match) break;
    found.push(parseInt(match[1], 10));
    rest = rest.slice(match[0].length).replace(/^[\s).\]:]+/, '');
  }
  for (let i = found.length - 1; i >= 0; i--) {
    if (found[i] >= 1 && found[i] <= 12) return found[i];
  }
  return null;
}

function nextDay(days, explicitName) {
  const name = explicitName || `TRENING ${DAY_LETTERS[days.length] || days.length + 1}`;
  const day = { name, exercises: [] };
  days.push(day);
  return day;
}

export function parsePlanText(text) {
  const warnings = [];
  // Pierwsze podejście: sekcje rozgrzewki (nagłówek "ROZGRZEWKA" i wszystko
  // po nim aż do najbliższego nagłówka treningu) pomijamy — to nie jest dzień
  // treningowy. Jeśli w tekście nie było żadnego nagłówka treningu, pomijanie
  // zjadłoby całą rozpiskę — wtedy parsujemy jeszcze raz bez niego.
  const strict = parseTextLines(text, true, warnings);
  if (strict.days.length > 0 || strict.sawDayHeader) return { days: strict.days, warnings };
  return { days: parseTextLines(text, false, warnings).days, warnings };
}

function parseTextLines(text, skipWarmup, warnings) {
  const days = [];
  let current = null;
  let lastNumber = null;
  let skippingWarmup = false;
  let sawDayHeader = false;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (isDayHeader(line)) {
      sawDayHeader = true;
      skippingWarmup = false;
      current = nextDay(days, dayNameFromHeader(line, DAY_HEADER_RE.exec(line)));
      lastNumber = null;
      continue;
    }
    if (skipWarmup && (isWarmupHeader(line) || isSkipSectionHeader(line))) {
      skippingWarmup = true;
      current = null;
      lastNumber = null;
      continue;
    }
    if (skippingWarmup) continue;
    // Pusty wiersz kończy bieżący dzień: trenerzy rozdzielają treningi enterem,
    // bez nagłówków "Trening A/B/C".
    if (!line) {
      current = null;
      lastNumber = null;
      continue;
    }
    const number = leadingNumber(line);
    const exercise = parseExerciseLine(line);
    // Numerację dnia liczymy tylko z linii, które faktycznie dały ćwiczenie —
    // śmieci z OCR nie mogą psuć wykrywania restartu.
    if (!exercise) continue;
    if (number !== null && lastNumber !== null && number < lastNumber && current && current.exercises.length > 0) {
      current = nextDay(days);
      lastNumber = number;
    } else if (number !== null) {
      lastNumber = number;
    }
    if (!current) current = nextDay(days);
    current.exercises.push(exercise);
  }
  return { days: days.filter(day => day.exercises.length > 0), sawDayHeader };
}

// ---- CSV ----
export function parseCsv(text) {
  const source = String(text || '');
  const counts = [[';', 0], [',', 0], ['\t', 0]].map(([delim, count]) => {
    for (const line of source.split(/\r?\n/).slice(0, 5)) count += line.split(delim).length - 1;
    return [delim, count];
  });
  counts.sort((a, b) => b[1] - a[1]);
  const delimiter = counts[0][1] > 0 ? counts[0][0] : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      // Puste wiersze zostawiamy — tableToPlan/parsePlanText używa ich
      // jako separatorów dni treningowych.
      if (row.some(value => value.trim() !== '')) rows.push(row);
      else if (rows.length > 0 && !rows[rows.length - 1].some(value => value.trim() !== '')) {
        // kolejna pusta linia — nie dublujemy
      } else rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some(value => value.trim() !== '')) rows.push(row);
  return rows;
}

const COLUMN_PATTERNS = [
  ['name', /^(.*(ćwiczen|nazwa|exercise|name).*)$/i],
  ['sets', /(seri|sets)/i],
  ['reps', /(powt|reps|repet)/i],
  ['rest', /(przerw|rest|pauz)/i],
  ['tempo', /tempo/i],
  ['seconds', /(sek|second)/i],
];

// ---- Tabela (CSV / XLSX) → plan ----
export function tableToPlan(rows) {
  if (!rows.length) return { days: [], warnings: [] };
  const headerIndex = rows.slice(0, 8).findIndex(row =>
    row.some(cell => /ćwiczen|nazwa|exercise|name/i.test(String(cell || ''))));
  if (headerIndex === -1) {
    // Bez nagłówka: każdą linię traktujemy jak opis ćwiczenia (puste linie = dni).
    const text = rows.map(row => row.filter(cell => String(cell || '').trim() !== '').join(' ')).join('\n');
    return parsePlanText(text);
  }
  const columns = {};
  rows[headerIndex].forEach((cell, index) => {
    const value = String(cell || '').trim();
    if (!value) return;
    for (const [key, pattern] of COLUMN_PATTERNS) {
      if (columns[key] === undefined && pattern.test(value)) columns[key] = index;
    }
  });
  if (columns.name === undefined) return { days: [], warnings: [] };

  const days = [];
  let current = null;
  let lastNumber = null;
  for (const row of rows.slice(headerIndex + 1)) {
    const cells = row.map(cell => String(cell || '').trim());
    // Pusty wiersz w tabeli = koniec dnia treningu (trenerzy rozdzielają tak treningi).
    if (cells.every(cell => cell === '')) {
      current = null;
      lastNumber = null;
      continue;
    }
    const rawName = cells[columns.name] || '';
    if (!rawName) continue;
    const nameCell = rawName.replace(/^\(?\d{1,2}[a-bA-B]?[).\]:]\s*/, '').trim();
    if (!nameCell) continue;

    // Wiersze-notatki ("INNE INFORMACJE" itp.): pomijamy, gdy seria i powtórzenia
    // nie dają się odczytać jako liczby.
    const setsCell = columns.sets !== undefined ? cells[columns.sets] : '';
    const setsParsed = /\d{1,2}/.exec(setsCell);
    const setsNum = setsParsed && parseInt(setsParsed[0], 10) <= 12 ? parseInt(setsParsed[0], 10) : null;
    const repsRaw = columns.reps !== undefined ? cells[columns.reps] : '';
    const repsRange = /(\d{1,3})\s*[-–—]\s*(\d{1,3})/.exec(repsRaw);
    const repsFirst = /(\d{1,3})/.exec(repsRaw);
    const repsIsMax = /\bmax\b/i.test(repsRaw);
    const repsNum = repsRange ? parseInt(repsRange[1], 10) : (repsFirst ? parseInt(repsFirst[1], 10) : null);
    if (setsNum === null && repsNum === null && !repsIsMax) continue;

    const number = leadingNumber(rawName);
    // Restart numeracji ("1." po "7.") zaczyna nowy dzień.
    if (number !== null && lastNumber !== null && number < lastNumber && current && current.exercises.length > 0) {
      current = nextDay(days);
    }
    if (number !== null) lastNumber = number;
    if (!current) current = nextDay(days);

    const restRaw = columns.rest !== undefined ? cells[columns.rest] : '';
    const restValue = /(\d{1,3})/.exec(restRaw);
    const restIsMin = /min/i.test(restRaw);
    const tempoCell = columns.tempo !== undefined ? cells[columns.tempo] : '';
    const tempoMatch = /(\d{4})/.exec(tempoCell);

    current.exercises.push(withDbDefaults({
      name: nameCell,
      sets: setsNum || DEFAULT_SETS,
      repsMin: repsNum || DEFAULT_REPS_MIN,
      repsMax: repsIsMax ? 'MAX' : (repsRange ? parseInt(repsRange[2], 10) : (repsNum || DEFAULT_REPS_MAX)),
      rest: restValue ? parseInt(restValue[1], 10) * (restIsMin ? 60 : 1) : DEFAULT_REST,
      tempo: tempoMatch ? tempoMatch[1] : null,
      timed: (columns.seconds !== undefined && cells[columns.seconds] !== '') || /\bs\b|sek/i.test(repsRaw),
    }));
  }
  return { days: days.filter(day => day.exercises.length > 0), warnings: [] };
}

// ---- XLSX: ZIP + XML, bez zależności ----
function decodeXmlEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('xlsx-inflate-unsupported');
  }
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = new Uint8Array(await new Response(stream).arrayBuffer());
  return buffer;
}

function findEndOfCentralDirectory(view, bytes) {
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  throw new Error('xlsx-not-a-zip');
}

export async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(view, bytes);
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = new Map();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    files.set(name, { method, data });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  const output = new Map();
  for (const [name, entry] of files) {
    output.set(name, entry.method === 8 ? await inflateRaw(entry.data) : entry.data);
  }
  return output;
}

function sheetText(files, path) {
  const entry = files.get(path);
  if (!entry) return '';
  return new TextDecoder().decode(entry);
}

export function parseWorkbook(files) {
  const workbookXml = sheetText(files, 'xl/workbook.xml');
  const firstSheet = /<sheet\b[^>]*\br:id="(rId\d+)"/.exec(workbookXml)
    || /<sheet\b[^>]*\bsheetId="1"[^>]*\br:id="(rId\d+)"/.exec(workbookXml);
  const relsXml = sheetText(files, 'xl/_rels/workbook.xml.rels');
  let target = 'xl/worksheets/sheet1.xml';
  if (firstSheet && relsXml) {
    const rel = new RegExp(`Relationship\\b[^>]*Id="${firstSheet[1]}"[^>]*Target="([^"]+)"`).exec(relsXml)
      || new RegExp(`Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${firstSheet[1]}"`).exec(relsXml);
    if (rel) target = rel[1].startsWith('xl/') ? rel[1] : `xl/${rel[1].replace(/^\//, '')}`;
  }
  return target;
}

export function parseSharedStrings(files) {
  const xml = sheetText(files, 'xl/sharedStrings.xml');
  if (!xml) return [];
  const strings = [];
  for (const siMatch of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const parts = [];
    for (const tMatch of siMatch[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) parts.push(decodeXmlEntities(tMatch[1]));
    strings.push(parts.join(''));
  }
  return strings;
}

function columnIndex(ref) {
  const letters = /^([A-Z]+)/.exec(ref);
  if (!letters) return 0;
  let index = 0;
  for (const char of letters[1]) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

export function parseSheetRows(sheetXml, sharedStrings) {
  const rows = [];
  let rowIndex = 0;
  for (const rowMatch of sheetXml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const attrs = rowMatch[1] || rowMatch[3] || '';
    const content = rowMatch[2] || '';
    const rMatch = /\br="(\d+)"/.exec(attrs);
    const index = rMatch ? parseInt(rMatch[1], 10) - 1 : rowIndex;
    // Luki w numeracji wierszy to puste wiersze w Excelu — zostawiamy je,
    // bo tableToPlan traktuje pusty wiersz jako separator dnia treningowego.
    while (rows.length < index) rows.push([]);
    const cells = [];
    for (const cellMatch of content.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g)) {
      const cellAttrs = cellMatch[1] || cellMatch[3] || '';
      const cellContent = cellMatch[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(cellAttrs);
      const cellIndex = ref ? columnIndex(ref[1]) : cells.length;
      const type = /\bt="([^"]+)"/.exec(cellAttrs)?.[1] || '';
      let value = '';
      const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellContent);
      if (type === 's' && vMatch) value = sharedStrings[parseInt(vMatch[1], 10)] || '';
      else if (type === 'inlineStr') {
        for (const tMatch of cellContent.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) value += decodeXmlEntities(tMatch[1]);
      } else if (vMatch) value = decodeXmlEntities(vMatch[1]);
      cells[cellIndex] = value;
    }
    rows[index] = cells.map(cell => cell || '');
    rowIndex = index + 1;
  }
  return rows;
}

export async function readXlsx(bytes) {
  const files = await unzip(bytes);
  if (!files.has('xl/workbook.xml')) throw new Error('xlsx-invalid');
  const sheetPath = parseWorkbook(files);
  const sharedStrings = parseSharedStrings(files);
  const sheetXml = sheetText(files, sheetPath);
  if (!sheetXml) throw new Error('xlsx-invalid');
  return parseSheetRows(sheetXml, sharedStrings);
}

// ---- OCR: zdjęcie rozpiski → tekst (Tesseract.js z CDN, ładowany przy użyciu) ----
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

let tesseractPromise = null;

function loadTesseract() {
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      if (typeof document === 'undefined' || typeof window === 'undefined') {
        reject(new Error('ocr-unavailable'));
        return;
      }
      if (window.Tesseract) { resolve(window.Tesseract); return; }
      const script = document.createElement('script');
      script.src = TESSERACT_CDN;
      script.async = true;
      script.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('ocr-unavailable')));
      script.onerror = () => reject(new Error('ocr-unavailable'));
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

export function isImageFile(file) {
  return IMAGE_RE.test(String(file.name || '')) || String(file.type || '').startsWith('image/');
}

export async function ocrImage(file, onProgress, options) {
  const Tesseract = await loadTesseract();
  const params = options && options.pageseg ? { tessedit_pageseg_mode: String(options.pageseg) } : {};
  const result = await Tesseract.recognize(file, 'pol+eng', {
    ...params,
    ...(onProgress ? {
      logger: message => {
        if (message.status === 'recognizing text' && typeof message.progress === 'number') {
          onProgress(Math.round(message.progress * 100));
        }
      },
    } : {}),
  });
  return String(result && result.data && result.data.text ? result.data.text : '');
}

// ---- Wspólne wejście: plik → plan ----
export async function importPlanFromFile(file, onProgress) {
  const name = String(file.name || '').toLowerCase();
  if (isImageFile(file)) {
    const firstPass = await ocrImage(file, onProgress);
    const parsed = parsePlanText(firstPass);
    // Zdjęcia z kolorowych planów potrafią wyjść puste w trybie domyślnym —
    // wtedy drugie podejście w trybie "sparse" (tekst rozrzucony po stronie).
    if (parsed.days.length === 0) {
      const secondPass = await ocrImage(file, null, { pageseg: 11 });
      const retry = parsePlanText(secondPass);
      if (retry.days.length > 0) return retry;
    }
    return parsed;
  }
  if (name.endsWith('.xlsx') || file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const rows = await readXlsx(new Uint8Array(await file.arrayBuffer()));
    return tableToPlan(rows);
  }
  const text = await file.text();
  if (name.endsWith('.csv') || name.endsWith('.tsv')) return tableToPlan(parseCsv(text));
  return importPlanFromText(text);
}

export function importPlanFromText(text, csvLike) {
  // Wklejka z Excela ma tabulatory albo średniki w większości linii —
  // wtedy traktujemy ją jak tabelę (nagłówki kolumn, puste wiersze = dni).
  const looksTabular = csvLike || (() => {
    const lines = String(text || '').split(/\r?\n/).filter(line => line.trim() !== '');
    if (lines.length < 2) return false;
    const withDelimiters = lines.filter(line => line.includes(';') || line.includes('\t')).length;
    return withDelimiters >= Math.ceil(lines.length * 0.6);
  })();
  return looksTabular ? tableToPlan(parseCsv(text)) : parsePlanText(text);
}
