document.addEventListener("DOMContentLoaded", async () => {
  const { accessId = "", secretKey = "" } = await chrome.storage.sync.get(["accessId", "secretKey"]);
  document.getElementById("accessId").value = accessId;
  document.getElementById("secretKey").value = secretKey;

  document.getElementById("save").addEventListener("click", async () => {
    await chrome.storage.sync.set({
      accessId: document.getElementById("accessId").value.trim(),
      secretKey: document.getElementById("secretKey").value.trim()
    });
    const s = document.getElementById("saved");
    s.textContent = "Saved ✓";
    setTimeout(() => (s.textContent = ""), 2000);
  });
});
