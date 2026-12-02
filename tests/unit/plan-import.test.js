import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import {
  importPlanFromText,
  matchExerciseName,
  parseCsv,
  parseExerciseLine,
  parsePlanText,
  readXlsx,
  tableToPlan,
  unzip,
} from '../../src/plan-import.js';
import { buildXlsx, sheetXml } from '../../src/xlsx.js';

describe('matchExerciseName', () => {
  it('maps an exact name to the database entry', () => {
    expect(matchExerciseName('przysiad ze sztangą na plecach')).toBe('Przysiad ze sztangą na plecach');
  });

  it('maps a unique partial name to the database entry', () => {
    const matched = matchExerciseName('leg press');
    expect(matched).toBe('Suwnica na nogi (Leg Press)');
  });

  it('keeps the raw name when nothing matches', () => {
    expect(matchExerciseName('Moje dziwne ćwiczenie')).toBe('Moje dziwne ćwiczenie');
  });
});

describe('parseExerciseLine', () => {
  it('reads sets, reps range and rest seconds', () => {
    const ex = parseExerciseLine('Przysiad 3x8-12, przerwa 150 s');
    expect(ex.name).toBe('Przysiad');
    expect(ex.sets).toBe(3);
    expect(ex.repsMin).toBe(8);
    expect(ex.repsMax).toBe(12);
    expect(ex.rest).toBe(150);
  });

  it('reads minutes, bullets, unicode x and tempo', () => {
    const ex = parseExerciseLine('1. Wyciskanie sztangi leżąc 4 × 6–8, przerwa 2 min, tempo 3010');
    expect(ex.name).toBe('Wyciskanie sztangi leżąc');
    expect(ex.sets).toBe(4);
    expect(ex.repsMin).toBe(6);
    expect(ex.repsMax).toBe(8);
    expect(ex.rest).toBe(120);
    expect(ex.tempo).toBe('3010');
  });

  it('detects timed exercises in seconds', () => {
    const ex = parseExerciseLine('Plank (deska klasyczna) 3x45s');
    expect(ex.timed).toBe(true);
    expect(ex.repsMax).toBe(45);
  });

  it('falls back to defaults when numbers are missing', () => {
    const ex = parseExerciseLine('Martwy ciąg na prostych nogach');
    expect(ex.sets).toBe(3);
    expect(ex.repsMin).toBe(8);
    expect(ex.rest).toBe(90);
  });

  it('ignores unrealistic OCR values from neighbouring columns', () => {
    const ex = parseExerciseLine('Przysiad z sztangą 50 × 5');
    expect(ex.sets).toBe(3);
    expect(ex.repsMin).toBe(5);
    expect(ex.name).toBe('Przysiad z sztangą');
  });

  it('skips OCR junk lines without a real exercise name', () => {
    expect(parseExerciseLine('57 ==" el c (52)')).toBeNull();
    expect(parseExerciseLine('A B © D')).toBeNull();
    expect(parseExerciseLine('1 Cwiczenie 9 powtórz | Tempo |Tydz')).toBeNull();
  });

  it('keeps short real names that match the database', () => {
    const plan = parsePlanText('Allahy 2x8-12\nŁydka stojąc 2x12-16');
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].name).toBe('Allahy (spięcia brzucha klęcząc na wyciągu)');
  });
});

