/* ==========================================================================
   CareerGraph Sprint 10 Interactive Prototype Runtime (Zero-Build Vanilla JS)
   Works 100% offline via file:// | Zero network calls | Zero ES modules
   ========================================================================== */

(function () {
  "use strict";

  var BRAND_SVGS = window.CG_BRAND_SVGS;
  var UI = window.CG_UI_ICONS;
  var VARIANTS = window.CG_VARIANTS;
  var ICON_PACKS = window.CG_ICON_PACKS;
  var I18N = window.CG_I18N;
  var FX = window.CG_FIXTURES;

  var state = {
    variant: "v1",
    iconMode: "auto", // "auto" or "i1".."i5"
    viewport: "desktop", // desktop | tablet | mobile | extension | icons
    simState: "default", // default | loading | empty | error | stress
    theme: "light",
    locale: "en",
    route: "overview", // overview | onboarding | jobs | batches | delivery | tracker | memory | settings
    harnessCollapsed: false,
    sidebarCollapsed: false,
    mobileMenuOpen: false,
    profileOpen: false,

    // Profile Defaults & CG-011d Update State
    defaultTailoring: "balanced", // conservative | balanced | aggressive
    defaultCvLang: "auto", // auto | en | pt-BR
    autoCheckUpdates: true,
    updateAvailable: true,
    checkingUpdate: false,
    lastCheckedTs: "2026-12-22 14:45:10 -03",
    copiedKey: "",
    vaultUnlocked: true,
    ollamaFallback: true,

    // Onboarding
    obStep: 1,
    obCvLoaded: true,
    obGapInput: "",
    obGapSaved: false,
    obConflictChoice: "",

    // Jobs
    activeJobId: "workday",
    jobUrlInput: FX.jobs[0].url,
    jobUrlError: "",
    manualPasteText: "",
    tailoringLevel: "balanced",
    tailorRunning: false,
    tailorDone: false,

    // Batches
    batchJobs: JSON.parse(JSON.stringify(FX.batchJobs)),
    hitlInput: "",
    hitlResolved: false,
    sseLogs: [
      "14:40:02 -03 [SSE] batch.started id=b-4920 total=10 pool_reset=true",
      "14:41:18 -03 [SSE] job.completed idx=1 company=Stripe score=92",
      "14:42:34 -03 [SSE] job.completed idx=2 company=Linear score=89",
      "14:43:51 -03 [SSE] job.completed idx=3 company=Datadog score=91",
      "14:44:15 -03 [SSE] job.hitl_paused idx=4 company=MercadoLivre reason=novel_skill"
    ],

    // Delivery
    deliveryTab: "scorecard", // scorecard | diff | machine | outreach
    showLineDiff: false,
    outreachLang: "en",
    humanizerRunCount: 1,

    // Tracker
    trackerView: "table", // table | kanban
    trackerSearch: "",
    trackerStatusFilter: "all",
    trackerItems: JSON.parse(JSON.stringify(FX.trackerItems)),

    // Memory
    ragFacts: JSON.parse(JSON.stringify(FX.ragFacts)),
    memSearch: "",
    memSearchMode: "keyword",
    memCategory: "All",
    memImportMode: "merge",
    factModal: null, // { mode: "add"|"edit", id, category, text, error }

    // Settings
    keyHealth: JSON.parse(JSON.stringify(FX.keyHealth)),
    agentRouting: {
      agent0: "gemini-3.5-flash-lite",
      agent1: "gemini-3.5-flash-lite",
      agent2: "claude-sonnet-5-5",
      agent3: "gpt-6-luna",
      agent4: "gemini-3.5-flash-lite"
    },
    newKeyInput: "",

    // Extension Popup
    extPreset: "workday", // workday | gupy | linkedin | offline
    extTitle: FX.jobs[0].title,
    extCompany: FX.jobs[0].company,
    extLocation: FX.jobs[0].location,
    extSaved: false,

    toastTimer: null,
    toastText: ""
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function t(key) {
    var dict = I18N[state.locale] || I18N.en;
    var val = dict[key] !== undefined ? dict[key] : (I18N.en[key] || key);
    if (state.simState === "stress" && typeof val === "string" && val.length > 10 && val.length < 95 && key.indexOf("rh") !== 0 && key.indexOf("surf") !== 0) {
      return val + (state.locale === "pt-BR" ? " (estresse de expansao i18n +30%)" : " (extended stress copy +30%)");
    }
    return val;
  }

  function activeIconId() {
    return state.iconMode === "auto" ? VARIANTS[state.variant].defaultIcon : state.iconMode;
  }

  function brandMark(size) {
    var id = activeIconId();
    return BRAND_SVGS[id] ? BRAND_SVGS[id](size) : BRAND_SVGS.i1(size);
  }

  function nowLocalStamp() {
    var d = new Date();
    function pad(n) { return n < 10 ? "0" + n : "" + n; }
    return (
      d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " +
      pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) + " -03"
    );
  }

  function showToast(msg) {
    state.toastText = msg;
    var shelf = document.getElementById("toast-shelf");
    if (shelf) {
      shelf.innerHTML = '<div class="toast-pill" role="status" aria-live="polite">' + UI.check + "<span>" + esc(msg) + "</span></div>";
    }
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toastText = "";
      var s = document.getElementById("toast-shelf");
      if (s) s.innerHTML = "";
    }, 2600);
  }

  function copyText(text, keyId, toastMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () {});
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
    }
    state.copiedKey = keyId;
    render();
    showToast(toastMsg || t("cmdCopiedToast"));
    setTimeout(function () {
      if (state.copiedKey === keyId) {
        state.copiedKey = "";
        render();
      }
    }, 1800);
  }

  function totalRagFactsCount() {
    return 36 + state.ragFacts.length;
  }

  var ROUTE_META = [
    { id: "overview", path: "/", labelKey: "navOverview", icon: "activity", group: "workspace", primary: true },
    { id: "onboarding", path: "/onboarding", labelKey: "navOnboarding", icon: "compass", group: "workspace", primary: false },
    { id: "jobs", path: "/jobs", labelKey: "navJobs", icon: "briefcase", group: "workspace", primary: true },
    { id: "batches", path: "/batches", labelKey: "navBatches", icon: "layers", group: "workspace", primary: true },
    { id: "delivery", path: "/delivery", labelKey: "navDelivery", icon: "fileCheck", group: "intel", primary: false },
    { id: "tracker", path: "/tracker", labelKey: "navTracker", icon: "kanban", group: "intel", primary: true },
    { id: "memory", path: "/memory", labelKey: "navMemory", icon: "database", group: "intel", primary: true },
    { id: "settings", path: "/settings", labelKey: "navSettings", icon: "sliders", group: "system", primary: false }
  ];

  function getRouteMeta(id) {
    for (var i = 0; i < ROUTE_META.length; i++) {
      if (ROUTE_META[i].id === id) return ROUTE_META[i];
    }
    return ROUTE_META[0];
  }

  /* ========================================================================
     1. Review Harness Toolbar
     ======================================================================== */
  function renderHarness() {
    var harness = document.getElementById("review-harness");
    var fab = document.getElementById("rh-show-fab");
    if (!harness || !fab) return;

    harness.className = "review-harness" + (state.harnessCollapsed ? " collapsed" : "");
    fab.className = "rh-show-fab" + (state.harnessCollapsed ? " visible" : "");
    fab.innerHTML = UI.sliders + "<span>" + esc(t("rhShow")) + "</span>";

    var vButtons = ["v1", "v2", "v3", "v4", "v5"].map(function (vid) {
      return '<button type="button" class="rh-btn' + (state.variant === vid ? " active" : "") + '" data-action="set-variant" data-val="' + vid + '">' + esc(VARIANTS[vid].short) + "</button>";
    }).join("");

    var iconButtons = '<button type="button" class="rh-btn' + (state.iconMode === "auto" ? " active" : "") + '" data-action="set-icon" data-val="auto">' + esc(t("rhAuto")) + "</button>" +
      ICON_PACKS.map(function (ip) {
        return '<button type="button" class="rh-btn' + (state.iconMode === ip.id ? " active" : "") + '" data-action="set-icon" data-val="' + ip.id + '">' + ip.id + "</button>";
      }).join("");

    var surfaces = [
      { id: "desktop", key: "surfDesktop" },
      { id: "tablet", key: "surfTablet" },
      { id: "mobile", key: "surfMobile" },
      { id: "extension", key: "surfExt" },
      { id: "icons", key: "surfIcons" }
    ];
    var surfButtons = surfaces.map(function (s) {
      return '<button type="button" class="rh-btn' + (state.viewport === s.id ? " active" : "") + '" data-action="set-viewport" data-val="' + s.id + '">' + esc(t(s.key)) + "</button>";
    }).join("");

    var states = [
      { id: "default", key: "stDefault" },
      { id: "loading", key: "stLoading" },
      { id: "empty", key: "stEmpty" },
      { id: "error", key: "stError" },
      { id: "stress", key: "stStress" }
    ];
    var stButtons = states.map(function (st) {
      return '<button type="button" class="rh-btn' + (state.simState === st.id ? " active" : "") + '" data-action="set-sim" data-val="' + st.id + '">' + esc(t(st.key)) + "</button>";
    }).join("");

    var routeButtons = ROUTE_META.map(function (r) {
      var isActive = state.viewport !== "extension" && state.viewport !== "icons" && state.route === r.id;
      return '<button type="button" class="rh-btn' + (isActive ? " active" : "") + '" data-action="nav-route" data-val="' + r.id + '">' + esc(r.path) + "</button>";
    }).join("");

    var activeVar = VARIANTS[state.variant];
    harness.innerHTML =
      '<div class="rh-row">' +
        '<div class="rh-group"><span class="rh-label">' + esc(t("rhVariant")) + '</span><div class="rh-seg">' + vButtons + "</div></div>" +
        '<div class="rh-group"><span class="rh-label">' + esc(t("rhIcon")) + '</span><div class="rh-seg">' + iconButtons + "</div></div>" +
        '<div class="rh-group"><span class="rh-label">' + esc(t("rhSurface")) + '</span><div class="rh-seg">' + surfButtons + "</div></div>" +
        '<div class="rh-group"><span class="rh-label">' + esc(t("rhState")) + '</span><div class="rh-seg">' + stButtons + "</div></div>" +
        '<div class="rh-group">' +
          '<button type="button" class="rh-btn rh-toggle" data-action="toggle-theme">' + (state.theme === "dark" ? UI.sun : UI.moon) + " " + esc(state.theme === "dark" ? t("themeLight") : t("themeDark")) + "</button>" +
          '<button type="button" class="rh-btn rh-toggle" data-action="toggle-locale">' + UI.globe + " " + (state.locale === "en" ? "EN -> PT-BR" : "PT-BR -> EN") + "</button>" +
          '<button type="button" class="rh-btn rh-toggle' + (state.updateAvailable ? " is-on" : "") + '" data-action="toggle-update">' + esc(state.updateAvailable ? t("lblUpdateOn") : t("lblUpdateOff")) + "</button>" +
          '<button type="button" class="rh-btn rh-toggle" data-action="collapse-harness">' + esc(t("rhHide")) + "</button>" +
        "</div>" +
      "</div>" +
      '<div class="rh-row rh-row-secondary">' +
        '<div class="rh-tradeoff"><strong>' + esc(activeVar.name[state.locale]) + ":</strong> <span>" + esc(activeVar.tradeoff[state.locale]) + "</span></div>" +
        '<div class="rh-group"><span class="rh-label">' + esc(t("rhRoute")) + '</span><div class="rh-seg">' + routeButtons + "</div></div>" +
      "</div>";
  }

  /* ========================================================================
     2. Shared Utility Cluster + Profile / Default Rules Menu (Popover / Drawer)
     ======================================================================== */
  function renderUtilityCluster() {
    var needsAttention = state.updateAvailable || !state.vaultUnlocked;
    return (
      '<div class="util-cluster">' +
        '<button type="button" class="util-btn" data-action="toggle-theme" aria-label="' + esc(t("themeRow")) + '">' +
          (state.theme === "dark" ? UI.sun : UI.moon) +
          '<span>' + esc(state.theme === "dark" ? t("themeLight") : t("themeDark")) + "</span>" +
        "</button>" +
        '<button type="button" class="util-btn" data-action="toggle-locale" aria-label="' + esc(t("uiLangRow")) + '">' +
          UI.globe +
          '<span>' + (state.locale === "en" ? "EN" : "PT-BR") + "</span>" +
        "</button>" +
        '<button type="button" class="util-btn profile-trigger" data-action="toggle-profile" aria-expanded="' + (state.profileOpen ? "true" : "false") + '" aria-haspopup="dialog" aria-label="' + esc(t("profileTitle")) + '">' +
          '<span class="profile-avatar">LS</span>' +
          '<span>' + esc(t("profileBtn")) + "</span>" +
          '<span class="profile-dot status-dot ' + (needsAttention ? "warn" : "ok") + '" title="' + esc(needsAttention ? t("updateAvail") : t("upToDate")) + '"></span>' +
        "</button>" +
      "</div>"
    );
  }

  function renderProfileMenu() {
    if (!state.profileOpen) return "";
    var cmd = "git pull && docker compose up --build";
    var isCopied = state.copiedKey === "profile-cmd";
    return (
      '<div class="profile-backdrop" data-action="close-profile"></div>' +
      '<div class="profile-panel" role="dialog" aria-label="' + esc(t("profileTitle")) + '">' +
        '<div class="pp-section">' +
          '<div class="pp-heading"><span>' + esc(t("profileTitle")) + '</span><button type="button" class="btn btn-ghost btn-sm" data-action="close-profile" aria-label="' + esc(t("closeMenu")) + '">' + UI.close + "</button></div>" +
          '<div class="pp-readiness-row"><span class="muted">' + esc(t("vaultLabel")) + '</span><span class="badge ' + (state.vaultUnlocked ? "badge-success" : "badge-warning") + '">' + (state.vaultUnlocked ? UI.unlock : UI.lock) + " " + esc(state.vaultUnlocked ? t("vaultUnlocked") : t("vaultLocked")) + "</span></div>" +
          '<div class="pp-readiness-row"><span class="muted">' + esc(t("baseCvLabel")) + '</span><span class="badge badge-accent">' + esc(t("baseCvIndexed").replace("42", String(totalRagFactsCount()))) + "</span></div>" +
          '<div class="pp-readiness-row"><span class="muted">' + esc(t("activeLlmLabel")) + '</span><span class="small mono">' + esc(t("activeLlmValue")) + "</span></div>" +
        "</div>" +
        '<div class="pp-section">' +
          '<div class="pp-heading"><span>' + esc(t("defaultsHeading")) + "</span></div>" +
          '<div class="field"><label>' + esc(t("defaultTailoring")) + '</label><div class="seg-group">' +
            ["conservative", "balanced", "aggressive"].map(function (lvl) {
              var k = "tailor" + lvl.charAt(0).toUpperCase() + lvl.slice(1);
              return '<button type="button" class="seg-btn' + (state.defaultTailoring === lvl ? " active" : "") + '" data-action="set-default-tailor" data-val="' + lvl + '">' + esc(t(k)) + "</button>";
            }).join("") +
          "</div></div>" +
          '<div class="pp-control-row"><span>' + esc(t("defaultCvLang")) + '</span><div class="seg-group">' +
            [{ id: "auto", l: t("langAuto") }, { id: "en", l: "EN" }, { id: "pt-BR", l: "PT-BR" }].map(function (opt) {
              return '<button type="button" class="seg-btn' + (state.defaultCvLang === opt.id ? " active" : "") + '" data-action="set-default-cvlang" data-val="' + opt.id + '">' + esc(opt.l) + "</button>";
            }).join("") +
          "</div></div>" +
          '<div class="pp-control-row"><span>' + esc(t("themeRow")) + '</span><div class="seg-group">' +
            '<button type="button" class="seg-btn' + (state.theme === "light" ? " active" : "") + '" data-action="set-theme" data-val="light">' + esc(t("themeLight")) + "</button>" +
            '<button type="button" class="seg-btn' + (state.theme === "dark" ? " active" : "") + '" data-action="set-theme" data-val="dark">' + esc(t("themeDark")) + "</button>" +
          "</div></div>" +
          '<div class="pp-control-row"><span>' + esc(t("uiLangRow")) + '</span><div class="seg-group">' +
            '<button type="button" class="seg-btn' + (state.locale === "en" ? " active" : "") + '" data-action="set-locale" data-val="en">EN</button>' +
            '<button type="button" class="seg-btn' + (state.locale === "pt-BR" ? " active" : "") + '" data-action="set-locale" data-val="pt-BR">PT-BR</button>' +
          "</div></div>" +
          '<div class="pp-control-row"><span>' + esc(t("autoUpdateRow")) + '</span><button type="button" role="switch" aria-checked="' + (state.autoCheckUpdates ? "true" : "false") + '" class="switch-btn" data-action="toggle-autoupdate" aria-label="' + esc(t("autoUpdateRow")) + '"></button></div>' +
        "</div>" +
        '<div class="pp-section">' +
          '<div class="pp-heading"><span>' + esc(t("versionHeading")) + '</span><span class="badge ' + (state.updateAvailable ? "badge-warning" : "badge-success") + '">' + esc(state.updateAvailable ? t("updateAvail") + ": v0.11.0" : "v0.10.0 • " + t("upToDate")) + "</span></div>" +
          '<div class="cmd-bar"><code>' + esc(cmd) + '</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-key="profile-cmd">' + (isCopied ? UI.check + " " + esc(t("copied")) : UI.copy + " " + esc(t("copyCmd"))) + "</button></div>" +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-sm" data-action="check-update" ' + (state.checkingUpdate ? "disabled" : "") + ">" + UI.refresh + " " + esc(state.checkingUpdate ? t("checking") : t("checkNow")) + "</button>" +
            '<button type="button" class="btn btn-ghost btn-sm" data-action="release-notes">' + UI.external + " " + esc(t("releaseNotes")) + "</button>" +
          "</div>" +
          '<div class="muted mono" style="font-size:11px">' + esc(t("ovLastCheck")) + ": " + esc(state.lastCheckedTs) + "</div>" +
        "</div>" +
        '<div class="pp-section">' +
          '<div class="pp-heading"><span>' + esc(t("shortcutsHeading")) + "</span></div>" +
          '<div class="pp-links">' +
            '<button type="button" class="pp-link-btn" data-action="nav-route" data-val="onboarding">' + UI.compass + " " + esc(t("shortcutOnboarding")) + "</button>" +
            '<button type="button" class="pp-link-btn" data-action="nav-route" data-val="settings">' + UI.sliders + " " + esc(t("shortcutSettings")) + "</button>" +
            '<button type="button" class="pp-link-btn" data-action="nav-route" data-val="overview">' + UI.activity + " " + esc(t("shortcutStatus")) + "</button>" +
            '<button type="button" class="pp-link-btn" data-action="open-phoenix">' + UI.external + " " + esc(t("shortcutPhoenix")) + "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  /* ========================================================================
     3. Divergent Navigation Shells (v1, v2, v3, v4, v5)
     ======================================================================== */
  function renderMobileDrawer() {
    if (!state.mobileMenuOpen) return "";
    return '<nav class="mobile-drawer" aria-label="Mobile Navigation">' +
      ROUTE_META.map(function (r) {
        return '<button type="button" class="btn btn-sm' + (state.route === r.id ? " btn-primary" : "") + '" data-action="nav-route" data-val="' + r.id + '">' + UI[r.icon] + " " + esc(t(r.labelKey)) + "</button>";
      }).join("") +
    "</nav>";
  }

  function renderBrandLockup(size) {
    return '<button type="button" class="brand-btn" data-action="nav-route" data-val="overview">' +
      brandMark(size || 28) +
      '<span class="brand-wordmark">CareerGraph</span>' +
    "</button>";
  }

  function wrapInVariantShell(mainHtml) {
    var v = state.variant;
    var curRoute = getRouteMeta(state.route);
    var skipLink = '<a href="#main-region" class="sr-only">' + esc(t("skipMain")) + "</a>";

    // v2 Mission Control & v5 Split Workbench use Sidebar Rails
    if (v === "v2" || v === "v5") {
      var isCompact = state.sidebarCollapsed || (v === "v5" && state.sidebarCollapsed === false && false);
      // v5 starts compact 64px unless explicitly expanded via sidebarCollapsed toggle (repurposed cleanly)
      var collapsed = v === "v5" ? !state.sidebarCollapsed : state.sidebarCollapsed;
      var groups = [
        { id: "workspace", title: t("navGroupWorkspace") },
        { id: "intel", title: t("navGroupIntel") },
        { id: "system", title: t("navGroupSystem") }
      ];
      var navHtml = groups.map(function (g) {
        var items = ROUTE_META.filter(function (r) { return r.group === g.id; }).map(function (r) {
          return '<button type="button" class="side-btn' + (state.route === r.id ? " active" : "") + '" data-action="nav-route" data-val="' + r.id + '" title="' + esc(t(r.labelKey)) + '">' +
            UI[r.icon] + '<span class="side-label">' + esc(t(r.labelKey)) + "</span>" +
          "</button>";
        }).join("");
        return '<div><div class="sidebar-group-title">' + esc(g.title) + "</div>" + items + "</div>";
      }).join("");

      return (
        skipLink +
        '<div class="shell-root has-sidebar">' +
          '<aside class="sidebar-rail' + (collapsed ? " collapsed" : "") + '" aria-label="Workspace Navigation">' +
            '<div>' +
              '<div class="sidebar-top">' +
                renderBrandLockup(26) +
                '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-sidebar" aria-label="Toggle sidebar">' + UI.sidebar + "</button>" +
              "</div>" +
              '<nav class="sidebar-nav">' + navHtml + "</nav>" +
            "</div>" +
            '<div class="sidebar-footer">' +
              '<div style="display:flex;align-items:center;gap:7px"><span class="status-dot ' + (state.vaultUnlocked ? "ok" : "warn") + '"></span><span class="sidebar-footer-text">' + esc(state.vaultUnlocked ? t("lblVaultShortOk") : t("lblVaultShortLock")) + "</span></div>" +
              '<div style="display:flex;align-items:center;gap:7px"><span class="status-dot ok"></span><span class="sidebar-footer-text mono">Phoenix :6006</span></div>' +
              '<div style="display:flex;align-items:center;gap:7px"><span class="status-dot ' + (state.updateAvailable ? "warn" : "ok") + '"></span><span class="sidebar-footer-text mono">' + (state.updateAvailable ? "v0.10.0 -> v0.11.0" : "v0.10.0") + "</span></div>" +
            "</div>" +
          "</aside>" +
          '<div class="shell-main-col">' +
            '<header class="slim-topbar">' +
              '<div class="topbar-crumb">' +
                '<button type="button" class="util-btn mobile-menu-btn" data-action="toggle-mobile-menu" aria-label="Menu">' + UI.menu + "</button>" +
                '<span>' + esc(t(curRoute.labelKey)) + '</span>' +
                '<span class="mono-tag">' + esc(curRoute.path) + "</span>" +
              "</div>" +
              renderUtilityCluster() +
            "</header>" +
            renderMobileDrawer() +
            renderProfileMenu() +
            '<main id="main-region" class="main-content">' + mainHtml + "</main>" +
          "</div>" +
        "</div>"
      );
    }

    // v3 Studio Bento Floating Pill Nav
    if (v === "v3") {
      var v3Tabs = ROUTE_META.filter(function (r) { return r.primary; }).map(function (r) {
        return '<button type="button" class="v3-pill-btn' + (state.route === r.id ? " active" : "") + '" data-action="nav-route" data-val="' + r.id + '">' + UI[r.icon] + " " + esc(t(r.labelKey)) + "</button>";
      }).join("");
      return (
        skipLink +
        '<div class="shell-root">' +
          '<header class="v3-header">' +
            '<div class="v3-header-inner">' +
              '<div style="display:flex;align-items:center;gap:8px">' +
                '<button type="button" class="util-btn mobile-menu-btn" data-action="toggle-mobile-menu" aria-label="Menu">' + UI.menu + "</button>" +
                renderBrandLockup(30) +
              "</div>" +
              '<nav class="v3-pill-nav" aria-label="Primary Navigation">' + v3Tabs + "</nav>" +
              renderUtilityCluster() +
            "</div>" +
          "</header>" +
          renderMobileDrawer() +
          renderProfileMenu() +
          '<main id="main-region" class="main-content">' + mainHtml + "</main>" +
        "</div>"
      );
    }

    // v4 Swiss Grid Two-Tier Architectural Header
    if (v === "v4") {
      var v4Tabs = ROUTE_META.map(function (r) {
        return '<button type="button" class="v4-tab-btn' + (state.route === r.id ? " active" : "") + '" data-action="nav-route" data-val="' + r.id + '">' + esc(t(r.labelKey)) + "</button>";
      }).join("");
      return (
        skipLink +
        '<div class="shell-root">' +
          '<header class="v4-header">' +
            '<div class="v4-tier-top">' +
              '<div class="v4-tier-top-inner">' +
                '<div style="display:flex;align-items:center;gap:14px">' +
                  '<button type="button" class="util-btn mobile-menu-btn" data-action="toggle-mobile-menu" aria-label="Menu">' + UI.menu + "</button>" +
                  renderBrandLockup(24) +
                  '<div class="v4-status-strip">' +
                    '<span>VAULT: ' + (state.vaultUnlocked ? "AES-256 OK" : "LOCKED") + "</span>" +
                    '<span>RAG: ' + totalRagFactsCount() + " FACTS</span>" +
                    '<span>' + (state.updateAvailable ? "UPDATE: v0.11.0" : "BUILD: v0.10.0") + "</span>" +
                  "</div>" +
                "</div>" +
                renderUtilityCluster() +
              "</div>" +
            "</div>" +
            '<div class="v4-tier-tabs"><nav class="v4-tabs-inner" aria-label="Architectural Route Bar">' + v4Tabs + "</nav></div>" +
          "</header>" +
          renderMobileDrawer() +
          renderProfileMenu() +
          '<main id="main-region" class="main-content">' + mainHtml + "</main>" +
        "</div>"
      );
    }

    // Default v1 Editorial Ledger Single-Row Airy Top Nav
    var v1Tabs = ROUTE_META.filter(function (r) { return r.primary; }).map(function (r) {
      return '<button type="button" class="v1-nav-btn' + (state.route === r.id ? " active" : "") + '" data-action="nav-route" data-val="' + r.id + '">' + esc(t(r.labelKey)) + "</button>";
    }).join("");
    return (
      skipLink +
      '<div class="shell-root">' +
        '<header class="top-header">' +
          '<div class="top-header-inner">' +
            '<div style="display:flex;align-items:center;gap:10px">' +
              '<button type="button" class="util-btn mobile-menu-btn" data-action="toggle-mobile-menu" aria-label="Menu">' + UI.menu + "</button>" +
              renderBrandLockup(28) +
            "</div>" +
            '<nav class="v1-nav" aria-label="Primary Navigation">' + v1Tabs + "</nav>" +
            renderUtilityCluster() +
          "</div>" +
        "</header>" +
        renderMobileDrawer() +
        renderProfileMenu() +
        '<main id="main-region" class="main-content">' + mainHtml + "</main>" +
      "</div>"
    );
  }

  /* ========================================================================
     4. Review State Overlays (Loading CLS=0 / Empty / Error)
     ======================================================================== */
  function renderStateOverride() {
    if (state.simState === "loading") {
      return (
        '<div class="page-head"><div><span class="skel" style="width:160px;height:14px;margin-bottom:8px"></span><span class="skel" style="width:320px;height:30px"></span></div><span class="skel" style="width:140px;height:36px"></span></div>' +
        '<div class="grid-4">' +
          [1, 2, 3, 4].map(function () {
            return '<div class="card"><span class="skel" style="width:90px;height:12px;margin-bottom:12px"></span><span class="skel" style="width:120px;height:26px;margin-bottom:10px"></span><span class="skel" style="width:140px;height:12px"></span></div>';
          }).join("") +
        "</div>" +
        '<div class="grid-2">' +
          '<div class="card"><span class="skel" style="width:200px;height:18px;margin-bottom:16px"></span><span class="skel" style="width:100%;height:74px;margin-bottom:12px"></span><span class="skel" style="width:60%;height:34px"></span></div>' +
          '<div class="card"><span class="skel" style="width:180px;height:18px;margin-bottom:16px"></span><span class="skel" style="width:100%;height:74px;margin-bottom:12px"></span><span class="skel" style="width:45%;height:34px"></span></div>' +
        "</div>"
      );
    }
    if (state.simState === "empty") {
      return (
        '<div class="card" style="text-align:center;padding:48px 24px;max-width:560px;margin:24px auto">' +
          '<div style="display:inline-flex;padding:12px;border-radius:9999px;background:var(--bg-surface-subtle);color:var(--text-muted);margin-bottom:14px">' + UI.database + "</div>" +
          '<h2 style="margin:0 0 8px;font-size:19px">' + esc(t("emptyTitle")) + "</h2>" +
          '<p class="muted" style="margin:0 0 20px">' + esc(t("emptyDesc")) + "</p>" +
          '<button type="button" class="btn btn-primary" data-action="empty-cta">' + UI.compass + " " + esc(t("emptyCta")) + "</button>" +
        "</div>"
      );
    }
    if (state.simState === "error") {
      return (
        '<div class="callout callout-danger" style="max-width:620px;margin:24px auto;padding:24px">' +
          '<div style="display:flex;align-items:center;gap:10px;color:var(--status-danger);font-weight:700;font-size:16px">' + UI.alert + " " + esc(t("errorTitle")) + "</div>" +
          '<p style="margin:0;font-size:14px">' + esc(t("errorDesc")) + "</p>" +
          '<div><button type="button" class="btn btn-primary" data-action="retry-error">' + UI.refresh + " " + esc(t("errorCta")) + "</button></div>" +
        "</div>"
      );
    }
    return null;
  }

  /* ========================================================================
     5. All 8 Real CareerGraph Web UI Routes
     ======================================================================== */
  function renderOverview() {
    var cmd = "git pull && docker compose up --build";
    var isCopied = state.copiedKey === "ov-cmd";
    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("ovKicker")) + '</div><h1 class="page-title">' + esc(t("ovTitle")) + '</h1><p class="page-subtitle">' + esc(t("ovSub")) + "</p></div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn" data-action="open-phoenix">' + UI.external + " " + esc(t("ovOpenTraces")) + "</button>" +
          '<button type="button" class="btn btn-primary" data-action="nav-route" data-val="jobs">' + UI.briefcase + " " + esc(t("navJobs")) + "</button>" +
        "</div>" +
      "</div>" +
      '<div class="grid-4">' +
        '<div class="card"><div class="muted">' + esc(t("ovBackend")) + '</div><div class="metric-val" style="margin:8px 0 4px;color:var(--status-success)">' + esc(t("ovBackendVal")) + '</div><div class="muted mono">' + esc(t("ovBackendMeta")) + "</div></div>" +
        '<div class="card"><div class="muted">' + esc(t("ovPg")) + '</div><div class="metric-val" style="margin:8px 0 4px">' + esc(t("ovPgVal")) + '</div><div class="muted mono">' + esc(t("ovPgMeta")) + "</div></div>" +
        '<div class="card"><div class="muted">' + esc(t("ovVec")) + '</div><div class="metric-val" style="margin:8px 0 4px">' + esc(t("ovVecVal")) + '</div><div class="muted mono">' + esc(t("ovVecMeta").replace("42", String(totalRagFactsCount()))) + "</div></div>" +
        '<div class="card"><div class="muted">' + esc(t("ovPhoenix")) + '</div><div class="metric-val" style="margin:8px 0 4px;color:var(--status-info)">' + esc(t("ovPhoenixVal")) + '</div><div class="muted mono">' + esc(t("ovPhoenixMeta")) + "</div></div>" +
      "</div>" +
      '<div class="bento-hero-grid">' +
        '<section class="card">' +
          '<div class="card-head">' +
            '<h2 class="card-title">' + UI.shield + " " + esc(t("ovVerTitle")) + '</h2>' +
            '<span class="badge ' + (state.updateAvailable ? "badge-warning" : "badge-success") + '">' + esc(state.updateAvailable ? t("updateAvail") + ": v0.11.0" : t("upToDate")) + "</span>" +
          "</div>" +
          '<p class="muted" style="margin:0 0 14px">' + esc(t("ovVerDesc")) + "</p>" +
          '<div class="grid-3" style="margin-bottom:14px">' +
            '<div class="card-subtle"><div class="muted">' + esc(t("ovInstalled")) + '</div><div class="mono" style="font-weight:700;margin-top:4px">v0.10.0 (cc11ad2)</div></div>' +
            '<div class="card-subtle"><div class="muted">' + esc(t("ovLatest")) + '</div><div class="mono" style="font-weight:700;margin-top:4px">' + (state.updateAvailable ? "v0.11.0 (a1b2c3d)" : "v0.10.0 (cc11ad2)") + "</div></div>" +
            '<div class="card-subtle"><div class="muted">' + esc(t("ovLastCheck")) + '</div><div class="mono" style="font-weight:600;font-size:12px;margin-top:4px">' + esc(state.lastCheckedTs) + "</div></div>" +
          "</div>" +
          '<div class="cmd-bar" style="margin-bottom:12px"><code>' + esc(cmd) + '</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-key="ov-cmd">' + (isCopied ? UI.check + " " + esc(t("copied")) : UI.copy + " " + esc(t("copyCmd"))) + "</button></div>" +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" data-action="check-update" ' + (state.checkingUpdate ? "disabled" : "") + ">" + UI.refresh + " " + esc(state.checkingUpdate ? t("checking") : t("checkNow")) + "</button>" +
              '<button type="button" class="btn btn-ghost btn-sm" data-action="release-notes">' + UI.external + " " + esc(t("releaseNotes")) + "</button>" +
            "</div>" +
            '<span class="muted mono">' + esc(t("ovCorrId")) + ": req-8f3c91a4</span>" +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("ovQuickTitle")) + '</h2><span class="badge badge-neutral">' + esc(t("ovRoutesBadge")) + "</span></div>" +
          '<p class="muted" style="margin:0 0 12px">' + esc(t("ovQuickSub")) + "</p>" +
          '<div class="grid-2" style="gap:8px">' +
            ROUTE_META.filter(function (r) { return r.id !== "overview"; }).map(function (r) {
              return '<button type="button" class="pp-link-btn" data-action="nav-route" data-val="' + r.id + '">' + UI[r.icon] + '<span><strong>' + esc(t(r.labelKey)) + '</strong><br><span class="muted mono" style="font-size:11px">' + esc(r.path) + "</span></span></button>";
            }).join("") +
          "</div>" +
        "</section>" +
      "</div>"
    );
  }

  function renderOnboarding() {
    var steps = [
      { n: 1, key: "obStep1" },
      { n: 2, key: "obStep2" },
      { n: 3, key: "obStep3" },
      { n: 4, key: "obStep4" }
    ];
    var stepBody = "";
    if (state.obStep === 1) {
      stepBody =
        '<div class="callout callout-success"><div style="font-weight:700">' + UI.check + " " + esc(t("obStep1")) + '</div><p style="margin:0;font-size:14px">' + esc(t("obGateOk")) + "</p></div>" +
        '<div class="grid-3" style="margin-top:14px">' +
          '<div class="card-subtle"><div class="muted">' + esc(t("lblPrimaryCloud")) + '</div><div class="mono" style="font-weight:700;margin-top:4px">gemini-3.5-flash-lite</div></div>' +
          '<div class="card-subtle"><div class="muted">' + esc(t("lblLocalFallback")) + '</div><div class="mono" style="font-weight:700;margin-top:4px">ollama / qwen3:14b</div></div>' +
          '<div class="card-subtle"><div class="muted">' + esc(t("lblVaultState")) + '</div><div class="mono" style="font-weight:700;margin-top:4px">' + esc(state.vaultUnlocked ? t("vaultUnlocked") : t("vaultLocked")) + "</div></div>" +
        "</div>";
    } else if (state.obStep === 2) {
      stepBody =
        '<div class="card-subtle" style="text-align:center;padding:28px 16px;border-style:dashed">' +
          '<div style="font-weight:600;font-size:15px;margin-bottom:6px">' + esc(t("obUploadTitle")) + "</div>" +
          '<div class="muted" style="margin-bottom:14px">' + esc(t("obUploadSub")) + "</div>" +
          '<button type="button" class="btn btn-primary" data-action="ob-load-cv">' + UI.fileCheck + " " + esc(t("obLoadSample")) + "</button>" +
        "</div>" +
        (state.obCvLoaded ? '<div class="callout callout-success" style="margin-top:14px"><div style="font-weight:600">' + UI.check + " " + esc(t("obSampleLoaded")) + "</div></div>" : "");
    } else if (state.obStep === 3) {
      stepBody =
        '<div class="card-subtle" style="margin-bottom:14px"><strong>' + esc(t("obGapTitle")) + '</strong><p style="margin:8px 0 0;font-size:14px">' + esc(t("obGapQuestion")) + "</p></div>" +
        '<div class="field"><label for="ob-gap-text">' + esc(t("obSaveAnswer")) + '</label><textarea id="ob-gap-text" class="textarea" data-bind="obGapInput" placeholder="' + esc(t("obGapPlaceholder")) + '">' + esc(state.obGapInput) + "</textarea></div>" +
        '<div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" data-action="ob-save-gap">' + UI.database + " " + esc(t("obSaveAnswer")) + "</button>" +
          (state.obGapSaved ? '<span class="badge badge-success">' + UI.check + " " + esc(t("obAnswerSaved")) + "</span>" : "") +
        "</div>";
    } else {
      stepBody =
        '<div class="callout callout-warn" style="margin-bottom:14px"><strong>' + esc(t("obConflictTitle")) + '</strong><p style="margin:0;font-size:13.5px">' + esc(t("obConflictSub")) + "</p></div>" +
        '<div class="grid-2" style="margin-bottom:14px">' +
          '<div class="card-subtle"><div class="badge badge-neutral" style="margin-bottom:8px">' + esc(t("obExistingFact")) + '</div><div style="font-size:14px">Led a 6-engineer platform squad at Nubank (2022-2024) owning PostgreSQL shards.</div></div>' +
          '<div class="card-subtle"><div class="badge badge-info" style="margin-bottom:8px">' + esc(t("obNewFact")) + '</div><div style="font-size:14px">Led an 8-engineer platform squad at Nubank (2022-2025) including observability pipelines.</div></div>' +
        "</div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn' + (state.obConflictChoice === "keep_old" ? " btn-primary" : "") + '" data-action="ob-conflict" data-val="keep_old">' + esc(t("obKeepOld")) + "</button>" +
          '<button type="button" class="btn' + (state.obConflictChoice === "replace" ? " btn-primary" : "") + '" data-action="ob-conflict" data-val="replace">' + esc(t("obReplace")) + "</button>" +
          '<button type="button" class="btn' + (state.obConflictChoice === "keep_both" ? " btn-primary" : "") + '" data-action="ob-conflict" data-val="keep_both">' + esc(t("obKeepBoth")) + "</button>" +
        "</div>" +
        (state.obConflictChoice ? '<div class="callout callout-success" style="margin-top:12px"><span>' + UI.check + " " + esc(t("obConflictResolved")) + ': <strong class="mono">' + esc(state.obConflictChoice) + "</strong></span></div>" : "");
    }

    return (
      '<div class="page-head"><div><div class="page-kicker">' + esc(t("obKicker")) + '</div><h1 class="page-title">' + esc(t("obTitle")) + '</h1><p class="page-subtitle">' + esc(t("obSub")) + "</p></div></div>" +
      '<div class="stepper" role="tablist">' +
        steps.map(function (s) {
          var cls = s.n === state.obStep ? " active" : (s.n < state.obStep ? " done" : "");
          return '<button type="button" class="step-pill' + cls + '" data-action="ob-step" data-val="' + s.n + '"><span class="step-num">' + (s.n < state.obStep ? "OK" : s.n) + '</span><span style="font-weight:600;font-size:13.5px">' + esc(t(s.key)) + "</span></button>";
        }).join("") +
      "</div>" +
      '<section class="card">' + stepBody +
        '<div style="display:flex;justify-content:space-between;margin-top:20px;padding-top:14px;border-top:1px solid var(--border-subtle)">' +
          '<button type="button" class="btn" data-action="ob-prev" ' + (state.obStep <= 1 ? "disabled" : "") + ">" + esc(t("obBack")) + "</button>" +
          '<button type="button" class="btn btn-primary" data-action="ob-next">' + esc(state.obStep < 4 ? t("obNext") : t("navJobs")) + "</button>" +
        "</div>" +
      "</section>"
    );
  }

  function renderJobs() {
    var job = FX.jobs.filter(function (j) { return j.id === state.activeJobId; })[0] || FX.jobs[0];
    return (
      '<div class="page-head"><div><div class="page-kicker">' + esc(t("jbKicker")) + '</div><h1 class="page-title">' + esc(t("jbTitle")) + '</h1><p class="page-subtitle">' + esc(t("jbSub")) + "</p></div></div>" +
      '<section class="card">' +
        '<form data-action="job-submit" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">' +
          '<div class="field" style="flex:1 1 360px">' +
            '<label for="job-url-input">' + esc(t("jbUrlLabel")) + "</label>" +
            '<input id="job-url-input" class="input" type="url" value="' + esc(state.jobUrlInput) + '" data-bind="jobUrlInput" placeholder="' + esc(t("jbUrlPlaceholder")) + '" aria-invalid="' + (state.jobUrlError ? "true" : "false") + '">' +
            (state.jobUrlError ? '<div class="field-error">' + esc(state.jobUrlError) + "</div>" : "") +
          "</div>" +
          '<button type="submit" class="btn btn-primary">' + UI.briefcase + " " + esc(t("jbCaptureBtn")) + "</button>" +
        "</form>" +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px">' +
          '<span class="muted small">' + esc(t("jbSamples")) + ":</span>" +
          FX.jobs.map(function (sample) {
            return '<button type="button" class="btn btn-sm' + (sample.id === job.id ? " btn-primary" : "") + '" data-action="pick-job-sample" data-val="' + sample.id + '">' + esc(sample.label) + "</button>";
          }).join("") +
        "</div>" +
      "</section>" +
      (job.manualPaste ? (
        '<section class="callout callout-warn">' +
          '<div style="font-weight:700">' + UI.alert + " " + esc(t("jbManualTitle")) + "</div>" +
          '<p style="margin:0;font-size:13.5px">' + esc(t("jbManualDesc")) + "</p>" +
          '<div class="field"><label for="manual-paste-box">' + esc(t("jbManualLabel")) + '</label><textarea id="manual-paste-box" class="textarea" data-bind="manualPasteText" placeholder="Paste role responsibilities and required stack...">' + esc(state.manualPasteText) + "</textarea></div>" +
          '<div><button type="button" class="btn btn-primary btn-sm" data-action="apply-manual-paste">' + esc(t("jbManualApply")) + "</button></div>" +
        "</section>"
      ) : "") +
      '<div class="grid-split">' +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("jbInspectorTitle")) + '</h2><span class="badge badge-accent">' + esc(job.portal) + "</span></div>" +
          '<div style="display:flex;flex-direction:column;gap:12px">' +
            '<div><div style="font-size:18px;font-weight:700">' + esc(job.title) + '</div><div class="muted">' + esc(job.company) + " | " + esc(job.location) + "</div></div>" +
            '<div class="card-subtle"><div class="muted small">' + esc(t("jbLangOverride")) + '</div><div style="font-weight:600;margin-top:3px">' + esc(job.langOverride) + '</div><div class="muted small mono" style="margin-top:3px">' + esc(t("lblProfileDefault")) + ": " + esc(state.defaultCvLang.toUpperCase()) + "</div></div>" +
            '<div class="card-subtle"><div class="muted small">' + esc(t("jbAtsRules")) + '</div><div style="font-size:13.5px;margin-top:3px">' + esc(t("jbAtsRulesVal")) + "</div></div>" +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("jbTailorTitle")) + '</h2><span class="badge badge-neutral">' + esc(t("jbSyncedHint")) + "</span></div>" +
          '<div class="field" style="margin-bottom:16px">' +
            '<label>' + esc(t("jbTailorLevel")) + "</label>" +
            '<div class="seg-group">' +
              ["conservative", "balanced", "aggressive"].map(function (lvl) {
                var k = "tailor" + lvl.charAt(0).toUpperCase() + lvl.slice(1);
                return '<button type="button" class="seg-btn' + (state.tailoringLevel === lvl ? " active" : "") + '" data-action="set-job-tailor" data-val="' + lvl + '">' + esc(t(k)) + "</button>";
              }).join("") +
            "</div>" +
          "</div>" +
          '<div style="display:flex;flex-direction:column;gap:10px">' +
            '<button type="button" class="btn btn-primary" data-action="run-tailor" ' + (state.tailorRunning ? "disabled" : "") + ">" + UI.layers + " " + esc(state.tailorRunning ? t("jbRunning") : t("jbRunTailor")) + "</button>" +
            (state.tailorDone ? (
              '<div class="callout callout-success">' +
                '<div style="font-weight:600">' + UI.check + " " + esc(t("jbReadyDelivery")) + "</div>" +
                '<div><button type="button" class="btn btn-primary btn-sm" data-action="nav-route" data-val="delivery">' + UI.fileCheck + " " + esc(t("jbOpenDelivery")) + "</button></div>" +
              "</div>"
            ) : '<div class="muted small">Agent 1 (RAG) -> Agent 2 (Writer) -> Agent 3 (Recruiter) -> Agent 4 (PDF/pdfplumber)</div>') +
          "</div>" +
        "</section>" +
      "</div>"
    );
  }

  function renderBatches() {
    var doneCount = state.batchJobs.filter(function (j) { return j.status === "done"; }).length;
    var pct = Math.round((doneCount / state.batchJobs.length) * 100);
    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("btKicker")) + '</div><h1 class="page-title">' + esc(t("btTitle")) + '</h1><p class="page-subtitle">' + esc(t("btSub")) + "</p></div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" data-action="download-zip">' + UI.download + " " + esc(t("btDownloadZip")) + "</button>" +
          '<button type="button" class="btn" data-action="cancel-batch">' + esc(t("btCancel")) + "</button>" +
        "</div>" +
      "</div>" +
      '<section class="card">' +
        '<div class="card-head">' +
          '<h2 class="card-title">' + esc(t("btGlobalProgress")) + '</h2>' +
          '<span class="mono" style="font-weight:700">' + doneCount + " / " + state.batchJobs.length + " " + esc(t("btCompleted")) + " (" + pct + '%) • ' + esc(state.defaultTailoring) + "</span>" +
        "</div>" +
        '<div class="progress-track"><div class="progress-fill" style="transform:scaleX(' + (pct / 100) + ')"></div></div>' +
      "</section>" +
      (!state.hitlResolved ? (
        '<section class="callout callout-warn">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
            '<strong>' + UI.alert + " " + esc(t("btHitlTitle")) + '</strong>' +
            '<span class="badge badge-warning">' + esc(t("btHitlBadge")) + "</span>" +
          "</div>" +
          '<p style="margin:0;font-size:14px">' + esc(t("btHitlQuestion")) + "</p>" +
          '<textarea class="textarea" data-bind="hitlInput" placeholder="Describe real production Kafka partitioning metrics...">' + esc(state.hitlInput) + "</textarea>" +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-primary" data-action="hitl-submit">' + UI.check + " " + esc(t("btHitlSubmit")) + "</button>" +
            '<button type="button" class="btn btn-sm" data-action="hitl-fill">' + esc(t("btHitlFill")) + "</button>" +
            '<button type="button" class="btn btn-ghost btn-sm" data-action="hitl-skip">' + esc(t("btHitlSkip")) + "</button>" +
          "</div>" +
        "</section>"
      ) : (
        '<div class="callout callout-success"><div style="font-weight:600">' + UI.check + " " + esc(t("btHitlResolved")) + "</div></div>"
      )) +
      '<div class="grid-split">' +
        '<div class="table-wrap">' +
          '<table class="data-table"><thead><tr><th>#</th><th>' + esc(t("btColJob")) + "</th><th>" + esc(t("btColAts")) + "</th><th>" + esc(t("btColStage")) + "</th><th>" + esc(t("btColActions")) + "</th></tr></thead><tbody>" +
          state.batchJobs.map(function (b) {
            var badgeCls = b.status === "done" ? "badge-success" : (b.status === "hitl" ? "badge-warning" : "badge-neutral");
            return (
              "<tr>" +
                '<td class="mono">' + b.id + "</td>" +
                '<td><strong>' + esc(b.role) + '</strong><div class="muted small">' + esc(b.company) + "</div></td>" +
                '<td><span class="badge badge-neutral">' + esc(b.ats) + "</span></td>" +
                '<td><span class="badge ' + badgeCls + '">' + esc(b.stage) + "</span></td>" +
                '<td>' + (b.status === "done" ? '<button type="button" class="btn btn-sm" data-action="nav-route" data-val="delivery">' + esc(t("trOpen")) + " (" + b.score + ")</button>" : '<span class="muted small">...</span>') + "</td>" +
              "</tr>"
            );
          }).join("") +
          "</tbody></table>" +
        "</div>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + UI.activity + " " + esc(t("btSseTitle")) + '</h2><span class="badge badge-info">text/event-stream</span></div>' +
          '<div class="raw-machine-box" style="font-size:11.5px">' + esc(state.sseLogs.join("\n")) + "</div>" +
        "</section>" +
      "</div>"
    );
  }

  function renderDelivery() {
    var tabs = [
      { id: "scorecard", key: "dlTabScore" },
      { id: "diff", key: "dlTabDiff" },
      { id: "machine", key: "dlTabMachine" },
      { id: "outreach", key: "dlTabOutreach" }
    ];
    var panel = "";
    if (state.deliveryTab === "scorecard") {
      panel =
        '<div class="grid-3" style="margin-bottom:16px">' +
          '<div class="card-subtle"><div class="muted">' + esc(t("dlScoreLabel")) + '</div><div class="metric-val" style="font-size:34px;margin-top:6px;color:var(--status-success)">92 / 100</div></div>' +
          '<div class="card-subtle"><div class="badge badge-success" style="margin-bottom:8px">' + UI.shield + " " + esc(t("dlAntiHalluc")) + '</div><div class="small">' + esc(t("dlParserPass")) + "</div></div>" +
          '<div class="card-subtle"><div class="muted">' + esc(t("dlRevisions")) + '</div><div class="mono" style="font-weight:600;margin-top:6px">Agent 1 -> 2 -> 3 -> 4</div></div>' +
        "</div>" +
        '<div class="grid-2">' +
          '<div class="card-subtle"><div style="font-weight:700;margin-bottom:8px">' + esc(t("dlMatchedKw")) + '</div><div style="display:flex;gap:6px;flex-wrap:wrap">' +
            ["Kubernetes", "PostgreSQL", "FastAPI", "Terraform", "OpenTelemetry", "Multi-region Failover", "p99 Latency"].map(function (kw) {
              return '<span class="badge badge-accent">' + esc(kw) + "</span>";
            }).join("") +
          "</div></div>" +
          '<div class="card-subtle"><div style="font-weight:700;margin-bottom:8px">' + esc(t("dlGaps")) + '</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><span class="badge badge-warning">Rust (not in RAG)</span></div><div class="muted small">' + esc(t("dlFeedback")) + ": Highlighted Nubank settlement sharding metrics without adding unverified claims.</div></div>" +
        "</div>";
    } else if (state.deliveryTab === "diff") {
      panel =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">' +
          '<strong>' + esc(t("dlDiffSummary")) + "</strong>" +
          '<button type="button" class="btn btn-sm" data-action="toggle-line-diff">' + esc(t("dlDiffToggle")) + "</button>" +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:10px">' +
          '<div class="card-subtle"><span class="badge badge-accent" style="margin-bottom:6px">Summary</span><div class="small">Reframed headline toward payment platform reliability and multi-region PostgreSQL sharding to match Workday keywords.</div></div>' +
          '<div class="card-subtle"><span class="badge badge-success" style="margin-bottom:6px">Nubank Bullet #1 (RAG Fact f-01)</span><div class="small">Added verified 420 ms to 135 ms p99 checkout latency metric across 18M monthly transactions.</div></div>' +
          '<div class="card-subtle"><span class="badge badge-info" style="margin-bottom:6px">Skills Order</span><div class="small">Moved PostgreSQL, Kubernetes, Terraform, and OpenTelemetry to top row for exact ATS token matching.</div></div>' +
        "</div>" +
        (state.showLineDiff ? '<pre class="raw-machine-box" style="margin-top:14px">- Built backend APIs and improved database performance.\n+ Led PostgreSQL sharding and OpenTelemetry rollout, cutting p99 latency from 420 ms to 135 ms (99.98% uptime, 18M tx/mo).</pre>' : "");
    } else if (state.deliveryTab === "machine") {
      var rawText = "LUCAS SOUZA\nSenior Platform Engineer | Sao Paulo, Brazil\nlucas@example.dev | github.com/lucassouza\n\nSUMMARY\nPlatform Engineer with 6+ years building payment APIs, PostgreSQL shards, Kubernetes clusters, and OpenTelemetry pipelines.\n\nEXPERIENCE\nNubank | Senior Platform Engineer | 03/2022 - 12/2025\n- Reduced settlement API p99 latency from 420 ms to 135 ms across 18M monthly transactions.\n- Led 6-engineer platform squad owning multi-region failover and zero-downtime Postgres upgrades.\n\nPagSeguro | Platform Engineer | 02/2020 - 02/2022\n- Cut production deploy duration from 48 minutes to 9 minutes using Terraform and GitHub Actions.";
      panel =
        '<div class="grid-2">' +
          '<div><div class="card-head"><strong>' + esc(t("dlHumanTitle")) + '</strong><span class="badge badge-success">WeasyPrint ATS</span></div>' +
            '<div class="pdf-paper">' +
              "<h4>LUCAS SOUZA</h4>" +
              '<div style="color:#475569;font-size:12px">Senior Platform Engineer | Sao Paulo, Brazil | lucas@example.dev</div>' +
              '<div class="pdf-sec">Summary</div>' +
              "<p style='margin:6px 0'>Platform Engineer with 6+ years building payment APIs, PostgreSQL shards, Kubernetes clusters, and OpenTelemetry pipelines.</p>" +
              '<div class="pdf-sec">Experience</div>' +
              "<p style='margin:6px 0'><strong>Nubank</strong> | Senior Platform Engineer (03/2022 - 12/2025)</p>" +
              "<ul style='margin:4px 0 8px 18px;padding:0'><li>Reduced settlement API p99 latency from 420 ms to 135 ms across 18M monthly transactions.</li><li>Led 6-engineer platform squad owning multi-region failover and zero-downtime Postgres upgrades.</li></ul>" +
              "<p style='margin:6px 0'><strong>PagSeguro</strong> | Platform Engineer (02/2020 - 02/2022)</p>" +
              "<ul style='margin:4px 0 0 18px;padding:0'><li>Cut production deploy duration from 48 minutes to 9 minutes using Terraform and GitHub Actions.</li></ul>" +
            "</div>" +
          "</div>" +
          '<div><div class="card-head"><strong>' + esc(t("dlMachineTitle")) + '</strong><button type="button" class="btn btn-sm" data-action="copy-raw-pdf">' + UI.copy + " " + esc(t("dlCopyText")) + "</button></div>" +
            '<div class="raw-machine-box">' + esc(rawText) + "</div>" +
          "</div>" +
        "</div>";
    } else {
      var draft = FX.outreach[state.outreachLang] || FX.outreach.en;
      panel =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px">' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
            '<span class="small" style="font-weight:600">' + esc(t("dlOutreachLang")) + ":</span>" +
            '<div class="seg-group">' +
              [{ id: "en", l: "EN" }, { id: "pt-BR", l: "PT-BR" }, { id: "es", l: "ES" }].map(function (lg) {
                return '<button type="button" class="seg-btn' + (state.outreachLang === lg.id ? " active" : "") + '" data-action="set-outreach-lang" data-val="' + lg.id + '">' + lg.l + "</button>";
              }).join("") +
            "</div>" +
            '<span class="badge badge-success">' + UI.shield + " " + esc(t("dlHumanizerBadge")) + " (pass #" + state.humanizerRunCount + ")</span>" +
          "</div>" +
          '<button type="button" class="btn btn-sm" data-action="regen-outreach">' + UI.refresh + " " + esc(t("dlRegenerate")) + "</button>" +
        "</div>" +
        '<div class="grid-split">' +
          '<div class="card-subtle">' +
            '<div class="card-head"><strong>' + esc(t("dlCoverTitle")) + '</strong><div style="display:flex;gap:6px"><button type="button" class="btn btn-sm" data-action="copy-cover">' + UI.copy + " " + esc(t("dlCopy")) + '</button><button type="button" class="btn btn-sm" data-action="dl-file" data-val="CoverLetter.pdf">' + esc(t("dlExportPdf")) + '</button><button type="button" class="btn btn-sm" data-action="dl-file" data-val="CoverLetter.txt">' + esc(t("dlExportTxt")) + "</button></div></div>" +
            '<div class="small mono" style="margin-bottom:8px;font-weight:600">' + esc(draft.coverSubject) + "</div>" +
            '<div style="white-space:pre-wrap;font-size:13.5px;line-height:1.58">' + esc(draft.coverBody) + "</div>" +
          "</div>" +
          '<div class="card-subtle">' +
            '<div class="card-head"><strong>' + esc(t("dlDmTitle")) + '</strong><button type="button" class="btn btn-sm" data-action="copy-dm">' + UI.copy + " " + esc(t("dlCopy")) + "</button></div>" +
            '<div style="white-space:pre-wrap;font-size:13.5px;line-height:1.58">' + esc(draft.dmBody) + "</div>" +
          "</div>" +
        "</div>";
    }

    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("dlKicker")) + '</div><h1 class="page-title">' + esc(t("dlTitle")) + '</h1><div class="muted mono small" style="margin-top:4px">CV_Lucas_Souza_Stripe_Senior_Platform_Engineer_2026-12.pdf</div></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="dl-file" data-val="CV_Stripe.pdf">' + UI.download + " PDF</button>" +
          '<button type="button" class="btn btn-sm" data-action="dl-file" data-val="CV_Stripe.docx">' + UI.download + " DOCX</button>" +
          '<button type="button" class="btn btn-sm" data-action="dl-file" data-val="CV_Stripe.md">' + UI.download + " MD</button>" +
        "</div>" +
      "</div>" +
      '<section class="card">' +
        '<div class="tab-list" role="tablist" style="margin-bottom:16px">' +
          tabs.map(function (tb) {
            return '<button type="button" role="tab" aria-selected="' + (state.deliveryTab === tb.id ? "true" : "false") + '" class="tab-btn' + (state.deliveryTab === tb.id ? " active" : "") + '" data-action="set-deliv-tab" data-val="' + tb.id + '">' + esc(t(tb.key)) + "</button>";
          }).join("") +
        "</div>" +
        panel +
      "</section>"
    );
  }

  function renderTracker() {
    var q = state.trackerSearch.trim().toLowerCase();
    var items = state.trackerItems.filter(function (it) {
      var stOk = state.trackerStatusFilter === "all" || it.status === state.trackerStatusFilter;
      var qOk = !q || (it.company + " " + it.role + " " + it.ats + " " + it.notes).toLowerCase().indexOf(q) !== -1;
      return stOk && qOk;
    });
    var statuses = [
      { id: "generated", key: "trStGenerated", cls: "badge-neutral" },
      { id: "applied", key: "trStApplied", cls: "badge-info" },
      { id: "interview", key: "trStInterview", cls: "badge-success" },
      { id: "rejected", key: "trStRejected", cls: "badge-danger" }
    ];
    function statusSelect(it) {
      return '<select class="select" style="padding:5px 8px;font-size:12.5px;width:auto" data-action="tracker-status" data-id="' + esc(it.id) + '" aria-label="Status">' +
        statuses.map(function (s) {
          return '<option value="' + s.id + '"' + (it.status === s.id ? " selected" : "") + ">" + esc(t(s.key)) + "</option>";
        }).join("") +
      "</select>";
    }

    var body = "";
    if (state.trackerView === "table") {
      body =
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
          "<th>" + esc(t("trColRole")) + "</th><th>" + esc(t("trColScore")) + "</th><th>" + esc(t("trColStatus")) + "</th><th>" + esc(t("trColUpdated")) + "</th><th>" + esc(t("trColNotes")) + "</th><th>" + esc(t("trColLinks")) + "</th>" +
        "</tr></thead><tbody>" +
        items.map(function (it) {
          return "<tr>" +
            '<td><strong>' + esc(it.company) + '</strong><div class="muted small">' + esc(it.role) + " (" + esc(it.ats) + ")</div></td>" +
            '<td class="mono" style="font-weight:700">' + it.score + "/100</td>" +
            "<td>" + statusSelect(it) + "</td>" +
            '<td class="mono small muted">' + esc(it.updated) + "</td>" +
            '<td><input class="input" style="padding:5px 8px;font-size:12.5px" value="' + esc(it.notes) + '" data-action="tracker-note" data-id="' + esc(it.id) + '" placeholder="' + esc(t("trNotesPh")) + '"></td>' +
            '<td><button type="button" class="btn btn-sm" data-action="nav-route" data-val="delivery">' + esc(t("trOpen")) + "</button></td>" +
          "</tr>";
        }).join("") +
        "</tbody></table></div>";
    } else {
      body = '<div class="kanban-grid">' +
        statuses.map(function (col) {
          var colItems = items.filter(function (it) { return it.status === col.id; });
          return '<div class="kanban-col">' +
            '<div style="display:flex;align-items:center;justify-content:space-between"><span class="badge ' + col.cls + '">' + esc(t(col.key)) + '</span><span class="mono small muted">' + colItems.length + "</span></div>" +
            colItems.map(function (it) {
              return '<div class="kanban-card">' +
                '<div style="display:flex;justify-content:space-between;gap:6px"><strong>' + esc(it.company) + '</strong><span class="mono small" style="font-weight:700">' + it.score + "</span></div>" +
                '<div class="small muted">' + esc(it.role) + "</div>" +
                '<div class="small">' + esc(it.notes) + "</div>" +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:4px">' + statusSelect(it) + '<button type="button" class="btn btn-ghost btn-sm" data-action="nav-route" data-val="delivery">' + esc(t("trOpen")) + "</button></div>" +
              "</div>";
            }).join("") +
          "</div>";
        }).join("") +
      "</div>";
    }

    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("trKicker")) + '</div><h1 class="page-title">' + esc(t("trTitle")) + '</h1><p class="page-subtitle">' + esc(t("trSub")) + "</p></div>" +
        '<div class="seg-group">' +
          '<button type="button" class="seg-btn' + (state.trackerView === "table" ? " active" : "") + '" data-action="set-tracker-view" data-val="table">' + esc(t("trViewTable")) + "</button>" +
          '<button type="button" class="seg-btn' + (state.trackerView === "kanban" ? " active" : "") + '" data-action="set-tracker-view" data-val="kanban">' + esc(t("trViewKanban")) + "</button>" +
        "</div>" +
      "</div>" +
      '<section class="card" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap">' +
        '<input class="input" style="max-width:320px" value="' + esc(state.trackerSearch) + '" data-bind="trackerSearch" placeholder="' + esc(t("trSearchPh")) + '" aria-label="Filter tracker">' +
        '<div class="seg-group">' +
          '<button type="button" class="seg-btn' + (state.trackerStatusFilter === "all" ? " active" : "") + '" data-action="set-tracker-filter" data-val="all">' + esc(t("trAllStatuses")) + "</button>" +
          statuses.map(function (s) {
            return '<button type="button" class="seg-btn' + (state.trackerStatusFilter === s.id ? " active" : "") + '" data-action="set-tracker-filter" data-val="' + s.id + '">' + esc(t(s.key)) + "</button>";
          }).join("") +
        "</div>" +
      "</section>" +
      body
    );
  }

  function renderMemory() {
    var q = state.memSearch.trim().toLowerCase();
    var cats = [
      { id: "All", key: "mmCatAll" },
      { id: "Experience", key: "mmCatExp" },
      { id: "Metrics", key: "mmCatMetrics" },
      { id: "Skills", key: "mmCatSkills" },
      { id: "Interview Q&A", key: "mmCatQa" }
    ];
    var list = state.ragFacts.filter(function (f) {
      var catOk = state.memCategory === "All" || f.category === state.memCategory;
      var qOk = !q || (f.text + " " + f.category + " " + f.source).toLowerCase().indexOf(q) !== -1;
      return catOk && qOk;
    });

    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("mmKicker")) + '</div><h1 class="page-title">' + esc(t("mmTitle")) + '</h1><p class="page-subtitle">' + esc(t("mmSub")) + "</p></div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" data-action="open-add-fact">' + UI.plus + " " + esc(t("mmAddFact")) + "</button>" +
          '<button type="button" class="btn" data-action="export-rag">' + UI.download + " " + esc(t("mmExportJson")) + "</button>" +
        "</div>" +
      "</div>" +
      '<section class="card" style="display:flex;flex-direction:column;gap:12px">' +
        '<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap">' +
          '<div style="display:flex;gap:8px;flex:1 1 320px;flex-wrap:wrap">' +
            '<input class="input" style="flex:1 1 220px" value="' + esc(state.memSearch) + '" data-bind="memSearch" placeholder="' + esc(t("mmSearchPh")) + '" aria-label="Search memory">' +
            '<div class="seg-group">' +
              '<button type="button" class="seg-btn' + (state.memSearchMode === "keyword" ? " active" : "") + '" data-action="set-mem-mode" data-val="keyword">' + esc(t("mmModeKeyword")) + "</button>" +
              '<button type="button" class="seg-btn' + (state.memSearchMode === "semantic" ? " active" : "") + '" data-action="set-mem-mode" data-val="semantic">' + esc(t("mmModeSemantic")) + "</button>" +
            "</div>" +
          "</div>" +
          '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
            '<div class="seg-group">' +
              '<button type="button" class="seg-btn' + (state.memImportMode === "merge" ? " active" : "") + '" data-action="set-import-mode" data-val="merge">' + esc(t("mmImportMerge")) + "</button>" +
              '<button type="button" class="seg-btn' + (state.memImportMode === "replace" ? " active" : "") + '" data-action="set-import-mode" data-val="replace">' + esc(t("mmImportReplace")) + "</button>" +
            "</div>" +
            '<button type="button" class="btn btn-sm" data-action="import-rag">' + esc(t("mmImportJson")) + "</button>" +
          "</div>" +
        "</div>" +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          cats.map(function (c) {
            return '<button type="button" class="btn btn-sm' + (state.memCategory === c.id ? " btn-primary" : "") + '" data-action="set-mem-cat" data-val="' + c.id + '">' + esc(t(c.key)) + "</button>";
          }).join("") +
        "</div>" +
      "</section>" +
      '<div class="grid-2">' +
        list.map(function (f) {
          return '<article class="card">' +
            '<div class="card-head">' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap"><span class="badge badge-accent">' + esc(f.category) + '</span><span class="badge badge-neutral">' + esc(f.source) + '</span><span class="badge badge-neutral mono">' + esc(f.lang) + "</span></div>" +
              '<div style="display:flex;gap:6px">' +
                '<button type="button" class="btn btn-ghost btn-sm" data-action="open-edit-fact" data-id="' + esc(f.id) + '">' + esc(t("mmEdit")) + "</button>" +
                '<button type="button" class="btn btn-ghost btn-sm" style="color:var(--status-danger)" data-action="delete-fact" data-id="' + esc(f.id) + '">' + esc(t("mmDelete")) + "</button>" +
              "</div>" +
            "</div>" +
            '<p style="margin:0;font-size:14px">' + esc(f.text) + "</p>" +
          "</article>";
        }).join("") +
      "</div>"
    );
  }

  function renderSettings() {
    var models = ["gemini-3.5-flash-lite", "gpt-6-luna", "claude-sonnet-5-5", "gpt-5.4", "qwen3:14b (Ollama)"];
    var agents = [
      { id: "agent0", name: "Agent 0: Knowledge Curator" },
      { id: "agent1", name: "Agent 1: Job Analyst & RAG" },
      { id: "agent2", name: "Agent 2: ATS CV & Outreach Writer" },
      { id: "agent3", name: "Agent 3: Recruiter Evaluator" },
      { id: "agent4", name: "Agent 4: Parser Auditor" }
    ];

    return (
      '<div class="page-head">' +
        '<div><div class="page-kicker">' + esc(t("stKicker")) + '</div><h1 class="page-title">' + esc(t("stTitle")) + '</h1><p class="page-subtitle">' + esc(t("stSub")) + "</p></div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn" data-action="open-phoenix">' + UI.external + " Arize Phoenix :6006</button>" +
          '<button type="button" class="btn btn-primary" data-action="test-all-keys">' + UI.refresh + " " + esc(t("stTestAll")) + "</button>" +
        "</div>" +
      "</div>" +
      '<section class="card">' +
        '<div class="card-head"><h2 class="card-title">' + esc(t("stKeyHealthTitle")) + '</h2><button type="button" class="btn btn-sm" data-action="reset-all-keys">' + esc(t("stResetCool")) + "</button></div>" +
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
          "<th>" + esc(t("stColProvider")) + "</th><th>" + esc(t("stColModel")) + "</th><th>" + esc(t("stColStatus")) + "</th><th>" + esc(t("stColChecked")) + "</th><th>" + esc(t("stColAction")) + "</th>" +
        "</tr></thead><tbody>" +
        state.keyHealth.map(function (k) {
          var cls = k.status === "healthy" ? "badge-success" : (k.status === "cooldown" ? "badge-warning" : "badge-info");
          return "<tr>" +
            '<td><strong>' + esc(k.provider) + '</strong><div class="muted mono small">' + esc(k.mask) + "</div></td>" +
            '<td class="mono small">' + esc(k.model) + "</td>" +
            '<td><span class="badge ' + cls + '">' + esc(k.status) + " (" + esc(k.latency) + ")</span></td>" +
            '<td class="mono small muted">' + esc(k.checked) + "</td>" +
            '<td><div style="display:flex;gap:6px"><button type="button" class="btn btn-sm" data-action="test-key" data-id="' + k.id + '">' + esc(t("stBtnTest")) + '</button><button type="button" class="btn btn-ghost btn-sm" data-action="reset-key" data-id="' + k.id + '">' + esc(t("stBtnReset")) + "</button></div></td>" +
          "</tr>";
        }).join("") +
        "</tbody></table></div>" +
      "</section>" +
      '<div class="grid-2">' +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("stRoutingTitle")) + "</h2></div>" +
          '<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px">' +
            agents.map(function (ag) {
              return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
                '<label for="rt-' + ag.id + '" class="small" style="font-weight:600">' + esc(ag.name) + "</label>" +
                '<select id="rt-' + ag.id + '" class="select mono" style="width:210px;font-size:12.5px;padding:6px 8px" data-action="set-agent-model" data-id="' + ag.id + '">' +
                  models.map(function (m) {
                    return '<option value="' + esc(m) + '"' + (state.agentRouting[ag.id] === m ? " selected" : "") + ">" + esc(m) + "</option>";
                  }).join("") +
                "</select>" +
              "</div>";
            }).join("") +
          "</div>" +
          '<div class="card-subtle" style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
            '<div><div style="font-weight:600;font-size:13.5px">' + esc(t("stFallbackLabel")) + '</div><div class="muted small">' + esc(t("stFallbackDesc")) + "</div></div>" +
            '<button type="button" role="switch" aria-checked="' + (state.ollamaFallback ? "true" : "false") + '" class="switch-btn" data-action="toggle-fallback" aria-label="Ollama fallback"></button>' +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head">' +
            '<h2 class="card-title">' + (state.vaultUnlocked ? UI.unlock : UI.lock) + " " + esc(t("stVaultTitle")) + "</h2>" +
            '<button type="button" class="btn btn-sm ' + (state.vaultUnlocked ? "" : "btn-primary") + '" data-action="toggle-vault">' + esc(state.vaultUnlocked ? t("stLockVault") : t("stUnlockVault")) + "</button>" +
          "</div>" +
          '<p class="muted" style="margin:0 0 14px">' + esc(t("stVaultDesc")) + "</p>" +
          '<div class="field" style="margin-bottom:12px">' +
            '<label for="new-key-input">' + esc(t("stAddKeyLabel")) + "</label>" +
            '<input id="new-key-input" type="password" class="input" value="' + esc(state.newKeyInput) + '" data-bind="newKeyInput" placeholder="' + esc(t("stAddKeyPh")) + '">' +
          "</div>" +
          '<button type="button" class="btn btn-primary" data-action="save-new-key">' + UI.lock + " " + esc(t("stAddKeyBtn")) + "</button>" +
        "</section>" +
      "</div>"
    );
  }

  /* ========================================================================
     6. Browser Extension Popup Surface (380px Manifest V3)
     ======================================================================== */
  function renderExtensionSurface() {
    var chromeCls = state.theme === "dark" ? "chrome-dark" : "chrome-light";
    var preset = state.extPreset;
    var isOffline = preset === "offline" || state.simState === "error";
    var isLoading = state.simState === "loading";
    var jobMap = {
      workday: FX.jobs[0],
      gupy: FX.jobs[1],
      linkedin: FX.jobs[3],
      offline: FX.jobs[0]
    };
    var cur = jobMap[preset] || FX.jobs[0];

    var popupBody = "";
    if (isLoading) {
      popupBody =
        '<div class="ext-popup-body">' +
          '<span class="skel" style="width:90px;height:12px"></span><span class="skel" style="width:100%;height:36px"></span>' +
          '<span class="skel" style="width:80px;height:12px"></span><span class="skel" style="width:100%;height:36px"></span>' +
          '<span class="skel" style="width:80px;height:12px"></span><span class="skel" style="width:100%;height:36px"></span>' +
          '<span class="skel" style="width:100%;height:38px;margin-top:6px"></span>' +
        "</div>";
    } else if (isOffline) {
      popupBody =
        '<div class="ext-popup-body">' +
          '<div class="callout callout-danger"><strong style="color:var(--status-danger)">' + UI.alert + " " + esc(t("lblBackendOffline")) + "</strong><p style='margin:0;font-size:13px'>" + esc(t("extOfflineMsg")) + "</p></div>" +
          '<button type="button" class="btn btn-primary" style="width:100%" data-action="ext-preset" data-val="workday">' + UI.refresh + " " + esc(t("errorCta")) + "</button>" +
        "</div>";
    } else {
      popupBody =
        '<div class="ext-popup-body">' +
          '<div class="field"><label for="ext-title">' + esc(t("extJobTitle")) + '</label><input id="ext-title" class="input" value="' + esc(state.extTitle) + '" data-bind="extTitle"></div>' +
          '<div class="field"><label for="ext-comp">' + esc(t("extCompany")) + '</label><input id="ext-comp" class="input" value="' + esc(state.extCompany) + '" data-bind="extCompany"></div>' +
          '<div class="field"><label for="ext-loc">' + esc(t("extLocation")) + '</label><input id="ext-loc" class="input" value="' + esc(state.extLocation) + '" data-bind="extLocation"></div>' +
          '<div class="card-subtle" style="padding:8px 10px;display:flex;justify-content:space-between;align-items:center">' +
            '<span class="mono small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px">' + esc(cur.url) + "</span>" +
            '<span class="mono small" style="font-weight:600">' + cur.chars + " " + esc(t("extExtracted")).split(" ")[0] + "</span>" +
          "</div>" +
          (state.extSaved ? (
            '<div class="callout callout-success" style="padding:10px 12px">' +
              '<div style="font-weight:600;font-size:13px">' + UI.check + " " + esc(t("extSavedMsg")) + "</div>" +
              '<button type="button" class="btn btn-primary btn-sm" style="width:100%" data-action="ext-open-web">' + UI.external + " " + esc(t("extOpenWeb")) + "</button>" +
            "</div>"
          ) : (
            '<button type="button" class="btn btn-primary" style="width:100%" data-action="ext-save">' + UI.briefcase + " " + esc(t("extSaveBtn")) + "</button>"
          )) +
        "</div>";
    }

    return (
      '<div class="ext-stage">' +
        '<div style="text-align:center;color:#E2E8F0;max-width:480px">' +
          '<div style="font-weight:700;font-size:16px">' + esc(t("extTitle")) + "</div>" +
          '<div style="font-size:12.5px;color:#94A3B8;margin-top:4px">' + esc(t("extSub")) + "</div>" +
          '<div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin-top:10px">' +
            [{ id: "workday", l: "Workday" }, { id: "gupy", l: "Gupy" }, { id: "linkedin", l: "LinkedIn" }, { id: "offline", l: "Backend Offline" }].map(function (p) {
              return '<button type="button" class="rh-btn rh-toggle' + (preset === p.id ? " active" : "") + '" data-action="ext-preset" data-val="' + p.id + '">' + p.l + "</button>";
            }).join("") +
          "</div>" +
        "</div>" +
        '<div class="browser-chrome-bar ' + chromeCls + '">' +
          '<div class="chrome-tabs">' +
            '<div class="chrome-tab active">' + brandMark(14) + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(cur.company + " Careers") + "</span></div>" +
            '<div class="chrome-tab inactive">' + brandMark(14) + "<span>CareerGraph</span></div>" +
          "</div>" +
          '<div class="chrome-toolbar">' +
            '<div class="chrome-omnibox">' + esc(cur.url) + "</div>" +
            '<div class="chrome-ext-slot active" title="CareerGraph Extension (16px)">' + brandMark(16) + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="ext-popup" role="region" aria-label="CareerGraph Browser Extension Popup">' +
          '<div class="ext-popup-header">' +
            '<div style="display:flex;align-items:center;gap:8px">' + brandMark(22) + '<strong style="font-family:var(--font-display);font-size:14.5px">CareerGraph</strong></div>' +
            '<div style="display:flex;align-items:center;gap:5px">' +
              '<span class="badge badge-accent">' + esc(cur.portal.split(" ")[0]) + "</span>" +
              '<button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px" data-action="toggle-theme" aria-label="Theme">' + (state.theme === "dark" ? UI.sun : UI.moon) + "</button>" +
              '<button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px" data-action="toggle-locale">' + (state.locale === "en" ? "EN" : "PT") + "</button>" +
            "</div>" +
          "</div>" +
          popupBody +
          '<div class="ext-popup-footer"><span>' + UI.shield + " " + esc(t("extPrivacy")) + '</span><span class="mono">MV3</span></div>' +
        "</div>" +
      "</div>"
    );
  }

  /* ========================================================================
     7. Icons & Brand Logo Pack Showcase View (i1-i5 + Dual-Chrome Toolbars)
     ======================================================================== */
  function renderIconsPackSurface() {
    var activeId = activeIconId();
    var activePack = ICON_PACKS.filter(function (p) { return p.id === activeId; })[0] || ICON_PACKS[0];
    var dir = activePack.dir;

    function chromeMock(cls, label) {
      return (
        '<div class="browser-chrome-bar ' + cls + '">' +
          '<div class="chrome-tabs">' +
            '<div class="chrome-tab active">' + brandMark(16) + "<span>CareerGraph - Jobs</span></div>" +
            '<div class="chrome-tab inactive"><span>Workday Posting</span></div>' +
          "</div>" +
          '<div class="chrome-toolbar">' +
            '<div class="chrome-omnibox">http://localhost:3000/jobs</div>' +
            '<span class="small" style="opacity:0.75;font-size:10.5px">16px:</span>' +
            '<div class="chrome-ext-slot active">' + brandMark(16) + "</div>" +
            '<span class="small" style="opacity:0.75;font-size:10.5px">32px:</span>' +
            '<div class="chrome-ext-slot active" style="width:38px;height:38px">' + brandMark(32) + "</div>" +
          "</div>" +
          '<div style="padding:6px 12px;font-size:11px;opacity:0.8">' + esc(label) + "</div>" +
        "</div>"
      );
    }

    return (
      '<div class="main-content" style="max-width:1280px">' +
        '<div class="page-head">' +
          '<div><div class="page-kicker">' + esc(t("icKicker")) + '</div><h1 class="page-title">' + esc(t("icTitle")) + '</h1><p class="page-subtitle">' + esc(t("icSub")) + "</p></div>" +
          '<button type="button" class="btn btn-primary" data-action="set-viewport" data-val="desktop">' + esc(t("surfDesktop")) + "</button>" +
        "</div>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("icLogoShowcase")) + '</h2><span class="badge badge-accent">' + esc(activePack.id.toUpperCase() + " " + activePack.name[state.locale]) + "</span></div>" +
          '<div class="grid-2">' +
            '<div class="logo-panel-light"><div style="display:flex;align-items:center;gap:12px">' + brandMark(40) + '<span style="font-family:var(--font-display);font-size:24px;font-weight:700;letter-spacing:-0.02em">CareerGraph</span></div><span class="mono" style="font-size:11.5px;color:#4B5563">' + esc(t("lblLightCanvas")) + "</span></div>" +
            '<div class="logo-panel-dark"><div style="display:flex;align-items:center;gap:12px">' + brandMark(40) + '<span style="font-family:var(--font-display);font-size:24px;font-weight:700;letter-spacing:-0.02em">CareerGraph</span></div><span class="mono" style="font-size:11.5px;color:#94A3B8">' + esc(t("lblDarkCanvas")) + "</span></div>" +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("icToolbarShowcase")) + "</h2></div>" +
          '<div class="grid-2">' +
            chromeMock("chrome-light", t("icLightChrome")) +
            chromeMock("chrome-dark", t("icDarkChrome")) +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("icScaleStrip").replace("{N}", dir.replace("v", ""))) + '</h2><span class="mono small muted">icons/' + esc(dir) + "/icon.svg + PNGs</span></div>" +
          '<div class="scale-strip">' +
            [16, 32, 48, 128].map(function (sz) {
              return '<div class="scale-item">' +
                '<div style="padding:10px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);background:var(--bg-surface-subtle);display:flex;align-items:center;justify-content:center">' +
                  '<img src="icons/' + esc(dir) + "/icon-" + sz + '.png" width="' + sz + '" height="' + sz + '" alt="CareerGraph ' + sz + 'px PNG" style="display:block">' +
                "</div>" +
                '<span class="mono small" style="font-weight:600">' + sz + "x" + sz + "px</span>" +
              "</div>";
            }).join("") +
          "</div>" +
        "</section>" +
        '<section class="card">' +
          '<div class="card-head"><h2 class="card-title">' + esc(t("icGalleryTitle")) + "</h2></div>" +
          '<div class="icon-gallery-grid">' +
            ICON_PACKS.map(function (pk) {
              var isSel = activeId === pk.id;
              return '<article class="icon-card' + (isSel ? " selected" : "") + '">' +
                '<div class="icon-dual-chip">' +
                  '<div class="chip-light-chrome">' + BRAND_SVGS[pk.id](36) + '<span style="font-size:10px;color:#3C4043">Light</span></div>' +
                  '<div class="chip-dark-chrome">' + BRAND_SVGS[pk.id](36) + '<span style="font-size:10px;color:#BDC1C6">Dark</span></div>' +
                "</div>" +
                '<div><div style="font-weight:700;font-size:13.5px">' + esc(pk.id.toUpperCase() + ": " + pk.name[state.locale]) + '</div><div class="muted small" style="margin-top:3px">' + esc(pk.desc[state.locale]) + "</div></div>" +
                '<div class="mono muted" style="font-size:11px">icons/' + esc(pk.dir) + "/icon-*.png</div>" +
                '<button type="button" class="btn btn-sm' + (isSel ? " btn-primary" : "") + '" style="margin-top:auto" data-action="set-icon" data-val="' + pk.id + '">' + esc(isSel ? t("icSelectedBtn") : t("icSelectBtn")) + "</button>" +
              "</article>";
            }).join("") +
          "</div>" +
        "</section>" +
      "</div>"
    );
  }

  /* ========================================================================
     8. Fact CRUD Modal Dialog (Accessible, Keyboard Escape)
     ======================================================================== */
  function renderFactModal() {
    if (!state.factModal) return "";
    var fm = state.factModal;
    return (
      '<div class="modal-backdrop" data-action="close-modal">' +
        '<div class="modal-box" role="dialog" aria-modal="true" aria-label="' + esc(t(fm.mode === "add" ? "mmModalAdd" : "mmModalEdit")) + '">' +
          '<div class="card-head" style="margin:0"><h2 class="card-title">' + esc(t(fm.mode === "add" ? "mmModalAdd" : "mmModalEdit")) + '</h2><button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">' + UI.close + "</button></div>" +
          '<div class="field"><label for="fm-cat">' + esc(t("mmFactCategory")) + '</label><select id="fm-cat" class="select" data-bind-modal="category">' +
            ["Experience", "Metrics", "Skills", "Interview Q&A"].map(function (c) {
              return '<option value="' + c + '"' + (fm.category === c ? " selected" : "") + ">" + c + "</option>";
            }).join("") +
          "</select></div>" +
          '<div class="field"><label for="fm-text">' + esc(t("mmFactText")) + '</label><textarea id="fm-text" class="textarea" data-bind-modal="text" aria-invalid="' + (fm.error ? "true" : "false") + '">' + esc(fm.text) + "</textarea>" +
            (fm.error ? '<div class="field-error">' + esc(fm.error) + "</div>" : "") +
          "</div>" +
          '<div style="display:flex;justify-content:flex-end;gap:8px">' +
            '<button type="button" class="btn" data-action="close-modal">' + esc(t("mmCancel")) + "</button>" +
            '<button type="button" class="btn btn-primary" data-action="save-fact-modal">' + esc(t("mmSaveFact")) + "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  /* ========================================================================
     9. Master Render Pipeline
     ======================================================================== */
  function renderRouteBody() {
    var ov = renderStateOverride();
    if (ov) return ov;
    switch (state.route) {
      case "onboarding": return renderOnboarding();
      case "jobs": return renderJobs();
      case "batches": return renderBatches();
      case "delivery": return renderDelivery();
      case "tracker": return renderTracker();
      case "memory": return renderMemory();
      case "settings": return renderSettings();
      default: return renderOverview();
    }
  }

  function render() {
    renderHarness();
    var stage = document.getElementById("viewport-stage");
    var frame = document.getElementById("app-frame");
    if (!stage || !frame) return;

    var isFramed = state.viewport !== "desktop";
    stage.className = "viewport-stage" + (isFramed ? " framed" : "");
    frame.setAttribute("data-variant", state.variant);
    frame.setAttribute("data-theme", state.theme);
    frame.setAttribute("data-viewport", state.viewport);

    var fav = document.querySelector('link[rel="icon"]');
    if (fav) {
      var activeDir = "v" + activeIconId().replace("i", "");
      fav.setAttribute("href", "icons/" + activeDir + "/icon.svg");
    }
    document.documentElement.lang = state.locale;

    if (state.viewport === "extension") {
      frame.innerHTML = renderExtensionSurface();
    } else if (state.viewport === "icons") {
      frame.innerHTML = renderIconsPackSurface();
    } else {
      frame.innerHTML = wrapInVariantShell(renderRouteBody()) + renderFactModal();
    }
  }

  /* ========================================================================
     10. Delegated Event Handling & Keyboard Navigation
     ======================================================================== */
  document.addEventListener("click", function (e) {
    var target = e.target.closest("[data-action]");
    if (!target) return;
    if (target.classList.contains("modal-backdrop") && e.target !== target) return;

    var act = target.getAttribute("data-action");
    var val = target.getAttribute("data-val");
    var id = target.getAttribute("data-id");

    switch (act) {
      case "set-variant":
        state.variant = val;
        state.profileOpen = false;
        render();
        break;
      case "set-icon":
        state.iconMode = val;
        render();
        showToast("Icon pack set to " + (val === "auto" ? "Auto" : val.toUpperCase()));
        break;
      case "set-viewport":
        state.viewport = val;
        state.profileOpen = false;
        state.mobileMenuOpen = false;
        render();
        break;
      case "set-sim":
        state.simState = val;
        render();
        break;
      case "nav-route":
        state.route = val;
        if (state.viewport === "extension" || state.viewport === "icons") state.viewport = "desktop";
        state.profileOpen = false;
        state.mobileMenuOpen = false;
        render();
        break;
      case "toggle-theme":
        state.theme = state.theme === "dark" ? "light" : "dark";
        render();
        break;
      case "set-theme":
        state.theme = val;
        render();
        break;
      case "toggle-locale":
        state.locale = state.locale === "en" ? "pt-BR" : "en";
        render();
        break;
      case "set-locale":
        state.locale = val;
        render();
        break;
      case "toggle-update":
        state.updateAvailable = !state.updateAvailable;
        render();
        break;
      case "collapse-harness":
        state.harnessCollapsed = true;
        render();
        break;
      case "show-harness":
        state.harnessCollapsed = false;
        render();
        break;
      case "toggle-sidebar":
        state.sidebarCollapsed = !state.sidebarCollapsed;
        render();
        break;
      case "toggle-mobile-menu":
        state.mobileMenuOpen = !state.mobileMenuOpen;
        render();
        break;
      case "toggle-profile":
        state.profileOpen = !state.profileOpen;
        render();
        break;
      case "close-profile":
        state.profileOpen = false;
        render();
        break;
      case "set-default-tailor":
        state.defaultTailoring = val;
        state.tailoringLevel = val;
        render();
        showToast(t("menuUpdatedToast"));
        break;
      case "set-default-cvlang":
        state.defaultCvLang = val;
        render();
        showToast(t("menuUpdatedToast"));
        break;
      case "toggle-autoupdate":
        state.autoCheckUpdates = !state.autoCheckUpdates;
        render();
        showToast(t("menuUpdatedToast"));
        break;
      case "copy-cmd":
        copyText("git pull && docker compose up --build", target.getAttribute("data-key") || "cmd", t("cmdCopiedToast"));
        break;
      case "check-update":
        state.checkingUpdate = true;
        render();
        setTimeout(function () {
          state.checkingUpdate = false;
          state.lastCheckedTs = nowLocalStamp();
          render();
          showToast(t("checkDoneToast"));
        }, 420);
        break;
      case "release-notes":
        showToast(t("releasePreviewToast"));
        break;
      case "open-phoenix":
        showToast("Arize Phoenix local traces UI: http://localhost:6006");
        break;
      case "empty-cta":
        state.simState = "default";
        state.route = "onboarding";
        render();
        break;
      case "retry-error":
        state.simState = "default";
        render();
        showToast("Reconnected to local CareerGraph backend.");
        break;

      // Onboarding
      case "ob-step":
        state.obStep = parseInt(val, 10) || 1;
        render();
        break;
      case "ob-prev":
        state.obStep = Math.max(1, state.obStep - 1);
        render();
        break;
      case "ob-next":
        if (state.obStep < 4) { state.obStep += 1; } else { state.route = "jobs"; }
        render();
        break;
      case "ob-load-cv":
        state.obCvLoaded = true;
        render();
        showToast(t("obSampleLoaded"));
        break;
      case "ob-save-gap":
        var ans = state.obGapInput.trim() || "Cut payment gateway p99 latency from 420 ms to 135 ms at 99.98% uptime.";
        state.ragFacts.unshift({ id: "f-ob-" + Date.now(), category: "Metrics", source: "Agent 0", lang: state.locale === "pt-BR" ? "PT-BR" : "EN", text: ans });
        state.obGapSaved = true;
        state.obGapInput = ans;
        render();
        showToast(t("obAnswerSaved"));
        break;
      case "ob-conflict":
        state.obConflictChoice = val;
        render();
        showToast(t("obConflictResolved") + ": " + val);
        break;

      // Jobs
      case "pick-job-sample":
        var found = FX.jobs.filter(function (j) { return j.id === val; })[0];
        if (found) {
          state.activeJobId = found.id;
          state.jobUrlInput = found.url;
          state.jobUrlError = "";
          state.tailorDone = false;
        }
        render();
        break;
      case "apply-manual-paste":
        showToast("Pasted description indexed cleanly without outbound crawl.");
        break;
      case "set-job-tailor":
        state.tailoringLevel = val;
        render();
        break;
      case "run-tailor":
        state.tailorRunning = true;
        state.tailorDone = false;
        render();
        setTimeout(function () {
          state.tailorRunning = false;
          state.tailorDone = true;
          render();
          showToast(t("jbReadyDelivery"));
        }, 520);
        break;

      // Batches
      case "hitl-fill":
        state.hitlInput = "Operated 24-partition Apache Kafka clusters at 68k msgs/s with consumer lag alerts in Prometheus.";
        render();
        break;
      case "hitl-submit":
        var factText = state.hitlInput.trim() || "Operated 24-partition Apache Kafka clusters at 68k msgs/s in production.";
        state.ragFacts.unshift({ id: "f-hitl-" + Date.now(), category: "Interview Q&A", source: "Batch HITL", lang: state.locale === "pt-BR" ? "PT-BR" : "EN", text: factText });
        state.hitlResolved = true;
        state.batchJobs[3].status = "done";
        state.batchJobs[3].score = 90;
        state.batchJobs[3].stage = "Completed (PDF/DOCX/MD)";
        state.sseLogs.push(nowLocalStamp().slice(11, 19) + " -03 [SSE] hitl.resolved saved_rag=true");
        state.sseLogs.push(nowLocalStamp().slice(11, 19) + " -03 [SSE] job.completed idx=4 company=MercadoLivre score=90");
        render();
        showToast(t("btHitlResolved"));
        break;
      case "hitl-skip":
        state.hitlResolved = true;
        state.batchJobs[3].status = "done";
        state.batchJobs[3].score = 84;
        state.batchJobs[3].stage = "Completed (Skipped HITL)";
        render();
        break;
      case "download-zip":
        showToast("Exported CareerGraph_Batch_b-4920.zip (PDF + DOCX + MD).");
        break;
      case "cancel-batch":
        showToast("Batch queue paused cleanly after current step.");
        break;

      // Delivery
      case "set-deliv-tab":
        state.deliveryTab = val;
        render();
        break;
      case "toggle-line-diff":
        state.showLineDiff = !state.showLineDiff;
        render();
        break;
      case "copy-raw-pdf":
        copyText("LUCAS SOUZA - Senior Platform Engineer (pdfplumber verified)", "raw-pdf", "Extracted pdfplumber text copied.");
        break;
      case "set-outreach-lang":
        state.outreachLang = val;
        render();
        break;
      case "regen-outreach":
        state.humanizerRunCount += 1;
        render();
        showToast(t("dlHumanizerBadge"));
        break;
      case "copy-cover":
        copyText((FX.outreach[state.outreachLang] || FX.outreach.en).coverBody, "cover", "Cover letter copied (0 em-dashes).");
        break;
      case "copy-dm":
        copyText((FX.outreach[state.outreachLang] || FX.outreach.en).dmBody, "dm", "Recruiter message copied (0 em-dashes).");
        break;
      case "dl-file":
        showToast("Prepared local download: " + val);
        break;

      // Tracker
      case "set-tracker-view":
        state.trackerView = val;
        render();
        break;
      case "set-tracker-filter":
        state.trackerStatusFilter = val;
        render();
        break;

      // Memory
      case "set-mem-mode":
        state.memSearchMode = val;
        render();
        break;
      case "set-mem-cat":
        state.memCategory = val;
        render();
        break;
      case "set-import-mode":
        state.memImportMode = val;
        render();
        break;
      case "export-rag":
        showToast("Exported careergraph_rag_backup.json (" + state.ragFacts.length + " facts, 0 secrets).");
        break;
      case "import-rag":
        showToast("JSON Backup ready in " + state.memImportMode.toUpperCase() + " mode (strict schema verified).");
        break;
      case "open-add-fact":
        state.factModal = { mode: "add", id: null, category: "Experience", text: "", error: "" };
        render();
        break;
      case "open-edit-fact":
        var ef = state.ragFacts.filter(function (f) { return f.id === id; })[0];
        if (ef) state.factModal = { mode: "edit", id: ef.id, category: ef.category, text: ef.text, error: "" };
        render();
        break;
      case "close-modal":
        state.factModal = null;
        render();
        break;
      case "save-fact-modal":
        if (!state.factModal) break;
        if (state.factModal.text.trim().length < 12) {
          state.factModal.error = t("mmFactError");
          render();
          break;
        }
        if (state.factModal.mode === "add") {
          state.ragFacts.unshift({
            id: "f-" + Date.now(),
            category: state.factModal.category,
            source: "Manual",
            lang: state.locale === "pt-BR" ? "PT-BR" : "EN",
            text: state.factModal.text.trim()
          });
        } else {
          state.ragFacts.forEach(function (f) {
            if (f.id === state.factModal.id) {
              f.category = state.factModal.category;
              f.text = state.factModal.text.trim();
            }
          });
        }
        state.factModal = null;
        render();
        showToast("RAG fact saved and re-embedded via fastembed.");
        break;
      case "delete-fact":
        state.ragFacts = state.ragFacts.filter(function (f) { return f.id !== id; });
        render();
        showToast("Fact removed from pgvector RAG memory.");
        break;

      // Settings
      case "test-key":
        state.keyHealth.forEach(function (k) {
          if (k.id === id) {
            k.status = "healthy";
            k.latency = "245 ms";
            k.checked = nowLocalStamp();
          }
        });
        render();
        showToast("Provider probe succeeded (200 OK).");
        break;
      case "reset-key":
        state.keyHealth.forEach(function (k) {
          if (k.id === id) {
            k.status = "healthy";
            k.latency = "Reset";
            k.checked = nowLocalStamp();
          }
        });
        render();
        showToast("Circuit breaker reset cleanly.");
        break;
      case "test-all-keys":
        var ts = nowLocalStamp();
        state.keyHealth.forEach(function (k) {
          k.status = "healthy";
          k.latency = k.id === "k4" ? "Local M5" : "290 ms";
          k.checked = ts;
        });
        render();
        showToast("All 4 LLM endpoints probed and healthy.");
        break;
      case "reset-all-keys":
        state.keyHealth.forEach(function (k) {
          if (k.status === "cooldown") { k.status = "healthy"; k.latency = "Ready"; }
        });
        render();
        showToast("All transient key cooldowns cleared.");
        break;
      case "toggle-fallback":
        state.ollamaFallback = !state.ollamaFallback;
        render();
        break;
      case "toggle-vault":
        state.vaultUnlocked = !state.vaultUnlocked;
        render();
        showToast(state.vaultUnlocked ? "Vault unlocked (AES-256-GCM)." : "Vault locked.");
        break;
      case "save-new-key":
        if (!state.newKeyInput.trim()) {
          showToast("Paste a provider API key first.");
        } else {
          state.newKeyInput = "";
          render();
          showToast("Encrypted and stored in local AES-256-GCM vault.");
        }
        break;

      // Extension
      case "ext-preset":
        state.extPreset = val;
        state.extSaved = false;
        var foundExt = FX.jobs.filter(function (j) { return j.id === val; })[0];
        if (foundExt) {
          state.extTitle = foundExt.title;
          state.extCompany = foundExt.company;
          state.extLocation = foundExt.location;
        }
        render();
        break;
      case "ext-save":
        state.extSaved = true;
        render();
        showToast(t("extSavedMsg"));
        break;
      case "ext-open-web":
        var targetJob = state.extPreset === "offline" ? "workday" : state.extPreset;
        var matched = FX.jobs.filter(function (j) { return j.id === targetJob; })[0];
        if (matched) {
          state.activeJobId = matched.id;
          state.jobUrlInput = matched.url;
        }
        state.viewport = "desktop";
        state.route = "jobs";
        render();
        showToast(t("extOpenWeb") + " -> /jobs");
        break;
    }
  });

  document.addEventListener("submit", function (e) {
    var form = e.target.closest("[data-action='job-submit']");
    if (!form) return;
    e.preventDefault();
    var u = state.jobUrlInput.trim();
    if (!/^https?:\/\/.+/.test(u)) {
      state.jobUrlError = t("jbUrlError");
      render();
      return;
    }
    state.jobUrlError = "";
    render();
    showToast("ATS metadata extracted cleanly.");
  });

  document.addEventListener("input", function (e) {
    var el = e.target;
    var bind = el.getAttribute("data-bind");
    if (bind) {
      state[bind] = el.value;
      if (bind === "trackerSearch" || bind === "memSearch") {
        // Re-render smoothly while preserving focus on search box
        var pos = el.selectionStart;
        render();
        var ref = document.querySelector('[data-bind="' + bind + '"]');
        if (ref) { ref.focus(); try { ref.setSelectionRange(pos, pos); } catch (err) {} }
      }
      return;
    }
    var mBind = el.getAttribute("data-bind-modal");
    if (mBind && state.factModal) {
      state.factModal[mBind] = el.value;
      return;
    }
    if (el.getAttribute("data-action") === "tracker-note") {
      var tid = el.getAttribute("data-id");
      state.trackerItems.forEach(function (it) { if (it.id === tid) it.notes = el.value; });
    }
  });

  document.addEventListener("change", function (e) {
    var el = e.target;
    var act = el.getAttribute("data-action");
    var id = el.getAttribute("data-id");
    if (act === "tracker-status") {
      state.trackerItems.forEach(function (it) {
        if (it.id === id) {
          it.status = el.value;
          it.updated = nowLocalStamp();
        }
      });
      render();
      showToast("Application status updated and timestamp persisted.");
    } else if (act === "set-agent-model") {
      state.agentRouting[id] = el.value;
      showToast("Updated routing for " + id + " -> " + el.value);
    } else if (el.getAttribute("data-bind-modal") && state.factModal) {
      state.factModal[el.getAttribute("data-bind-modal")] = el.value;
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (state.factModal) { state.factModal = null; render(); }
      else if (state.profileOpen) { state.profileOpen = false; render(); }
      else if (state.mobileMenuOpen) { state.mobileMenuOpen = false; render(); }
    }
  });

  render();
})();
