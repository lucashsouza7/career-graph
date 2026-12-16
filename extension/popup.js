const CAREERGRAPH_ORIGIN = "http://localhost:3000";
const INGEST_ENDPOINT = `${CAREERGRAPH_ORIGIN}/api/backend/api/v1/jobs/ingest`;
const MIN_TEXT_CHARS = 40;
const MAX_TEXT_CHARS = 100_000;

const jobTitleInput = document.getElementById("job-title");
const jobCompanyInput = document.getElementById("job-company");
const jobLocationInput = document.getElementById("job-location");
const pageUrlEl = document.getElementById("page-url");
const charCountEl = document.getElementById("char-count");
const statusBannerEl = document.getElementById("status-banner");
const saveBtn = document.getElementById("save-btn");
const openBtn = document.getElementById("open-btn");

let capturedPayload = null;
let savedJobUrl = null;

function setBanner(kind, message) {
  statusBannerEl.textContent = message;
  statusBannerEl.className = `banner ${kind}`;
  statusBannerEl.setAttribute("role", kind === "error" ? "alert" : "status");
}

function clearBanner() {
  statusBannerEl.textContent = "";
  statusBannerEl.className = "banner hidden";
}

function isSupportedWebUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function extractActivePageJob() {
  const MAX_LEN = 100000;
  const host = (window.location.hostname || "").toLowerCase();
  const isLinkedIn = host.includes("linkedin.com");

  function decodeHtmlEntities(value) {
    if (!value || !value.includes("&")) return value;
    const named = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      nbsp: " ",
    };
    return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
      if (entity[0] === "#") {
        const code =
          entity[1] === "x" || entity[1] === "X"
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      return named[entity.toLowerCase()] ?? match;
    });
  }

  function cleanOneLine(value) {
    if (!value || typeof value !== "string") return "";
    return decodeHtmlEntities(value).replace(/\s+/g, " ").trim();
  }

  function isVisible(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isGenericTitle(text) {
    const lower = cleanOneLine(text).toLowerCase();
    if (!lower || lower.length < 3) return true;
    const genericSet = new Set([
      "jobs",
      "jobs | linkedin",
      "linkedin",
      "about the job",
      "sobre a vaga",
      "about the company",
      "sobre a empresa",
      "job description",
      "descrição da vaga",
      "descricao da vaga",
      "jobs based on your preferences",
      "vagas com base nas suas preferências",
      "top job picks for you",
      "principais escolhas de vagas para você",
      "people you can reach out to",
      "pessoas que você pode contatar",
    ]);
    if (genericSet.has(lower)) return true;
    if (/^\(\d+\)\s*jobs\s*\|\s*linkedin$/i.test(lower)) return true;
    if (/^\d+\s+(notifications?|notifica[çc][õo]es?)$/i.test(lower)) return true;
    if (/^unlock hiring insights/i.test(lower)) return true;
    return false;
  }

  // Layer A: Universal JSON-LD JobPosting metadata (Greenhouse, Lever, Workday, Gupy, Indeed, etc.)
  function readJsonLdJob() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      try {
        const parsed = JSON.parse(script.textContent || "");
        const items = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed && parsed["@graph"])
            ? parsed["@graph"]
            : [parsed];
        for (const item of items) {
          if (!item || typeof item !== "object") continue;
          const typeVal = item["@type"];
          const isJob =
            typeVal === "JobPosting" ||
            (Array.isArray(typeVal) && typeVal.includes("JobPosting"));
          if (!isJob) continue;

          const title = cleanOneLine(item.title || "");
          const org = item.hiringOrganization;
          const rawCompany = cleanOneLine(
            typeof org === "string" ? org : (org && org.name) || "",
          );
          const company = rawCompany.replace(/^\d{2,6}\s*[-–]?\s+/, "").trim();

          let location = "";
          const locRaw = Array.isArray(item.jobLocation)
            ? item.jobLocation[0]
            : item.jobLocation;
          if (locRaw && typeof locRaw === "object") {
            const addr = locRaw.address;
            if (typeof addr === "string") {
              location = cleanOneLine(addr);
            } else if (addr && typeof addr === "object") {
              location = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
                .map((part) => cleanOneLine(typeof part === "string" ? part : (part && part.name) || ""))
                .filter(Boolean)
                .join(", ");
            }
          }
          if (!location && item.applicantLocationRequirements) {
            const req = Array.isArray(item.applicantLocationRequirements)
              ? item.applicantLocationRequirements[0]
              : item.applicantLocationRequirements;
            location = cleanOneLine(typeof req === "string" ? req : (req && req.name) || "");
          }

          return { title, company, location };
        }
      } catch {
        // Ignore malformed JSON-LD blocks.
      }
    }
    return { title: "", company: "", location: "" };
  }

  // Layer A2: Universal Schema.org Microdata JobPosting (SmartRecruiters, iCIMS, BambooHR, etc.)
  function readMicrodataJob() {
    const scope =
      document.querySelector('[itemtype*="JobPosting" i]') ||
      document.querySelector('[itemprop="jobLocation"]')?.closest("main, article, body");
    if (!scope) return { title: "", company: "", location: "" };

    function readProp(container, propName) {
      const el = container.querySelector(`[itemprop="${propName}"]`);
      if (!el) return "";
      const content = el.getAttribute("content");
      return cleanOneLine(content || el.innerText || el.textContent || "");
    }

    const title = readProp(scope, "title");
    const orgEl = scope.querySelector('[itemprop="hiringOrganization"]');
    const company = orgEl ? readProp(orgEl, "name") : "";

    let location = "";
    const formattedEl = scope.querySelector("[formattedaddress]");
    if (formattedEl) {
      location = cleanOneLine(formattedEl.getAttribute("formattedaddress") || "");
    }
    if (!location) {
      const locScope = scope.querySelector('[itemprop="jobLocation"]') || scope;
      const parts = [
        readProp(locScope, "addressLocality"),
        readProp(locScope, "addressRegion"),
        readProp(locScope, "addressCountry"),
      ].filter(Boolean);
      if (parts.length > 0) {
        location = parts.join(", ");
      } else {
        location = readProp(scope, "jobLocation");
      }
    }
    return { title, company, location };
  }

  // Layer A3: Next.js __NEXT_DATA__ Job metadata (e.g. Gupy career pages)
  function readNextDataJob() {
    const script = document.getElementById("__NEXT_DATA__");
    if (!script) return { title: "", company: "", location: "" };
    try {
      const parsed = JSON.parse(script.textContent || "");
      const pageProps = parsed?.props?.pageProps;
      const job = pageProps?.job;
      if (!job || typeof job !== "object") {
        return { title: "", company: "", location: "" };
      }

      const title = cleanOneLine(typeof job.name === "string" ? job.name : "");
      const rawCompany =
        (typeof job.careerPageName === "string" && job.careerPageName) ||
        (typeof pageProps.subdomain === "string" && pageProps.subdomain) ||
        "";
      const company = rawCompany
        ? cleanOneLine(rawCompany)
            .replace(/[-_]+/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : "";

      const city = cleanOneLine(typeof job.addressCity === "string" ? job.addressCity : "");
      const stateShort = cleanOneLine(
        typeof job.addressStateShortName === "string" ? job.addressStateShortName : "",
      );
      const state = cleanOneLine(typeof job.addressState === "string" ? job.addressState : "");
      const country = cleanOneLine(
        typeof job.addressCountry === "string" ? job.addressCountry : "",
      );

      let location = "";
      if (city && stateShort) {
        location = `${city} - ${stateShort}`;
      } else if (city && state) {
        location = `${city}, ${state}`;
      } else if (city) {
        location = city;
      } else if (state || country) {
        location = [state, country].filter(Boolean).join(", ");
      } else if (job.isRemoteWork) {
        location = "Remote";
      }

      return { title, company, location };
    } catch {
      return { title: "", company: "", location: "" };
    }
  }

  function getCurrentLinkedInJobId() {
    try {
      const parsed = new URL(window.location.href);
      const qId = parsed.searchParams.get("currentJobId");
      if (qId && /^\d+$/.test(qId)) return qId;
      const pathMatch = parsed.pathname.match(/\/jobs\/view\/(\d+)/);
      if (pathMatch) return pathMatch[1];
    } catch {
      // Ignore parse failures.
    }
    return null;
  }

  function canonicalizeUrl(rawHref, rootEl, currentJobId) {
    try {
      const parsed = new URL(rawHref);
      if (isLinkedIn) {
        if (currentJobId) {
          return `${parsed.origin}/jobs/view/${currentJobId}/`;
        }
        const scope = rootEl || document;
        const jobLink = scope.querySelector('a[href*="/jobs/view/"]');
        if (jobLink && jobLink.href) {
          const match = jobLink.href.match(/\/jobs\/view\/(\d+)/);
          if (match) {
            return `${parsed.origin}/jobs/view/${match[1]}/`;
          }
        }
      }
      if (host.includes("indeed.com")) {
        const jk = parsed.searchParams.get("vjk") || parsed.searchParams.get("jk");
        if (jk && /^[A-Za-z0-9_-]+$/.test(jk)) {
          return `${parsed.origin}/viewjob?jk=${encodeURIComponent(jk)}`;
        }
      }
      if (host.includes("glassdoor.")) {
        const selectedLink = document.querySelector(
          '[data-test="job-card-wrapper"][data-selected="true"] a[data-test="job-title"][href]',
        );
        if (selectedLink) {
          const href = (selectedLink.getAttribute("href") || "").trim();
          if (href) {
            return new URL(href, parsed.origin).toString();
          }
        }
      }
    } catch {
      // Keep original URL on parse failure.
    }
    return rawHref;
  }

  // Layer B: Locate the innermost job detail pane (never climbing into navbars or search lists).
  function findJobDetailRoot() {
    const headingRegex = /^(about the job|sobre a vaga|job description|descri[çc][ãa]o da vaga)$/i;

    // 1. LinkedIn 2026 SDUI LazyColumn containing "About the job" / "Sobre a vaga".
    if (isLinkedIn) {
      const lazyCols = document.querySelectorAll('[data-testid="lazy-column"], [data-component-type="LazyColumn"]');
      for (const col of lazyCols) {
        if (!isVisible(col)) continue;
        const headings = col.querySelectorAll("h1, h2, h3");
        for (const h of headings) {
          if (headingRegex.test(cleanOneLine(h.textContent || ""))) {
            return col;
          }
        }
      }
    }

    // 2. Explicit known job-detail containers across LinkedIn / Indeed / ATS portals.
    const explicitRootSelectors = [
      ".jobsearch-RightPane",
      '[data-testid="JobDetail"]',
      "#acme-webapp-job-details-section",
      ".jobsearch-ViewJobLayout-jobDisplay",
      "#vjs-container",
      '[class*="TwoColumnLayout_columnRight"]',
      '[class*="JobDetails_jobDetailsContainer"]',
      '[data-test="jobDetails"]',
      ".jobs-search__job-details--wrapper",
      ".jobs-search__job-details",
      ".scaffold-layout__detail",
      ".job-view-layout",
      '[data-testid*="job-details"]',
      '[data-testid*="jobDetails"]',
      '[data-testid*="job-description"]',
      '[data-testid*="jobDescription"]',
    ];
    for (const selector of explicitRootSelectors) {
      const el = document.querySelector(selector);
      if (el && isVisible(el) && (el.innerText || "").trim().length >= 200) {
        return el;
      }
    }

    // 3. Structural heuristic: find "About the job" / "Job description" heading and stop at
    //    the FIRST (innermost) ancestor that contains both the description and the job header.
    const candidates = document.querySelectorAll("h1, h2, h3, h4");
    for (const node of candidates) {
      const text = cleanOneLine(node.textContent || "");
      if (!headingRegex.test(text)) continue;
      let parent = node.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const listLinks = parent.querySelectorAll('a[href*="/jobs/view/"]').length;
        if (listLinks >= 4) break;
        const hasHeaderSignal = Boolean(
          parent.querySelector('h1, a[href*="/jobs/view/"], a[href*="/company/"]'),
        );
        const parentText = (parent.innerText || "").trim();
        if (hasHeaderSignal && parentText.length >= 300) {
          return parent;
        }
        parent = parent.parentElement;
      }
    }

    const fallbackSelectors = [
      ".jobs-description__content",
      ".jobs-description-content__text",
      ".jobs-box__html-content",
      "#job-details",
      ".jobs-description",
      ".job-description",
      "article",
      "main",
      '[role="main"]',
    ];
    for (const selector of fallbackSelectors) {
      const el = document.querySelector(selector);
      if (el && isVisible(el) && (el.innerText || "").trim().length >= 200) {
        return el;
      }
    }
    return document.body;
  }

  function extractTitle(rootEl, jsonLd, currentJobId) {
    // 1. LinkedIn SDUI renders the job title as <p><a href=".../jobs/view/<id>/...">Title</a></p>.
    if (isLinkedIn) {
      const jobLinks = rootEl.querySelectorAll('a[href*="/jobs/view/"]');
      for (const link of jobLinks) {
        if (!isVisible(link)) continue;
        const href = link.getAttribute("href") || "";
        if (currentJobId && !href.includes(`/jobs/view/${currentJobId}`)) continue;
        const candidate = cleanOneLine(link.innerText || link.textContent || "");
        if (candidate.length >= 3 && candidate.length <= 180 && !isGenericTitle(candidate)) {
          return candidate;
        }
      }
      for (const link of jobLinks) {
        if (!isVisible(link)) continue;
        const candidate = cleanOneLine(link.innerText || link.textContent || "");
        if (candidate.length >= 3 && candidate.length <= 180 && !isGenericTitle(candidate)) {
          return candidate;
        }
      }
    }

    // 2. Universal JSON-LD JobPosting title.
    if (jsonLd.title && !isGenericTitle(jsonLd.title)) {
      return jsonLd.title;
    }

    // 3. Explicit selectors & semantic h1 inside the scoped detail pane.
    const titleSelectors = [
      '[data-testid="vj-job-title"]',
      '[data-testid="jobDetailTitle"] h3',
      '[data-testid="jobDetailTitle"]',
      'h1[id^="jd-job-title-"]',
      '[data-test="job-title"]',
      '[data-testid="jobsearch-JobInfoHeader-title"]',
      ".jobsearch-JobInfoHeader-title",
      ".job-details-jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title",
      '[data-testid="job-title"]',
      '[data-testid*="jobTitle"]',
      "h1",
    ];
    for (const selector of titleSelectors) {
      const nodes = rootEl.querySelectorAll(selector);
      for (const node of nodes) {
        if (!isVisible(node)) continue;
        if (node.getAttribute("data-test") === "search-title") continue;
        const candidate = cleanOneLine(node.innerText || node.textContent || "").replace(
          /\s*-\s*(?:job post|vaga de emprego)$/i,
          "",
        );
        if (candidate.length >= 3 && candidate.length <= 180 && !isGenericTitle(candidate)) {
          return candidate;
        }
      }
    }

    // 4. Fallback: cleaned document.title (strip portal prefixes and "Company Careers" suffixes).
    const docTitle = cleanOneLine(document.title || "")
      .replace(/^\(\d+\)\s*/, "")
      .replace(/^(?:Job Page|P[áa]gina da Vaga)\s*[\|\-–—]\s*/i, "")
      .replace(
        /\s*[—–|\-]\s*(?:LinkedIn|Indeed|Glassdoor|Gupy|Workday|Greenhouse|Lever|Ashby|[^—–|\-]+?\s+(?:Careers|Jobs|Vagas)).*$/i,
        "",
      )
      .trim();
    if (docTitle && !isGenericTitle(docTitle)) {
      return docTitle;
    }
    return "";
  }

  function extractIconAdjacentValue(rootEl, ligatures, isLocation = false) {
    const scope = rootEl || document;
    const icons = scope.querySelectorAll("i, span");
    for (const icon of icons) {
      if (!isVisible(icon)) continue;
      const ligature = cleanOneLine(icon.textContent || "").toLowerCase();
      if (!ligatures.has(ligature)) continue;
      const parent = icon.parentElement;
      if (!parent) continue;
      const raw = cleanOneLine(parent.innerText || parent.textContent || "");
      let stripped = cleanOneLine(
        raw.replace(new RegExp(`^${ligature}\\b`, "i"), "").replace(/^[:\-|•·\s]+/, ""),
      ).replace(/\s*;\s*/g, "; ");
      if (isLocation) {
        stripped = stripped.replace(/(?:;\s*\+\d+\s+more)+/gi, "").trim().replace(/;\s*$/, "");
      }
      const maxLen = isLocation ? 255 : 120;
      if (stripped.length >= 2 && stripped.length <= maxLen) {
        return stripped;
      }
    }
    return "";
  }

  function extractCompanyFromUrl() {
    try {
      const parsed = new URL(window.location.href);
      const h = parsed.hostname.toLowerCase();
      const segs = parsed.pathname.split("/").filter(Boolean);
      const pathBoards = [
        "greenhouse.io",
        "lever.co",
        "ashbyhq.com",
        "smartrecruiters.com",
      ];
      if (pathBoards.some((d) => h === d || h.endsWith(`.${d}`)) && segs.length > 0) {
        const slug = segs[0];
        if (slug && !/^(jobs|careers|boards|embed)$/i.test(slug)) {
          return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        }
      }
      const subBoards = ["gupy.io", "myworkdayjobs.com", "myworkdaysite.com", "bamboohr.com"];
      for (const d of subBoards) {
        if (h.endsWith(`.${d}`)) {
          const sub = h.slice(0, -(d.length + 1)).split(".")[0];
          if (sub && !/^(www|portal|jobs|careers|wd\d+)$/i.test(sub)) {
            return sub.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          }
        }
      }
    } catch {
      // Ignore URL parse failures.
    }
    return "";
  }

  function extractCompany(rootEl, titleText, jsonLd) {
    if (jsonLd.company) return jsonLd.company;

    const ogSite = document.querySelector('meta[property="og:site_name"]');
    if (ogSite) {
      const siteName = cleanOneLine(ogSite.getAttribute("content") || "");
      if (
        siteName.length >= 2 &&
        siteName.length <= 120 &&
        siteName.toLowerCase() !== (titleText || "").toLowerCase() &&
        !/^(linkedin|indeed(?:\.com)?|glassdoor(?:\.com(?:\.br)?|\s+brasil)?|gupy|greenhouse|lever|ashby|workday)$/i.test(
          siteName,
        )
      ) {
        return siteName;
      }
    }

    const subtitleEl = rootEl.querySelector('[data-testid="jobDetailSubtitle"]');
    if (subtitleEl && isVisible(subtitleEl)) {
      const subtitleText = cleanOneLine(subtitleEl.innerText || subtitleEl.textContent || "");
      const subParts = subtitleText.split(/\s+[-–—]\s+/);
      if (subParts.length >= 2 && subParts[0].length >= 2 && subParts[0].length <= 120) {
        return cleanOneLine(subParts[0]);
      }
    }

    const iconCompany = extractIconAdjacentValue(
      rootEl,
      new Set(["corporate_fare", "business", "apartment", "domain"]),
    );
    if (iconCompany) return iconCompany;

    const companySelectors = [
      '[data-testid="company-info-metadata"] a[href*="/cmp/"]',
      '[data-testid="company-info-metadata"] a',
      '[class*="EmployerProfile_employerNameHeading"]',
      '[class*="EmployerProfile_compactEmployerName"]',
      '[data-test="employerName"]',
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__company-name",
      '[data-testid="company-name"]',
      '[data-testid*="companyName"]',
      'a[href*="/company/"]',
    ];
    for (const selector of companySelectors) {
      const nodes = rootEl.querySelectorAll(selector);
      for (const node of nodes) {
        if (!isVisible(node)) continue;
        const candidate = cleanOneLine(node.innerText || node.textContent || "");
        if (
          candidate.length >= 2 &&
          candidate.length <= 120 &&
          candidate.toLowerCase() !== (titleText || "").toLowerCase() &&
          !/^\d+\s*(followers|seguidores|employees|funcion)/i.test(candidate) &&
          !/^(show more|ver mais|follow|seguir)$/i.test(candidate)
        ) {
          return candidate;
        }
      }
    }

    // LinkedIn aria-label="Company, GitLab." fallback.
    const labeledCompany = rootEl.querySelector('a[aria-label^="Company, "]');
    if (labeledCompany) {
      const raw = cleanOneLine(labeledCompany.getAttribute("aria-label") || "");
      const match = raw.match(/^Company,\s*(.+?)\.?$/i);
      if (match && match[1]) return cleanOneLine(match[1]);
    }

    // Universal <title> / og:title "at <Company>" (Greenhouse, Lever, Ashby) or "— <Company> Careers".
    const metaTitle =
      cleanOneLine(
        document.querySelector('meta[property="og:title"]')?.getAttribute("content") || "",
      ) || cleanOneLine(document.title || "");
    const atMatch = metaTitle.match(/\s+(?:at|@)\s+([^|\-–—]{2,80})$/i);
    if (atMatch && atMatch[1]) {
      const candidate = cleanOneLine(atMatch[1]);
      if (!/^(linkedin|indeed|glassdoor|gupy|workday|greenhouse|lever|ashby)$/i.test(candidate)) {
        return candidate;
      }
    }
    const titleMatch = cleanOneLine(document.title || "").match(
      /\s+[—–|\-]\s+([A-Za-z0-9&.' ]{2,60}?)(?:\s+(?:Careers|Jobs|Vagas))?\s*$/i,
    );
    if (titleMatch && titleMatch[1]) {
      const candidate = cleanOneLine(titleMatch[1]);
      if (!/^(linkedin|indeed|glassdoor|gupy|workday|greenhouse|lever|ashby)$/i.test(candidate)) {
        return candidate;
      }
    }

    // Fallback: company slug/subdomain from known ATS URLs (Greenhouse, Lever, Ashby, Gupy, Workday).
    const urlCompany = extractCompanyFromUrl();
    if (urlCompany) return urlCompany;

    if (host.includes("glassdoor.")) {
      const cardCompany = document.querySelector(
        '[data-test="job-card-wrapper"][data-selected="true"] [class*="EmployerProfile_compactEmployerName"]',
      );
      if (cardCompany) {
        const candidate = cleanOneLine(cardCompany.innerText || cardCompany.textContent || "");
        if (candidate.length >= 2 && candidate.length <= 120) {
          return candidate;
        }
      }
    }

    return "";
  }

  function extractLocation(rootEl, jsonLd, titleText, companyText) {
    if (jsonLd.location) return jsonLd.location;

    // Multi-location callout (e.g. Google Careers "preferred working location from the following: ...").
    const rootText = (rootEl && rootEl.innerText) || "";
    const prefMatch = rootText.match(
      /preferred working location from the following:\s*([^\n.]+?)(?:\.|\n|$)/i,
    );
    if (prefMatch && prefMatch[1]) {
      const fullList = cleanOneLine(prefMatch[1]);
      if (fullList.length >= 2 && fullList.length <= 255) {
        return fullList;
      }
    }

    const iconLocation = extractIconAdjacentValue(
      rootEl,
      new Set(["place", "location_on", "pin_drop", "fmd_good"]),
      true,
    );
    if (iconLocation) return iconLocation;

    const subtitleEl = rootEl.querySelector('[data-testid="jobDetailSubtitle"]');
    if (subtitleEl && isVisible(subtitleEl)) {
      const subtitleText = cleanOneLine(subtitleEl.innerText || subtitleEl.textContent || "");
      const subParts = subtitleText.split(/\s+[-–—]\s+/);
      if (subParts.length >= 2) {
        const subLoc = cleanOneLine(subParts.slice(1).join(" - "));
        if (subLoc.length >= 2 && subLoc.length <= 120) {
          return subLoc;
        }
      }
    }

    const locationSelectors = [
      '[data-testid="company-info-metadata"] > div > div:nth-of-type(2)',
      '[data-test="location"]',
      '[data-test="emp-location"]',
      ".job__location",
      '[class*="job__location"]',
      '[class*="job-location"]',
      ".posting-categories .location",
      ".job-details-jobs-unified-top-card__primary-description-container",
      ".jobs-unified-top-card__bullet",
      '[data-testid="job-location"]',
      '[data-testid*="jobLocation"]',
      '[data-testid*="location"]',
      ".location",
    ];
    for (const selector of locationSelectors) {
      const el = rootEl.querySelector(selector);
      if (el && isVisible(el)) {
        const raw = cleanOneLine(el.innerText || el.textContent || "");
        const firstPart = cleanOneLine(raw.split(/[·•]/)[0] || "");
        if (firstPart.length >= 2 && firstPart.length <= 120) {
          return firstPart;
        }
      }
    }

    if (host.includes("glassdoor.")) {
      const cardLoc = document.querySelector(
        '[data-test="job-card-wrapper"][data-selected="true"] [data-test="emp-location"]',
      );
      if (cardLoc) {
        const loc = cleanOneLine(cardLoc.innerText || cardLoc.textContent || "");
        if (loc.length >= 2 && loc.length <= 120) {
          return loc;
        }
      }
    }

    // Universal heading + sibling value (e.g. Ashby: <h2>Location</h2><p>Miami</p>).
    const labelHeadingRegex = /^(location|locations|local|localiza[çc][ãa]o)$/i;
    for (const scope of [rootEl, document]) {
      const headings = scope.querySelectorAll("h2, h3, h4, dt");
      for (const heading of headings) {
        if (!isVisible(heading)) continue;
        if (!labelHeadingRegex.test(cleanOneLine(heading.textContent || ""))) continue;
        const sibling = heading.nextElementSibling;
        if (!sibling || !isVisible(sibling)) continue;
        const loc = cleanOneLine(sibling.innerText || sibling.textContent || "");
        if (loc.length >= 2 && loc.length <= 160) {
          return loc;
        }
      }
    }

    // Extract the exact segment before the date/recency dot:
    // e.g. "Brazil · 1 week ago · 81 people clicked apply" -> "Brazil"
    // e.g. "São Paulo, São Paulo, Brazil · 5 days ago · Over 100 people clicked apply" -> "São Paulo, São Paulo, Brazil"
    const recencyRegex =
      /(?:\b\d+\s+(?:minute|hour|day|week|month|minuto|hora|dia|semana|m[eê]s)s?\s+ago\b|\bh[áa]\s+\d+\s+(?:minuto|hora|dia|semana|m[eê]s)|\b(?:just now|today|yesterday|hoje|ontem|reposted|republicad))/i;
    const titleLower = (titleText || "").toLowerCase();
    const companyLower = (companyText || "").toLowerCase();

    for (const tagSelector of ["p", "span", "div"]) {
      const nodes = rootEl.querySelectorAll(tagSelector);
      for (const node of nodes) {
        if (!isVisible(node)) continue;
        // Skip wrapper divs that contain nested paragraphs/headings.
        if (tagSelector === "div" && node.querySelector("p, h1, h2, h3, a")) continue;
        const line = cleanOneLine(node.innerText || node.textContent || "");
        if (line.length < 6 || line.length > 220) continue;
        if (!(line.includes("·") || line.includes("•"))) continue;
        if (!recencyRegex.test(line)) continue;

        const loc = cleanOneLine(line.split(/[·•]/)[0] || "");
        const locLower = loc.toLowerCase();
        if (
          loc.length >= 2 &&
          loc.length <= 120 &&
          !/^(promoted|patrocinad|beta|responses)/i.test(loc) &&
          (!titleLower || !locLower.includes(titleLower)) &&
          (!companyLower || locLower !== companyLower)
        ) {
          return loc;
        }
      }
    }
    return "";
  }

  function extractCleanDescription(rootEl, title, company, location) {
    // On LinkedIn SDUI, grab the dedicated "About the job" expandable-text-box to avoid
    // Premium upsells and Highcharts screen-reader noise.
    if (isLinkedIn) {
      const headingRegex = /^(about the job|sobre a vaga)$/i;
      const headings = rootEl.querySelectorAll("h1, h2, h3");
      for (const h of headings) {
        if (!headingRegex.test(cleanOneLine(h.textContent || ""))) continue;
        const section = h.closest("div")?.parentElement;
        const box =
          section?.querySelector('[data-testid="expandable-text-box"]') ||
          rootEl.querySelector('[data-testid="expandable-text-box"]');
        if (box) {
          const bodyText = (box.innerText || "").replace(/…\s*more\s*$/i, "").trim();
          if (bodyText.length >= 150) {
            const headerLines = [title, company, location].filter(Boolean);
            return `${headerLines.join(" — ")}\n\n${bodyText}`.trim();
          }
        }
      }
    }

    return (rootEl && typeof rootEl.innerText === "string" ? rootEl.innerText : "").trim();
  }

  function findEmbeddedAtsIframeUrl() {
    const iframes = document.querySelectorAll("iframe[src]");
    for (const iframe of iframes) {
      const rawSrc = (iframe.getAttribute("src") || "").trim();
      if (!rawSrc) continue;
      try {
        const parsed = new URL(rawSrc, window.location.href);
        const h = parsed.hostname.toLowerCase();
        if (
          h.includes("ashbyhq.com") ||
          h.includes("greenhouse.io") ||
          h.includes("lever.co")
        ) {
          if (h.includes("greenhouse.io") && parsed.pathname.includes("/embed/job_app")) {
            const board = parsed.searchParams.get("for");
            const token = parsed.searchParams.get("token");
            if (board && token && /^\d+$/.test(token)) {
              return `${parsed.origin}/${encodeURIComponent(board)}/jobs/${token}`;
            }
          }
          parsed.searchParams.delete("embed");
          return parsed.toString();
        }
      } catch {
        // Ignore malformed iframe src.
      }
    }
    return "";
  }

  const jsonLdRaw = readJsonLdJob();
  const microdata = readMicrodataJob();
  const nextData = readNextDataJob();
  const jsonLd = {
    title: jsonLdRaw.title || microdata.title || nextData.title,
    company: jsonLdRaw.company || microdata.company || nextData.company,
    location: jsonLdRaw.location || microdata.location || nextData.location,
  };
  const currentJobId = isLinkedIn ? getCurrentLinkedInJobId() : null;
  const rootEl = findJobDetailRoot() || document.body;
  const title = extractTitle(rootEl, jsonLd, currentJobId);
  const company = extractCompany(rootEl, title, jsonLd);
  const location = extractLocation(rootEl, jsonLd, title, company);
  const canonicalUrl = canonicalizeUrl(window.location.href, rootEl, currentJobId);
  const rawText = extractCleanDescription(rootEl, title, company, location);
  const embeddedAtsUrl = findEmbeddedAtsIframeUrl();

  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_LEN);

  return {
    url: canonicalUrl,
    title,
    company,
    location,
    text: cleaned,
    embeddedAtsUrl,
  };
}

