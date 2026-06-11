import { fetch, Agent } from "undici";
import * as cheerio from "cheerio";
import fs from "fs";
import { upload } from "../shared/upload.js";

async function updateSchwabHoldings() {
  const tickers = ["SCHP"];

  if (!fs.existsSync("data")) fs.mkdirSync("data", { recursive: true });
  if (!fs.existsSync("logs")) fs.mkdirSync("logs", { recursive: true });

  const agent = new Agent({
    connect: {
      alpnProtocols: ["h2", "http/1.1"],
      maxCachedSessions: 0,
      tls: {
        minVersion: "TLSv1.2",
        maxVersion: "TLSv1.3",
        rejectUnauthorized: true
      }
    }
  });

  for (const ticker of tickers) {
    const url = `https://www.schwabassetmanagement.com/allholdings/${ticker}`;
    console.log(`\n=== Fetching ${ticker} ===`);
    console.log("URL:", url);

    let response;
    try {
      response = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/118.0.5993.117 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9"
        },
        dispatcher: agent
      });
    } catch (err) {
      console.error("FETCH ERROR:", err);
      continue;
    }

    console.log("STATUS:", response.status);
    if (response.status !== 200) continue;

    const html = await response.text();
    if (!html || html.includes("Access Denied")) continue;

    const $ = cheerio.load(html);

    // ✅ Extract as-of date
    let asOf = "";
    const asOfText = $("section.view__header--as-of-date").text().trim();
    const match = asOfText.match(/(\d{1,2}\/\d{1,2}\/\d{2})/);
    if (match) asOf = match[1];

    // ✅ Parse desktop table
    const table = $("table.table-funds.d-none.d-lg-table");
    if (table.length === 0) continue;

    const originalHeaders = [];
    table.find("thead th").each((i, th) => {
      originalHeaders.push($(th).text().trim());
    });

    // Extract rows from HTML (using original headers, minus Symbol)
    const rows = [];
    table.find("tbody tr").each((i, tr) => {
      const row = {};
      $(tr)
        .find("td")
        .each((j, td) => {
          const header = originalHeaders[j];
          if (header === "Symbol") return; // skip it completely
          row[header] = $(td).text().trim();
        });
      row["As of"] = asOf;
      rows.push(row);
    });

    if (rows.length === 0) continue;

    // ✅ Explicit desired order
    const headers = [
      "CUSIP",
      "Fund Name",
      "Quantity",
      "% of Assets",
      "Market Value",
      "As of"
    ];

    // ✅ Normalize Market Value
    function normalizeMarketValue(value) {
      if (!value) return "";
      const v = value.trim();

      // Already numeric (e.g. "-8,007,272")
      if (/^-?[\d,]+$/.test(v)) return v.replace(/,/g, "");

      // $608.3M, $1.2B, etc.
      const m = v.match(/^\$?([\d.,]+)\s*([KMB])$/i);
      if (m) {
        let num = parseFloat(m[1].replace(/,/g, ""));
        const unit = m[2].toUpperCase();
        if (unit === "K") num *= 1_000;
        if (unit === "M") num *= 1_000_000;
        if (unit === "B") num *= 1_000_000_000;
        return Math.round(num).toString();
      }

      // Fallback: strip $ and commas
      return v.replace(/[$,]/g, "");
    }

    // ✅ Build CSV with deterministic column order
    let csv = headers.join(",") + "\n";

    for (const r of rows) {
      const line = headers
        .map(h => {
          let val = r[h] || "";
          if (h === "Market Value") val = normalizeMarketValue(val);
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(",");
      csv += line + "\n";
    }

    const filename = `data/SchwabHoldings-${ticker}.csv`;
    fs.writeFileSync(filename, csv, "utf8");
    console.log(`Wrote ${filename}`);

    await upload(filename, "schwab");
  }
}

updateSchwabHoldings().catch(err => {
  console.error("updateSchwabHoldings failed:", err);
});