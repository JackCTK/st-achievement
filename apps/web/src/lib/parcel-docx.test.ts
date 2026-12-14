import { describe, expect, test } from "bun:test";
import {
  buildDocumentXml,
  buildParcelDocx,
  crc32,
  docxFileName,
  type ParcelLabelText,
  type ParcelParty,
} from "./parcel-docx";

const text: ParcelLabelText = {
  title: "จ่าหน้าซอง", sender: "ผู้ส่ง", recipient: "ผู้รับ", name: "ชื่อ", address: "ที่อยู่",
  subdistrict: "แขวง/ตำบล", district: "เขต/อำเภอ", province: "จังหวัด", postalCode: "รหัสไปรษณีย์", phone: "โทรศัพท์",
};
const party = (name: string): ParcelParty => ({
  name, address: "1 <ถนน> & \"ซอย\"", subdistrict: "ก", district: "ข", province: "ค", postalCode: "10110", phone: "081",
});

describe("parcel docx", () => {
  test("crc32 matches the known check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  test("escapes XML in values", () => {
    const xml = buildDocumentXml(party("A"), party("B"), text);
    expect(xml).toContain("&lt;ถนน&gt;");
    expect(xml).not.toContain("<ถนน>");
  });

  test("zip has the three parts, stored without folders, and valid CRCs", () => {
    const zip = buildParcelDocx(party("สมชาย"), party("สมหญิง"), text);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const names: string[] = [];
    let pos = 0;
    while (view.getUint32(pos, true) === 0x04034b50) {
      const crc = view.getUint32(pos + 14, true);
      const size = view.getUint32(pos + 18, true);
      const nameLen = view.getUint16(pos + 26, true);
      const name = new TextDecoder().decode(zip.subarray(pos + 30, pos + 30 + nameLen));
      const data = zip.subarray(pos + 30 + nameLen, pos + 30 + nameLen + size);
      expect(crc32(data)).toBe(crc);
      names.push(name);
      pos += 30 + nameLen + size;
    }
    expect(names).toEqual(["[Content_Types].xml", "_rels/.rels", "word/document.xml"]);
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
  });

  test("file name drops illegal characters", () => {
    expect(docxFileName('a/b:"c"')).toBe("parcel-label_abc.docx");
    expect(docxFileName("  ")).toBe("parcel-label_parcel.docx");
  });
});
