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
    // 2 requests per check: real totals + top linking domains (one row per website).
    const isDomain = scope === "domain";
    const [metrics, data] = await Promise.all([
      mozRequest("data.site.metrics.fetch", { site_query: { query: target, scope } }).catch(() => null),
      mozRequest("data.site.linking-domain.list", {
        site_query: { query: target, scope },
        options: { sort: "source_domain_authority", filters: ["external"] },
        offset: { limit: LIMIT }
      })
    ]);

    links = (data.linking_domains || []).map((d) => {
      const sm = d.site_metrics || {};
      const total = Number(d.targeted_pages) || 0;
      const nf = Number(d.targeted_nofollow_pages) || 0;
      return {
        sourceDomain: sm.root_domain || sm.subdomain || sm.page || "",
        sourceDA: sm.domain_authority ?? "",
        linkCount: total,
        nofollowCount: nf,
        nofollow: total > 0 && nf >= total
      };
    });
    links.sort((a, b) => (Number(b.sourceDA) || 0) - (Number(a.sourceDA) || 0));

    const m = metrics?.site_metrics || {};
    const fmt = (n) => (n == null ? "–" : Number(n).toLocaleString());
    $("da").textContent = m.domain_authority ?? "–";
    $("total").textContent = fmt(isDomain ? m.external_pages_to_root_domain : m.external_pages_to_page);
    $("dofollow").textContent = fmt(isDomain ? m.root_domains_to_root_domain : m.root_domains_to_page);
    $("summary").classList.remove("hidden");
    $("filters").classList.remove("hidden");

    if (!links.length) setStatus("No backlinks found in Moz's index for this target yet.");
    else setStatus(`Top ${links.length} linking websites by Domain Authority.`);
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
    .filter((l) => !q || l.sourceDomain.toLowerCase().includes(q))
    .forEach((l) => {
      const li = document.createElement("li");

      const top = document.createElement("div");
      top.className = "top";
      const a = document.createElement("a");
      a.href = "https://" + l.sourceDomain.replace(/^https?:\/\//, "");
      a.target = "_blank";
      a.textContent = l.sourceDomain;
      const badge = document.createElement("span");
      badge.className = "badge " + (l.nofollow ? "nofollow" : "dofollow");
      badge.textContent = l.nofollow ? "nofollow" : "dofollow";
      top.append(a, badge);

      const info = document.createElement("div");
      info.className = "anchor";
      info.textContent = `${l.linkCount.toLocaleString()} link${l.linkCount === 1 ? "" : "s"} to your site` +
        (l.nofollowCount ? ` (${l.nofollowCount.toLocaleString()} nofollow)` : "");

      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = `Domain Authority ${l.sourceDA === "" ? "?" : l.sourceDA}`;

      li.append(top, info, meta);
      list.appendChild(li);
    });
}

function exportCsv() {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [["Linking Domain", "Domain Authority", "Links To Site", "Nofollow Links", "Type"]];
  links.forEach((l) => rows.push([l.sourceDomain, l.sourceDA, l.linkCount, l.nofollowCount, l.nofollow ? "nofollow" : "dofollow"]));
  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  const name = $("domain").value.trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].replace(/[^a-z0-9.-]/gi, "") || "site";
  a.download = `backlinks-${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
