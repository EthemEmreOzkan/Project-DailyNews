/* ==========================================================================
   THE DAILY GAZETTE — Statik Arayüz Mantığı (Sıfır Bağımlılık)
   ========================================================================== */

(function () {
  "use strict";

  const DATA_URL = "data/latest.json";
  const ARCHIVE_INDEX_URL = "data/archive/index.json";
  const DEFAULT_CATEGORY = "pc_gaming";
  const READ_STORAGE_KEY = "daily_gazette_read_urls_v1";
  const SAVED_STORAGE_KEY = "daily_gazette_saved_urls_v1";
  const MAX_HISTORY = 1200;

  // Notion tarzi minimal dokuman ve onay SVG ikonlari
  const DOC_ICON_SVG = `
    <svg class="doc-glyph" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
      <path d="M4 2.25h5.2L12.5 5.5v8.25H4V2.25Z" stroke-linejoin="round"/>
      <path d="M9 2.25V5.5h3.5" stroke-linejoin="round"/>
      <path d="M6 8.25h4.5M6 10.75h3.2" stroke-linecap="round"/>
    </svg>
  `;

  const DOC_DONE_SVG = `
    <svg class="doc-glyph" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.2"/>
      <path d="M5.4 8.2 7.2 10l3.6-3.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;

  // Monokrom siyah-beyaz kategori SVG ikonlari (Notion stili)
  const CATEGORY_ICONS = {
    mobile: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="4.25" y="1.75" width="7.5" height="12.5" rx="1.5"/><path d="M7.25 11.75h1.5"/></svg>`,
    gamepad: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="1.75" y="4.5" width="12.5" height="7" rx="3"/><path d="M5.25 6.75v2.5M4 8h2.5"/><circle cx="10.5" cy="7.3" r="0.6" fill="currentColor"/><circle cx="11.7" cy="8.7" r="0.6" fill="currentColor"/></svg>`,
    sparkle: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.35 3.65L13 7l-3.65 1.35L8 12l-1.35-3.65L3 7l3.65-1.35L8 2z"/><path d="M12.5 11v2M11.5 12h2"/></svg>`,
    chip: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="4.5" width="7" height="7" rx="1"/><path d="M6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14"/></svg>`,
    atom: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="1.2" fill="currentColor"/><ellipse cx="8" cy="8" rx="6" ry="2.6" transform="rotate(30 8 8)"/><ellipse cx="8" cy="8" rx="6" ry="2.6" transform="rotate(-30 8 8)"/></svg>`,
    globe: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M2.2 8h11.6M8 2c1.8 1.6 2.5 3.7 2.5 6S9.8 12.4 8 14C6.2 12.4 5.5 10.3 5.5 8S6.2 3.6 8 2z"/></svg>`,
    newspaper: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2.5h8.5a1 1 0 0 1 1 1v9a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-9a1 1 0 0 1 .5-.86"/><path d="M5 5.5h5M5 8h5M5 10.5h3"/></svg>`,
    search: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.25" cy="7.25" r="4.5"/><path d="M10.8 10.8 14 14"/></svg>`,
    star: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2l1.8 3.65 4 .58-2.9 2.82.68 4L8 11.35 4.42 13.25l.68-4L2.2 6.43l4-.58L8 2.2z"/></svg>`,
  };

  function renderCategoryIcon(iconKey) {
    if (iconKey && CATEGORY_ICONS[iconKey]) {
      return CATEGORY_ICONS[iconKey];
    }
    return CATEGORY_ICONS.newspaper;
  }

  const state = {
    data: null,
    selectedIssue: "latest", // "latest" | "YYYY-MM-DD"
    archiveDates: [],
    activeCategory: DEFAULT_CATEGORY,
    videoScope: "category", // "category" | "all"
    searchQuery: "",
    selectedSource: "all",
    unreadOnly: false,
    newOnly: false,
    savedOnly: false,
    readUrls: loadUrlSet(READ_STORAGE_KEY),
    savedUrls: loadUrlSet(SAVED_STORAGE_KEY),
  };

  const els = {
    todayDate: document.getElementById("today-date"),
    archiveSelect: document.getElementById("archive-select"),
    lastUpdated: document.getElementById("last-updated"),
    prevUpdated: document.getElementById("prev-updated"),
    refreshDataBtn: document.getElementById("refresh-data-btn"),
    searchInput: document.getElementById("search-input"),
    clearSearchBtn: document.getElementById("clear-search-btn"),
    sourceFilter: document.getElementById("source-filter"),
    unreadOnlyToggle: document.getElementById("unread-only-toggle"),
    newOnlyWrap: document.getElementById("new-only-wrap"),
    newOnlyToggle: document.getElementById("new-only-toggle"),
    newCountBadge: document.getElementById("new-count-badge"),
    savedOnlyToggle: document.getElementById("saved-only-toggle"),
    savedCountBadge: document.getElementById("saved-count-badge"),
    filterStatus: document.getElementById("filter-status"),
    resetReadBtn: document.getElementById("reset-read-btn"),
    categoryNav: document.getElementById("category-nav"),
    activeSectionIcon: document.getElementById("active-section-icon"),
    activeSectionTitle: document.getElementById("active-section-title"),
    activeSectionMeta: document.getElementById("active-section-meta"),
    markCategoryReadBtn: document.getElementById("mark-category-read-btn"),
    newsContainer: document.getElementById("news-container"),
    videoList: document.getElementById("video-list"),
    videoCount: document.getElementById("video-count"),
    videoSubcaption: document.getElementById("video-subcaption"),
    scopeButtons: document.querySelectorAll(".scope-btn"),
  };

  /* ------------------------------------------------------------------------
     localStorage Yardimcilari
     ------------------------------------------------------------------------ */

  function loadUrlSet(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveUrlSet(key, setObj) {
    try {
      const arr = Array.from(setObj).slice(-MAX_HISTORY);
      localStorage.setItem(key, JSON.stringify(arr));
    } catch {
      // localStorage doluysa sessizce gec
    }
  }

  function markAsRead(url) {
    if (!url || state.readUrls.has(url)) return;
    state.readUrls.add(url);
    saveUrlSet(READ_STORAGE_KEY, state.readUrls);
    renderAll();
  }

  function toggleRead(url) {
    if (!url) return;
    if (state.readUrls.has(url)) {
      state.readUrls.delete(url);
    } else {
      state.readUrls.add(url);
    }
    saveUrlSet(READ_STORAGE_KEY, state.readUrls);
    renderAll();
  }

  function toggleSaved(url) {
    if (!url) return;
    if (state.savedUrls.has(url)) {
      state.savedUrls.delete(url);
    } else {
      state.savedUrls.add(url);
    }
    saveUrlSet(SAVED_STORAGE_KEY, state.savedUrls);
    renderAll();
  }

  /* ------------------------------------------------------------------------
     Metin & Tarih Yardimcilari
     ------------------------------------------------------------------------ */

  function formatTodayTR() {
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        weekday: "long",
      }).format(new Date());
    } catch {
      return new Date().toLocaleDateString("tr-TR");
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeText(str) {
    return String(str || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i");
  }

  function getActiveCategoryObj() {
    if (!state.data || !Array.isArray(state.data.categories)) return null;
    return (
      state.data.categories.find((c) => c.key === state.activeCategory) ||
      state.data.categories[0] ||
      null
    );
  }

  function passesCommonFilters(item) {
    if (state.unreadOnly && state.readUrls.has(item.url)) return false;
    if (state.newOnly && !item.is_new) return false;
    if (state.savedOnly && !state.savedUrls.has(item.url)) return false;
    return true;
  }

  /* ------------------------------------------------------------------------
     Render Fonksiyonlari
     ------------------------------------------------------------------------ */

  function renderMasthead() {
    els.todayDate.textContent = formatTodayTR();
    if (!state.data) return;

    if (state.data.generated_at_display) {
      els.lastUpdated.textContent = `Son Güncelleme: ${state.data.generated_at_display}`;
    }
    if (state.data.previous_generated_at_display) {
      els.prevUpdated.textContent = `Önceki: ${state.data.previous_generated_at_display}`;
      els.prevUpdated.hidden = false;
    } else {
      els.prevUpdated.hidden = true;
    }
  }

  function populateSourceFilter() {
    const isSearching = state.searchQuery.trim().length > 0;
    const cat = getActiveCategoryObj();
    const sources = cat && Array.isArray(cat.sources) ? cat.sources : [];

    els.sourceFilter.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "Tüm Kaynaklar";
    els.sourceFilter.appendChild(allOpt);

    sources.forEach((src) => {
      const opt = document.createElement("option");
      opt.value = src;
      opt.textContent = src;
      els.sourceFilter.appendChild(opt);
    });

    if (sources.includes(state.selectedSource)) {
      els.sourceFilter.value = state.selectedSource;
    } else {
      state.selectedSource = "all";
      els.sourceFilter.value = "all";
    }

    els.sourceFilter.disabled = isSearching || state.savedOnly;
  }

  function renderCategories() {
    if (!state.data) return;
    const categories = state.data.categories || [];
    const isSearching = state.searchQuery.trim().length > 0;

    els.categoryNav.innerHTML = categories
      .map((cat) => {
        const isActive = !isSearching && cat.key === state.activeCategory;
        const featured =
          cat.items.find((item) => item.featured) || cat.items[0] || null;
        const unreadCount = cat.items.filter(
          (item) => !state.readUrls.has(item.url)
        ).length;

        return `
          <button
            type="button"
            class="category-btn ${isActive ? "is-active" : ""}"
            data-category="${escapeHtml(cat.key)}"
            aria-pressed="${isActive ? "true" : "false"}"
          >
            <div class="category-btn-top">
              <span class="category-title-wrap">
                <span class="category-emoji" aria-hidden="true">${renderCategoryIcon(
                  cat.icon
                )}</span>
                <span class="category-name">${escapeHtml(cat.label)}</span>
              </span>
              <span class="category-unread-count" title="Okunmamış haber">${unreadCount}</span>
            </div>
            <p class="category-preview">${
              featured
                ? escapeHtml(featured.title)
                : "Bu kategoride güncel haber bulunamadı."
            }</p>
          </button>
        `;
      })
      .join("");
  }

  function renderItemActionsHtml(url, isRead, isSaved, doneTitle) {
    const hasActive = isRead || isSaved;
    return `
      <div class="item-actions ${hasActive ? "has-active" : ""}">
        <button
          type="button"
          class="icon-action-btn js-toggle-read ${isRead ? "is-done" : ""}"
          data-url="${escapeHtml(url)}"
          title="${isRead ? "Okunmadı olarak işaretle" : doneTitle}"
        >
          ✓
        </button>
        <button
          type="button"
          class="icon-action-btn js-toggle-save ${isSaved ? "is-saved" : ""}"
          data-url="${escapeHtml(url)}"
          title="${isSaved ? "Kaydedilenlerden çıkar" : "Daha sonra okumak için kaydet"}"
        >
          ${isSaved ? "★" : "☆"}
        </button>
      </div>
    `;
  }

  function renderNewsCardHtml(item, categoryLabel) {
    const isRead = state.readUrls.has(item.url);
    const isSaved = state.savedUrls.has(item.url);

    return `
      <article class="news-card ${isRead ? "is-read" : ""}">
        <a
          class="news-card-link js-track-read"
          href="${escapeHtml(item.url)}"
          target="_blank"
          rel="noopener noreferrer"
          data-url="${escapeHtml(item.url)}"
        >
          ${isRead ? DOC_DONE_SVG : DOC_ICON_SVG}
          <h4 class="news-card-title">${escapeHtml(item.title)}</h4>
        </a>
        <div class="card-footer-row">
          <div class="meta-row">
            ${
              categoryLabel
                ? `<span class="meta-category-tag">${escapeHtml(categoryLabel)}</span>`
                : ""
            }
            <span class="meta-source">${escapeHtml(item.source)}</span>
            <span class="meta-dot">•</span>
            <span>${escapeHtml(item.time_display)}</span>
            ${
              item.is_new
                ? `<span class="status-badge badge-new">YENİ</span>`
                : ""
            }
            ${
              isRead
                ? `<span class="status-badge badge-done">✓ Okundu</span>`
                : ""
            }
          </div>
          ${renderItemActionsHtml(item.url, isRead, isSaved, "Okundu olarak işaretle")}
        </div>
      </article>
    `;
  }

  function renderNews() {
    if (!state.data) return;

    const query = normalizeText(state.searchQuery.trim());
    const isSearching = query.length > 0;

    // Global arama veya tum kategorilerden Kaydedilenler gorunumu
    if (isSearching || state.savedOnly) {
      const matches = [];
      (state.data.categories || []).forEach((cat) => {
        (cat.items || []).forEach((item) => {
          if (!passesCommonFilters(item)) return;
          if (isSearching) {
            const haystack = normalizeText(
              `${item.title} ${item.source} ${item.summary || ""} ${cat.label}`
            );
            if (!haystack.includes(query)) return;
          }
          matches.push({ ...item, _categoryLabel: cat.label });
        });
      });

      els.activeSectionIcon.innerHTML = renderCategoryIcon(
        isSearching ? "search" : "star"
      );
      els.activeSectionTitle.textContent = isSearching
        ? `Arama: "${state.searchQuery.trim()}"`
        : "Kaydedilen Haberler";
      els.activeSectionMeta.textContent = `${matches.length} haber`;
      els.markCategoryReadBtn.hidden = true;

      if (matches.length === 0) {
        els.newsContainer.innerHTML = `<div class="empty-state">${
          isSearching
            ? "Aramanızla eşleşen haber bulunamadı."
            : "Henüz kaydedilmiş bir haber yok. Haberlerin yanındaki ☆ simgesiyle kaydedebilirsiniz."
        }</div>`;
        return;
      }

      els.newsContainer.innerHTML = `
        <div class="news-feed-grid">
          ${matches
            .map((item) => renderNewsCardHtml(item, item._categoryLabel))
            .join("")}
        </div>
      `;
      return;
    }

    // Normal kategori gorunumu
    const cat = getActiveCategoryObj();
    if (!cat) {
      els.newsContainer.innerHTML = `<div class="empty-state">Kategori verisi bulunamadı.</div>`;
      return;
    }

    let items = (cat.items || []).filter(passesCommonFilters);
    if (state.selectedSource !== "all") {
      items = items.filter((item) => item.source === state.selectedSource);
    }

    els.activeSectionIcon.innerHTML = renderCategoryIcon(cat.icon);
    els.activeSectionTitle.textContent = cat.label;
    els.activeSectionMeta.textContent = `${items.length} haber`;

    const hasUnreadInCat = (cat.items || []).some(
      (item) => !state.readUrls.has(item.url)
    );
    els.markCategoryReadBtn.hidden = !hasUnreadInCat;

    if (items.length === 0) {
      els.newsContainer.innerHTML = `<div class="empty-state">Seçili filtrelere uygun haber bulunamadı.</div>`;
      return;
    }

    const featured = items.find((item) => item.featured) || items[0];
    const rest = items.filter((item) => item !== featured);
    const featuredRead = state.readUrls.has(featured.url);
    const featuredSaved = state.savedUrls.has(featured.url);

    const featuredHtml = `
      <article class="featured-article ${featuredRead ? "is-read" : ""}">
        <div class="featured-top-row">
          <span class="featured-eyebrow">✦ MANŞET</span>
          ${renderItemActionsHtml(
            featured.url,
            featuredRead,
            featuredSaved,
            "Okundu olarak işaretle"
          )}
        </div>
        <a
          class="featured-link js-track-read"
          href="${escapeHtml(featured.url)}"
          target="_blank"
          rel="noopener noreferrer"
          data-url="${escapeHtml(featured.url)}"
        >
          <h3 class="featured-title">${escapeHtml(featured.title)}</h3>
          ${
            featured.summary
              ? `<p class="featured-summary">${escapeHtml(featured.summary)}</p>`
              : ""
          }
        </a>
        <div class="card-footer-row">
          <div class="meta-row">
            <span class="meta-source">${escapeHtml(featured.source)}</span>
            <span class="meta-dot">•</span>
            <span>${escapeHtml(featured.time_display)}</span>
            ${
              featured.is_new
                ? `<span class="status-badge badge-new">YENİ</span>`
                : ""
            }
            ${
              featuredRead
                ? `<span class="status-badge badge-done">✓ Okundu</span>`
                : ""
            }
          </div>
        </div>
      </article>
    `;

    const gridHtml =
      rest.length > 0
        ? `
          <div class="news-feed-grid">
            ${rest.map((item) => renderNewsCardHtml(item, null)).join("")}
          </div>
        `
        : "";

    els.newsContainer.innerHTML = featuredHtml + gridHtml;
  }

  function renderVideos() {
    if (!state.data) return;

    const query = normalizeText(state.searchQuery.trim());
    const isSearching = query.length > 0;
    const cat = getActiveCategoryObj();

    let videos = [];
    let subcaption = "";

    if (isSearching || state.savedOnly || state.videoScope === "all") {
      videos = state.data.videos || [];
      subcaption = isSearching
        ? "Tüm kanallarda arama"
        : state.savedOnly
          ? "Kaydedilen videolar"
          : "Tüm kategoriler · Son 48 saat öncelikli";
    } else if (cat) {
      videos = cat.videos || [];
      subcaption =
        cat.videos_mode === "48h"
          ? `${cat.label} · Son 48 saat`
          : `${cat.label} · Son 48 saatte yeni yok, en son yüklenenler`;
    }

    videos = videos.filter((v) => {
      if (!passesCommonFilters(v)) return false;
      if (isSearching) {
        return normalizeText(`${v.title} ${v.channel}`).includes(query);
      }
      return true;
    });

    els.videoCount.textContent = `${videos.length}`;
    els.videoSubcaption.textContent = subcaption;

    els.scopeButtons.forEach((btn) => {
      const scope = btn.getAttribute("data-video-scope");
      btn.classList.toggle("is-active", scope === state.videoScope);
    });

    if (videos.length === 0) {
      els.videoList.innerHTML = `<div class="empty-state">Bu görünümde gösterilecek video bulunamadı.</div>`;
      return;
    }

    els.videoList.innerHTML = videos
      .map((v) => {
        const isWatched = state.readUrls.has(v.url);
        const isSaved = state.savedUrls.has(v.url);

        return `
          <article class="video-card ${isWatched ? "is-read" : ""}">
            <div class="video-row">
              <a
                class="video-thumb-wrap js-track-read"
                href="${escapeHtml(v.url)}"
                target="_blank"
                rel="noopener noreferrer"
                data-url="${escapeHtml(v.url)}"
              >
                <img
                  class="video-thumb"
                  src="${escapeHtml(v.thumbnail)}"
                  alt="${escapeHtml(v.title)}"
                  loading="lazy"
                />
                ${
                  isWatched
                    ? `<span class="watched-overlay"><span class="watched-overlay-pill">✓ İZLENDİ</span></span>`
                    : ""
                }
              </a>
              <div class="video-info">
                <a
                  class="video-title-link js-track-read"
                  href="${escapeHtml(v.url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-url="${escapeHtml(v.url)}"
                >
                  <h4 class="video-title">${escapeHtml(v.title)}</h4>
                </a>
                <div class="video-footer-row">
                  <div class="meta-row">
                    <span class="meta-source">${escapeHtml(v.channel)}</span>
                    <span class="meta-dot">•</span>
                    <span>${escapeHtml(v.time_display)}</span>
                    ${
                      v.is_new
                        ? `<span class="status-badge badge-new">YENİ</span>`
                        : ""
                    }
                  </div>
                  ${renderItemActionsHtml(
                    v.url,
                    isWatched,
                    isSaved,
                    "İzlendi olarak işaretle"
                  )}
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderFilterStatus() {
    const readCount = state.readUrls.size;
    els.resetReadBtn.hidden = readCount === 0;
    els.clearSearchBtn.hidden = state.searchQuery.length === 0;
    els.savedCountBadge.textContent = String(state.savedUrls.size);

    let newCount = 0;
    if (state.data) {
      (state.data.categories || []).forEach((c) => {
        (c.items || []).forEach((i) => {
          if (i.is_new) newCount += 1;
        });
      });
    }
    els.newCountBadge.textContent = String(newCount);
    els.newOnlyWrap.hidden = newCount === 0;
    if (newCount === 0 && state.newOnly) {
      state.newOnly = false;
      els.newOnlyToggle.checked = false;
    }

    if (state.searchQuery.trim().length > 0) {
      els.filterStatus.textContent = "Global arama aktif";
    } else if (state.savedOnly) {
      els.filterStatus.textContent = "Kaydedilenler";
    } else if (state.unreadOnly || state.newOnly || state.selectedSource !== "all") {
      els.filterStatus.textContent = "Filtre aktif";
    } else {
      els.filterStatus.textContent = "";
    }
  }

  function renderAll() {
    populateSourceFilter();
    renderCategories();
    renderNews();
    renderVideos();
    renderFilterStatus();
  }

  /* ------------------------------------------------------------------------
     Olay Dinleyicileri
     ------------------------------------------------------------------------ */

  function selectCategory(key) {
    state.activeCategory = key;
    state.selectedSource = "all";
    if (state.searchQuery.trim().length > 0) {
      state.searchQuery = "";
      els.searchInput.value = "";
    }
    if (state.savedOnly) {
      state.savedOnly = false;
      els.savedOnlyToggle.checked = false;
    }
    renderAll();
    // Kategori degisince orta ve sag sutunun kaydirmasini basa al
    els.newsContainer.scrollTop = 0;
    els.videoList.scrollTop = 0;
  }

  function bindEvents() {
    els.categoryNav.addEventListener("click", (e) => {
      const btn = e.target.closest(".category-btn");
      if (!btn) return;
      const key = btn.getAttribute("data-category");
      if (key) selectCategory(key);
    });

    els.scopeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.videoScope = btn.getAttribute("data-video-scope") || "category";
        renderVideos();
        els.videoList.scrollTop = 0;
      });
    });

    // Arsiv sayisi degisimi
    els.archiveSelect.addEventListener("change", (e) => {
      state.selectedIssue = e.target.value || "latest";
      loadIssueData(state.selectedIssue);
    });

    // Veriyi onbelleksiz yenile
    els.refreshDataBtn.addEventListener("click", () => {
      loadArchiveIndex();
      loadIssueData(state.selectedIssue, true);
    });

    els.searchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderAll();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.searchQuery = "";
      els.searchInput.value = "";
      els.searchInput.focus();
      renderAll();
    });

    // Klavye kisayollari: "/" arama, "1-6" kategoriler, "Esc" temizle
    document.addEventListener("keydown", (e) => {
      const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(
        document.activeElement.tagName
      );
      if (e.key === "/" && !inField) {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === "Escape" && document.activeElement === els.searchInput) {
        if (state.searchQuery) {
          state.searchQuery = "";
          els.searchInput.value = "";
          renderAll();
        }
        els.searchInput.blur();
      } else if (!inField && !e.ctrlKey && !e.altKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const cats = state.data && state.data.categories ? state.data.categories : [];
        if (cats[idx]) {
          selectCategory(cats[idx].key);
        }
      }
    });

    els.sourceFilter.addEventListener("change", (e) => {
      state.selectedSource = e.target.value;
      renderAll();
    });

    els.unreadOnlyToggle.addEventListener("change", (e) => {
      state.unreadOnly = e.target.checked;
      renderAll();
    });

    els.newOnlyToggle.addEventListener("change", (e) => {
      state.newOnly = e.target.checked;
      renderAll();
    });

    els.savedOnlyToggle.addEventListener("change", (e) => {
      state.savedOnly = e.target.checked;
      renderAll();
    });

    els.resetReadBtn.addEventListener("click", () => {
      state.readUrls.clear();
      saveUrlSet(READ_STORAGE_KEY, state.readUrls);
      renderAll();
    });

    els.markCategoryReadBtn.addEventListener("click", () => {
      const cat = getActiveCategoryObj();
      if (!cat) return;
      (cat.items || []).forEach((item) => state.readUrls.add(item.url));
      saveUrlSet(READ_STORAGE_KEY, state.readUrls);
      renderAll();
    });

    // Link tiklama -> okundu/izlendi, hizli butonlar -> toggle
    document.addEventListener("click", (e) => {
      const toggleReadBtn = e.target.closest(".js-toggle-read");
      if (toggleReadBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleRead(toggleReadBtn.getAttribute("data-url"));
        return;
      }

      const toggleSaveBtn = e.target.closest(".js-toggle-save");
      if (toggleSaveBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleSaved(toggleSaveBtn.getAttribute("data-url"));
        return;
      }

      const link = e.target.closest(".js-track-read");
      if (link) {
        markAsRead(link.getAttribute("data-url"));
      }
    });

    document.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      const link = e.target.closest(".js-track-read");
      if (link) {
        markAsRead(link.getAttribute("data-url"));
      }
    });
  }

  /* ------------------------------------------------------------------------
     Arsiv & Veri Yukleme
     ------------------------------------------------------------------------ */

  function formatArchiveLabel(isoDate) {
    const parts = String(isoDate).split("-");
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }

  function renderArchiveOptions() {
    els.archiveSelect.innerHTML = "";
    const latestOpt = document.createElement("option");
    latestOpt.value = "latest";
    latestOpt.textContent = "Güncel";
    els.archiveSelect.appendChild(latestOpt);

    state.archiveDates.forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d;
      opt.textContent = formatArchiveLabel(d);
      els.archiveSelect.appendChild(opt);
    });

    els.archiveSelect.value = state.selectedIssue;
  }

  async function loadArchiveIndex() {
    try {
      const resp = await fetch(`${ARCHIVE_INDEX_URL}?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!resp.ok) return;
      const idx = await resp.json();
      if (idx && Array.isArray(idx.dates)) {
        state.archiveDates = idx.dates;
        renderArchiveOptions();
      }
    } catch {
      // Arsiv henuz yoksa sessizce sadece Guncel kalsin
    }
  }

  async function loadIssueData(issueKey, showSpin = false) {
    const targetUrl =
      issueKey === "latest" ? DATA_URL : `data/archive/${issueKey}.json`;

    if (showSpin) {
      els.refreshDataBtn.classList.add("is-spinning");
    }

    try {
      const resp = await fetch(`${targetUrl}?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      state.data = await resp.json();
      renderMasthead();
      renderAll();
      els.newsContainer.scrollTop = 0;
      els.videoList.scrollTop = 0;
    } catch (err) {
      els.newsContainer.innerHTML = `
        <div class="empty-state">
          Veri dosyası (<code>${escapeHtml(targetUrl)}</code>) yüklenemedi (${escapeHtml(
            err.message
          )}).<br />
          Önce <code>python scripts/fetch_news.py</code> komutunu çalıştırıp sayfayı yenileyin.
        </div>
      `;
      els.videoList.innerHTML = `<div class="empty-state">Veri yüklenemedi.</div>`;
    } finally {
      if (showSpin) {
        setTimeout(() => els.refreshDataBtn.classList.remove("is-spinning"), 350);
      }
    }
  }

  async function init() {
    renderMasthead();
    bindEvents();
    await Promise.all([loadArchiveIndex(), loadIssueData("latest")]);
  }

  init();
})();