async function inspectActiveTab() {
  clearBanner();
  saveBtn.disabled = true;

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];

    if (!activeTab || typeof activeTab.id !== "number") {
      jobTitleInput.value = "";
      charCountEl.textContent = "0 characters";
      setBanner("error", "Could not detect an active browser tab.");
      return;
    }

    const tabUrl = activeTab.url || "";
    pageUrlEl.textContent = tabUrl || "Unavailable";

    if (!isSupportedWebUrl(tabUrl)) {
      charCountEl.textContent = "0 characters";
      setBanner(
        "error",
        "Browser internal pages cannot be captured. Open a public or logged-in job posting tab first.",
      );
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id, allFrames: true },
      func: extractActivePageJob,
    });

    const validFrames = (results || []).filter(
      (item) => item && item.result && typeof item.result.text === "string",
    );
    const topFrame = validFrames.find((item) => item.frameId === 0) || validFrames[0] || null;
    const atsFrameHostRe =
      /(?:ashbyhq\.com|greenhouse\.io|lever\.co|myworkdayjobs\.com|gupy\.io|smartrecruiters\.com|bamboohr\.com|icims\.com)/i;

    let selectedFrame = topFrame;
    for (const frame of validFrames) {
      if (frame === topFrame) continue;
      const fRes = frame.result;
      const topLen = topFrame ? topFrame.result.text.trim().length : 0;
      const fLen = fRes.text.trim().length;
      const isAtsFrame = atsFrameHostRe.test(fRes.url || "");
      if ((isAtsFrame && fLen >= 200) || (fLen >= 400 && fLen > topLen * 1.5)) {
        selectedFrame = frame;
        break;
      }
    }

    const extracted = selectedFrame ? selectedFrame.result : null;
    if (!extracted || typeof extracted.text !== "string") {
      charCountEl.textContent = "0 characters";
      setBanner(
        "error",
        "Could not read visible text from this page. Try reloading the tab and opening the extension again.",
      );
      return;
    }

    const cleanText = extracted.text.trim().slice(0, MAX_TEXT_CHARS);
    const usedChildFrame = Boolean(selectedFrame && selectedFrame.frameId !== 0);
    const embeddedAtsUrl = !usedChildFrame ? extracted.embeddedAtsUrl || "" : "";

    if (embeddedAtsUrl) {
      jobTitleInput.value = "";
      jobCompanyInput.value = "";
      jobLocationInput.value = "";
      pageUrlEl.textContent = embeddedAtsUrl;
      charCountEl.textContent = "Embedded ATS board (API import)";
      setBanner(
        "info",
        "Embedded ATS iframe detected. Click Save to CareerGraph to fetch the full job posting directly via its public ATS API.",
      );
      capturedPayload = {
        url: embeddedAtsUrl,
        ingestion_source: "browser_extension",
      };
      saveBtn.disabled = false;
      return;
    }

    const resolvedUrl = usedChildFrame ? tabUrl : extracted.url || tabUrl;
    jobTitleInput.value = extracted.title || "";
    jobCompanyInput.value = extracted.company || "";
    jobLocationInput.value = extracted.location || "";
    pageUrlEl.textContent = resolvedUrl;
    charCountEl.textContent = `${cleanText.length.toLocaleString("en-US")} characters`;

    if (cleanText.length < MIN_TEXT_CHARS) {
      setBanner(
        "error",
        `Found only ${cleanText.length} characters. Scroll until the job description is visible and reopen the popup.`,
      );
      return;
    }

    capturedPayload = {
      url: resolvedUrl,
      manual_text: cleanText,
      ingestion_source: "browser_extension",
    };
    saveBtn.disabled = false;
  } catch {
    setBanner(
      "error",
      "Could not inspect this tab. Make sure you are on a standard web page and try again.",
    );
  }
}