describe('parsePlanText', () => {
  it('splits days from headers and keeps their exercises', () => {
    const text = [
      'TRENING A',
      'Przysiad 3x8-12, przerwa 150 s',
      'Wyciskanie sztangi leżąc 3x6-8',
      '',
      'Dzień 2',
      'Martwy ciąg na prostych nogach 3x6-8',
    ].join('\n');
    const plan = parsePlanText(text);
    expect(plan.days).toHaveLength(2);
    expect(plan.days[0].name).toBe('TRENING A');
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[1].name).toBe('TRENING B');
    expect(plan.days[1].exercises).toHaveLength(1);
  });

  it('puts everything into one default day without headers', () => {
    const plan = importPlanFromText('Wiosłowanie sztangą 3x8-12\nPompki 3x15');
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(2);
  });

  it('skips a warm-up section before the first training header', () => {
    const text = [
      'ROZGRZEWKA',
      'Rower 5 min',
      'Krążenia ramion 2x15',
      'TRENING A',
      'Przysiad 3x8-12',
      '',
      'TRENING B',
      'Martwy ciąg 3x6-8',
    ].join('\n');
    const plan = parsePlanText(text);
    expect(plan.days).toHaveLength(2);
    expect(plan.days.map(day => day.name)).toEqual(['TRENING A', 'TRENING B']);
    expect(plan.days[0].exercises.map(ex => ex.name)).toEqual(['Przysiad']);
  });

  it('falls back to keeping warm-up lines when no training header follows', () => {
    const text = [
      'ROZGRZEWKA',
      'Rower 5 min',
      '',
      'Przysiad 3x8-12',
    ].join('\n');
    const plan = parsePlanText(text);
    // Bez nagłówka treningu nie ryzykujemy: rozgrzewka zostaje jako osobny dzień.
    expect(plan.days).toHaveLength(2);
    expect(plan.days[1].exercises.map(ex => ex.name)).toEqual(['Przysiad']);
  });
});

describe('parseCsv and tableToPlan', () => {
  it('maps a PL header table into one day of exercises', () => {
    const rows = parseCsv('Ćwiczenie;Serie;Powtórzenia;Przerwa\nPrzysiad;3;8-12;150 s\nWyciskanie hantli siedząc;3;10-12;90');
    const plan = tableToPlan(rows);
    expect(plan.days).toHaveLength(1);
    const [first, second] = plan.days[0].exercises;
    expect(first.name).toBe('Przysiad');
    expect(first.sets).toBe(3);
    expect(first.repsMin).toBe(8);
    expect(first.repsMax).toBe(12);
    expect(first.rest).toBe(150);
    expect(second.name).toBe('Wyciskanie hantli siedząc');
  });

  it('handles quoted cells with delimiters inside', () => {
    const rows = parseCsv('Name,Sets,Reps,Rest\n"Przysiad, przedni",3,8-12,90');
    expect(rows[1][0]).toBe('Przysiad, przedni');
  });

  it('falls back to free-text parsing without a header', () => {
    const plan = tableToPlan(parseCsv('Przysiad 3x8-12, przerwa 120 s\nPompki 3x15'));
    expect(plan.days[0].exercises).toHaveLength(2);
  });

  it('splits training days on empty rows (IMG_7139 layout)', () => {
    const csv = [
      'Ćwiczenie;Liczba serii;Liczba powtórzeń;Tempo',
      '1.Przysiad z sztangą na plecach;3;3-5;2010',
      '2.Wyciskanie hantli siedząc;3;6-8;2010',
      '7.Wznosy nóg do klatki;2;max;1111',
      '',
      '1.Martwy ciąg na prostych nogach;3;6-8;2010',
      '2.Leg press;3;8-12',
      '',
      '1.Pompki na poręczach;3;5-7;2010',
      '2.Ściąganie drążka do klatki;3;8-12',
    ].join('\n');
    const plan = tableToPlan(parseCsv(csv));
    expect(plan.days).toHaveLength(3);
    expect(plan.days[0].exercises).toHaveLength(3);
    expect(plan.days[1].exercises).toHaveLength(2);
    expect(plan.days[2].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].name).toBe('Przysiad ze sztangą na plecach');
    expect(plan.days[0].exercises[2].repsMax).toBe('MAX');
  });

  it('starts a new day when the leading number restarts (no blank rows)', () => {
    const csv = [
      'Ćwiczenie;Serie;Powtórzenia',
      '1.Wyciskanie sztangi leżąc;3;3-5',
      '2.Wiosłowanie sztangą podchwytem;3;6-8',
      '3a.Rozpiętki w bramie;4;8-12',
      '3b.Dual cable lat pull down;4;8-12',
      '1.Przysiad ze sztangą na plecach;3;3-5',
      '2.Martwy ciąg na prostych nogach;3;6-8',
    ].join('\n');
    const plan = tableToPlan(parseCsv(csv));
    expect(plan.days).toHaveLength(2);
    expect(plan.days[0].exercises).toHaveLength(4);
    expect(plan.days[1].exercises).toHaveLength(2);
  });

  it('fills tempo from the database when the sheet has no tempo column', () => {
    const csv = [
      'Ćwiczenie;Serie;Powtórzenia',
      'Przysiad z sztangą na plecach;3;3-5',
      'Leg press;3;8-12',
    ].join('\n');
    const plan = tableToPlan(parseCsv(csv));
    const [squat, legPress] = plan.days[0].exercises;
    expect(squat.name).toBe('Przysiad ze sztangą na plecach');
    expect(squat.tempo).toBeTruthy();
    expect(legPress.name).toBe('Suwnica na nogi (Leg Press)');
    expect(legPress.tempo).toBeTruthy();
  });

  it('skips note rows that have no readable sets or reps', () => {
    const csv = [
      'Ćwiczenia;Ilość serii;Powtórzenia',
      'WSPINACZKA NA PALCE/PIĘTY;90/90;',
      'OTWIERANIE KŁATKI PIERSIOWEJ;1;15/STRONA',
      'INNE INFORMACJE;Ćwiczenia w serii przed osiągnięciem upadku mięśniowego;',
      'CIĘŻAR CO TYDZIEŃ NA GÓRNE PARTIE 1,25 KG NA STRONĘ;;',
      'HIP THRUST;4;6-8',
    ].join('\n');
    const plan = tableToPlan(parseCsv(csv));
    expect(plan.days[0].exercises.map(ex => ex.name)).toEqual([
      'Otwieranie kłatki piersiowej',
      'Hip Thrust ze sztangą na biodrach',
    ]);
  });
});

