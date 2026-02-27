const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const AXIE_GRAPHQL_ENDPOINT =
  "https://api-gateway.skymavis.com/graphql/axie-marketplace";

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/axies", async (req, res) => {
  try {
    const { addresses } = req.body;
    if (!Array.isArray(addresses) || addresses.length === 0) {
      return res
        .status(400)
        .json({ error: "addresses must be a non-empty array" });
    }

    const results = [];

    for (let i = 0; i < addresses.length; i++) {
      const roninAddress = String(addresses[i] || "").trim();
      if (!roninAddress) continue;

      try {
        const ids = await fetchAxieIdsForOwner(roninAddress);
        results.push({ address: roninAddress, axieIds: ids, error: null });
      } catch (err) {
        results.push({
          address: roninAddress,
          axieIds: [],
          error: err.message || String(err),
        });
      }
    }

    res.json({ results });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Internal server error" });
  }
});

async function fetchAxieIdsForOwner(roninAddress) {
  let ethAddress = roninAddress.trim();
  if (ethAddress.startsWith("ronin:")) {
    ethAddress = "0x" + ethAddress.slice("ronin:".length);
  }

  const query = `
    query GetAxiesByOwner($owner: String!, $from: Int!, $size: Int!) {
      axies(owner: $owner, from: $from, size: $size) {
        total
        results {
          id
        }
      }
    }
  `;

  const pageSize = 200;
  let from = 0;
  let total = null;
  const ids = [];

  while (true) {
    const variables = { owner: ethAddress, from, size: pageSize };
    const body = JSON.stringify({ query, variables });

    const res = await fetch(AXIE_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.RONIN_API_KEY,
      },
      body,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data.errors && data.errors.length) {
      throw new Error(data.errors.map(e => e.message).join("; "));
    }

    const axies = data.data && data.data.axies;
    if (!axies) break;

    if (total === null) total = axies.total || 0;

    const results = axies.results || [];
    for (const a of results) {
      if (a && a.id != null) {
        ids.push(String(a.id));
      }
    }

    from += results.length;
    if (from >= total || results.length === 0) {
      break;
    }
  }

  return ids;
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
