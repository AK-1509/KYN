/**
 * Browser file decoding. The workbooks, documents and archives are built here from synthetic
 * fixtures; no real export is checked in.
 */
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { decodeBytes, decodePlain, toTable } from "../src/lib/ingest/decode";

const xlsx = (sheets: Array<{ name: string; xml: string }>, shared: string[]) =>
  zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`),
    "xl/sharedStrings.xml": strToU8(`<sst>${shared.map((s) => `<si><t>${s}</t></si>`).join("")}</sst>`),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, strToU8(`<worksheet><sheetData>${s.xml}</sheetData></worksheet>`)])),
  });

describe("decode", () => {
  it("finds the header row under a report preamble", () => {
    const t = toTable("r.csv", [["Commission report"], ["Generated 2025-01-01", null], ["Advertiser", "Date", "Clicks"], ["A", "2025-01-01", "10"]]);
    expect(t).toEqual({ source: "r.csv", headers: ["Advertiser", "Date", "Clicks"], rows: [["A", "2025-01-01", "10"]] });
  });

  it("reads CSV, including a BOM", () => {
    const d = decodeBytes("deals.csv", strToU8("﻿Brand,Fee\nAcme,\"$1,200\"\n"));
    expect(d.tables[0]).toMatchObject({ headers: ["Brand", "Fee"], rows: [["Acme", "$1,200"]] });
  });

  it("reads every visible sheet of an xlsx with shared strings, inline strings and numbers", () => {
    const bytes = xlsx(
      [
        { name: "2024 deals", xml: `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>45000</v></c><c r="D2"><v>1</v></c><c r="C2" t="inlineStr"><is><t>R&amp;D</t></is></c></row>` },
        { name: "Notes", xml: `<row r="1"><c r="A1" t="str"><v>only one cell</v></c></row>` },
      ],
      ["Brand", "Date", "Placement", "Acme"],
    );
    const d = decodeBytes("Tracker.xlsx", bytes);
    expect(d.tables).toHaveLength(1);
    expect(d.tables[0]).toEqual({ source: "Tracker.xlsx — 2024 deals", headers: ["Brand", "Date", "Placement"], rows: [["Acme", 45000, "R&D", 1]] });
  });

  it("reads a docx's wide tables as tables and everything as text", () => {
    const tc = (s: string) => `<w:tc><w:p><w:r><w:t>${s}</w:t></w:r></w:p></w:tc>`;
    const tr = (...c: string[]) => `<w:tr>${c.map(tc).join("")}</w:tr>`;
    const doc = `<w:document><w:body><w:p><w:r><w:t>Recap for Acme:</w:t></w:r><w:r><w:t xml:space="preserve"> 12,000 views</w:t></w:r></w:p><w:tbl>${tr("Brand", "Views", "Clicks")}${tr("Acme", "12000", "300")}</w:tbl><w:tbl>${tr("Fee", "$900")}</w:tbl></w:body></w:document>`;
    const d = decodeBytes("recap.docx", zipSync({ "word/document.xml": strToU8(doc) }));
    expect(d.tables).toHaveLength(1);
    expect(d.tables[0]!.headers).toEqual(["Brand", "Views", "Clicks"]);
    expect(d.texts[0]!.text).toContain("Recap for Acme: 12,000 views");
    expect(d.texts[0]!.text).toContain("Fee: $900");
  });

  it("reads the CSVs inside a Studio export zip and skips chart data and totals", () => {
    const zip = zipSync({
      "Content 2024-01-01_2024-12-31 Channel/Table data.csv": strToU8("Content,Video title,Views\nabc,Hello,100\n"),
      "Content 2024-01-01_2024-12-31 Channel/Chart data.csv": strToU8("Date,Content,Views\n2024-01-01,abc,3\n"),
      "Content 2024-01-01_2024-12-31 Channel/Totals.csv": strToU8("Date,Views\n2024-01-01,3\n"),
    });
    const d = decodeBytes("Studio.zip", zip);
    expect(d.tables.map((t) => t.source)).toEqual(["Studio/Content 2024-01-01_2024-12-31 Channel/Table data.csv"]);
  });

  it("treats pasted spreadsheet cells as a table and anything else as text", () => {
    expect(decodePlain("Pasted", "Brand\tViews\nAcme\t100\n").tables).toHaveLength(1);
    expect(decodePlain("Pasted", "Acme got 100 views and 3 sales").texts).toHaveLength(1);
  });

  it("explains unsupported files instead of failing", () => {
    expect(decodeBytes("report.pdf", new Uint8Array([1])).warnings[0]).toMatch(/paste/);
    expect(decodeBytes("old.xls", new Uint8Array([1])).warnings[0]).toMatch(/xlsx/);
    expect(decodeBytes("broken.xlsx", new Uint8Array([1, 2, 3])).warnings[0]).toMatch(/could not be opened/);
  });
});
