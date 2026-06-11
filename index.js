import express from "express";
import puppeteer from "puppeteer"; // use full puppeteer
import { JSDOM } from "jsdom";

// CHANGE 1: Get the port from the environment variable, or default to 8080.
const PORT = process.env.PORT || 8080;
const app = express();

// Add this route for testing
app.get('/', (req, res) => {
  res.send('Container is alive 🚀');
});

app.get("/scrape", async (req, res) => {
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--disable-gpu",
      ],
    });

    const page = await browser.newPage();

    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/118.0.5993.117 Safari/537.36"
    );
    await page.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9",
    });

    console.log("Navigating to: https://www.schwabassetmanagement.com/allholdings/SCHP");
    await page.goto("https://www.schwabassetmanagement.com/allholdings/SCHP", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    const html = await page.content();

    if (html.includes("Access Denied")) {
      return res.json({ status: "blocked", message: "Access Denied detected in page HTML" });
    }

    // Extract the as-of date section before parsing holdings
  const asOfMatch = /class="view__header--as-of-date"[^>]*>([\s\S]*?)<\/[^>]+>/.exec(html);
  let asOfText = null;
  if (asOfMatch) {
    asOfText = asOfMatch[1].replace(/\s+/g, ' ').trim();
    console.log("Matched as-of block:", asOfMatch[0]);
    console.log("Extracted asOfText:", asOfText);
  } else {
    console.log("No as-of block found in HTML");
  }
    // Parse each fund's <div class="product-table-mobile-list__data"> block
    const holdings = [];
    const fundRegex = /<div id="fund-\d+" class="product-table-mobile-list__data"[^>]*>([\s\S]*?)<\/div>/g;
    let match;
    while ((match = fundRegex.exec(html)) !== null) {
        const fundHtml = match[1];

        // Extract dt/dd pairs inside the fund block
        const data = {};
        const dlRegex = /<dl>([\s\S]*?)<\/dl>/g;
        let dlMatch;
        while ((dlMatch = dlRegex.exec(fundHtml)) !== null) {
            const dtMatch = /<dt>([\s\S]*?)<\/dt>/.exec(dlMatch[1]);
            const ddMatch = /<dd>([\s\S]*?)<\/dd>/.exec(dlMatch[1]);
            if (dtMatch && ddMatch) {
            const key = dtMatch[1].replace(/\s+/g, ' ').trim();
            const value = ddMatch[1].replace(/\s+/g, ' ').trim();
            data[key] = value;
            }
        }

        // Optionally include the fund name from the preceding <h3> tag
        const nameMatch = /<h3 class="accordion-title"[^>]*>\s*([\s\S]*?)\s*<\/h3>/.exec(fundHtml);
        if (nameMatch) {
            data["name"] = nameMatch[1].replace(/\s+/g, ' ').trim();
        }

        holdings.push(data);
    }

    // Send JSON response
    res.json({
      status: "success",
      count: holdings.length,
      asOfText,   // <-- new field
      holdings
    });

  } catch (err) {
    console.error("Error during scraping:", err);
    res.status(500).json({ status: "error", message: err.message });
  } finally {
    if (browser) await browser.close();
  }
});

app.listen(PORT, () => {
  console.log(`Holdings scraper running on port ${PORT}`);
});