describe('readXlsx', () => {
  const rows = [
    ['Ćwiczenie', 'Serie', 'Powtórzenia', 'Przerwa'],
    ['Przysiad', 3, '8-12', 150],
    ['Wyciskanie sztangi leżąc', 3, '6-8', '2 min'],
  ];
  const cells = rows.map(row => row.map(value => ({ value: String(value), type: typeof value === 'number' ? 'number' : 'string' })));
  const xlsxBytes = buildXlsx([
    {
      name: 'Arkusz1',
      xml: sheetXml({ columns: rows[0].map(() => ({ width: 20 })), rows: cells.map(row => row.map(cell => cell.value)) }),
    },
  ]);

  it('reads a stored (uncompressed) xlsx from our own writer', async () => {
    const parsedRows = await readXlsx(xlsxBytes);
    const plan = tableToPlan(parsedRows);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].rest).toBe(150);
    expect(plan.days[0].exercises[1].rest).toBe(120);
  });

  it('reads a deflate-compressed xlsx like real Excel writes', async () => {
    const encoder = new TextEncoder();
    const files = [
      '[Content_Types].xml',
      'xl/workbook.xml',
      'xl/sharedStrings.xml',
      'xl/worksheets/sheet1.xml',
    ].map(name => ({ name, data: encoder.encode(name) }));
    const workbookXml = `<workbook><sheets><sheet name="Arkusz1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const relsXml = `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
    const sharedXml = `<?xml version="1.0"?><sst count="2" uniqueCount="2"><si><t>Przysiad</t></si><si><t>Ćwiczenie</t></si></sst>`;
    const sheetXmlContent = `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2"><v>3</v></c></row></sheetData></worksheet>`;
    const all = [
      ...files.slice(0, 2).map(f => ({ ...f, method: 0 })),
      { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(relsXml), method: 8 },
      { name: 'xl/sharedStrings.xml', data: encoder.encode(sharedXml), method: 8 },
      { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXmlContent), method: 8 },
    ];
    // Ręczny ZIP z DEFLATE (deflateRawSync) — jak robi prawdziwy Excel.
    const parts = [];
    const central = [];
    let offset = 0;
    for (const file of all) {
      const nameBytes = encoder.encode(file.name);
      const crcTable = new Uint32Array(256).map((_, n) => n);
      const data = file.method === 8 ? deflateRawSync(file.data) : file.data;
      let crc = 0xffffffff;
      const crcTbl = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          t[n] = c >>> 0;
        }
        return t;
      })();
      for (let i = 0; i < file.data.length; i++) crc = (crc >>> 8) ^ crcTbl[(crc ^ file.data[i]) & 0xff];
      crc = (crc ^ 0xffffffff) >>> 0;
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, file.method, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      parts.push(local, data);
      const entry = new Uint8Array(46 + nameBytes.length);
      const ev = new DataView(entry.buffer);
      ev.setUint32(0, 0x02014b50, true); ev.setUint16(10, file.method, true);
      ev.setUint32(16, crc, true); ev.setUint32(20, data.length, true); ev.setUint32(24, file.data.length, true);
      ev.setUint16(28, nameBytes.length, true); ev.setUint32(42, offset, true);
      entry.set(nameBytes, 46);
      central.push(entry);
      offset += local.length + data.length;
    }
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, all.length, true); ev.setUint16(10, all.length, true);
    ev.setUint32(12, central.reduce((sum, e) => sum + e.length, 0), true); ev.setUint32(16, offset, true);
    const zipBytes = new Uint8Array([...parts, ...central, eocd].reduce((sum, chunk) => sum + chunk.length, 0));
    let pos = 0;
    for (const chunk of [...parts, ...central, eocd]) { zipBytes.set(chunk, pos); pos += chunk.length; }

    const filesMap = await unzip(zipBytes);
    expect(filesMap.has('xl/sharedStrings.xml')).toBe(true);
    const parsedRows = await readXlsx(zipBytes);
    expect(parsedRows[0]).toEqual(['Ćwiczenie', 'Przysiad']);
    expect(parsedRows[1]).toEqual(['Przysiad', '3']);
  });
});

