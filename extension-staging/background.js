chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({
      url: ["http://localhost:3001/*", "http://127.0.0.1:3001/*"],
    });
    for (const tab of tabs) {
      if (typeof tab.id === "number") {
        chrome.scripting
          .executeScript({
            target: { tabId: tab.id },
            files: ["localhost_bridge.js"],
          })
          .catch(() => {
            // Ignore tabs that cannot be scripted (e.g., closed or error pages).
          });
      }
    }
  } catch {
    // Ignore if tabs API is unavailable.
  }
});
