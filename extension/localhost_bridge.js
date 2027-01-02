(() => {
  function announceVersion() {
    try {
      const version = chrome.runtime.getManifest().version || "1.1.0";
      document.documentElement.dataset.careergraphExtensionVersion = version;
      window.dispatchEvent(
        new CustomEvent("careergraph:extension-ready", { detail: { version } }),
      );
    } catch {
      // Ignore if extension context was invalidated after reload.
    }
  }

  announceVersion();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      announceVersion();
    }
  });
})();