async function handleSave() {
  if (!capturedPayload) {
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving to CareerGraph...";
  setBanner("info", "Sending captured job posting to http://localhost:3000...");

  const payloadToSend = {
    ...capturedPayload,
    title: jobTitleInput.value.trim() || null,
    company: jobCompanyInput.value.trim() || null,
    location: jobLocationInput.value.trim() || null,
  };

  try {
    const response = await fetch(INGEST_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payloadToSend),
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload || typeof payload !== "object") {
      const detail =
        (payload && (payload.message || payload.detail)) ||
        `CareerGraph returned HTTP ${response.status}.`;
      setBanner("error", String(detail));
      saveBtn.disabled = false;
      saveBtn.textContent = "Save to CareerGraph";
      return;
    }

    const jobId = payload.id;
    savedJobUrl = jobId
      ? `${CAREERGRAPH_ORIGIN}/jobs?jobId=${encodeURIComponent(jobId)}`
      : `${CAREERGRAPH_ORIGIN}/jobs`;

    const atsLabel = payload.ats_platform ? ` (${payload.ats_platform})` : "";
    setBanner("success", `Saved to CareerGraph${atsLabel}. Ready to tailor your CV.`);
    saveBtn.textContent = "Saved to CareerGraph";
    openBtn.classList.remove("hidden");

    await chrome.tabs.create({ url: savedJobUrl, active: false });
  } catch {
    setBanner(
      "error",
      "Could not reach CareerGraph at http://localhost:3000. Start it with docker compose up and try again.",
    );
    saveBtn.disabled = false;
    saveBtn.textContent = "Save to CareerGraph";
  }
}

openBtn.addEventListener("click", async () => {
  const targetUrl = savedJobUrl || `${CAREERGRAPH_ORIGIN}/jobs`;
  await chrome.tabs.create({ url: targetUrl, active: true });
});

saveBtn.addEventListener("click", () => {
  void handleSave();
});

document.addEventListener("DOMContentLoaded", () => {
  void inspectActiveTab();
});
