const API = "https://lsapi.seomoz.com/v2";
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

  const { accessId, secretKey } = await chrome.storage.sync.get(["accessId", "secretKey"]);
  if (!accessId || !secretKey) {
    setStatus("Add your free Moz API key in Settings (⚙) to get started.", true);
  }
});

function setStatus(msg, isError = false) {
  $("status").textContent = msg;
  $("status").className = "status" + (isError ? " error" : "");
}

async function mozRequest(endpoint, body) {
  const { accessId, secretKey } = await chrome.storage.sync.get(["accessId", "secretKey"]);
  if (!accessId || !secretKey) throw new Error("Add your Moz API key in Settings (⚙) first.");

  let res;
  try {
    res = await fetch(`${API}/${endpoint}`, {
    method: "POST",
    headers: {
      "Authorization": "Basic " + btoa(`${accessId}:${secretKey}`),
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
    });
  } catch (_) {
    throw new Error("Couldn't reach Moz. Check your internet connection and try again.");
  }
  if (res.status === 401) throw new Error("Moz rejected the API key. Check it in Settings.");
  if (res.status === 429) throw new Error("Moz rate limit or monthly quota reached. Try again later.");
  if (!res.ok) throw new Error(`Moz API error (${res.status}).`);
  return res.json();
}

async function run() {
  const scope = $("scope").value;
  let target = $("domain").value.trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  if (!target) return setStatus("Enter a website.", true);
  const tabHost = $("domain").dataset.pageUrl ? new URL($("domain").dataset.pageUrl).hostname.replace(/^www\./, "") : "";
  if (scope === "page" && tabHost && target === tabHost) {
    target = $("domain").dataset.pageUrl.replace(/^https?:\/\//, "");
  } else if (scope === "root_domain") {
    target = target.split("/")[0] + "/";
  }

  $("check").disabled = true;
  setStatus("Checking backlinks…");
  $("results").innerHTML = "";

  try {
    const [metrics, linkData] = await Promise.all([
      mozRequest("url_metrics", { targets: [target] }).catch(() => null),
      mozRequest("links", {
        target,
        target_scope: scope,
        sort: "source_domain_authority",
        filter: "external",
        limit: 50
      })
    ]);

    const m = metrics?.results?.[0] || {};
    links = (linkData.results || []).map((r) => {
      const src = r.source || {};
      const tgt = r.target || {};
      const nofollow = r.nofollow === true || (Array.isArray(r.attributes) && r.attributes.includes("nofollow"));
      return {
        sourcePage: src.page || src.url || "",
        sourceDomain: src.root_domain || src.subdomain || "",
        sourceDA: src.domain_authority ?? "",
        targetPage: tgt.page || tgt.url || "",
        anchor: r.anchor_text || "",
        nofollow
      };
    });

    $("da").textContent = m.domain_authority ?? "–";
    $("total").textContent = links.length;
    $("dofollow").textContent = links.filter((l) => !l.nofollow).length;
    $("summary").classList.remove("hidden");
    $("filters").classList.remove("hidden");

    if (!links.length) setStatus("No backlinks found in Moz's index for this target yet.");
    else setStatus(`Top ${links.length} backlinks by linking site authority.`);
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
