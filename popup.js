const API = "https://api.moz.com/jsonrpc";
const LIMIT = 10; // rows per check; raise if you have a paid Moz plan
const $ = (id) => document.getElementById(id);

let links = [];

document.addEventListener("DOMContentLoaded", async () => {
  $("settings").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  $("check").addEventListener("click", run);
  $("domain").addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  $("search").addEventListener("input", render);
  $("followFilter").addEventListener("change", render);
  $("export").addEventListener("click", exportCsv);

  // Pre-fill with the site in the current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const url = new URL(tab.url);
    if (url.protocol.startsWith("http")) {
      $("domain").value = url.hostname.replace(/^www\./, "");
      $("domain").dataset.pageUrl = url.href;
    }
  } catch (_) {}

  const { mozToken } = await chrome.storage.sync.get(["mozToken"]);
  if (!mozToken) {
    setStatus("Add your free Moz API token in Settings (⚙) to get started.", true);
  }
});

function setStatus(msg, isError = false) {
  $("status").textContent = msg;
  $("status").className = "status" + (isError ? " error" : "");
}

async function mozRequest(method, data) {
  const { mozToken } = await chrome.storage.sync.get(["mozToken"]);
  if (!mozToken) throw new Error("Add your Moz API token in Settings (⚙) first.");

  let res;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: { "x-moz-token": mozToken, "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method, params: { data } })
    });
  } catch (_) {
    throw new Error("Couldn't reach Moz. Check your internet connection and try again.");
  }
  if (res.status === 401 || res.status === 403) throw new Error("Moz rejected the API token. Check it in Settings.");
  if (res.status === 429) throw new Error("Moz rate limit or monthly quota reached. Try again later.");
  if (!res.ok) throw new Error(`Moz API error (${res.status}).`);
  const json = await res.json();
  if (json.error) {
    const msg = json.error.message || "Unknown error";
    if (/quota|limit|rate/i.test(msg)) throw new Error("Moz monthly quota or rate limit reached. " + msg);
    if (/token|auth|unauthori/i.test(msg)) throw new Error("Moz rejected the API token. Check it in Settings.");
    throw new Error("Moz API error: " + msg);
  }
  return json.result || {};
}

async function run() {
  const scope = $("scope").value; // "domain" or "url"
  let target = $("domain").value.trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  if (!target) return setStatus("Enter a website.", true);
  const tabHost = $("domain").dataset.pageUrl ? new URL($("domain").dataset.pageUrl).hostname.replace(/^www\./, "") : "";
  if (scope === "url" && tabHost && target === tabHost) {
    target = $("domain").dataset.pageUrl.replace(/^https?:\/\//, "");
  } else if (scope === "domain") {
    target = target.split("/")[0];
  }

  $("check").disabled = true;
  setStatus("Checking backlinks…");
  $("results").innerHTML = "";

  try {
    // One request per check to save free-plan quota. Domain Authority comes from the target metrics in the same response.
    const data = await mozRequest("data.site.link.list", {
      site_query: { query: target, scope },
      options: { filters: ["external"] },
      offset: { limit: LIMIT }
    });

    let da = "–";
    links = (data.links || []).map((r) => {
      const src = r.source_site_metrics || {};
      const tgt = r.target_site_metrics || {};
      if (da === "–" && tgt.domain_authority != null) da = tgt.domain_authority;
      return {
        sourcePage: src.page || "",
        sourceDomain: src.root_domain || src.subdomain || "",
        sourceDA: src.domain_authority ?? "",
        targetPage: tgt.page || "",
        anchor: r.anchor_text || "",
        nofollow: r.nofollow === true
      };
    });
    links.sort((a, b) => (Number(b.sourceDA) || 0) - (Number(a.sourceDA) || 0));

    $("da").textContent = da;
    $("total").textContent = links.length;
    $("dofollow").textContent = links.filter((l) => !l.nofollow).length;
    $("summary").classList.remove("hidden");
    $("filters").classList.remove("hidden");

    if (!links.length) setStatus("No backlinks found in Moz's index for this target yet.");
    else setStatus(`Showing ${links.length} backlinks (free plan: ${LIMIT} per check to save quota).`);
    render();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $("check").disabled = false;
  }
}

function render() {
  const q = $("search").value.toLowerCase();
  const f = $("followFilter").value;
  const list = $("results");
  list.innerHTML = "";

  links
    .filter((l) => f === "all" || (f === "nofollow") === l.nofollow)
    .filter((l) => !q || `${l.sourcePage} ${l.sourceDomain} ${l.anchor}`.toLowerCase().includes(q))
    .forEach((l) => {
      const li = document.createElement("li");

      const top = document.createElement("div");
      top.className = "top";
      const a = document.createElement("a");
      a.href = "https://" + l.sourcePage.replace(/^https?:\/\//, "");
      a.target = "_blank";
      a.textContent = l.sourceDomain || l.sourcePage;
      const badge = document.createElement("span");
      badge.className = "badge " + (l.nofollow ? "nofollow" : "dofollow");
      badge.textContent = l.nofollow ? "nofollow" : "dofollow";
      top.append(a, badge);

      const anchor = document.createElement("div");
      anchor.className = "anchor";
      anchor.textContent = l.anchor ? `Anchor: "${l.anchor}"` : "Anchor: (image or empty)";

      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = `DA ${l.sourceDA || "?"} · ${l.sourcePage} → ${l.targetPage}`;

      li.append(top, anchor, meta);
      list.appendChild(li);
    });
}

function exportCsv() {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [["Source Domain", "Source Page", "Source DA", "Anchor Text", "Target Page", "Type"]];
  links.forEach((l) => rows.push([l.sourceDomain, l.sourcePage, l.sourceDA, l.anchor, l.targetPage, l.nofollow ? "nofollow" : "dofollow"]));
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  const name = $("domain").value.trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].replace(/[^a-z0-9.-]/gi, "") || "site";
  a.download = `backlinks-${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