// ---- Kolumny rozdzielone spacjami (PDF / screenshot Excela) ----
describe('space-separated columns (PDF layout)', () => {
  it('reads sets and reps standing as separate columns', () => {
    const ex = parseExerciseLine('pompki na poręczy      3        6-10');
    expect(ex.name).toBe('Pompki na poręczy');
    expect(ex.sets).toBe(3);
    expect(ex.repsMin).toBe(6);
    expect(ex.repsMax).toBe(10);
  });

  it('handles a sets digit glued to the exercise name', () => {
    const ex = parseExerciseLine('wznosy w oparciu o ławkę3       8-12');
    expect(ex.name).toBe('Wznosy w oparciu o ławkę');
    expect(ex.sets).toBe(3);
    expect(ex.repsMin).toBe(8);
    expect(ex.repsMax).toBe(12);
  });

  it('keeps short column-only names (butterfly, goblet)', () => {
    expect(parseExerciseLine('butterfly              3        8-12')).toMatchObject({ name: 'Butterfly', sets: 3, repsMin: 8, repsMax: 12 });
    expect(parseExerciseLine('Centrum                3 max')).toMatchObject({ sets: 3, repsMax: 'MAX' });
  });

  it('merges PDF-wrapped lines: sets on line one, reps on line two', () => {
    const parsed = parsePlanText([
      'Trening A',
      'wyciskanie sztangi kąt 3',
      '                      dodani    8-12',
      'przenoszenia hantla za 4',
      '                      głowe     8-12',
    ].join('\n'));
    expect(parsed.days).toHaveLength(1);
    expect(parsed.days[0].exercises).toHaveLength(2);
    expect(parsed.days[0].exercises[0]).toMatchObject({ name: 'Wyciskanie sztangi kąt dodani', sets: 3, repsMin: 8, repsMax: 12 });
    expect(parsed.days[0].exercises[1]).toMatchObject({ name: 'Przenoszenia hantla za głowe', sets: 4, repsMin: 8, repsMax: 12 });
  });

  it('recognizes FBW day headers and keeps their name', () => {
    const parsed = parsePlanText('FBW 1\npompki 3x8-12\n\nFBW 2\nbrzuch 3x10\n');
    expect(parsed.days.map(d => d.name)).toEqual(['FBW 1', 'FBW 2']);
  });

  it('skips a warm-up line that shares the row with its first exercise', () => {
    const parsed = parsePlanText('ROZGRZEWKA   WSPIĘCIA NA PALCE   1 10/NOGA\nFBW 1\nhip thrust 4x6-8\n');
    expect(parsed.days.map(d => d.name)).toEqual(['FBW 1']);
    // Nazwa przeszła przez bazę ćwiczeń (dopasowanie „hip thrust").
    expect(parsed.days[0].exercises).toHaveLength(1);
    expect(parsed.days[0].exercises[0].name.toLowerCase()).toContain('hip thrust');
  });
});

