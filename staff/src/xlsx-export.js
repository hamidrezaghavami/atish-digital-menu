/**
 * Zero-dependency genuine .xlsx (Office Open XML) generator for Atish Accounting.
 * Produces a 4-sheet Persian RTL Excel workbook with colored headers, #,##0 Rial formatting,
 * and live =SUM() / =SUMIF() formulas — opens cleanly in Microsoft Excel & Google Sheets.
 */

const enc = new TextEncoder();

// Minimal CRC-32 for uncompressed ZIP (STORE)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of files) {
    const nameBytes = enc.encode(name);
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename
    lv.setUint16(8, 0, true);      // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Prevent Excel/Sheets formula injection on untrusted/OCR text cells
function safeExcelText(v) {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Cell styles (xf indices in styles.xml):
 * 0: default text
 * 1: header (bold white on dark slate)
 * 2: number #,##0 (Rial)
 * 3: total label (bold on amber/yellow fill)
 * 4: total number #,##0 (bold on amber/yellow fill)
 * 5: green highlight number #,##0 (profit/sales)
 * 6: percent 0.00% (bold on soft tint)
 * 7: title banner (bold large on dark gold)
 */
function buildSheetXml(rows, colWidths = []) {
  const colsXml = colWidths.length
    ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';

  const rowsXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row
        .map((cell, cIdx) => {
          if (cell === null || cell === undefined) return '';
          const ref = `${colLetter(cIdx)}${rNum}`;
          if (typeof cell === 'object' && cell.f) {
            const s = cell.s ?? 2;
            const vTag = cell.v !== undefined ? `<v>${cell.v}</v>` : '';
            return `<c r="${ref}" s="${s}"><f>${xmlEsc(cell.f)}</f>${vTag}</c>`;
          }
          if (typeof cell === 'object') {
            const s = cell.s ?? (typeof cell.v === 'number' ? 2 : 0);
            if (typeof cell.v === 'number') {
              return `<c r="${ref}" s="${s}"><v>${cell.v}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr" s="${s}"><is><t>${xmlEsc(safeExcelText(cell.v))}</t></is></c>`;
          }
          if (typeof cell === 'number') {
            return `<c r="${ref}" s="2"><v>${cell}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="0"><is><t>${xmlEsc(safeExcelText(cell))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}" ht="${rIdx === 0 ? 26 : 22}" customHeight="1">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="0.00%"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="11"/><name val="Tahoma"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
    <font><b/><sz val="11"/><color rgb="FF111827"/><name val="Tahoma"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F2937"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF08A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFBBF7D0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFB45309"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD1D5DB"/></left>
      <right style="thin"><color rgb="FFD1D5DB"/></right>
      <top style="thin"><color rgb="FFD1D5DB"/></top>
      <bottom style="thin"><color rgb="FFD1D5DB"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="4" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="165" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

export function downloadMonthlyAccountingXlsx({
  monthLabel,
  fileSlug,
  entries,
  cogsCategories,
  overheadCategories,
  monthlySalesRial = 0,
  monthlyPayrollRial = 0,
}) {
  const safeEntries = entries || [];
  const lastEntryRow = Math.max(2, safeEntries.length + 1);

  // SHEET 1: ریز فاکتورها (All raw scanned receipts)
  const sheet1Rows = [
    [
      { v: 'ردیف', s: 1 },
      { v: 'تاریخ', s: 1 },
      { v: 'فروشنده', s: 1 },
      { v: 'بخش', s: 1 },
      { v: 'دسته‌بندی', s: 1 },
      { v: 'شرح اقلام', s: 1 },
      { v: 'مبلغ (ریال)', s: 1 },
      { v: 'نوع سند', s: 1 },
    ],
    ...safeEntries.map((e, idx) => [
      { v: idx + 1, s: 0 },
      { v: e.date || '', s: 0 },
      { v: e.vendor || '', s: 0 },
      { v: e.section === 'overhead' ? 'سربار' : 'مواد مصرفی', s: 0 },
      { v: e.category || '', s: 0 },
      { v: e.items || '', s: 0 },
      { v: Number(e.amountRial) || 0, s: 2 },
      { v: e.docType === 'pos' ? 'رسید کارتخوان' : 'فاکتور فروش', s: 0 },
    ]),
    [
      { v: '', s: 3 },
      { v: '', s: 3 },
      { v: '', s: 3 },
      { v: '', s: 3 },
      { v: '', s: 3 },
      { v: `جمع کل فاکتورهای ${monthLabel}`, s: 3 },
      {
        f: safeEntries.length ? `SUM(G2:G${lastEntryRow})` : '0',
        v: safeEntries.reduce((s, e) => s + (Number(e.amountRial) || 0), 0),
        s: 4,
      },
      { v: `${safeEntries.length} سند`, s: 3 },
    ],
  ];

  // SHEET 2: مواد مصرفی (Ingredients & Packaging COGS)
  const cogsTotals = cogsCategories.map((cat) =>
    safeEntries
      .filter((e) => e.section !== 'overhead' && e.category === cat)
      .reduce((s, e) => s + (Number(e.amountRial) || 0), 0)
  );
  const cogsGrand = cogsTotals.reduce((a, b) => a + b, 0);
  const cogsTotalRow = cogsCategories.length + 2;

  const sheet2Rows = [
    [
      { v: `جدول مواد مصرفی — ${monthLabel}`, s: 1 },
      { v: 'تعداد فاکتور', s: 1 },
      { v: 'جمع کل (ریال)', s: 1 },
    ],
    ...cogsCategories.map((cat, i) => {
      const r = i + 2;
      const cnt = safeEntries.filter((e) => e.section !== 'overhead' && e.category === cat).length;
      return [
        { v: cat, s: 0 },
        { f: `COUNTIFS('ریز فاکتورها'!$D$2:$D$${lastEntryRow},"مواد مصرفی",'ریز فاکتورها'!$E$2:$E$${lastEntryRow},A${r})`, v: cnt, s: 2 },
        { f: `SUMIFS('ریز فاکتورها'!$G$2:$G$${lastEntryRow},'ریز فاکتورها'!$D$2:$D$${lastEntryRow},"مواد مصرفی",'ریز فاکتورها'!$E$2:$E$${lastEntryRow},A${r})`, v: cogsTotals[i], s: 2 },
      ];
    }),
    [
      { v: 'جمع کل هزینه مواد مصرفی', s: 3 },
      { f: `SUM(B2:B${cogsTotalRow - 1})`, v: safeEntries.filter((e) => e.section !== 'overhead').length, s: 4 },
      { f: `SUM(C2:C${cogsTotalRow - 1})`, v: cogsGrand, s: 4 },
    ],
  ];

  // SHEET 3: هزینه‌های سربار (Overhead Expenses — clean version of accountant PDF #1)
  const ovTotals = overheadCategories.map((cat) =>
    safeEntries
      .filter((e) => e.section === 'overhead' && e.category === cat)
      .reduce((s, e) => s + (Number(e.amountRial) || 0), 0)
  );
  const ovGrand = ovTotals.reduce((a, b) => a + b, 0);
  const ovTotalRow = overheadCategories.length + 2;

  const sheet3Rows = [
    [
      { v: `جدول هزینه‌های سربار — ${monthLabel}`, s: 1 },
      { v: 'تعداد سند', s: 1 },
      { v: 'جمع کل (ریال)', s: 1 },
    ],
    ...overheadCategories.map((cat, i) => {
      const r = i + 2;
      const cnt = safeEntries.filter((e) => e.section === 'overhead' && e.category === cat).length;
      return [
        { v: cat, s: 0 },
        { f: `COUNTIFS('ریز فاکتورها'!$D$2:$D$${lastEntryRow},"سربار",'ریز فاکتورها'!$E$2:$E$${lastEntryRow},A${r})`, v: cnt, s: 2 },
        { f: `SUMIFS('ریز فاکتورها'!$G$2:$G$${lastEntryRow},'ریز فاکتورها'!$D$2:$D$${lastEntryRow},"سربار",'ریز فاکتورها'!$E$2:$E$${lastEntryRow},A${r})`, v: ovTotals[i], s: 2 },
      ];
    }),
    [
      { v: 'جمع کل هزینه سربار', s: 3 },
      { f: `SUM(B2:B${ovTotalRow - 1})`, v: safeEntries.filter((e) => e.section === 'overhead').length, s: 4 },
      { f: `SUM(C2:C${ovTotalRow - 1})`, v: ovGrand, s: 4 },
    ],
  ];

  // SHEET 4: سود و زیان (Monthly P&L — clean version of accountant PDF #3)
  const netProfit = monthlySalesRial - cogsGrand - monthlyPayrollRial - ovGrand;
  const sheet4Rows = [
    [{ v: `خلاصه سود و زیان آتیش — ${monthLabel}`, s: 7 }, { v: 'مبلغ (ریال)', s: 7 }, { v: 'درصد از فروش', s: 7 }],
    [
      { v: 'فروش کل ماه (با مالیات)', s: 5 },
      { v: Number(monthlySalesRial) || 0, s: 5 },
      { v: 1, s: 6 },
    ],
    [
      { v: 'هزینه مواد مصرفی', s: 0 },
      { f: `'مواد مصرفی'!C${cogsTotalRow}`, v: cogsGrand, s: 2 },
      { f: 'IF(B2>0,B3/B2,0)', v: monthlySalesRial > 0 ? cogsGrand / monthlySalesRial : 0, s: 6 },
    ],
    [
      { v: 'هزینه حقوق، دستمزد و بیمه کارکنان', s: 0 },
      { v: Number(monthlyPayrollRial) || 0, s: 2 },
      { f: 'IF(B2>0,B4/B2,0)', v: monthlySalesRial > 0 ? monthlyPayrollRial / monthlySalesRial : 0, s: 6 },
    ],
    [
      { v: 'هزینه سربار', s: 0 },
      { f: `'هزینه‌های سربار'!C${ovTotalRow}`, v: ovGrand, s: 2 },
      { f: 'IF(B2>0,B5/B2,0)', v: monthlySalesRial > 0 ? ovGrand / monthlySalesRial : 0, s: 6 },
    ],
    [
      { v: 'جمع سود و زیان خالص ماه', s: 5 },
      { f: 'B2-B3-B4-B5', v: netProfit, s: 5 },
      { f: 'IF(B2>0,B6/B2,0)', v: monthlySalesRial > 0 ? netProfit / monthlySalesRial : 0, s: 6 },
    ],
  ];

  const sheets = [
    { name: 'ریز فاکتورها', xml: buildSheetXml(sheet1Rows, [8, 14, 22, 14, 20, 36, 18, 15]) },
    { name: 'مواد مصرفی', xml: buildSheetXml(sheet2Rows, [28, 14, 20]) },
    { name: 'هزینه‌های سربار', xml: buildSheetXml(sheet3Rows, [28, 14, 20]) },
    { name: 'سود و زیان', xml: buildSheetXml(sheet4Rows, [32, 22, 16]) },
  ];

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}
  </sheets>
</workbook>`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
</Types>`;

  const zipBytes = buildZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRelsXml },
    { name: 'xl/styles.xml', content: STYLES_XML },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, content: s.xml })),
  ]);

  const blob = new Blob([zipBytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Atish-Accounting-${fileSlug}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
