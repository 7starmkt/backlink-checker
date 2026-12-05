document.addEventListener("DOMContentLoaded", async () => {
  const { mozToken = "" } = await chrome.storage.sync.get(["mozToken"]);
  document.getElementById("mozToken").value = mozToken;

  document.getElementById("save").addEventListener("click", async () => {
    await chrome.storage.sync.set({ mozToken: document.getElementById("mozToken").value.trim() });
    const s = document.getElementById("saved");
    s.textContent = "Saved ✓";
    setTimeout(() => (s.textContent = ""), 2000);
  });
});