// ---- Arkusz z kolumną „DZIEŃ" (rozpiski FBW trenerów) ----
describe('table with a day column', () => {
  const header = ['DZIEŃ', 'ĆWICZENIA', 'ILOŚĆ SERII', 'POWTÓRZENIA'];

  it('starts days from day-column labels, keeps warm-up out', () => {
    const rows = [
      header,
      ['ROZGRZEWKA', 'WSPIĘCIA NA PALCE', '1', '10'],
      ['', 'PŁYWAK', '1', '15'],
      ['FBW 1', 'HIP THRUST', '4', '6-8'],
      ['', 'ZAKROKI', '3', '8-10'],
      ['FBW 2', 'PRZYSIAD BUŁGARSKI', '3', '8-10'],
      ['', 'MARTWY CIĄG', '3', '6-8'],
      ['DODATKOWE INFORMACJE', '', '', ''],
      ['RIR - zapas powtórzeń', '', '', ''],
    ];
    const plan = tableToPlan(rows);
    expect(plan.days.map(d => d.name)).toEqual(['FBW 1', 'FBW 2']);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].name.toLowerCase()).toContain('hip thrust');
    expect(plan.days[0].exercises[1].name).toBe('Zakroki');
    expect(plan.days[1].exercises).toHaveLength(2);
    expect(plan.days[1].exercises[0].name.toLowerCase()).toContain('przysiad bułgarski');
    expect(plan.days[1].exercises[1].name).toBe('Martwy ciąg');
  });

  it('takes the first exercise from the same row as the day label', () => {
    const rows = [
      header,
      ['FBW 1', 'BELT SQUAT', '3', '6-8'],
      ['', 'POMPKI NA PORĘCZACH', '3', '6-8'],
    ];
    const plan = tableToPlan(rows);
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises.map(e => e.name)).toEqual(['Belt squat', 'Pompki na poręczach']);
  });

  it('ignores a note in the day column and still reads the exercise', () => {
    const rows = [
      header,
      ['FBW 1', 'UGINANIE HANTLI', '3', '10-12'],
      ['SUPER SERIA (przerwa po serii)', 'PROSTOWANIE NA WYCIĄGU', '3', '10-12'],
    ];
    const plan = tableToPlan(rows);
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(2);
  });

  it('decodes reps Excel turned into a date serial ("6-8" typed as 8 June)', () => {
    const rows = [
      header,
      ['FBW 1', 'HIP THRUST', '4', '46181'],
      ['', 'ZAKROKI', '3', '46244'],
    ];
    const plan = tableToPlan(rows);
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 4, repsMin: 6, repsMax: 8 });
    expect(plan.days[0].exercises[1]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10 });
  });

  it('does not end a day on an empty row when the sheet has a day column', () => {
    const rows = [
      header,
      ['FBW 1', 'HIP THRUST', '4', '6-8'],
      ['', '', '', ''],
      ['', 'ZAKROKI', '3', '8-10'],
    ];
    const plan = tableToPlan(rows);
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(2);
  });
});

// ---- Samozamykające komórki w XLSX ----
describe('parseSheetRows self-closing cells', () => {
  it('keeps the next cell intact after <c .../> stubs', async () => {
    const xml = [
      '<row r="1">',
      '<c r="A1" s="39"/>',
      '<c r="B1" s="40" t="s"><v>0</v></c>',
      '<c r="C1"><v>4</v></c>',
      '</row>',
    ].join('');
    const { parseSheetRows } = await import('../../src/plan-import.js');
    const rows = parseSheetRows(xml, ['HIP THRUST']);
    expect(rows[0]).toEqual(['', 'HIP THRUST', '4']);
  });
});

// ---- Estetyczne nazwy niezależnie od wielkości liter w źródle ----
describe('prettyCase for imported names', () => {
  it('turns ALL CAPS into normal sentence case', () => {
    const ex = parseExerciseLine('ŁYDKI NA STOJĄCO   3   12-16');
    expect(ex.name).toBe('Łydki na stojąco');
  });

  it('keeps lowercase names tidy too', async () => {
    const { prettyCase } = await import('../../src/plan-import.js');
    expect(prettyCase('kozacki przysiad')).toBe('Kozacki przysiad');
    expect(prettyCase('wznosy w oparciu o ławkę3')).toBe('Wznosy w oparciu o ławkę3');
  });
});

