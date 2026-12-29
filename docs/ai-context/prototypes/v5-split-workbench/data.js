/* ==========================================================================
   CareerGraph Sprint 10 Prototype Data, Brand SVG Icons & Full EN/PT-BR i18n
   Zero external requests | Zero em-dashes | Realistic domain data only
   ========================================================================== */

(function () {
  "use strict";

  // 5 Original Geometric Brand Marks matching icons/v{1..5}/icon.svg
  window.CG_BRAND_SVGS = {
    i1: function (size) {
      var s = size || 28;
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<rect x="6" y="6" width="116" height="116" rx="28" fill="#0F766E"/>' +
        '<rect x="8.5" y="8.5" width="111" height="111" rx="25.5" fill="none" stroke="#2DD4BF" stroke-opacity="0.35" stroke-width="3"/>' +
        '<path d="M 83.29 86.07 A 30 30 0 1 1 78.21 41.43" fill="none" stroke="#FAF9F6" stroke-width="13" stroke-linecap="round"/>' +
        '<line x1="47" y1="77" x2="64" y2="62" stroke="#FAF9F6" stroke-width="9.6" stroke-linecap="round"/>' +
        '<line x1="64" y1="62" x2="91" y2="38" stroke="#5EEAD4" stroke-width="9.6" stroke-linecap="round"/>' +
        '<circle cx="47" cy="77" r="8.5" fill="#FAF9F6"/>' +
        '<circle cx="64" cy="62" r="7.5" fill="#FAF9F6"/>' +
        '<circle cx="91" cy="38" r="15.5" fill="#0F766E"/>' +
        '<circle cx="91" cy="38" r="12" fill="#5EEAD4"/>' +
        '<circle cx="91" cy="38" r="4.2" fill="#0F766E"/>' +
        "</svg>"
      );
    },
    i2: function (size) {
      var s = size || 28;
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<rect x="6" y="6" width="116" height="116" rx="24" fill="#2563EB"/>' +
        '<rect x="8.5" y="8.5" width="111" height="111" rx="21.5" fill="none" stroke="#93C5FD" stroke-opacity="0.35" stroke-width="3"/>' +
        '<polyline points="30,92 64,64 98,92" fill="none" stroke="#93C5FD" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="30" cy="92" r="7.5" fill="#93C5FD"/>' +
        '<circle cx="98" cy="92" r="7.5" fill="#93C5FD"/>' +
        '<circle cx="64" cy="64" r="8.5" fill="#93C5FD"/>' +
        '<polyline points="30,62 64,34 98,62" fill="none" stroke="#FFFFFF" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="64" cy="34" r="11.5" fill="#FFFFFF"/>' +
        '<circle cx="64" cy="34" r="4.5" fill="#2563EB"/>' +
        "</svg>"
      );
    },
    i3: function (size) {
      var s = size || 28;
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<rect x="6" y="6" width="116" height="116" rx="32" fill="#C2410C"/>' +
        '<rect x="8.5" y="8.5" width="111" height="111" rx="29.5" fill="none" stroke="#FDBA74" stroke-opacity="0.35" stroke-width="3"/>' +
        '<polyline points="60,30 30,30 30,98 90,98 90,66" fill="none" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<line x1="45" y1="50" x2="58" y2="50" stroke="#FED7AA" stroke-opacity="0.78" stroke-width="7.2" stroke-linecap="round"/>' +
        '<line x1="47" y1="81" x2="96" y2="32" stroke="#FEF3C7" stroke-width="12" stroke-linecap="round"/>' +
        '<polyline points="73,32 96,32 96,55" fill="none" stroke="#FEF3C7" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>' +
        "</svg>"
      );
    },
    i4: function (size) {
      var s = size || 28;
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<rect x="6" y="6" width="116" height="116" rx="16" fill="#111113"/>' +
        '<rect x="8.5" y="8.5" width="111" height="111" rx="13.5" fill="none" stroke="#52525B" stroke-opacity="0.75" stroke-width="3.5"/>' +
        '<rect x="26" y="26" width="26" height="76" rx="5" fill="#FFFFFF"/>' +
        '<rect x="26" y="76" width="76" height="26" rx="5" fill="#FFFFFF"/>' +
        '<rect x="26" y="26" width="38" height="26" rx="5" fill="#FFFFFF"/>' +
        '<rect x="74" y="26" width="28" height="28" rx="5" fill="#10B981"/>' +
        "</svg>"
      );
    },
    i5: function (size) {
      var s = size || 28;
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<rect x="6" y="6" width="116" height="116" rx="26" fill="#0E7490"/>' +
        '<rect x="8.5" y="8.5" width="111" height="111" rx="23.5" fill="none" stroke="#22D3EE" stroke-opacity="0.35" stroke-width="3"/>' +
        '<rect x="34" y="22" width="60" height="84" rx="10" fill="#F8FAFC"/>' +
        '<line x1="46" y1="38" x2="76" y2="38" stroke="#94A3B8" stroke-opacity="0.55" stroke-width="7" stroke-linecap="round"/>' +
        '<line x1="46" y1="52" x2="66" y2="52" stroke="#94A3B8" stroke-opacity="0.45" stroke-width="7" stroke-linecap="round"/>' +
        '<path d="M 26 90 Q 66 88 98 38" fill="none" stroke="#0E7490" stroke-width="20" stroke-linecap="round"/>' +
        '<circle cx="26" cy="90" r="13.5" fill="#0E7490"/>' +
        '<circle cx="98" cy="38" r="15.5" fill="#0E7490"/>' +
        '<path d="M 26 90 Q 66 88 98 38" fill="none" stroke="#22D3EE" stroke-width="10.4" stroke-linecap="round"/>' +
        '<circle cx="26" cy="90" r="9.8" fill="#22D3EE"/>' +
        '<circle cx="98" cy="38" r="12" fill="#22D3EE"/>' +
        '<circle cx="98" cy="38" r="4.5" fill="#FFFFFF"/>' +
        "</svg>"
      );
    }
  };

  // Consistent 1.75px stroke inline SVG icons (Lucide-compatible geometry, zero emojis)
  window.CG_UI_ICONS = {
    activity: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    compass: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    briefcase: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
    layers: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    fileCheck: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><polyline points="9 15 11 17 15 13"/></svg>',
    kanban: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>',
    database: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
    sliders: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    sun: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.07" y2="4.93"/></svg>',
    moon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    globe: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    refresh: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    unlock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
    menu: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    sidebar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>',
    shield: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    external: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    alert: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  };

  window.CG_VARIANTS = {
    v1: {
      id: "v1",
      defaultIcon: "i1",
      short: "v1 Editorial",
      name: { en: "Editorial Ledger", "pt-BR": "Editorial Ledger" },
      tradeoff: {
        en: "Airy single-row top nav, editorial serif titles, warm ivory canvas, and generous reading space. Best for calm review of diffs and outreach.",
        "pt-BR": "Topo limpo em linha unica, titulos serifados, fundo marfim suave e leitura espacosa. Ideal para revisar diffs e cartas com calma."
      }
    },
    v2: {
      id: "v2",
      defaultIcon: "i2",
      short: "v2 Mission",
      name: { en: "Mission Control", "pt-BR": "Mission Control" },
      tradeoff: {
        en: "Collapsible grouped left sidebar with live Vault and Phoenix footer, slim utility bar, and dense tabular telemetry for power users.",
        "pt-BR": "Barra lateral esquerda recolhivel com rodape de Cofre e Phoenix, barra superior compacta e densidade tabular alta."
      }
    },
    v3: {
      id: "v3",
      defaultIcon: "i3",
      short: "v3 Bento",
      name: { en: "Studio Bento", "pt-BR": "Studio Bento" },
      tradeoff: {
        en: "Floating centered pill navigation, tactile 16px modular bento cards, and warm burnt terracotta accents with high-contrast neutrals.",
        "pt-BR": "Navegacao flutuante em pilula centralizada, cards bento modulares com cantos de 16px e destaque terracota quente."
      }
    },
    v4: {
      id: "v4",
      defaultIcon: "i4",
      short: "v4 Swiss",
      name: { en: "Swiss Grid", "pt-BR": "Swiss Grid" },
      tradeoff: {
        en: "Two-tier architectural header (status strip + underlined tabs), sharp 4px geometry, uppercase micro-labels, and stark ink plus signal emerald.",
        "pt-BR": "Cabecalho arquitetonico em dois niveis, geometria reta de 4px, micro-rotulos em caixa alta e contraste preto puro com esmeralda."
      }
    },
    v5: {
      id: "v5",
      defaultIcon: "i5",
      short: "v5 Split",
      name: { en: "Split Workbench", "pt-BR": "Split Workbench" },
      tradeoff: {
        en: "Compact 64px expandable left icon rail, slim action bar, calm mineral palette, and right slide-over Profile/Setup workbench drawer.",
        "pt-BR": "Trilho lateral compacto de 64px expansivel, paleta mineral calma e gaveta lateral direita para Perfil e Regras Padrao."
      }
    }
  };

  window.CG_ICON_PACKS = [
    {
      id: "i1",
      dir: "v1",
      paired: "v1 Editorial Ledger",
      color: "#0F766E",
      name: { en: "Graph Node Crest", "pt-BR": "Brasao No de Grafo" },
      desc: {
        en: "Interlocking geometric C-ring with a 3-node ascending mint vector on a deep emerald plate.",
        "pt-BR": "Anel geometrico em C com vetor ascendente de 3 nos em menta sobre base esmeralda."
      }
    },
    {
      id: "i2",
      dir: "v2",
      paired: "v2 Mission Control",
      color: "#2563EB",
      name: { en: "Signal Path Mark", "pt-BR": "Marca Rota de Sinal" },
      desc: {
        en: "Dual ascending telemetry chevrons with an apex routing node on cobalt steel.",
        "pt-BR": "Chevrons duplos ascendentes de telemetria com no de roteamento no topo em azul cobalto."
      }
    },
    {
      id: "i3",
      dir: "v3",
      paired: "v3 Studio Bento",
      color: "#C2410C",
      name: { en: "Career Vector Emblem", "pt-BR": "Emblema Vetor de Carreira" },
      desc: {
        en: "Open-corner white resume document frame pierced by an upward career arrow on terracotta.",
        "pt-BR": "Moldura branca de curriculo com canto aberto atravessada por seta ascendente em terracota."
      }
    },
    {
      id: "i4",
      dir: "v4",
      paired: "v4 Swiss Grid",
      color: "#111113",
      name: { en: "Modular Grid C-Graph", "pt-BR": "Grade Modular C-Graph" },
      desc: {
        en: "Architectural 2x2 modular white C-block with a signal emerald peak square on obsidian.",
        "pt-BR": "Bloco arquitetonico modular em C branco com quadrado de pico esmeralda sobre obsidiana."
      }
    },
    {
      id: "i5",
      dir: "v5",
      paired: "v5 Split Workbench",
      color: "#0E7490",
      name: { en: "Layered Page & Orbit", "pt-BR": "Pagina e Orbita" },
      desc: {
        en: "Clean white resume silhouette traversed by a rising 2-node cyan orbit arc on ocean teal.",
        "pt-BR": "Silhueta limpa de curriculo atravessada por arco orbital ciano de 2 nos em azul petroleo."
      }
    }
  ];

  window.CG_I18N = {
    en: {
      // Harness
      rhVariant: "Variant",
      rhIcon: "Icon Pack",
      rhAuto: "Auto",
      rhSurface: "Surface",
      rhState: "State",
      rhRoute: "Route",
      rhHide: "Hide Bar",
      rhShow: "Review Bar",
      rhUpdateSim: "Simulate Update",
      surfDesktop: "Desktop 1280px",
      surfTablet: "Tablet 768px",
      surfMobile: "Mobile 375px",
      surfExt: "Extension 380px",
      surfIcons: "Icons Pack",
      stDefault: "Default",
      stLoading: "Loading",
      stEmpty: "Empty",
      stError: "Error",
      stStress: "Stress",

      // Nav & Routes
      navOverview: "Overview",
      navOnboarding: "Onboarding",
      navJobs: "Jobs",
      navBatches: "Batches",
      navDelivery: "Delivery",
      navTracker: "Tracker",
      navMemory: "Memory",
      navSettings: "Settings",
      navGroupWorkspace: "Workspace",
      navGroupIntel: "Intelligence",
      navGroupSystem: "System",
      skipMain: "Skip to main content",

      // Header Utilities & Profile Menu
      themeLight: "Light",
      themeDark: "Dark",
      profileBtn: "Profile & Rules",
      profileTitle: "Profile, Default Rules & Setup",
      readinessHeading: "Workspace Readiness",
      vaultLabel: "Local Vault",
      vaultUnlocked: "Unlocked (AES-256-GCM)",
      vaultLocked: "Locked",
      baseCvLabel: "Base CV & RAG",
      baseCvIndexed: "Indexed (42 facts)",
      activeLlmLabel: "Active LLM",
      activeLlmValue: "Gemini 3.5 Flash Lite + Ollama",
      defaultsHeading: "Default Rules",
      defaultTailoring: "Default Tailoring Level",
      tailorConservative: "Conservative",
      tailorBalanced: "Balanced",
      tailorAggressive: "Aggressive",
      defaultCvLang: "Target CV Language",
      langAuto: "Auto",
      themeRow: "Theme",
      uiLangRow: "UI Language",
      autoUpdateRow: "Auto-check updates (6h)",
      versionHeading: "Version & Updates",
      upToDate: "Up to date",
      updateAvail: "Update available",
      checkNow: "Check now",
      checking: "Checking...",
      copyCmd: "Copy",
      copied: "Copied",
      releaseNotes: "Release notes",
      shortcutsHeading: "Quick Setup",
      shortcutOnboarding: "Onboarding Wizard",
      shortcutSettings: "LLM Keys & Vault",
      shortcutStatus: "System Status",
      shortcutPhoenix: "Arize Phoenix (6006)",
      closeMenu: "Close",
      menuUpdatedToast: "Default rule saved and synced across workspace.",
      cmdCopiedToast: "Update command copied to clipboard.",
      checkDoneToast: "Checked GitHub release metadata cleanly (0 telemetry sent).",
      releasePreviewToast: "Release preview: github.com/lucashsouza7/career-graph/releases/tag/v0.11.0",

      // Route 1: Overview
      ovKicker: "System Status & Workspace Overview",
      ovTitle: "Local Career Engineering Stack",
      ovSub: "All core services run on your machine with encrypted keys, local pgvector memory, and zero external telemetry.",
      ovBackend: "FastAPI Backend",
      ovBackendVal: "Healthy",
      ovBackendMeta: "14 ms median latency",
      ovPg: "PostgreSQL 16",
      ovPgVal: "Connected",
      ovPgMeta: "Pool 4 / 20 active",
      ovVec: "pgvector Index",
      ovVecVal: "v0.8.0",
      ovVecMeta: "42 facts indexed (fastembed)",
      ovPhoenix: "Arize Phoenix",
      ovPhoenixVal: "Active",
      ovPhoenixMeta: "Local traces at localhost:6006",
      ovVerTitle: "Version & Update Check",
      ovVerDesc: "Read-only GitHub check runs on startup and every 6 hours with zero telemetry. Updates are never executed automatically.",
      ovInstalled: "Installed",
      ovLatest: "Latest",
      ovLastCheck: "Last checked",
      ovQuickTitle: "Workspace Flows",
      ovQuickSub: "Jump directly to any CareerGraph stage.",
      ovOpenTraces: "Open Phoenix Traces",
      ovCorrId: "Correlation ID",
      ovRoutesBadge: "8 Routes",
      lblPrimaryCloud: "Primary Cloud",
      lblLocalFallback: "Local Fallback",
      lblVaultState: "Vault State",
      lblVaultShortOk: "Vault Unlocked",
      lblVaultShortLock: "Vault Locked",
      lblLightCanvas: "Light Canvas",
      lblDarkCanvas: "Dark Canvas",
      lblBackendOffline: "Backend Offline",
      lblProfileDefault: "Profile Default",
      lblUpdateOn: "v0.11.0 Update ON",
      lblUpdateOff: "v0.10.0 Current",

      // Route 2: Onboarding
      obKicker: "4-Step Setup",
      obTitle: "Onboarding & Base Knowledge",
      obSub: "Verify an active LLM, upload your Base CV, fill experience gaps with Agent 0, and resolve RAG memory conflicts explicitly.",
      obStep1: "LLM Readiness",
      obStep2: "Base CV Upload",
      obStep3: "Agent 0 Interview",
      obStep4: "RAG Conflicts",
      obGateOk: "LLM readiness gate passed. Primary route uses Gemini 3.5 Flash Lite with local Ollama qwen3:14b ready as fallback.",
      obUploadTitle: "Upload your Base CV (.pdf, .docx, .md, .txt)",
      obUploadSub: "Parsed locally and split into atomic verified facts inside PostgreSQL pgvector.",
      obLoadSample: "Load Sample Base CV",
      obSampleLoaded: "Loaded Lucas_Souza_Base_CV.pdf: 6 roles, 42 atomic facts embedded cleanly.",
      obGapTitle: "Agent 0 Gap Interview",
      obGapQuestion: "Your Base CV mentions leading platform migrations at Nubank, but omits concrete p99 latency or uptime improvements. What verified metric can you share?",
      obGapPlaceholder: "Example: Cut payment gateway p99 latency from 420 ms to 135 ms while holding 99.98% uptime across 18M monthly transactions.",
      obSaveAnswer: "Save Answer to RAG",
      obAnswerSaved: "Saved to pgvector RAG memory. Agent 1 will reuse this fact automatically.",
      obConflictTitle: "Explicit RAG Memory Conflict Detected",
      obConflictSub: "A new upload reported a different team size for the same role period. Choose which version to keep.",
      obExistingFact: "Existing Fact (Base CV)",
      obNewFact: "Incoming Fact (Updated CV)",
      obKeepOld: "Keep Old",
      obReplace: "Replace Existing",
      obKeepBoth: "Keep Both (Separate Context)",
      obConflictResolved: "Conflict resolved and persisted in RAG memory",
      obBack: "Back",
      obNext: "Next Step",

      // Route 3: Jobs
      jbKicker: "Ingestion & Tailoring",
      jbTitle: "Job Ingestion, ATS Inspector & Tailor",
      jbSub: "Paste a job URL or capture via the browser extension. CareerGraph detects the ATS profile, target CV language, and runs the 4-agent tailoring graph.",
      jbUrlLabel: "Job Posting URL",
      jbUrlPlaceholder: "https://stripe.wd1.myworkdayjobs.com/en-US/Jobs/job/Senior-Platform-Engineer",
      jbCaptureBtn: "Inspect Job",
      jbUrlError: "Enter a valid http(s) job URL or select a sample portal below.",
      jbSamples: "Sample Portals",
      jbManualTitle: "Ethical Anti-Bot Pause (Manual Paste Required)",
      jbManualDesc: "This portal requires sign-in or blocks automated crawlers. CareerGraph never bypasses logins or CAPTCHAs. Paste the job description text below or capture it with the browser extension.",
      jbManualLabel: "Job Description Text",
      jbManualApply: "Use Pasted Description",
      jbInspectorTitle: "ATS & Language Inspector",
      jbPortal: "Detected ATS",
      jbLangOverride: "Target CV Language",
      jbLangRule: "Job posted in PT-BR, explicitly requests English CV",
      jbAtsRules: "ATS Parser Rules",
      jbAtsRulesVal: "Single-column PDF, standard section headers, zero text boxes, exact skill casing",
      jbTailorTitle: "Single-Job Tailor Pipeline",
      jbTailorLevel: "Tailoring Level",
      jbSyncedHint: "Synced from Profile Default Rules",
      jbRunTailor: "Tailor Resume (4 Agents)",
      jbRunning: "Running Agents 1 to 4...",
      jbReadyDelivery: "Tailoring finished (Score 92/100, 0 fabrications).",
      jbOpenDelivery: "Open Delivery Panel",

      // Route 4: Batches
      btKicker: "Sequential Multi-Job Execution",
      btTitle: "Linear Batch Queue & Live SSE",
      btSub: "Jobs run strictly one by one so facts learned via HITL on Job K improve Job K+1 and API key pools stay deterministic.",
      btGlobalProgress: "Global Batch Progress",
      btCompleted: "completed",
      btDownloadZip: "Download All (ZIP)",
      btCancel: "Cancel Batch",
      btHitlBadge: "HITL Action Required",
      btHitlTitle: "Job 4 Paused: Novel Skill Question",
      btHitlQuestion: "Agent 1 found a required qualification at Mercado Livre not yet in your RAG memory: production Apache Kafka partitioning above 50k messages/sec. Add verified experience or skip.",
      btHitlFill: "Fill Realistic Answer",
      btHitlSubmit: "Save to RAG & Resume Batch",
      btHitlSkip: "Skip Question",
      btHitlResolved: "Answer saved to pgvector RAG memory. Batch resumed and Job 4 completed.",
      btQueueTitle: "Sequential Queue (10 Jobs)",
      btSseTitle: "Live SSE Stream",
      btColJob: "Role & Company",
      btColAts: "ATS",
      btColStage: "Pipeline Stage",
      btColActions: "Actions",

      // Route 5: Delivery
      dlKicker: "Unified Delivery Panel",
      dlTitle: "Senior Platform Engineer at Stripe",
      dlTabScore: "Recruiter Scorecard",
      dlTabDiff: "What Changed & Why",
      dlTabMachine: "Human vs. Machine",
      dlTabOutreach: "Outreach (Cover Letter & DM)",
      dlScoreLabel: "Recruiter Match Score",
      dlAntiHalluc: "Zero Fabrications Verified",
      dlParserPass: "ATS Parser Audit: PASS (99.4% fidelity)",
      dlRevisions: "Agent 3 Revisions: 1 / 2",
      dlMatchedKw: "Matched ATS Keywords",
      dlGaps: "Honest Skill Gaps (Never Fabricated)",
      dlFeedback: "Agent 3 Recruiter Notes",
      dlDiffSummary: "Structured Resume Changes",
      dlDiffToggle: "Show Line-by-Line Diff",
      dlHumanTitle: "Human Preview (WeasyPrint ATS PDF)",
      dlMachineTitle: "Machine Output (pdfplumber Raw Text)",
      dlCopyText: "Copy Extracted Text",
      dlOutreachLang: "Outreach Language",
      dlHumanizerBadge: "Humanizer Verified: 0 em-dashes, 0 AI cliches",
      dlRegenerate: "Regenerate Drafts",
      dlCoverTitle: "Cover Letter",
      dlDmTitle: "Recruiter Direct Message",
      dlCopy: "Copy",
      dlExportPdf: "PDF",
      dlExportTxt: "TXT",
      dlExportMd: "MD",

      // Route 6: Tracker
      trKicker: "Application Pipeline",
      trTitle: "Mini Application Tracker",
      trSub: "Track every tailored resume across Generated, Applied, Interview, and Rejected stages with persistent notes and quick downloads.",
      trViewTable: "Table",
      trViewKanban: "Kanban",
      trSearchPh: "Filter by company, role, or ATS...",
      trAllStatuses: "All",
      trStGenerated: "Generated",
      trStApplied: "Applied",
      trStInterview: "Interview",
      trStRejected: "Rejected",
      trColRole: "Company & Role",
      trColScore: "Score",
      trColStatus: "Status",
      trColUpdated: "Applied / Updated",
      trColNotes: "Notes",
      trColLinks: "Delivery",
      trOpen: "Open",
      trNotesPh: "Add interview note...",

      // Route 7: Memory
      mmKicker: "Cross-Lingual pgvector Knowledge Base",
      mmTitle: "RAG Memory Manager & JSON Backup",
      mmSub: "Inspect, edit, and back up every atomic career fact used by Agents 0 to 3. Backups contain zero API keys or vault secrets.",
      mmSearchPh: "Search facts in EN or PT-BR...",
      mmModeKeyword: "Keyword",
      mmModeSemantic: "Semantic (pgvector)",
      mmAddFact: "Add Fact",
      mmExportJson: "Export JSON",
      mmImportJson: "Import JSON",
      mmImportMerge: "Merge (Deduplicate)",
      mmImportReplace: "Replace All",
      mmCatAll: "All",
      mmCatExp: "Experience",
      mmCatMetrics: "Metrics",
      mmCatSkills: "Skills",
      mmCatQa: "Interview Q&A",
      mmEdit: "Edit",
      mmDelete: "Delete",
      mmModalAdd: "Add Verified RAG Fact",
      mmModalEdit: "Edit Verified RAG Fact",
      mmFactCategory: "Category",
      mmFactText: "Verified Fact Text",
      mmSaveFact: "Save & Re-embed",
      mmCancel: "Cancel",
      mmFactError: "Enter at least 12 characters of verified experience.",

      // Route 8: Settings
      stKicker: "Providers, Routing & Encrypted Vault",
      stTitle: "Live Key Health, LLM Routing & Vault",
      stSub: "Manage API keys locally inside AES-256-GCM storage, inspect per-model circuit breakers, and configure per-agent routing.",
      stKeyHealthTitle: "Live Key Health Matrix",
      stTestAll: "Test All (4)",
      stResetCool: "Reset Cooldowns",
      stColProvider: "Provider & Key",
      stColModel: "Model",
      stColStatus: "Circuit Status",
      stColChecked: "Last Checked (Local TZ)",
      stColAction: "Controls",
      stBtnTest: "Test",
      stBtnReset: "Reset",
      stRoutingTitle: "Per-Agent Model Routing (Agents 0 to 4)",
      stFallbackLabel: "Cloud-to-Local Ollama Last-Resort Fallback",
      stFallbackDesc: "Automatically fall back to local qwen3:14b if all cloud keys enter cooldown during a batch.",
      stVaultTitle: "Encrypted Local Vault (AES-256-GCM + Argon2id)",
      stVaultDesc: "Master key stays local at /data/secrets/master.key (0600). Existing keys are write-only and masked.",
      stLockVault: "Lock Vault",
      stUnlockVault: "Unlock Vault",
      stAddKeyLabel: "Add Write-Only API Key",
      stAddKeyPh: "Paste provider API key (never shown again after save)",
      stAddKeyBtn: "Save Encrypted Key",

      // Extension Surface
      extTitle: "Browser Extension Popup (380px Manifest V3)",
      extSub: "Test how the popup adapts to the active variant, selected icon, Light/Dark mode, and EN/PT-BR locale.",
      extPresetLabel: "Simulate Active Tab",
      extJobTitle: "Job Title",
      extCompany: "Company",
      extLocation: "Location",
      extExtracted: "chars extracted from active tab",
      extSaveBtn: "Save to CareerGraph",
      extSavedMsg: "Saved to local CareerGraph backend.",
      extOpenWeb: "Open in CareerGraph",
      extOfflineMsg: "Local backend not reachable on localhost:3000. Run docker compose up and retry.",
      extPrivacy: "Local-only: activeTab + localhost:3000",

      // Icons Pack View
      icKicker: "Brand Identity & Dual-Chrome Verification",
      icTitle: "CareerGraph Brand Logo & Extension Icon Packs",
      icSub: "Compare all 5 original geometric SVG/PNG icon packs across Light and Dark browser toolbars, tab favicons, and exact 16/32/48/128px export scales.",
      icLogoShowcase: "Full Brand Logo Lockup (Light & Dark Canvases)",
      icToolbarShowcase: "Browser Toolbar (16px & 32px) + Tab Favicon Legibility",
      icLightChrome: "Light Browser Chrome (#F1F3F4)",
      icDarkChrome: "Dark Browser Chrome (#202124)",
      icScaleStrip: "Standalone PNG Export Scales (icons/v{N}/icon-{size}.png)",
      icGalleryTitle: "Compare & Mix-and-Match All 5 Icon Concepts",
      icSelectBtn: "Apply Icon",
      icSelectedBtn: "Active Icon",

      // Review States (Empty / Error)
      emptyTitle: "No records in this view yet",
      emptyDesc: "Start by uploading your Base CV in Onboarding or capturing your first job posting from the browser extension.",
      emptyCta: "Go to Onboarding",
      errorTitle: "Could not reach local CareerGraph API",
      errorDesc: "The backend container did not respond within 3 seconds. Verify Docker is running with docker compose up -d and retry.",
      errorCta: "Retry Connection"
    },

    "pt-BR": {
      // Harness
      rhVariant: "Variante",
      rhIcon: "Pacote Icone",
      rhAuto: "Auto",
      rhSurface: "Superficie",
      rhState: "Estado",
      rhRoute: "Rota",
      rhHide: "Ocultar Barra",
      rhShow: "Barra Revisao",
      rhUpdateSim: "Simular Update",
      surfDesktop: "Desktop 1280px",
      surfTablet: "Tablet 768px",
      surfMobile: "Mobile 375px",
      surfExt: "Extensao 380px",
      surfIcons: "Pacote Icones",
      stDefault: "Padrao",
      stLoading: "Carregando",
      stEmpty: "Vazio",
      stError: "Erro",
      stStress: "Estresse",

      // Nav & Routes
      navOverview: "Visao Geral",
      navOnboarding: "Onboarding",
      navJobs: "Vagas",
      navBatches: "Lotes",
      navDelivery: "Entrega",
      navTracker: "Rastreador",
      navMemory: "Memoria",
      navSettings: "Ajustes",
      navGroupWorkspace: "Fluxo",
      navGroupIntel: "Inteligencia",
      navGroupSystem: "Sistema",
      skipMain: "Pular para o conteudo principal",

      // Header Utilities & Profile Menu
      themeLight: "Claro",
      themeDark: "Escuro",
      profileBtn: "Perfil e Regras",
      profileTitle: "Perfil, Regras Padrao e Setup",
      readinessHeading: "Prontidao do Workspace",
      vaultLabel: "Cofre Local",
      vaultUnlocked: "Desbloqueado (AES-256-GCM)",
      vaultLocked: "Bloqueado",
      baseCvLabel: "CV Base e RAG",
      baseCvIndexed: "Indexado (42 fatos)",
      activeLlmLabel: "LLM Ativo",
      activeLlmValue: "Gemini 3.5 Flash Lite + Ollama",
      defaultsHeading: "Regras Padrao",
      defaultTailoring: "Nivel de Adaptacao Padrao",
      tailorConservative: "Conservador",
      tailorBalanced: "Equilibrado",
      tailorAggressive: "Agressivo",
      defaultCvLang: "Idioma Alvo do CV",
      langAuto: "Auto",
      themeRow: "Tema",
      uiLangRow: "Idioma da Interface",
      autoUpdateRow: "Verificar atualizacoes (6h)",
      versionHeading: "Versao e Atualizacoes",
      upToDate: "Atualizado",
      updateAvail: "Atualizacao disponivel",
      checkNow: "Verificar agora",
      checking: "Verificando...",
      copyCmd: "Copiar",
      copied: "Copiado",
      releaseNotes: "Notas da versao",
      shortcutsHeading: "Atalhos de Setup",
      shortcutOnboarding: "Assistente Onboarding",
      shortcutSettings: "Chaves LLM e Cofre",
      shortcutStatus: "Status do Sistema",
      shortcutPhoenix: "Arize Phoenix (6006)",
      closeMenu: "Fechar",
      menuUpdatedToast: "Regra padrao salva e sincronizada no workspace.",
      cmdCopiedToast: "Comando de atualizacao copiado.",
      checkDoneToast: "Versao verificada no GitHub sem enviar telemetria.",
      releasePreviewToast: "Previa da release: github.com/lucashsouza7/career-graph/releases/tag/v0.11.0",

      // Route 1: Overview
      ovKicker: "Status do Sistema e Visao Geral",
      ovTitle: "Estacao Local de Engenharia de Carreira",
      ovSub: "Todos os servicos rodam na sua maquina com chaves criptografadas, memoria pgvector local e zero telemetria externa.",
      ovBackend: "Backend FastAPI",
      ovBackendVal: "Saudavel",
      ovBackendMeta: "14 ms latencia mediana",
      ovPg: "PostgreSQL 16",
      ovPgVal: "Conectado",
      ovPgMeta: "Pool 4 / 20 ativo",
      ovVec: "Indice pgvector",
      ovVecVal: "v0.8.0",
      ovVecMeta: "42 fatos indexados (fastembed)",
      ovPhoenix: "Arize Phoenix",
      ovPhoenixVal: "Ativo",
      ovPhoenixMeta: "Traces locais em localhost:6006",
      ovVerTitle: "Verificacao de Versao e Atualizacoes",
      ovVerDesc: "Consulta somente leitura no GitHub ao iniciar e a cada 6 horas, sem telemetria. Atualizacoes nunca rodam sozinhas.",
      ovInstalled: "Instalada",
      ovLatest: "Mais recente",
      ovLastCheck: "Ultima checagem",
      ovQuickTitle: "Fluxos do Workspace",
      ovQuickSub: "Acesse diretamente qualquer etapa do CareerGraph.",
      ovOpenTraces: "Abrir Traces Phoenix",
      ovCorrId: "ID de Correlacao",
      ovRoutesBadge: "8 Rotas",
      lblPrimaryCloud: "Nuvem Principal",
      lblLocalFallback: "Fallback Local",
      lblVaultState: "Estado do Cofre",
      lblVaultShortOk: "Cofre Desbloqueado",
      lblVaultShortLock: "Cofre Bloqueado",
      lblLightCanvas: "Fundo Claro",
      lblDarkCanvas: "Fundo Escuro",
      lblBackendOffline: "Backend Offline",
      lblProfileDefault: "Padrao do Perfil",
      lblUpdateOn: "Update v0.11.0 ATIVO",
      lblUpdateOff: "v0.10.0 Atual",

      // Route 2: Onboarding
      obKicker: "Configuracao em 4 Etapas",
      obTitle: "Onboarding e Base de Conhecimento",
      obSub: "Valide um LLM ativo, envie seu CV Base, preencha lacunas com o Agente 0 e resolva conflitos na memoria RAG.",
      obStep1: "Prontidao LLM",
      obStep2: "Envio do CV Base",
      obStep3: "Entrevista Agente 0",
      obStep4: "Conflitos RAG",
      obGateOk: "Portao de LLM aprovado. Rota principal usa Gemini 3.5 Flash Lite com Ollama qwen3:14b pronto em fallback.",
      obUploadTitle: "Envie seu CV Base (.pdf, .docx, .md, .txt)",
      obUploadSub: "Processado localmente e dividido em fatos atomicos verificados no PostgreSQL pgvector.",
      obLoadSample: "Carregar CV de Exemplo",
      obSampleLoaded: "Lucas_Souza_Base_CV.pdf carregado: 6 cargos e 42 fatos atomicos indexados.",
      obGapTitle: "Entrevista de Lacunas (Agente 0)",
      obGapQuestion: "Seu CV Base cita migracoes de plataforma no Nubank, mas sem metricas de latencia p99 ou disponibilidade. Qual resultado real voce pode confirmar?",
      obGapPlaceholder: "Exemplo: Reduzi a latencia p99 do gateway de pagamentos de 420 ms para 135 ms mantendo 99,98% de disponibilidade.",
      obSaveAnswer: "Salvar Resposta no RAG",
      obAnswerSaved: "Salvo na memoria RAG pgvector. O Agente 1 reutilizara este fato automaticamente.",
      obConflictTitle: "Conflito Explicito Detectado na Memoria RAG",
      obConflictSub: "Um novo envio trouxe tamanho de equipe diferente para o mesmo periodo. Escolha qual versao manter.",
      obExistingFact: "Fato Existente (CV Base)",
      obNewFact: "Novo Fato (CV Atualizado)",
      obKeepOld: "Manter Anterior",
      obReplace: "Substituir Existente",
      obKeepBoth: "Manter Ambos (Contextos Distintos)",
      obConflictResolved: "Conflito resolvido e salvo na memoria RAG",
      obBack: "Voltar",
      obNext: "Proxima Etapa",

      // Route 3: Jobs
      jbKicker: "Captura e Adaptacao",
      jbTitle: "Captura de Vagas, Inspetor ATS e Adaptacao",
      jbSub: "Cole a URL da vaga ou capture pela extensao do navegador. O sistema detecta o perfil ATS, idioma alvo do CV e executa os 4 agentes.",
      jbUrlLabel: "URL da Vaga",
      jbUrlPlaceholder: "https://stripe.wd1.myworkdayjobs.com/en-US/Jobs/job/Senior-Platform-Engineer",
      jbCaptureBtn: "Inspecionar Vaga",
      jbUrlError: "Informe uma URL http(s) valida ou escolha um portal de exemplo abaixo.",
      jbSamples: "Portais de Exemplo",
      jbManualTitle: "Pausa Etica Anti-Bot (Colagem Manual Necessaria)",
      jbManualDesc: "Este portal exige login ou bloqueia crawlers automaticos. O CareerGraph nunca burla login ou CAPTCHA. Cole a descricao da vaga abaixo ou use a extensao.",
      jbManualLabel: "Texto da Descricao da Vaga",
      jbManualApply: "Usar Descricao Colada",
      jbInspectorTitle: "Inspetor ATS e Idioma",
      jbPortal: "ATS Detectado",
      jbLangOverride: "Idioma Alvo do CV",
      jbLangRule: "Vaga escrita em PT-BR, solicita curriculo em Ingles",
      jbAtsRules: "Regras de Parser ATS",
      jbAtsRulesVal: "PDF em coluna unica, secoes padrao, zero caixas de texto, siglas exatas",
      jbTailorTitle: "Pipeline de Adaptacao Individual",
      jbTailorLevel: "Nivel de Adaptacao",
      jbSyncedHint: "Sincronizado das Regras Padrao do Perfil",
      jbRunTailor: "Adaptar Curriculo (4 Agentes)",
      jbRunning: "Executando Agentes 1 a 4...",
      jbReadyDelivery: "Adaptacao concluida (Nota 92/100, 0 fabricacoes).",
      jbOpenDelivery: "Abrir Painel de Entrega",

      // Route 4: Batches
      btKicker: "Execucao Linear Multi-Vagas",
      btTitle: "Fila Linear de Lote e SSE ao Vivo",
      btSub: "As vagas rodam estritamente uma a uma para que fatos aprendidos via HITL na Vaga K melhorem a Vaga K+1.",
      btGlobalProgress: "Progresso Global do Lote",
      btCompleted: "concluidas",
      btDownloadZip: "Baixar Tudo (ZIP)",
      btCancel: "Cancelar Lote",
      btHitlBadge: "Acao HITL Necessaria",
      btHitlTitle: "Vaga 4 Pausada: Pergunta de Competencia Nova",
      btHitlQuestion: "O Agente 1 identificou um requisito no Mercado Livre ausente na sua memoria RAG: particionamento Apache Kafka acima de 50 mil msgs/s. Informe contexto real ou pule.",
      btHitlFill: "Preencher Resposta Real",
      btHitlSubmit: "Salvar no RAG e Retomar Lote",
      btHitlSkip: "Pular Pergunta",
      btHitlResolved: "Resposta salva no pgvector RAG. Lote retomado e Vaga 4 concluida.",
      btQueueTitle: "Fila Sequencial (10 Vagas)",
      btSseTitle: "Fluxo SSE ao Vivo",
      btColJob: "Cargo e Empresa",
      btColAts: "ATS",
      btColStage: "Etapa do Pipeline",
      btColActions: "Acoes",

      // Route 5: Delivery
      dlKicker: "Painel Unificado de Entrega",
      dlTitle: "Engenheiro de Plataforma Senior na Stripe",
      dlTabScore: "Placar do Recrutador",
      dlTabDiff: "O Que Mudou e Por Que",
      dlTabMachine: "Humano vs. Maquina",
      dlTabOutreach: "Abordagem (Carta e Mensagem)",
      dlScoreLabel: "Nota de Aderencia ATS",
      dlAntiHalluc: "Zero Fabricacoes Verificado",
      dlParserPass: "Auditoria Parser ATS: APROVADO (99,4% fidelidade)",
      dlRevisions: "Revisoes Agente 3: 1 / 2",
      dlMatchedKw: "Palavras-Chave ATS Atendidas",
      dlGaps: "Lacunas Honestas (Nunca Inventadas)",
      dlFeedback: "Notas do Agente 3 (Recrutador)",
      dlDiffSummary: "Alteracoes Estruturadas do Curriculo",
      dlDiffToggle: "Exibir Diff Linha a Linha",
      dlHumanTitle: "Previa Humana (PDF ATS WeasyPrint)",
      dlMachineTitle: "Leitura de Maquina (Texto Bruto pdfplumber)",
      dlCopyText: "Copiar Texto Extraido",
      dlOutreachLang: "Idioma da Abordagem",
      dlHumanizerBadge: "Humanizer Verificado: 0 travessoes, 0 cliches de IA",
      dlRegenerate: "Regerar Rascunhos",
      dlCoverTitle: "Carta de Apresentacao",
      dlDmTitle: "Mensagem Direta para Recrutador",
      dlCopy: "Copiar",
      dlExportPdf: "PDF",
      dlExportTxt: "TXT",
      dlExportMd: "MD",

      // Route 6: Tracker
      trKicker: "Funil de Candidaturas",
      trTitle: "Mini Rastreador de Candidaturas",
      trSub: "Acompanhe cada curriculo adaptado em Gerado, Aplicado, Entrevista e Rejeitado com notas persistidas e downloads rapidos.",
      trViewTable: "Tabela",
      trViewKanban: "Kanban",
      trSearchPh: "Filtrar por empresa, cargo ou ATS...",
      trAllStatuses: "Todos",
      trStGenerated: "Gerado",
      trStApplied: "Aplicado",
      trStInterview: "Entrevista",
      trStRejected: "Rejeitado",
      trColRole: "Empresa e Cargo",
      trColScore: "Nota",
      trColStatus: "Status",
      trColUpdated: "Aplicado / Atualizado",
      trColNotes: "Notas",
      trColLinks: "Entrega",
      trOpen: "Abrir",
      trNotesPh: "Adicionar nota da entrevista...",

      // Route 7: Memory
      mmKicker: "Base de Conhecimento pgvector Cross-Lingual",
      mmTitle: "Gerenciador de Memoria RAG e Backup JSON",
      mmSub: "Inspecione, edite e faca backup de cada fato atomico usado pelos Agentes 0 a 3. O backup nunca inclui chaves ou segredos do cofre.",
      mmSearchPh: "Buscar fatos em PT-BR ou EN...",
      mmModeKeyword: "Palavra-chave",
      mmModeSemantic: "Semantica (pgvector)",
      mmAddFact: "Novo Fato",
      mmExportJson: "Exportar JSON",
      mmImportJson: "Importar JSON",
      mmImportMerge: "Mesclar (Sem Duplicar)",
      mmImportReplace: "Substituir Tudo",
      mmCatAll: "Todos",
      mmCatExp: "Experiencia",
      mmCatMetrics: "Metricas",
      mmCatSkills: "Competencias",
      mmCatQa: "Q&A Entrevista",
      mmEdit: "Editar",
      mmDelete: "Excluir",
      mmModalAdd: "Adicionar Fato RAG Verificado",
      mmModalEdit: "Editar Fato RAG Verificado",
      mmFactCategory: "Categoria",
      mmFactText: "Texto do Fato Verificado",
      mmSaveFact: "Salvar e Re-indexar",
      mmCancel: "Cancelar",
      mmFactError: "Informe pelo menos 12 caracteres de experiencia verificada.",

      // Route 8: Settings
      stKicker: "Provedores, Roteamento e Cofre Criptografado",
      stTitle: "Saude de Chaves, Roteamento LLM e Cofre",
      stSub: "Gerencie chaves localmente em armazenamento AES-256-GCM, monitore circuit breakers por modelo e configure cada agente.",
      stKeyHealthTitle: "Matriz de Saude das Chaves ao Vivo",
      stTestAll: "Testar Todas (4)",
      stResetCool: "Limpar Cooldowns",
      stColProvider: "Provedor e Chave",
      stColModel: "Modelo",
      stColStatus: "Estado do Circuito",
      stColChecked: "Ultima Checagem (Fuso Local)",
      stColAction: "Controles",
      stBtnTest: "Testar",
      stBtnReset: "Resetar",
      stRoutingTitle: "Roteamento por Agente (Agentes 0 a 4)",
      stFallbackLabel: "Fallback de Ultimo Recurso para Ollama Local",
      stFallbackDesc: "Alterna automaticamente para qwen3:14b local se todas as chaves em nuvem entrarem em cooldown.",
      stVaultTitle: "Cofre Local Criptografado (AES-256-GCM + Argon2id)",
      stVaultDesc: "A chave mestra permanece local em /data/secrets/master.key (0600). Chaves salvas ficam mascaradas em modo somente escrita.",
      stLockVault: "Bloquear Cofre",
      stUnlockVault: "Desbloquear Cofre",
      stAddKeyLabel: "Adicionar Chave API (Somente Escrita)",
      stAddKeyPh: "Cole a chave API do provedor (nunca exibida novamente)",
      stAddKeyBtn: "Salvar Chave Criptografada",

      // Extension Surface
      extTitle: "Popup da Extensao do Navegador (380px Manifest V3)",
      extSub: "Valide como o popup herda a variante ativa, o icone escolhido, modo Claro/Escuro e idioma EN/PT-BR.",
      extPresetLabel: "Simular Aba Ativa",
      extJobTitle: "Cargo da Vaga",
      extCompany: "Empresa",
      extLocation: "Localizacao",
      extExtracted: "caracteres extraidos da aba ativa",
      extSaveBtn: "Salvar no CareerGraph",
      extSavedMsg: "Salvo no backend local do CareerGraph.",
      extOpenWeb: "Abrir no CareerGraph",
      extOfflineMsg: "Backend local indisponivel em localhost:3000. Execute docker compose up e tente novamente.",
      extPrivacy: "Apenas local: activeTab + localhost:3000",

      // Icons Pack View
      icKicker: "Identidade Visual e Legibilidade Dual-Chrome",
      icTitle: "Logotipo CareerGraph e Pacotes de Icones da Extensao",
      icSub: "Compare os 5 pacotes geometricos originais em SVG e PNG sobre barras de navegador Clara e Escura, favicons de aba e escalas 16/32/48/128px.",
      icLogoShowcase: "Logotipo Completo (Fundos Claro e Escuro)",
      icToolbarShowcase: "Barra do Navegador (16px e 32px) + Legibilidade de Favicon",
      icLightChrome: "Chrome / Edge Claro (#F1F3F4)",
      icDarkChrome: "Chrome / Edge Escuro (#202124)",
      icScaleStrip: "Escalas PNG Exportadas (icons/v{N}/icon-{size}.png)",
      icGalleryTitle: "Compare e Combine os 5 Conceitos de Icone",
      icSelectBtn: "Aplicar Icone",
      icSelectedBtn: "Icone Ativo",

      // Review States
      emptyTitle: "Nenhum registro nesta visualizacao ainda",
      emptyDesc: "Comece enviando seu CV Base no Onboarding ou capture sua primeira vaga pela extensao do navegador.",
      emptyCta: "Ir para Onboarding",
      errorTitle: "Nao foi possivel conectar a API local do CareerGraph",
      errorDesc: "O container backend nao respondeu em 3 segundos. Verifique o Docker com docker compose up -d e tente novamente.",
      errorCta: "Tentar Novamente"
    }
  };

  // Realistic CareerGraph Domain Fixtures (Production-grade domain data, zero placeholders)
  window.CG_FIXTURES = {
    jobs: [
      {
        id: "workday",
        label: "Workday: Stripe",
        portal: "Workday ATS",
        url: "https://stripe.wd1.myworkdayjobs.com/en-US/Jobs/job/Senior-Platform-Engineer_R04192",
        title: "Senior Platform Engineer",
        company: "Stripe",
        location: "Sao Paulo, Brazil (Hybrid)",
        chars: 4280,
        manualPaste: false,
        langOverride: "EN (Auto-detected from posting)"
      },
      {
        id: "gupy",
        label: "Gupy: Mercado Livre",
        portal: "Gupy ATS",
        url: "https://mercadolivre.gupy.io/jobs/8492011",
        title: "Engenheiro de Software Backend Staff",
        company: "Mercado Livre",
        location: "Osasco, SP (Hybrid)",
        chars: 3910,
        manualPaste: false,
        langOverride: "EN (Override: PT-BR posting requests English CV)"
      },
      {
        id: "greenhouse",
        label: "Greenhouse: Linear",
        portal: "Greenhouse ATS",
        url: "https://boards.greenhouse.io/linear/jobs/5029148",
        title: "Senior Infrastructure Engineer",
        company: "Linear",
        location: "Remote (Americas / Europe)",
        chars: 3540,
        manualPaste: false,
        langOverride: "EN (Native English posting)"
      },
      {
        id: "linkedin",
        label: "LinkedIn: Auth Wall",
        portal: "LinkedIn (Manual Paste)",
        url: "https://www.linkedin.com/jobs/view/4092817263",
        title: "Principal Distributed Systems Engineer",
        company: "Nubank",
        location: "Sao Paulo, SP (Remote-first)",
        chars: 0,
        manualPaste: true,
        langOverride: "PT-BR (Pending pasted description)"
      }
    ],

    batchJobs: [
      { id: 1, role: "Senior Platform Engineer", company: "Stripe", ats: "Workday", status: "done", score: 92, stage: "Completed (PDF/DOCX/MD)" },
      { id: 2, role: "Senior Infrastructure Engineer", company: "Linear", ats: "Greenhouse", status: "done", score: 89, stage: "Completed (PDF/DOCX/MD)" },
      { id: 3, role: "Staff Reliability Engineer", company: "Datadog", ats: "Greenhouse", status: "done", score: 91, stage: "Completed (PDF/DOCX/MD)" },
      { id: 4, role: "Staff Backend Engineer", company: "Mercado Livre", ats: "Gupy", status: "hitl", score: null, stage: "Paused on Agent 1 HITL" },
      { id: 5, role: "Senior Backend Engineer", company: "Vercel", ats: "Ashby", status: "queued", score: null, stage: "Queued (5 of 10)" },
      { id: 6, role: "Lead Platform Architect", company: "Shopify", ats: "SmartRecruiters", status: "queued", score: null, stage: "Queued (6 of 10)" },
      { id: 7, role: "Senior Systems Engineer", company: "Wise", ats: "Lever", status: "queued", score: null, stage: "Queued (7 of 10)" },
      { id: 8, role: "Backend Tech Lead", company: "Nubank", ats: "Greenhouse", status: "queued", score: null, stage: "Queued (8 of 10)" },
      { id: 9, role: "Cloud Infrastructure Engineer", company: "Cloudflare", ats: "Greenhouse", status: "queued", score: null, stage: "Queued (9 of 10)" },
      { id: 10, role: "Distributed Systems Engineer", company: "Supabase", ats: "Ashby", status: "queued", score: null, stage: "Queued (10 of 10)" }
    ],

    // Strictly humanized Outreach drafts (ZERO em-dashes, ZERO AI cliches)
    outreach: {
      en: {
        coverSubject: "Application for Senior Platform Engineer (Lucas Souza)",
        coverBody:
          "Hello Stripe Hiring Team,\n\n" +
          "I am applying for the Senior Platform Engineer role in Sao Paulo. Over the past six years, I have built and operated high-throughput payment and infrastructure services in Python, Go, PostgreSQL, and Kubernetes.\n\n" +
          "At Nubank, I led the migration of our settlement APIs onto isolated PostgreSQL shards and OpenTelemetry tracing. That change reduced p99 checkout latency from 420 ms to 135 ms while holding 99.98% monthly uptime across 18 million transactions. Earlier at PagSeguro, I redesigned CI/CD pipelines with Terraform and GitHub Actions, cutting production deploy time from 48 minutes to 9 minutes.\n\n" +
          "Your team's focus on predictable multi-region failover matches the infrastructure problems I enjoy solving every day. I would welcome the chance to discuss how my experience in reliability and observability can support your roadmap.\n\n" +
          "Best regards,\nLucas Souza",
        dmBody:
          "Hi Marina, I just applied for the Senior Platform Engineer opening at Stripe in Sao Paulo. Over the last six years I have worked on PostgreSQL sharding, Kubernetes, and OpenTelemetry for payment APIs (most recently cutting p99 latency from 420 ms to 135 ms at Nubank). Happy to share any extra technical details if helpful."
      },
      "pt-BR": {
        coverSubject: "Candidatura para Senior Platform Engineer (Lucas Souza)",
        coverBody:
          "Ola equipe de contratacao da Stripe,\n\n" +
          "Estou me candidatando para a vaga de Senior Platform Engineer em Sao Paulo. Nos ultimos seis anos, projetei e operei servicos criticos de pagamentos e infraestrutura usando Python, Go, PostgreSQL e Kubernetes.\n\n" +
          "No Nubank, liderei a migracao das APIs de liquidacao para shards isolados de PostgreSQL com rastreamento OpenTelemetry. Essa mudanca reduziu a latencia p99 de 420 ms para 135 ms mantendo 99,98% de disponibilidade em 18 milhoes de transacoes mensais. Antes disso, no PagSeguro, reestruturei pipelines com Terraform e GitHub Actions e reduzi o tempo de deploy em producao de 48 minutos para 9 minutos.\n\n" +
          "O foco da equipe em failover multirregiao previsivel coincide com os desafios tecnicos que resolvo no dia a dia. Ficarei feliz em conversar sobre como minha experiencia em confiabilidade pode ajudar o time.\n\n" +
          "Atenciosamente,\nLucas Souza",
        dmBody:
          "Oi Marina, acabei de me candidatar para a vaga de Senior Platform Engineer na Stripe em Sao Paulo. Trabalho ha seis anos com PostgreSQL, Kubernetes e OpenTelemetry em APIs de pagamento (recentemente reduzi a latencia p99 de 420 ms para 135 ms no Nubank). Se precisar de algum detalhe tecnico adicional, fico a disposicao."
      },
      es: {
        coverSubject: "Postulacion para Senior Platform Engineer (Lucas Souza)",
        coverBody:
          "Hola equipo de seleccion de Stripe,\n\n" +
          "Me postulo para la posicion de Senior Platform Engineer en Sao Paulo. Durante los ultimos seis anos he disenado y operado servicios criticos de pagos e infraestructura con Python, Go, PostgreSQL y Kubernetes.\n\n" +
          "En Nubank lidere la migracion de las APIs de liquidacion hacia particiones aisladas de PostgreSQL con trazas de OpenTelemetry. Ese cambio redujo la latencia p99 de 420 ms a 135 ms manteniendo un 99,98% de disponibilidad en 18 millones de transacciones mensuales. Anteriormente en PagSeguro rediseñe flujos de despliegue con Terraform y GitHub Actions, bajando el tiempo de publicacion de 48 minutos a 9 minutos.\n\n" +
          "El enfoque del equipo en tolerancia a fallos multirregion coincide con los problemas tecnicos en los que trabajo a diario. Me gustaria conversar sobre como puedo aportar al equipo.\n\n" +
          "Saludos cordiales,\nLucas Souza",
        dmBody:
          "Hola Marina, acabo de postularme para la vacante de Senior Platform Engineer en Stripe en Sao Paulo. Tengo seis anos de experiencia en PostgreSQL, Kubernetes y OpenTelemetry para APIs de pagos (en Nubank reduje la latencia p99 de 420 ms a 135 ms). Quedo atento si deseas revisar algun detalle adicional."
      }
    },

    trackerItems: [
      { id: "run-101", company: "Stripe", role: "Senior Platform Engineer", ats: "Workday", score: 92, status: "interview", updated: "2026-12-22 14:18:05 -03", notes: "Technical screen scheduled for Thursday 15:00." },
      { id: "run-102", company: "Linear", role: "Senior Infrastructure Engineer", ats: "Greenhouse", score: 89, status: "applied", updated: "2026-12-22 11:04:22 -03", notes: "Submitted tailored EN CV + humanized cover letter." },
      { id: "run-103", company: "Datadog", role: "Staff Reliability Engineer", ats: "Greenhouse", score: 91, status: "applied", updated: "2026-12-21 19:42:10 -03", notes: "Referred by former SRE colleague." },
      { id: "run-104", company: "Mercado Livre", role: "Staff Backend Engineer", ats: "Gupy", score: 87, status: "generated", updated: "2026-12-22 14:40:12 -03", notes: "Ready for submission after Kafka RAG update." },
      { id: "run-105", company: "Vercel", role: "Senior Backend Engineer", ats: "Ashby", score: 90, status: "generated", updated: "2026-12-21 16:12:49 -03", notes: "Reviewing EU/Americas timezone overlap." },
      { id: "run-106", company: "Nubank", role: "Principal Distributed Systems", ats: "Greenhouse", score: 94, status: "interview", updated: "2026-12-20 10:30:00 -03", notes: "System design loop passed; hiring manager chat next." },
      { id: "run-107", company: "Shopify", role: "Lead Platform Architect", ats: "SmartRecruiters", score: 84, status: "rejected", updated: "2026-12-18 09:15:33 -03", notes: "Role filled internally before onsite round." },
      { id: "run-108", company: "Wise", role: "Senior Systems Engineer", ats: "Lever", score: 88, status: "applied", updated: "2026-12-19 17:50:19 -03", notes: "Applied directly via Lever portal." }
    ],

    ragFacts: [
      { id: "f-01", category: "Metrics", source: "Base CV", lang: "EN", text: "Reduced payment settlement p99 latency from 420 ms to 135 ms across 18M monthly transactions at Nubank (2022-2025)." },
      { id: "f-02", category: "Experience", source: "Base CV", lang: "EN", text: "Led a 6-engineer platform infrastructure squad owning PostgreSQL sharding, Kubernetes upgrades, and OpenTelemetry collectors." },
      { id: "f-03", category: "Metrics", source: "Agent 0", lang: "PT-BR", text: "Reduziu o tempo medio de deploy em producao no PagSeguro de 48 minutos para 9 minutos usando Terraform e GitHub Actions." },
      { id: "f-04", category: "Skills", source: "Base CV", lang: "EN", text: "Production stack: Python (FastAPI, asyncio), Go, PostgreSQL 16 + pgvector, Kubernetes, Terraform, OpenTelemetry, Docker." },
      { id: "f-05", category: "Interview Q&A", source: "Batch HITL", lang: "EN", text: "Designed zero-downtime blue/green PostgreSQL migrations using logical replication with automated rollback checks." },
      { id: "f-06", category: "Experience", source: "Base CV", lang: "PT-BR", text: "Mentoria tecnica para 4 engenheiros plenos em arquitetura orientada a eventos e observabilidade estruturada." }
    ],

    keyHealth: [
      { id: "k1", provider: "Google Gemini", mask: "AIza...8K2m", model: "gemini-3.5-flash-lite", status: "healthy", latency: "310 ms", checked: "2026-12-22 14:45:10 -03" },
      { id: "k2", provider: "OpenAI", mask: "sk-p...4Qx9", model: "gpt-6-luna", status: "cooldown", latency: "429 (42s)", checked: "2026-12-22 14:44:28 -03" },
      { id: "k3", provider: "Anthropic", mask: "sk-a...9Tz1", model: "claude-sonnet-5-5", status: "healthy", latency: "540 ms", checked: "2026-12-22 14:45:10 -03" },
      { id: "k4", provider: "Local Ollama", mask: "localhost:11434", model: "qwen3:14b", status: "standby", latency: "Local M5", checked: "2026-12-22 14:45:10 -03" }
    ]
  };
})();
