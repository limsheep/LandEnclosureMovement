/**
 * 最小 XLSX 生成器：不引第三方依赖，自己拼 OOXML + zip（deflate 用 node:zlib）。
 *
 * 只覆盖「把一张表导成 Excel」需要的部分：多表、字符串/数字、表头加粗、列宽、冻结首行。
 * 单元格一律用 inlineStr，避免共享字符串表的额外复杂度。
 */

import { deflateRawSync, inflateRawSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Excel 的列名：1 → A，27 → AA。 */
export function columnName(index) {
  let value = Math.max(1, Math.trunc(index));
  let name = '';
  while (value > 0) {
    const rest = (value - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

export function escapeXml(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 工作表名不能带 : \ / ? * [ ]，且不超过 31 个字符。 */
export function safeSheetName(name, fallback = 'Sheet1') {
  const cleaned = String(name ?? '')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/^'+|'+$/g, '')
    .trim();
  const picked = cleaned.length > 0 ? cleaned : fallback;
  return picked.slice(0, 31);
}

function cellXml(ref, value, styleId) {
  if (value === null || value === undefined || value === '') {
    return `<c r="${ref}"${styleId === 0 ? '' : ` s="${styleId}"`}/>`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"${styleId === 0 ? '' : ` s="${styleId}"`}><v>${value}</v></c>`;
  }
  return `<c r="${ref}"${styleId === 0 ? '' : ` s="${styleId}"`} t="inlineStr"><is>` +
    `<t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

/**
 * 一张工作表的 XML。rows[0] 视作表头（加粗 + 浅底 + 冻结）。
 * widths 是每列宽度（Excel 字符宽度），缺省 18。
 */
export function sheetXml({ rows = [], widths = [], header = true }) {
  const rowCount = rows.length;
  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const cols = [];
  for (let index = 0; index < columnCount; index += 1) {
    const width = widths[index] ?? 18;
    cols.push(`<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`);
  }
  const body = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row = rows[rowIndex];
    const number = rowIndex + 1;
    const isHeader = header && rowIndex === 0;
    const cells = [];
    for (let column = 0; column < row.length; column += 1) {
      const ref = columnName(column + 1) + number;
      cells.push(cellXml(ref, row[column], isHeader ? 1 : 0));
    }
    body.push(`<row r="${number}">${cells.join('')}</row>`);
  }
  const freeze = header && rowCount > 0
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" ' +
      'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    freeze +
    (cols.length > 0 ? `<cols>${cols.join('')}</cols>` : '') +
    `<sheetData>${body.join('')}</sheetData>` +
    '</worksheet>';
}

const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFEDF2EE"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

function contentTypesXml(sheetCount) {
  const sheets = [];
  for (let index = 0; index < sheetCount; index += 1) {
    sheets.push(`<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ` +
      'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
  }
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ' +
    'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets.join('') +
    '<Override PartName="/xl/styles.xml" ' +
    'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';
}

function workbookXml(sheets) {
  const entries = sheets.map((sheet, index) =>
    `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${entries}</sheets></workbook>`;
}

function workbookRelsXml(sheetCount) {
  const rels = [];
  for (let index = 0; index < sheetCount; index += 1) {
    rels.push(`<Relationship Id="rId${index + 1}" ` +
      'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" ' +
      `Target="worksheets/sheet${index + 1}.xml"/>`);
  }
  rels.push(`<Relationship Id="rId${sheetCount + 1}" ` +
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" ' +
    'Target="styles.xml"/>');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rels.join('') + '</Relationships>';
}

const ROOT_RELS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" ' +
  'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ' +
  'Target="xl/workbook.xml"/></Relationships>';

/** DOS 时间戳（zip 用）。默认固定值，导出结果可复现，便于比对。 */
const DEFAULT_DOS_TIME = { time: 0, date: (2026 - 1980) << 9 | (1 << 5) | 1 };

function zipEntry(name, data, dosTime) {
  const nameBuffer = Buffer.from(name, 'utf8');
  const raw = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const compressed = deflateRawSync(raw, { level: 9 });
  const checksum = crc32(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(dosTime.time, 10);
  local.writeUInt16LE(dosTime.date, 12);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuffer.length, 26);
  local.writeUInt16LE(0, 28);
  return { nameBuffer, local, compressed, raw, checksum };
}

/** 把若干 { name, data } 打成一个 zip。 */
export function zipParts(parts, dosTime = DEFAULT_DOS_TIME) {
  const entries = [];
  const chunks = [];
  let offset = 0;
  for (const part of parts) {
    const entry = zipEntry(part.name, part.data, dosTime);
    entries.push({ ...entry, offset });
    chunks.push(entry.local, entry.nameBuffer, entry.compressed);
    offset += entry.local.length + entry.nameBuffer.length + entry.compressed.length;
  }
  const centralStart = offset;
  const central = [];
  for (const entry of entries) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(8, 10);
    header.writeUInt16LE(dosTime.time, 12);
    header.writeUInt16LE(dosTime.date, 14);
    header.writeUInt32LE(entry.checksum, 16);
    header.writeUInt32LE(entry.compressed.length, 20);
    header.writeUInt32LE(entry.raw.length, 24);
    header.writeUInt16LE(entry.nameBuffer.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(entry.offset, 42);
    central.push(header, entry.nameBuffer);
    offset += header.length + entry.nameBuffer.length;
  }
  const centralSize = offset - centralStart;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, ...central, end]);
}

/**
 * 生成一个 xlsx：sheets = [{ name, rows, widths, header }]。
 */
export function buildXlsx({ sheets = [] } = {}) {
  const list = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const parts = [
    { name: '[Content_Types].xml', data: contentTypesXml(list.length) },
    { name: '_rels/.rels', data: ROOT_RELS_XML },
    { name: 'xl/workbook.xml', data: workbookXml(list.map((sheet, index) => ({
      ...sheet,
      name: safeSheetName(sheet.name, `Sheet${index + 1}`)
    }))) },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml(list.length) },
    { name: 'xl/styles.xml', data: STYLES_XML }
  ];
  list.forEach((sheet, index) => {
    parts.push({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: sheetXml(sheet)
    });
  });
  return zipParts(parts);
}

/** 读回某个条目（只给测试与自检用）。 */
export function readZipEntry(buffer, name) {
  const target = Buffer.from(name, 'utf8');
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const nameBuffer = buffer.subarray(nameStart, nameStart + nameLength);
    const dataStart = nameStart + nameLength + extraLength;
    const data = buffer.subarray(dataStart, dataStart + compressedSize);
    if (nameBuffer.equals(target)) {
      if (method !== 8) {
        return Buffer.from(data);
      }
      return inflateRawSync(data);
    }
    offset = dataStart + compressedSize;
  }
  return null;
}