// ---- Puste wiersze w PDF (luki w pionie) jako separatory dni ----
describe('pdf itemsToLines blank-row gaps', () => {
  it('inserts empty lines where the sheet had empty rows', async () => {
    const { itemsToLines } = await import('../../src/pdf-import.js');
    const item = (str, x, y, w) => ({ str, transform: [1, 0, 0, 1, x, y], width: w });
    // Trzy wiersze co 20 jednostek, potem przerwa na 2 puste wiersze, dalej nowa sekcja.
    const items = [
      item('pompki na poręczy', 0, 100, 60),
      item('3', 80, 100, 5),
      item('wiosłowanie sztangą', 0, 80, 60),
      item('3', 80, 80, 5),
      item('butterfly', 0, 60, 30),
      item('3', 80, 60, 5),
      item('hamer', 0, 10, 20),
      item('3', 80, 10, 5),
    ];
    const lines = itemsToLines(items);
    expect(lines.slice(0, 3)).toEqual(['pompki na poręczy 3', 'wiosłowanie sztangą 3', 'butterfly 3']);
    // Przerwa między sekcjami -> pusta linia przed czwartym ćwiczeniem.
    expect(lines[3]).toBe('');
    expect(lines[4]).toBe('');
    expect(lines[5]).toBe('hamer 3');
  });
});

// ---- PDF w trybie tabeli (arkusze z nagłówkami kolumn) ----
describe('pdf tableFromRows (column-aware table mode)', () => {
  const item = (str, x, y, w) => ({ str, transform: [1, 0, 0, 1, x, y], width: w || 0 });

  it('rebuilds columns from header positions and skips week columns', async () => {
    const { groupRows, tableFromRows } = await import('../../src/pdf-import.js');
    const items = [
      // Nagłówek
      item('DZIEŃ', 56, 100, 7), item('ĆWICZENIA', 80, 100, 12), item('ILOŚĆ SERII', 103, 100, 13),
      item('POWTÓRZENIA', 118, 100, 16), item('CIĘŻAR', 138, 100, 8),
      // Rozgrzewka (pomijana)
      item('ROZGRZEWKA', 51, 90, 10), item('WSPIĘCIA', 70, 90, 20), item('1 10/NOGA', 116, 90, 8),
      // Dzień
      item('FBW 1', 51, 80, 6),
      // Ćwiczenie z kolumnami tygodni (śmieci do zignorowania)
      item('HIP THRUST', 70, 70, 10), item('4', 115, 70, 2), item('6-8', 131, 70, 6),
      item('50', 147, 70, 3), item('zostaw ciężar', 236, 70, 12),
      // Drugie ćwiczenie po pustych wierszach
      item('ZAKROKI', 70, 40, 10), item('3', 115, 40, 2), item('8-10', 131, 40, 6),
      item('zwiększ powtórzenia', 311, 40, 20),
    ];
    const table = tableFromRows(groupRows(items));
    expect(table).not.toBeNull();
    const plan = tableToPlan(table);
    expect(plan.days.map(d => d.name)).toEqual(['FBW 1']);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 4, repsMin: 6, repsMax: 8 });
    expect(plan.days[0].exercises[1]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10 });
  });

  it('merges a name wrapped over lines into the row that has sets', async () => {
    const { groupRows, tableFromRows } = await import('../../src/pdf-import.js');
    const item = (str, x, y, w) => ({ str, transform: [1, 0, 0, 1, x, y], width: w || 0 });
    const items = [
      item('DZIEŃ', 56, 100, 7), item('ĆWICZENIA', 80, 100, 12), item('ILOŚĆ SERII', 103, 100, 13),
      item('POWTÓRZENIA', 118, 100, 16),
      item('FBW 1', 51, 90, 6),
      item('ŚCIĄGANIE DRĄŻKA', 70, 80, 20),
      item('NACHWYTEM', 70, 70, 12), item('3', 115, 70, 2), item('8-10', 131, 70, 6),
    ];
    const table = tableFromRows(groupRows(items));
    const plan = tableToPlan(table);
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(1);
    expect(plan.days[0].exercises[0].name.toLowerCase()).toContain('ściąganie drążka');
    expect(plan.days[0].exercises[0].name.toLowerCase()).toContain('nachwytem');
    expect(plan.days[0].exercises[0]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 10 });
  });
});
