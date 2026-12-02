// ============================================================
// Wczytywanie tekstu z plików PDF — pdf.js (Mozilla) ładowany
// z CDN dopiero przy pierwszym imporcie PDF-u, żeby apka nie
// ciągnęła megabajtów biblioteki na starcie.
// Działa tylko dla PDF-ów „tekstowych" (wygenerowanych z Worda/
// Excela/Arkuszy). Skan/zdjęcie nie ma tekstu — wtedy zwracamy
// pdf-no-text i UI prosi o kopiuj-wklej.
//
// PDF-y z tabelami (rozpiski z kolumnami DZIEŃ/ĆWICZENIA/SERIE/
// POWTÓRZENIA, arkusze progresji tygodniowej) czytamy w trybie
// tabelarycznym: pozycje X nagłówków wyznaczają kolumny, a dane
// z tygodni 2+ wpadają do kolumn, których importer nie używa —
// dokładnie tak samo, jak import z Excela.
// ============================================================

const PDFJS_VERSION = '3.11.174';
const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js';

let pdfjsPromise = null;

export function loadPdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      pdfjsPromise = null;
      reject(new Error('pdf-no-window'));
      return;
    }
    if (window.pdfjsLib) {
      resolve(window.pdfjsLib);
      return;
    }
    const script = document.createElement('script');
    script.src = `${PDFJS_CDN}/${PDFJS_VERSION}/pdf.min.js`;
    script.async = true;
    script.onload = () => {
      const lib = window.pdfjsLib;
      if (!lib) {
        pdfjsPromise = null;
        reject(new Error('pdf-load-failed'));
        return;
      }
      lib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/${PDFJS_VERSION}/pdf.worker.min.js`;
      resolve(lib);
    };
    script.onerror = () => {
      // Bez internetu (apka offline) nie ma skąd pobrać biblioteki.
      pdfjsPromise = null;
      reject(new Error('pdf-offline'));
    };
    document.head.appendChild(script);
  });
  return pdfjsPromise;
}

// Elementy tekstu grupujemy w wiersze po współrzędnej Y (plus luki
// = puste wiersze arkusza). Zwraca wiersze w kolejności czytania.
export function groupRows(items) {
  const rows = new Map();
  for (const item of items) {
    const str = String(item.str || '');
    if (!str.trim()) continue;
    const x = item.transform ? item.transform[4] : 0;
    const y = item.transform ? item.transform[5] : 0;
    const width = item.width || 0;
    const key = Math.round(y / 2);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ s: str, x, xEnd: x + width });
  }

  const sortedKeys = [...rows.keys()].sort((a, b) => b - a);
  const diffs = [];
  for (let i = 1; i < sortedKeys.length; i += 1) diffs.push(sortedKeys[i - 1] - sortedKeys[i]);
  diffs.sort((a, b) => a - b);
  const medianDiff = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0;

  const rowsOut = [];
  let prevKey = null;
  for (const key of sortedKeys) {
    let blanks = 0;
    if (prevKey !== null && medianDiff > 0) {
      const gap = prevKey - key;
      // Większy odstęp niż zwykle = pusty wiersz; ~2,5× większy = dwa puste.
      if (gap > medianDiff * 1.6) blanks += 1;
      if (gap > medianDiff * 2.4) blanks += 1;
    }
    rowsOut.push({ blanks, items: rows.get(key).sort((a, b) => a.x - b.x) });
    prevKey = key;
  }
  return rowsOut;
}

// Wiersz tekstu z elementów (odpowiednik pdftotext -layout).
export function itemsToLines(items) {
  const lines = [];
  for (const row of groupRows(items)) {
    for (let i = 0; i < row.blanks; i += 1) lines.push('');
    let line = '';
    let prevEnd = null;
    for (const item of row.items) {
      if (prevEnd !== null && item.x - prevEnd > 1.5) line += ' ';
      line += item.s;
      prevEnd = item.xEnd;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

// ---- Tryb tabelaryczny: kolumny z pozycji nagłówków i danych ----
const HEADER_CELL_TYPES = [
  ['name', /(?:ćwiczen|cwiczen|nazwa|exercise|name)/i],
  ['day', /^(?:dzien|dzie[nń]|dzień|day|trening|training|workout|fbw)$/i],
  ['sets', /(?:seri|sets)/i],
  ['reps', /(?:powt|reps|repet)/i],
  ['rest', /(?:przerw|rest|pauz)/i],
  ['tempo', /(?:tempo)/i],
  ['seconds', /(?:sek|second)/i],
];

// Każdy element nagłówka traktujemy jako osobną komórkę. Nagłówki
// z Arkuszy Google stoją ~1.4 jednostki od siebie — próg sklejania
// zawyżyłby i scalał osobne kolumny. Przy PDF-ach dzielących komórkę
// na słowa każde słowo klasyfikuje się osobno, ale pozycja słowa
// kluczowego (np. „SERII") i tak wyznacza właściwą kolumnę.
function headerCells(items) {
  return items.map(item => ({ x: item.x, xEnd: item.xEnd, text: String(item.s || '').trim() }));
}

function classifyHeaderCell(text) {
  for (const [type, pattern] of HEADER_CELL_TYPES) {
    if (pattern.test(text)) return type;
  }
  return null;
}

// Klastry pozycji X danych: elementy w tej samej kolumnie zaczynają się
// w bliskich X. Próg 10 jednostek oddziela sąsiednie kolumny.
function columnClusters(rows) {
  const starts = [];
  for (const row of rows) {
    for (const item of row.items) starts.push(item.x);
  }
  starts.sort((a, b) => a - b);
  const clusters = [];
  for (const x of starts) {
    const last = clusters[clusters.length - 1];
    if (last && x - last.start < 10) continue;
    clusters.push({ start: x });
  }
  return clusters;
}

// Mapowanie typowanych nagłówków na klastry: zachłannie, po kolei od lewej,
// najbliższy nieużyty klaster.
function mapHeadersToClusters(headerCellsList, clusters) {
  const used = new Set();
  const assignment = {};
  for (const cell of headerCellsList) {
    const type = classifyHeaderCell(cell.text);
    if (!type || assignment[type] !== undefined) continue;
    let best = null;
    let bestDist = Infinity;
    clusters.forEach((cluster, index) => {
      if (used.has(index)) return;
      const dist = Math.abs(cluster.start - cell.x);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    });
    if (best !== null && bestDist <= 60) {
      assignment[type] = best;
      used.add(best);
    }
  }
  return assignment;
}

// Wiersze tabeli zbudowane z kolumn; null gdy nagłówka nie ma.
// Zwraca wiersze [komórki...] z kanonicznym wierszem nagłówka na początku.
export function tableFromRows(groupedRows) {
  const headerRowIndex = groupedRows.slice(0, 6).findIndex(row => {
    const cells = headerCells(row.items).map(cell => classifyHeaderCell(cell.text));
    return cells.includes('name') && cells.some(type => type === 'sets' || type === 'reps');
  });
  if (headerRowIndex === -1) return null;

  const dataRows = groupedRows.slice(headerRowIndex + 1);
  const clusters = columnClusters(dataRows);
  if (!clusters.length) return null;
  const assignment = mapHeadersToClusters(headerCells(groupedRows[headerRowIndex].items), clusters);
  if (assignment.name === undefined) return null;

  // Granice kolumn = środki między sąsiednimi klastrami.
  const bounds = [-Infinity];
  for (let i = 1; i < clusters.length; i += 1) {
    bounds.push((clusters[i - 1].start + clusters[i].start) / 2);
  }
  bounds.push(Infinity);

  const cellText = items => {
    const parts = [];
    let prevEnd = null;
    for (const item of items) {
      if (prevEnd !== null && item.x - prevEnd > 1.5) parts.push(' ');
      parts.push(item.s);
      prevEnd = item.xEnd;
    }
    return parts.join('').trim();
  };

  const typed = ['day', 'name', 'sets', 'reps', 'rest', 'tempo', 'seconds'];
  const headerRow = [];
  const columnOf = {};
  for (const type of typed) {
    columnOf[type] = assignment[type] !== undefined ? assignment[type] : null;
  }
  const width = clusters.length;
  const emptyRow = () => Array.from({ length: width }, () => '');
  for (let i = 0; i < width; i += 1) {
    const type = typed.find(t => columnOf[t] === i);
    headerRow.push(type === 'day' ? 'DZIEŃ'
      : type === 'name' ? 'ĆWICZENIA'
      : type === 'sets' ? 'ILOŚĆ SERII'
      : type === 'reps' ? 'POWTÓRZENIA'
      : type === 'rest' ? 'PRZERWA'
      : type === 'tempo' ? 'TEMPO'
      : type === 'seconds' ? 'SEKUNDY'
      : '');
  }

  const out = [headerRow];
  let pendingName = null;
  let pendingDay = null;
  for (const row of dataRows) {
    for (let i = 0; i < row.blanks; i += 1) out.push(emptyRow());
    // Rozdziel elementy wiersza na kolumny wg granic klastrów.
    const byColumn = Array.from({ length: width }, () => []);
    for (const item of row.items) {
      let col = 0;
      while (col + 1 < width && item.x >= bounds[col + 1]) col += 1;
      byColumn[col].push(item);
    }
    const read = type => (columnOf[type] === null ? '' : cellText(byColumn[columnOf[type]]));
    const day = read('day');
    const name = read('name');
    const sets = read('sets');
    const reps = read('reps');

    if (!day && !name && !sets && !reps) continue; // same pomijane kolumny
    // Wiersz jest ćwiczeniem, gdy ma serie — wiersze bez serii to zawinięte
    // linie nazwy (albo notatki w kolumnach pobocznych), zbieramy je dalej.
    if (sets) {
      const cellsRow = emptyRow();
      const full = [pendingName, name].filter(Boolean).join(' ');
      for (const type of typed) {
        if (columnOf[type] === null) continue;
        if (type === 'day') cellsRow[columnOf[type]] = day || pendingDay || '';
        else if (type === 'name') cellsRow[columnOf[type]] = full || name;
        else cellsRow[columnOf[type]] = read(type);
      }
      out.push(cellsRow);
      pendingName = null;
      pendingDay = null;
    } else {
      // Nazwa (albo etykieta dnia) zawinięta do kilku linii — zbieramy
      // do pierwszej linii z seriami/powtórzeniami.
      if (name) pendingName = [pendingName, name].filter(Boolean).join(' ');
      if (day) pendingDay = day;
    }
  }
  return out;
}

export async function extractPdfPlan(bytes) {
  const pdfjsLib = await loadPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const allRows = [];
  const textPages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const grouped = groupRows(content.items);
    allRows.push(grouped);
    textPages.push(itemsToLines(content.items).join('\n'));
  }

  // Tryb tabelaryczny: każda strona z nagłówkiem kolumn → tabela.
  const tableRows = [];
  let sawHeader = false;
  for (const grouped of allRows) {
    const table = tableFromRows(grouped);
    if (table) {
      sawHeader = true;
      // Pierwszy wiersz (nagłówek kanoniczny) tylko raz.
      tableRows.push(...(tableRows.length ? table.slice(1) : table));
    } else {
      // Strona bez nagłówka tabeli: linie tekstu jako jednokomórkowe wiersze —
      // tableToPlan czyta zawsze tablice komórek, nigdy gołych stringów
      // (stringi wywalały cały import: „row.map is not a function").
      for (const row of grouped) {
        for (let i = 0; i < row.blanks; i += 1) tableRows.push(['']);
        tableRows.push([row.items.map(item => item.s).join(' ')]);
      }
    }
  }
  const text = textPages.join('\n');
  if (text.replace(/\s/g, '').length < 10) return { mode: 'none' };
  if (sawHeader) return { mode: 'table', rows: tableRows, text };
  return { mode: 'text', text };
}
