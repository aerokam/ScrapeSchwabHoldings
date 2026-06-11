import { fetch, Agent } from "undici";

async function test() {
  const url = "https://www.schwabassetmanagement.com/allholdings/SCHP";

  console.log("Fetching:", url);

  let response;
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
          "(KHTML, like Gecko) Chrome/118.0.5993.117 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      },
      dispatcher: new Agent({
        connect: {
          alpnProtocols: ["h2", "http/1.1"],
          maxCachedSessions: 0,
          tls: {
            minVersion: "TLSv1.2",
            maxVersion: "TLSv1.3",
            rejectUnauthorized: true
          }
        }
      })
    });
  } catch (err) {
    console.error("UNDICI ERROR:", err);
    return;
  }

  console.log("STATUS:", response.status);
  console.log("HEADERS:", Object.fromEntries(response.headers));

  if (response.status === 200) {
    const html = await response.text();
    console.log("HTML length:", html.length);
  } else {
    console.log("Non-200 response.");
  }
}

test();