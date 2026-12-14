/**
 * Builds the parcel label as a .docx (OOXML in a ZIP) with no dependencies.
 * Pure: no DOM access, so it is unit-testable.
 */

export type ParcelParty = {
  name: string;
  address: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  phone: string;
};

export type ParcelLabelText = {
  title: string;
  sender: string;
  recipient: string;
  name: string;
  address: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  phone: string;
};

const FONT = "TH Sarabun New";
const PAGE_W = 9906; // A4 11906 minus 1000 margins on each side
const LABEL_W = 1700;
const BODY_W = PAGE_W - LABEL_W;

function xesc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function run(text: string, o: { b?: boolean; sz?: number } = {}): string {
  const sz = o.sz ?? 32;
  return (
    `<w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/>` +
    (o.b ? "<w:b/><w:bCs/>" : "") +
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>` +
    `<w:t xml:space="preserve">${xesc(text)}</w:t></w:r>`
  );
}

function para(runs: string, o: { jc?: string; before?: number; after?: number } = {}): string {
  return (
    `<w:p><w:pPr><w:spacing w:before="${o.before ?? 40}" w:after="${o.after ?? 40}"/>` +
    (o.jc ? `<w:jc w:val="${o.jc}"/>` : "") +
    `</w:pPr>${runs}</w:p>`
  );
}

function cell(width: number, paras: string, o: { shade?: boolean; valign?: string } = {}): string {
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
    (o.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : "") +
    `<w:vAlign w:val="${o.valign ?? "top"}"/></w:tcPr>${paras}</w:tc>`
  );
}

function table(rowXml: string): string {
  const edge = (n: string) => `<w:${n} w:val="single" w:sz="8" w:space="0" w:color="000000"/>`;
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${PAGE_W}" w:type="dxa"/>` +
    `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(edge).join("")}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/>` +
    `<w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="${LABEL_W}"/><w:gridCol w:w="${BODY_W}"/></w:tblGrid>` +
    `<w:tr>${rowXml}</w:tr></w:tbl>`
  );
}

function partyCell(p: ParcelParty, t: ParcelLabelText, sz: number): string {
  const pair = (label: string, value: string) => run(`${label}: `, { b: true, sz }) + run(value, { sz });
  const gap = run("   ", { sz });
  return cell(
    BODY_W,
    [
      para(pair(t.name, p.name)),
      para(pair(t.address, p.address)),
      para(pair(t.subdistrict, p.subdistrict) + gap + pair(t.district, p.district)),
      para(pair(t.province, p.province) + gap + pair(t.postalCode, p.postalCode)),
      para(pair(t.phone, p.phone)),
    ].join(""),
  );
}

function labelCell(text: string): string {
  return cell(LABEL_W, para(run(text, { b: true, sz: 32 }), { jc: "center" }), {
    shade: true,
    valign: "center",
  });
}

export function buildDocumentXml(sender: ParcelParty, recipient: ParcelParty, t: ParcelLabelText): string {
  const title = para(run(t.title, { b: true, sz: 40 }), { jc: "center", after: 120 });
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    title +
    table(labelCell(t.sender) + partyCell(sender, t, 32)) +
    para("", { after: 120 }) +
    table(labelCell(t.recipient) + partyCell(recipient, t, 36)) +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="708" w:footer="708" w:gutter="0"/>' +
    "</w:sectPr></w:body></w:document>"
  );
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  "</Types>";

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  "</Relationships>";

// ---- minimal ZIP writer (stored, no compression, no folder entries) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = enc.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, 0, true); // time
    local.setUint16(12, 0x21, true); // date (1980-01-01)
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(10, 0, true);
    head.setUint16(12, 0, true);
    head.setUint16(14, 0x21, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, size, true);
    head.setUint32(24, size, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);

    chunks.push(new Uint8Array(local.buffer), name, file.data);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + size;
  }

  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let pos = 0;
  for (const c of all) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function buildParcelDocx(
  sender: ParcelParty,
  recipient: ParcelParty,
  text: ParcelLabelText,
): Uint8Array {
  const enc = new TextEncoder();
  return zipStore([
    { name: "[Content_Types].xml", data: enc.encode(CONTENT_TYPES) },
    { name: "_rels/.rels", data: enc.encode(ROOT_RELS) },
    { name: "word/document.xml", data: enc.encode(buildDocumentXml(sender, recipient, text)) },
  ]);
}

export function docxFileName(recipientName: string): string {
  const safe = recipientName.replace(/[\\/:*?"<>|]/g, "").trim() || "parcel";
  return `parcel-label_${safe}.docx`;
}

/** The label itself (preview, print, .docx) is always Thai, whatever the UI language. */
export const THAI_LABEL_TEXT: ParcelLabelText = {
  title: "จ่าหน้าซองพัสดุ",
  sender: "ผู้ส่ง",
  recipient: "ผู้รับ",
  name: "ชื่อ-นามสกุล",
  address: "ที่อยู่",
  subdistrict: "แขวง/ตำบล",
  district: "เขต/อำเภอ",
  province: "จังหวัด",
  postalCode: "รหัสไปรษณีย์",
  phone: "โทรศัพท์",
};
