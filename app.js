(function () {
  const CONFIG = window.SIGNAL_CONFIG || {};
  const LOCALES = window.SIGNAL_LOCALES || {};
  const LOCALE_MAP = { ru: "ru-RU", en: "en-US", et: "et-EE" };
  const metaCache = new Map();
  const state = {
    locale: "ru",
    report: null,
    slides: [],
    activeIndex: 0,
    namesVisible: false,
    worker: null,
    sharedSummary: null,
    observer: null,
    noticeTimer: null
  };
  const html = document.documentElement;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const el = {};

  function T(key, vars) {
    const dictionary = LOCALES[state.locale] || LOCALES.ru || {};
    const fallback = LOCALES.ru || {};
    let value = dictionary[key] !== undefined ? dictionary[key] : fallback[key] !== undefined ? fallback[key] : key;
    if (vars) {
      Object.keys(vars).forEach((name) => {
        value = value.replace(new RegExp(`\\{${name}\\}`, "g"), vars[name]);
      });
    }
    return value;
  }

  function formatNumber(value, decimals = 0) {
    const number = Number(value);
    return new Intl.NumberFormat(LOCALE_MAP[state.locale], {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(Number.isFinite(number) ? number : 0);
  }

  function formatCompact(value) {
    const number = Number(value);
    return new Intl.NumberFormat(LOCALE_MAP[state.locale], {
      notation: "compact",
      maximumFractionDigits: 1
    }).format(Number.isFinite(number) ? number : 0);
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function pad(value) {
    const text = String(value);
    return text.length < 2 ? `0${text}` : text;
  }

  function dateShort(value) {
    if (!value) return "";
    const parts = String(value).slice(0, 10).split("-").map(Number);
    if (!parts[0] || !parts[1] || !parts[2]) return String(value);
    return new Intl.DateTimeFormat(LOCALE_MAP[state.locale], {
      day: "numeric",
      month: "short",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
  }

  function monthShort(index) {
    return new Intl.DateTimeFormat(LOCALE_MAP[state.locale], {
      month: "short",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(2024, index, 1))).replace(".", "");
  }

  function maskName(name) {
    if (!name) return "";
    if (name.length <= 4) return `${name.slice(0, 1)}•••`;
    return `${name.slice(0, 2)}•••${name.slice(-2)}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return "";
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
  }

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgNode(tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  }

  function statRow(label, value, extra) {
    return `<div class="stat-row"><span>${esc(label)}${extra ? ` · ${esc(extra)}` : ""}</span><strong data-count="${Number(value) || 0}">${formatNumber(value)}</strong></div>`;
  }

  function coverStat(value, label, decimals = 0) {
    return `<div><span data-count="${Number(value) || 0}" data-decimals="${decimals}">${formatNumber(value, decimals)}</span><small>${esc(label)}</small></div>`;
  }

  function applyTranslations() {
    html.lang = state.locale;
    $$("[data-i18n]").forEach((node) => {
      node.textContent = T(node.dataset.i18n);
    });
    $$("[data-i18n-attr]").forEach((node) => {
      const [attribute, key] = node.dataset.i18nAttr.split(":");
      node.setAttribute(attribute, T(key));
    });
    $$(".lang-select").forEach((select) => {
      select.value = state.locale;
    });
    document.title = T("meta.title");
    if (state.report && !el.reportView.hidden) {
      document.title = `${state.report.period.year} — SIGNAL`;
    } else if (state.sharedSummary) {
      document.title = `${T("report.shared.title")} — SIGNAL`;
    }
    updateNamesButton();
  }

  function setLocale(locale, rerender = true) {
    if (!LOCALES[locale]) locale = "en";
    state.locale = locale;
    try {
      localStorage.setItem("signal.lang", locale);
    } catch (error) {
      console.error(error);
    }
    applyTranslations();
    if (!rerender) return;
    if (state.report && !el.reportView.hidden) {
      const active = state.activeIndex;
      renderReportContent(state.report);
      requestAnimationFrame(() => {
        state.activeIndex = Math.min(active, state.slides.length - 1);
        goToSlide(state.activeIndex, "auto");
        updateReportChrome();
      });
    }
    if (state.sharedSummary) renderSharedView(state.sharedSummary);
  }

  function detectLocale() {
    let saved = "";
    try {
      saved = localStorage.getItem("signal.lang") || "";
    } catch (error) {
      saved = "";
    }
    if (LOCALES[saved]) return saved;
    const browser = String(navigator.language || "en").slice(0, 2).toLowerCase();
    return LOCALES[browser] ? browser : "en";
  }

  function updateNamesButton() {
    if (!el.namesBtn) return;
    el.namesBtn.textContent = T(state.namesVisible ? "report.names.hide" : "report.names.show");
    el.namesBtn.setAttribute("aria-pressed", String(state.namesVisible));
  }

  function applyNames() {
    $$("#reportDeck .pii").forEach((node) => {
      const name = node.dataset.name || "";
      node.textContent = state.namesVisible ? name : maskName(name);
    });
    updateNamesButton();
  }

  function showNotice(message) {
    if (!el.notice) return;
    el.noticeText.textContent = message;
    el.notice.hidden = false;
    clearTimeout(state.noticeTimer);
    state.noticeTimer = setTimeout(() => {
      el.notice.hidden = true;
    }, 8000);
  }

  function hideNotice() {
    if (el.notice) el.notice.hidden = true;
    clearTimeout(state.noticeTimer);
  }

  function applyConfig() {
    const github = CONFIG.github || "https://github.com/Sqrilizz";
    $$("[data-config-github]").forEach((link) => {
      link.href = github;
    });
    $$("[data-config-star]").forEach((link) => {
      link.href = github;
    });
  }

  function bindLanding() {
    const openPicker = () => el.fileInput.click();
    el.dropzone.addEventListener("click", openPicker);
    el.dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openPicker();
      }
    });
    ["dragenter", "dragover"].forEach((name) => {
      el.dropzone.addEventListener(name, (event) => {
        event.preventDefault();
        el.dropzone.classList.add("is-dragging");
      });
    });
    ["dragleave", "drop"].forEach((name) => {
      el.dropzone.addEventListener(name, (event) => {
        event.preventDefault();
        el.dropzone.classList.remove("is-dragging");
      });
    });
    el.dropzone.addEventListener("drop", (event) => {
      const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
      if (file) handleFile(file);
    });
    el.fileInput.addEventListener("change", () => {
      const file = el.fileInput.files ? el.fileInput.files[0] : null;
      if (file) handleFile(file);
      el.fileInput.value = "";
    });
    el.cancelBtn.addEventListener("click", cancelProcessing);
    el.noticeClose.addEventListener("click", hideNotice);
    $$(".lang-select").forEach((select) => {
      select.addEventListener("change", () => setLocale(select.value));
    });
  }

  function showProcessing(file) {
    el.processing.hidden = false;
    el.processingFile.textContent = `${file.name} / ${formatBytes(file.size)}`;
    setProgress("read", 2);
  }

  function hideProcessing() {
    el.processing.hidden = true;
  }

  function setProgress(stage, value) {
    const key = `landing.processing.${stage}`;
    const label = T(key);
    el.processingStage.textContent = label === key ? stage : label;
    el.processingBar.style.width = `${Math.max(0, Math.min(100, Number(value) || 0))}%`;
  }

  function cancelProcessing() {
    if (state.worker) {
      state.worker.terminate();
      state.worker = null;
    }
    hideProcessing();
  }

  function workerError(code) {
    if (code === "NO_JSON" || code === "PARSE_ERROR") return T("landing.error.parse");
    return T("landing.error.file");
  }

  async function handleFile(file) {
    hideNotice();
    const name = file.name.toLowerCase();
    const isZip = name.endsWith(".zip") || /zip/.test(file.type);
    const isJson = name.endsWith(".json") || /json/.test(file.type);
    if (!isZip && !isJson) {
      showNotice(T("landing.error.file"));
      return;
    }
    if (file.size > (CONFIG.maxFileBytes || 600 * 1024 * 1024)) {
      showNotice(T("landing.error.tooBig"));
      return;
    }
    showProcessing(file);
    try {
      const buffer = await file.arrayBuffer();
      if (state.worker) state.worker.terminate();
      const worker = new Worker("worker.js");
      state.worker = worker;
      worker.onmessage = (event) => {
        const message = event.data;
        if (!message) return;
        if (message.type === "progress") {
          setProgress(message.stage, message.value);
          return;
        }
        if (message.type === "result") {
          worker.terminate();
          state.worker = null;
          hideProcessing();
          state.report = message.report;
          showReport(message.report);
          return;
        }
        if (message.type === "error") {
          worker.terminate();
          state.worker = null;
          hideProcessing();
          showNotice(workerError(message.code));
        }
      };
      worker.onerror = (event) => {
        console.error(event);
        worker.terminate();
        state.worker = null;
        hideProcessing();
        showNotice(T("landing.error.parse"));
      };
      worker.postMessage({ type: isZip ? "parseZip" : "parseJson", buffer }, [buffer]);
    } catch (error) {
      console.error(error);
      hideProcessing();
      showNotice(T("landing.error.parse"));
    }
  }

  function showReport(report) {
    state.report = report;
    state.activeIndex = 0;
    state.namesVisible = false;
    el.siteHeader.hidden = true;
    el.landingView.hidden = true;
    el.sharedView.hidden = true;
    el.reportView.hidden = false;
    html.classList.add("report-mode");
    html.classList.remove("shared-mode");
    window.scrollTo(0, 0);
    applyTranslations();
    renderReportContent(report);
    renderMethod(report);
    document.title = `${report.period.year} — SIGNAL`;
  }

  function resetToLanding() {
    el.reportView.hidden = true;
    el.sharedView.hidden = true;
    el.siteHeader.hidden = false;
    el.landingView.hidden = false;
    html.classList.remove("report-mode", "shared-mode");
    state.report = null;
    state.sharedSummary = null;
    state.slides = [];
    state.activeIndex = 0;
    state.namesVisible = false;
    el.reportDeck.replaceChildren();
    el.reportRail.replaceChildren();
    window.scrollTo(0, 0);
    applyTranslations();
    document.title = T("meta.title");
  }

  function buildReportHTML(report) {
    const slides = [];
    slides.push({ label: T("report.kicker"), className: "cover", body: coverBody(report) });
    if (report.quality.hasWatch) {
      slides.push({ label: T("report.scale.title"), className: "slide-scale", body: scaleBody(report) });
      slides.push({ label: T("report.months.title"), body: monthsBody(report) });
      slides.push({ label: T("report.days.title"), body: daysBody(report) });
      slides.push({ label: T("report.hours.title"), body: hoursBody(report) });
      if (report.watchTime.intervals > 0) slides.push({ label: T("report.time.title"), body: timeBody(report) });
    }
    if (report.watch.repeats > 0 && report.watch.topRepeats.length) {
      slides.push({ label: T("report.repeats.title"), className: "slide-repeats", body: repeatsBody(report) });
    }
    if (report.shares.total || report.reposts.total || report.messages.total) {
      slides.push({ label: T("report.social.title"), body: socialBody(report) });
    }
    if (report.searches.total) {
      slides.push({ label: T("report.search.title"), className: "slide-search", body: searchBody(report) });
    }
    if (report.comments.total) {
      slides.push({ label: T("report.comments.title"), body: commentsBody(report) });
    }
    if (report.quality.hasTaste || report.taste.topShared.length) {
      slides.push({ label: T("report.taste.title"), body: tasteBody(report) });
    }
    if (report.logins.total || report.ads.total || report.social.followers || report.posts.total) {
      slides.push({ label: T("report.side.title"), body: sideBody(report) });
    }
    slides.push({ label: T("report.final.title"), body: finalBody(report) });
    return slides.map((slide, index) => {
      const foot = slide.className === "cover"
        ? ""
        : `<div class="slide-foot"><span>SIGNAL / ${esc(report.period.year)}</span><span>SOURCE: TIKTOK EXPORT</span><span>${pad(index)} / ${pad(slides.length - 1)}</span></div>`;
      return `<section class="slide ${slide.className || ""}" id="rep-${index}" data-label="${esc(slide.label)}"><span class="slide-index">${pad(index)}</span>${slide.body}${foot}</section>`;
    }).join("");
  }

  function coverBody(report) {
    const watch = report.watch;
    const stats = report.quality.hasWatch
      ? [
          [watch.total, T("report.scale.title"), 0],
          [report.watchTime.base, T("report.shared.hours"), 0],
          [watch.unique, T("report.scale.unique"), 0],
          [watch.days, T("report.scale.days"), 0]
        ]
      : [
          [report.messages.total, T("report.social.messages"), 0],
          [report.searches.total, T("report.search.title"), 0],
          [report.comments.total, T("report.comments.title"), 0],
          [report.social.followers, T("report.side.followers"), 0]
        ];
    const profileLine = `${esc(report.profile.name)}${report.profile.handle ? ` / @${esc(report.profile.handle)}` : ""} / ${esc(T("report.cover.period", { start: dateShort(report.period.start), end: dateShort(report.period.end) }))}`;
    return `<div class="slide-inner cover-inner">
      <div class="cover-main">
        <p class="kicker">${T("report.kicker")}</p>
        <h1 class="display cover-title"><span>SIGNAL</span><span class="outline">${esc(report.period.year)}</span></h1>
        <p class="cover-sub">${report.quality.hasWatch ? esc(T("report.cover.subtitle", { records: formatNumber(watch.total), hours: formatNumber(report.watchTime.base) })) : esc(T("report.cover.noWatch"))}</p>
        <p class="fine">${profileLine}</p>
      </div>
      <div class="cover-side"><span>${esc(report.period.year)}</span><span>${esc(report.profile.region || "TIKTOK")}</span></div>
    </div>
    <div class="cover-bottom">
      <div class="cover-stats">${stats.map((stat) => coverStat(stat[0], stat[1], stat[2])).join("")}</div>
      <button class="start-btn" type="button" data-report-goto="1"><span>${T("report.cover.start")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
    </div>`;
  }

  function scaleBody(report) {
    const watch = report.watch;
    return `<div class="slide-inner scale-layout">
      <div class="scale-head"><p class="kicker">${T("report.scale.kicker")}</p><span class="scale-fig">FIG. 01 / SCALE</span></div>
      <div class="scale-main">
        <div class="scale-number reveal"><span data-count="${watch.total}">${formatNumber(watch.total)}</span><small>${T("report.scale.title")}</small></div>
        <div class="scale-copy reveal" style="--d:.08s">
          <p class="lead">${T("report.scale.unique")}: <strong>${formatNumber(watch.unique)}</strong>. ${T("report.scale.repeats")}: <strong>${formatNumber(watch.repeats)}</strong>.</p>
          <div class="scale-stats">
            ${statRow(T("report.scale.perDay"), watch.perDay)}
            ${statRow(T("report.scale.maxDay"), watch.maxDay.count, dateShort(watch.maxDay.date))}
            ${statRow(T("report.scale.minDay"), watch.minDay.count, dateShort(watch.minDay.date))}
            ${statRow(T("report.scale.days"), watch.days)}
          </div>
        </div>
      </div>
      <div class="dot-wrap reveal" style="--d:.16s">
        <div class="dot-grid" id="rep-dot-grid" aria-hidden="true"></div>
        <p class="fine">${T("report.scale.note", { share: watch.sameSecondShare })}</p>
      </div>
    </div>`;
  }

  function monthsBody(report) {
    const values = report.watch.monthly;
    const peakValue = Math.max(...values);
    const peakIndex = values.indexOf(peakValue);
    const average = report.watch.total / 12;
    return `<div class="slide-inner">
      <p class="kicker">${T("report.months.kicker")}</p>
      <h2 class="display h2 reveal">${esc(monthShort(peakIndex))}. <span class="acid">${formatNumber(peakValue)}</span>.</h2>
      <p class="lead reveal" style="--d:.1s">${T("report.months.average")}: ${formatNumber(average)}.</p>
      <div class="bars" id="rep-month-bars" role="img" aria-label="${esc(T("report.months.title"))}"></div>
      <div class="chart-foot"><span>${monthShort(0)}</span><span>${T("report.months.peak")}: ${monthShort(peakIndex)}</span><span>${monthShort(11)}</span></div>
    </div>`;
  }

  function daysBody(report) {
    const watch = report.watch;
    const labels = Array.from({ length: 12 }, (_, index) => `<span>${monthShort(index)}</span>`).join("");
    return `<div class="slide-inner">
      <p class="kicker">${T("report.days.kicker")}</p>
      <h2 class="display h2 reveal"><span data-count="${watch.days}">${formatNumber(watch.days)}</span> <span class="muted">${T("report.scale.days")}</span></h2>
      <p class="lead reveal" style="--d:.1s">${T("report.scale.minDay")}: ${formatNumber(watch.minDay.count)} · ${T("report.scale.maxDay")}: ${formatNumber(watch.maxDay.count)} · ${dateShort(watch.maxDay.date)}</p>
      <div class="heatmap-shell reveal" style="--d:.14s">
        <div class="heatmap-months" id="rep-heatmap-months" aria-hidden="true">${labels}</div>
        <div class="heatmap-scroll"><div class="heatmap" id="rep-heatmap" role="img" aria-label="${esc(T("report.days.title"))}"></div></div>
        <div class="heatmap-legend"><span>${T("report.scale.minDay")}</span><i data-level="1"></i><i data-level="2"></i><i data-level="3"></i><i data-level="4"></i><i data-level="5"></i><span>${T("report.scale.maxDay")}</span></div>
      </div>
      <p class="fine">${T("report.days.note")}</p>
    </div>`;
  }

  function hoursBody(report) {
    const values = report.watch.hourly;
    const peakCount = Math.max(...values);
    const peakHour = values.indexOf(peakCount);
    const top = values
      .map((count, hour) => ({ count, hour }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 3);
    return `<div class="slide-inner">
      <p class="kicker">${T("report.hours.kicker")}</p>
      <div class="grid-12 top-gap">
        <div class="col-6">
          <h2 class="display h2 reveal">${T("report.hours.title")} — <span class="acid">${pad(peakHour)}:00</span>.</h2>
          <p class="lead reveal" style="--d:.1s">${T("report.hours.note", { share: formatNumber(report.watchTime.nightShare, 1) })}</p>
          <div class="hour-stats">
            ${top.map((entry, index) => `<div class="stat-row reveal" style="--d:${0.16 + index * 0.04}s"><span>${pad(entry.hour)}:00</span><strong data-count="${entry.count}">${formatNumber(entry.count)}</strong></div>`).join("")}
          </div>
        </div>
        <div class="col-6 clock-col">
          <div class="clock reveal" style="--d:.12s">
            <svg id="rep-hour-svg" viewBox="0 0 420 420" role="img" aria-label="${esc(T("report.hours.title"))}"></svg>
            <div class="clock-center"><strong>${pad(peakHour)}:00</strong><span>${formatNumber(peakCount)}</span></div>
          </div>
        </div>
      </div>
    </div>`;
  }

  function timeBody(report) {
    const time = report.watchTime;
    const position = time.high > time.low ? ((time.base - time.low) / (time.high - time.low)) * 100 : 50;
    return `<div class="slide-inner">
      <p class="kicker">${T("report.time.kicker")}</p>
      <h2 class="display h2 reveal"><span data-count="${time.base}">${formatNumber(time.base)}</span> <span class="muted">${T("report.shared.hours")}</span></h2>
      <p class="lead reveal" style="--d:.1s">${T("report.time.subtitle")}</p>
      <div class="time-layout">
        <div class="time-main reveal" style="--d:.14s">
          <div class="time-big"><span data-count="${time.perDay}" data-decimals="1">${formatNumber(time.perDay, 1)}</span><small>${T("report.time.perDay")}</small></div>
          <div class="range" aria-label="${esc(T("report.time.title"))}">
            <span class="range-track"></span>
            <span class="range-fill" style="width:${position}%"></span>
            <span class="range-marker" style="left:${position}%"></span>
            <span class="range-label low" data-count="${time.low}">${formatNumber(time.low)}</span>
            <span class="range-label high" data-count="${time.high}">${formatNumber(time.high)}</span>
          </div>
          <div class="range-caption"><span>${T("report.time.low")}</span><span>${T("report.time.high")}</span></div>
          <button class="link-btn" type="button" data-open-method>${T("report.time.how")}</button>
        </div>
        <div class="time-side reveal" style="--d:.2s">
          <div class="formula">Σ min(Δt, 120)</div>
          <p class="fine">${T("report.time.note", { median: formatNumber(time.median, 1), coverage: time.coverage })}</p>
          <p class="data-label time-bars-label">${T("report.time.byMonth")}</p>
          <div class="time-bars" id="rep-time-bars" role="img" aria-label="${esc(T("report.time.title"))}"></div>
        </div>
      </div>
    </div>`;
  }

  function repeatsBody(report) {
    const top = report.watch.topRepeats[0];
    const name = top.author ? `<span class="red">@${esc(top.author)}</span>` : `<span class="red repeat-id">#${esc(top.id.slice(-6))}</span>`;
    const needsEnrich = report.watch.topRepeats.slice(0, 3).some((item) => !item.author && !item.title);
    const enrich = needsEnrich
      ? `<div class="repeat-actions reveal" style="--d:.2s"><button class="btn" type="button" id="rep-enrich">${T("report.repeats.enrich")}</button><span class="fine">${T("report.repeats.enrichNote")}</span></div>`
      : "";
    const title = top.title ? `<p class="repeat-title">${esc(top.title)}</p>` : !top.author ? `<p class="repeat-note">${T("report.repeats.noTitle")}</p>` : "";
    return `<div class="slide-inner repeat-layout">
      <p class="kicker">${T("report.repeats.kicker")}</p>
      <div class="ticket reveal">
        <div class="ticket-main">
          <span class="ticket-label">${T("report.repeats.title")}</span>
          <div class="ticket-number"><span data-count="${top.count}">${formatNumber(top.count)}</span><span class="ticket-x">×</span></div>
          <div class="ticket-name">${name}</div>
          ${title}
        </div>
        <div class="ticket-side">
          <span class="ticket-meta">TOP REPEAT / ${esc(report.period.year)}</span>
          <span class="ticket-meta">ID ${esc(top.id)}</span>
          <a class="rank-link" href="${esc(top.url)}" target="_blank" rel="noreferrer">${T("report.repeats.open")}</a>
          <span class="ticket-meta">${T("report.repeats.note")}</span>
        </div>
      </div>
      <div class="rank-list" id="rep-repeat-list"></div>
      ${enrich}
    </div>`;
  }

  function socialBody(report) {
    const messages = report.messages;
    const chats = messages.top.length
      ? `<div class="social-chats"><p class="data-label">${T("report.social.topChats")}</p><div class="chat-list" id="rep-chat-list"></div></div>`
      : "";
    const shareSub = report.shares.total ? `<p>${formatNumber(report.shares.unique)} · ${dateShort(report.shares.maxDay.date)}</p>` : "";
    const repostSub = report.reposts.total ? `<p>${dateShort(report.reposts.maxDay.date)} · ${formatNumber(report.reposts.maxDay.count)}</p>` : "";
    const messageSub = messages.total ? `<p>${formatNumber(messages.chats)} ${T("report.social.chats")} · ${formatNumber(messages.links)} ${T("report.social.links")}</p>` : "";
    return `<div class="slide-inner">
      <p class="kicker">${T("report.social.kicker")}</p>
      <h2 class="display h2 reveal">${T("report.social.title")}</h2>
      <div class="triple">
        <div class="split-col reveal" style="--d:.1s"><span class="split-number" data-count="${report.shares.total}">${formatNumber(report.shares.total)}</span><span class="split-label">${T("report.social.shares")}</span>${shareSub}</div>
        <div class="split-col reveal" style="--d:.16s"><span class="split-number" data-count="${report.reposts.total}">${formatNumber(report.reposts.total)}</span><span class="split-label">${T("report.social.reposts")}</span>${repostSub}</div>
        <div class="split-col reveal" style="--d:.22s"><span class="split-number" data-count="${messages.total}">${formatNumber(messages.total)}</span><span class="split-label">${T("report.social.messages")}</span>${messageSub}</div>
      </div>
      ${chats}
    </div>`;
  }

  function searchBody(report) {
    const longest = report.searches.longest || "";
    const ticker = longest ? `${esc(longest.slice(0, 180))}${longest.length > 180 ? " …" : ""}` : "";
    return `<div class="slide-inner search-layout">
      <div class="search-aside">
        <p class="kicker">${T("report.search.kicker")}</p>
        <h2 class="display h2 reveal"><span data-count="${report.searches.total}">${formatNumber(report.searches.total)}</span><br><span class="muted">${T("report.search.countLabel")}</span></h2>
        <p class="fine">${T("report.search.longest")} — ${formatNumber(longest.length)} ${T("report.search.chars")}.</p>
      </div>
      <div class="search-main">
        <div class="search-list" id="rep-search-list"></div>
        ${ticker ? `<div class="ticker" aria-hidden="true"><div class="ticker-track" id="rep-ticker"><span>${ticker}</span><span>${ticker}</span></div></div>` : ""}
      </div>
    </div>`;
  }

  function commentsBody(report) {
    const mentions = report.comments.mentions.length
      ? `<p class="data-label">${T("report.comments.mentions")}</p><div class="chips" id="rep-mention-list"></div>`
      : `<p class="fine">${T("report.comments.none")}</p>`;
    return `<div class="slide-inner">
      <p class="kicker">${T("report.comments.kicker")}</p>
      <div class="grid-12">
        <div class="col-6">
          <h2 class="display h2 comment-title reveal"><span data-count="${report.comments.total}">${formatNumber(report.comments.total)}</span> ${T("report.comments.title").toLowerCase()}</h2>
          <p class="lead reveal" style="--d:.1s">${formatNumber(report.comments.text)} ${T("report.comments.withText")}.</p>
        </div>
        <div class="col-6">${mentions}</div>
      </div>
    </div>`;
  }

  function tasteBody(report) {
    const hashtags = report.taste.hashtags.length
      ? `<p class="data-label">${T("report.taste.hashtags")}</p><div class="tag-cloud" id="rep-hashtags"></div>`
      : "";
    const shared = report.taste.topShared.length
      ? `<div class="shared-block"><p class="data-label">${T("report.taste.shared")}</p><div class="shared-list" id="rep-shared-list"></div></div>`
      : "";
    return `<div class="slide-inner">
      <p class="kicker">${T("report.taste.kicker")}</p>
      <h2 class="display h2 reveal">${T("report.taste.title")}</h2>
      <p class="lead reveal" style="--d:.1s">${T("report.taste.favorites")}: ${formatNumber(report.taste.favorites)} · ${T("report.taste.likes")}: ${formatNumber(report.taste.likes)} · ${T("report.taste.sounds")}: ${formatNumber(report.taste.sounds)}</p>
      ${hashtags}
      ${shared}
    </div>`;
  }

  function sideBody(report) {
    const columns = [];
    if (report.logins.total) {
      columns.push(`<div class="side-col reveal" style="--d:.1s"><span class="side-number" data-count="${report.logins.total}">${formatNumber(report.logins.total)}</span><span class="side-label">${T("report.side.logins")}</span><p>${esc(report.logins.device)} · ${esc(report.logins.os)} · ${esc(report.logins.carrier)}. ${formatNumber(report.logins.mobileShare)}% ${T("report.side.mobile")}.</p></div>`);
    }
    if (report.ads.total) {
      const domains = report.ads.domains.length ? report.ads.domains.map((entry) => entry.name).join(", ") : report.ads.titles.slice(0, 3).join(" · ");
      columns.push(`<div class="side-col reveal" style="--d:.16s"><span class="side-number" data-count="${report.ads.total}">${formatNumber(report.ads.total)}</span><span class="side-label">${T("report.side.ads")}</span><p>${esc(domains)}</p></div>`);
    }
    if (report.social.followers || report.posts.total) {
      columns.push(`<div class="side-col reveal" style="--d:.22s"><span class="side-number" data-count="${report.social.followers}">${formatNumber(report.social.followers)}</span><span class="side-label">${T("report.side.followers")}</span><p>${formatNumber(report.social.following)} · +${formatNumber(report.social.newFollowers)} / +${formatNumber(report.social.newFollowing)} · ${formatNumber(report.posts.total)} ${T("report.side.posts")}</p></div>`);
    }
    return `<div class="slide-inner">
      <p class="kicker">${T("report.side.kicker")}</p>
      <h2 class="display h2 reveal">${T("report.side.title")}</h2>
      <div class="side-grid cols-${columns.length}">${columns.join("")}</div>
    </div>`;
  }

  function finalBody(report) {
    const topRepeat = report.watch.topRepeats[0] ? report.watch.topRepeats[0].count : 0;
    const finalStats = report.quality.hasWatch
      ? [
          [report.watch.total, T("report.scale.title")],
          [report.watchTime.base, T("report.shared.hours")],
          [topRepeat, T("report.scale.repeats")],
          [report.messages.total || report.searches.total, report.messages.total ? T("report.social.messages") : T("report.search.title")]
        ]
      : [
          [report.messages.total, T("report.social.messages")],
          [report.searches.total, T("report.search.title")],
          [report.comments.total, T("report.comments.title")],
          [report.social.followers, T("report.side.followers")]
        ];
    return `<div class="slide-inner">
      <p class="kicker">${T("report.final.kicker")}</p>
      <h2 class="display h2 reveal">${T("report.final.title")}</h2>
      <div class="final-grid">${finalStats.map((stat, index) => `<div class="final-stat reveal" style="--d:${0.08 + index * 0.04}s"><span data-count="${stat[0]}">${formatNumber(stat[0])}</span><small>${esc(stat[1])}</small></div>`).join("")}</div>
      <div class="final-actions reveal" style="--d:.24s">
        <button class="btn btn-primary" type="button" id="rep-download">${T("report.final.download")}</button>
        <button class="btn" type="button" id="rep-share">${T("report.final.share")}</button>
        <button class="btn" type="button" id="rep-copy">${T("report.final.copy")}</button>
        <button class="link-btn" type="button" data-open-method>${T("report.final.method")}</button>
      </div>
      <a class="star-link" href="https://github.com/Sqrilizz/signal" target="_blank" rel="noreferrer" data-config-star><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.6 6.1 20.8l1.2-6.6L2.5 9.5l6.6-.9z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg><span>${T("report.final.star")}</span></a>
      <p class="fine">${T("report.final.note")}</p>
    </div>`;
  }

  function renderReportContent(report) {
    el.reportYear.textContent = report.period.year;
    el.reportDeck.innerHTML = buildReportHTML(report);
    state.slides = $$(".slide", el.reportDeck);
    state.activeIndex = Math.min(state.activeIndex, Math.max(0, state.slides.length - 1));
    buildReportRail();
    mountCharts(report);
    setupReportObserver();
    applyNames();
    updateNamesButton();
    renderMethod(report);
    el.reportChapter.textContent = `${pad(state.activeIndex)} / ${pad(state.slides.length - 1)}`;
    requestAnimationFrame(updateReportChrome);
  }

  function buildReportRail() {
    el.reportRail.replaceChildren();
    state.slides.forEach((slide, index) => {
      const link = make("a");
      link.href = `#${slide.id}`;
      link.setAttribute("aria-label", `${pad(index)} — ${slide.dataset.label}`);
      link.title = slide.dataset.label;
      link.addEventListener("click", (event) => {
        event.preventDefault();
        goToSlide(index);
      });
      el.reportRail.append(link);
    });
  }

  function mountCharts(report) {
    const dotGrid = $("#rep-dot-grid", el.reportDeck);
    if (dotGrid) renderDotGrid(dotGrid, report.watch);
    const months = $("#rep-month-bars", el.reportDeck);
    if (months) renderMonths(months, report.watch.monthly);
    const heatmap = $("#rep-heatmap", el.reportDeck);
    if (heatmap) renderHeatmap(heatmap, report);
    const clock = $("#rep-hour-svg", el.reportDeck);
    if (clock) renderClock(clock, report.watch.hourly);
    const timeBars = $("#rep-time-bars", el.reportDeck);
    if (timeBars) renderTimeBars(timeBars, report.watchTime.months);
    const repeats = $("#rep-repeat-list", el.reportDeck);
    if (repeats) renderRepeats(repeats, report.watch.topRepeats);
    const chats = $("#rep-chat-list", el.reportDeck);
    if (chats) renderChats(chats, report.messages.top);
    const searches = $("#rep-search-list", el.reportDeck);
    if (searches) renderSearches(searches, report.searches.top);
    const mentions = $("#rep-mention-list", el.reportDeck);
    if (mentions) renderMentions(mentions, report.comments.mentions);
    const hashtags = $("#rep-hashtags", el.reportDeck);
    if (hashtags) renderHashtags(hashtags, report.taste.hashtags);
    const shared = $("#rep-shared-list", el.reportDeck);
    if (shared) renderShared(shared, report.taste.topShared);
  }

  function renderDotGrid(container, watch) {
    const totalCells = 390;
    const uniqueCells = watch.total ? Math.round((watch.unique / watch.total) * totalCells) : 0;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < totalCells; index += 1) {
      const cell = make("span", "dot");
      if (index < uniqueCells) cell.classList.add("is-on");
      else cell.classList.add("is-repeat");
      cell.style.transitionDelay = `${Math.min(index, 420)}ms`;
      fragment.append(cell);
    }
    container.replaceChildren(fragment);
  }

  function renderMonths(container, values) {
    const max = Math.max(...values, 1);
    const peak = values.indexOf(Math.max(...values));
    const fragment = document.createDocumentFragment();
    values.forEach((value, index) => {
      const bar = make("div", "bar");
      bar.style.setProperty("--h", `${(value / max) * 100}%`);
      bar.style.setProperty("--i", index);
      if (index === peak) bar.classList.add("peak");
      bar.setAttribute("aria-label", `${monthShort(index)}: ${formatNumber(value)}`);
      const track = make("div", "bar-track");
      const fill = make("div", "bar-fill");
      const label = make("span", "bar-value", formatCompact(value));
      track.append(fill, label);
      bar.append(track, make("span", "bar-label", monthShort(index)));
      fragment.append(bar);
    });
    container.replaceChildren(fragment);
  }

  function renderHeatmap(container, report) {
    const daily = new Map(report.watch.daily);
    const year = Number(report.period.year);
    const start = Date.UTC(year, 0, 1);
    const last = report.period.end || `${year}-12-31`;
    const endParts = last.split("-").map(Number);
    const end = Date.UTC(endParts[0], endParts[1] - 1, endParts[2]);
    const startOffset = (new Date(start).getUTCDay() + 6) % 7;
    const maxCount = Math.max(...report.watch.daily.map((entry) => entry[1]), 1);
    const fragment = document.createDocumentFragment();
    let maxColumn = 0;
    for (let time = start; time <= end; time += 86400000) {
      const date = new Date(time);
      const key = date.toISOString().slice(0, 10);
      const count = daily.get(key) || 0;
      const dayIndex = Math.round((time - start) / 86400000);
      const weekday = (date.getUTCDay() + 6) % 7;
      const column = Math.floor((dayIndex + startOffset) / 7);
      maxColumn = Math.max(maxColumn, column);
      const cell = make("span", "hm-cell");
      cell.style.gridColumn = String(column + 1);
      cell.style.gridRow = String(weekday + 1);
      cell.style.transitionDelay = `${Math.min(dayIndex, 420)}ms`;
      if (count > 0) cell.dataset.level = String(Math.min(5, Math.max(1, Math.ceil((count / maxCount) * 5))));
      if (count === maxCount) cell.classList.add("is-max");
      cell.title = `${dateShort(key)} — ${formatNumber(count)}`;
      cell.setAttribute("aria-hidden", "true");
      fragment.append(cell);
    }
    container.style.gridTemplateColumns = `repeat(${maxColumn + 1}, minmax(5px, 1fr))`;
    container.replaceChildren(fragment);
  }

  function renderClock(svg, values) {
    const max = Math.max(...values, 1);
    const center = 210;
    const inner = 94;
    const fragment = document.createDocumentFragment();
    fragment.append(svgNode("circle", { cx: center, cy: center, r: inner, fill: "none", stroke: "var(--chart-line, rgba(21,19,15,0.22))", "stroke-width": 1 }));
    values.forEach((count, hour) => {
      const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
      const length = 10 + (count / max) * 82;
      const line = svgNode("line", {
        x1: (center + Math.cos(angle) * inner).toFixed(2),
        y1: (center + Math.sin(angle) * inner).toFixed(2),
        x2: (center + Math.cos(angle) * (inner + length)).toFixed(2),
        y2: (center + Math.sin(angle) * (inner + length)).toFixed(2),
        stroke: count === max ? "var(--chart-peak, #d93a2b)" : "var(--chart-line, rgba(21,19,15,0.22))",
        "stroke-width": count === max ? 9 : 5
      });
      fragment.append(line);
    });
    [0, 6, 12, 18].forEach((hour) => {
      const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
      const radius = 198;
      const label = svgNode("text", {
        x: (center + Math.cos(angle) * radius).toFixed(2),
        y: (center + Math.sin(angle) * radius).toFixed(2),
        fill: "var(--chart-muted, #6e665a)",
        "font-size": 10,
        "font-family": "IBM Plex Mono, monospace",
        "text-anchor": "middle",
        "dominant-baseline": "middle"
      });
      label.textContent = `${pad(hour)}:00`;
      fragment.append(label);
    });
    svg.replaceChildren(fragment);
  }

  function renderTimeBars(container, values) {
    const max = Math.max(...values, 1);
    const peak = values.indexOf(max);
    const fragment = document.createDocumentFragment();
    values.forEach((value, index) => {
      const bar = make("span", "time-bar");
      bar.style.setProperty("--h", `${(value / max) * 100}%`);
      bar.style.setProperty("--i", index);
      if (index === peak) bar.classList.add("is-peak");
      bar.title = `${monthShort(index)}: ${formatNumber(value)}`;
      fragment.append(bar);
    });
    container.replaceChildren(fragment);
  }

  function renderRepeats(container, repeats) {
    const max = repeats[0] ? repeats[0].count : 1;
    const fragment = document.createDocumentFragment();
    repeats.slice(0, 5).forEach((item, index) => {
      const row = make("div", "rank-row");
      row.style.setProperty("--i", index);
      const nameWrap = make("div");
      const name = make("div", "rank-name");
      const link = make("a", "rank-link", item.author ? `@${item.author}` : `#${item.id.slice(-6)}`);
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      name.append(link);
      nameWrap.append(name, make("span", "rank-title", item.title || `ID ${item.id}`));
      const bar = make("div", "rank-bar");
      const fill = make("span");
      fill.style.setProperty("--w", `${(item.count / max) * 100}%`);
      bar.append(fill);
      row.append(make("span", "rank-num", pad(index + 1)), nameWrap, bar, make("span", "rank-count", formatNumber(item.count)));
      fragment.append(row);
    });
    container.replaceChildren(fragment);
  }

  function renderChats(container, chats) {
    const max = chats[0] ? chats[0].count : 1;
    const fragment = document.createDocumentFragment();
    chats.slice(0, 5).forEach((item, index) => {
      const row = make("div", "chat-row");
      row.style.setProperty("--i", index);
      const name = make("span", "chat-name pii", maskName(item.name));
      name.dataset.name = item.name;
      const bar = make("div", "chat-bar");
      const fill = make("span");
      fill.style.setProperty("--w", `${(item.count / max) * 100}%`);
      bar.append(fill);
      row.append(name, bar, make("span", "chat-count", formatNumber(item.count)));
      fragment.append(row);
    });
    container.replaceChildren(fragment);
  }

  function renderSearches(container, searches) {
    const fragment = document.createDocumentFragment();
    searches.forEach((item, index) => {
      const row = make("div", "search-row");
      row.append(
        make("span", "rank-num", pad(index + 1)),
        make("span", "search-term", item.term),
        make("span", "search-count", formatNumber(item.count))
      );
      fragment.append(row);
    });
    container.replaceChildren(fragment);
  }

  function renderMentions(container, mentions) {
    const fragment = document.createDocumentFragment();
    mentions.forEach((item) => {
      const chip = make("span", "chip");
      const name = make("span", "pii", maskName(item.name));
      name.dataset.name = item.name;
      chip.append(name, make("b", "", formatNumber(item.count)));
      fragment.append(chip);
    });
    container.replaceChildren(fragment);
  }

  function renderHashtags(container, hashtags) {
    const fragment = document.createDocumentFragment();
    hashtags.forEach((tag, index) => {
      const size = index < 2 ? "tag-xl" : index < 6 ? "tag-lg" : "tag-md";
      fragment.append(make("span", `tag ${size}`, `#${tag}`));
    });
    container.replaceChildren(fragment);
  }

  function renderShared(container, shared) {
    const fragment = document.createDocumentFragment();
    shared.slice(0, 5).forEach((item) => {
      const block = make("div", "shared-item");
      const name = make("strong");
      const link = make("a", "rank-link", item.author ? `@${item.author}` : `#${item.id.slice(-6)}`);
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      name.append(link);
      block.append(name, make("span", "", item.title || `ID ${item.id}`), make("b", "", `${formatNumber(item.count)} ×`));
      fragment.append(block);
    });
    container.replaceChildren(fragment);
  }

  function setupReportObserver() {
    if (state.observer) state.observer.disconnect();
    state.observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        if (entry.target.dataset.activated === "1") return;
        entry.target.dataset.activated = "1";
        $$("[data-count]", entry.target).forEach(animateNumber);
      });
    }, { threshold: 0.15 });
    state.slides.forEach((slide) => state.observer.observe(slide));
  }

  function animateNumber(node) {
    if (node.dataset.animated === "1") return;
    node.dataset.animated = "1";
    const target = Number(node.dataset.count) || 0;
    const decimals = Number(node.dataset.decimals || 0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || target === 0) {
      node.textContent = formatNumber(target, decimals);
      return;
    }
    const started = performance.now();
    const duration = 1200;
    const tick = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(2, -10 * progress);
      node.textContent = formatNumber(target * eased, decimals);
      if (progress < 1) requestAnimationFrame(tick);
      else node.textContent = formatNumber(target, decimals);
    };
    requestAnimationFrame(tick);
  }

  function updateReportChrome() {
    if (el.reportView.hidden || !state.slides.length) return;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const progress = maxScroll > 0 ? window.scrollY / maxScroll : 0;
    el.reportProgress.style.width = `${Math.min(100, Math.max(0, progress * 100))}%`;
    let current = 0;
    state.slides.forEach((slide, index) => {
      if (slide.getBoundingClientRect().top <= window.innerHeight * 0.45) current = index;
    });
    if (current === state.activeIndex) return;
    state.activeIndex = current;
    el.reportChapter.textContent = `${pad(current)} / ${pad(state.slides.length - 1)}`;
    $$("a", el.reportRail).forEach((link, index) => {
      link.classList.toggle("is-active", index === current);
    });
  }

  function goToSlide(index, behavior = "smooth") {
    const target = state.slides[Math.max(0, Math.min(state.slides.length - 1, index))];
    if (target) target.scrollIntoView({ behavior, block: "start" });
  }

  function bindReportEvents() {
    el.reportClose.addEventListener("click", resetToLanding);
    el.reportHome.addEventListener("click", (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    el.namesBtn.addEventListener("click", () => {
      state.namesVisible = !state.namesVisible;
      applyNames();
    });
    el.reportInfo.addEventListener("click", openMethod);
    el.reportDeck.addEventListener("click", (event) => {
      const goto = event.target.closest("[data-report-goto]");
      if (goto) {
        event.preventDefault();
        goToSlide(Number(goto.dataset.reportGoto));
        return;
      }
      const method = event.target.closest("[data-open-method]");
      if (method) {
        event.preventDefault();
        openMethod();
        return;
      }
      if (event.target.closest("#rep-enrich")) {
        enrichTitles();
        return;
      }
      if (event.target.closest("#rep-download")) {
        downloadCard();
        return;
      }
      if (event.target.closest("#rep-share")) {
        shareCard();
        return;
      }
      if (event.target.closest("#rep-copy")) {
        copyLink(event.target.closest("#rep-copy"));
      }
    });
    window.addEventListener("scroll", updateReportChrome, { passive: true });
    window.addEventListener("resize", updateReportChrome);
    document.addEventListener("keydown", (event) => {
      if (el.reportView.hidden || el.methodDialog.open) return;
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      if (event.key === "ArrowDown" || event.key === "PageDown" || event.key === "ArrowRight") {
        event.preventDefault();
        goToSlide(state.activeIndex + 1);
      }
      if (event.key === "ArrowUp" || event.key === "PageUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        goToSlide(state.activeIndex - 1);
      }
      if (event.key === "Home") {
        event.preventDefault();
        goToSlide(0);
      }
      if (event.key === "End") {
        event.preventDefault();
        goToSlide(state.slides.length - 1);
      }
    });
  }


  async function fetchMeta(id) {
    if (metaCache.has(id)) return metaCache.get(id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(`https://www.tiktok.com/@_/video/${id}`)}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (payload.code !== 0 || !payload.data) throw new Error(payload.msg || "No data");
      const author = payload.data.author ? payload.data.author.nickname || payload.data.author.unique_id || "" : "";
      const meta = { author, title: payload.data.title || "" };
      metaCache.set(id, meta);
      return meta;
    } finally {
      clearTimeout(timer);
    }
  }

  async function enrichTitles() {
    if (!state.report) return;
    const button = document.getElementById("rep-enrich");
    if (button) {
      button.disabled = true;
      button.textContent = T("report.repeats.enriching");
    }
    const items = state.report.watch.topRepeats.slice(0, 3);
    let loaded = 0;
    for (const item of items) {
      try {
        const meta = await fetchMeta(item.id);
        if (meta.author) item.author = meta.author;
        if (meta.title) item.title = meta.title;
        loaded += 1;
      } catch (error) {
        if (error.name !== "AbortError") console.error(error);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!loaded) {
      showNotice(T("report.repeats.enrichFail"));
      if (button) {
        button.disabled = false;
        button.textContent = T("report.repeats.enrich");
      }
      return;
    }
    const active = state.activeIndex;
    renderReportContent(state.report);
    requestAnimationFrame(() => {
      state.activeIndex = active;
      goToSlide(active, "auto");
      updateReportChrome();
    });
  }

  function renderMethod(report) {
    if (!report) return;
    const start = dateShort(report.period.start);
    const end = dateShort(report.period.end);
    el.methodBody.innerHTML = `
      <h3>${T("report.method.data")}</h3><p>${esc(T("report.method.dataText", { start, end }))}</p>
      <h3>${T("report.method.hours")}</h3><p>${esc(T("report.method.hoursText"))}</p>
      <h3>${T("report.method.limits")}</h3><p>${esc(T("report.method.limitsText"))}</p>
      <h3>${T("report.method.privacy")}</h3><p>${esc(T("report.method.privacyText"))}</p>`;
  }

  function openMethod() {
    if (!state.report) return;
    renderMethod(state.report);
    el.methodDialog.showModal();
  }

  function bindMethod() {
    el.methodDialog.addEventListener("click", (event) => {
      if (event.target === el.methodDialog) el.methodDialog.close();
    });
    $$("[data-close-method]").forEach((button) => {
      button.addEventListener("click", () => el.methodDialog.close());
    });
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function canvasBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("PNG export failed"));
      }, "image/png");
    });
  }

  function drawShareCard(report) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is unavailable");
    context.fillStyle = "#f1ebdd";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "rgba(21,19,15,0.08)";
    context.lineWidth = 1;
    for (let x = 90; x < 1080; x += 90) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 1350);
      context.stroke();
    }
    for (let y = 90; y < 1350; y += 90) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(1080, y);
      context.stroke();
    }
    context.fillStyle = "#d93a2b";
    context.fillRect(80, 80, 920, 10);
    context.fillStyle = "#15130f";
    context.font = "800 118px \"Golos Text\", sans-serif";
    context.fillText("SIGNAL", 76, 292);
    context.strokeStyle = "#d93a2b";
    context.lineWidth = 3;
    context.strokeText(report.period.year, 76, 430);
    context.fillStyle = "#6e665a";
    context.font = "500 23px \"IBM Plex Mono\", monospace";
    context.fillText("PERSONAL DATA REPORT", 80, 490);
    const profileLine = `${report.profile.name}${report.profile.handle ? ` / @${report.profile.handle}` : ""}`;
    context.fillText(profileLine.toUpperCase(), 80, 524);
    const stats = report.quality.hasWatch
      ? [
          [report.watch.total, T("report.scale.title")],
          [report.watchTime.base, T("report.shared.hours")],
          [report.watch.unique, T("report.scale.unique")],
          [report.messages.total || report.searches.total, report.messages.total ? T("report.social.messages") : T("report.search.title")]
        ]
      : [
          [report.messages.total, T("report.social.messages")],
          [report.searches.total, T("report.search.title")],
          [report.comments.total, T("report.comments.title")],
          [report.social.followers, T("report.side.followers")]
        ];
    stats.forEach((stat, index) => {
      const top = 620 + index * 160;
      context.strokeStyle = "rgba(21,19,15,0.16)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(80, top - 58);
      context.lineTo(1000, top - 58);
      context.stroke();
      context.fillStyle = index === 1 ? "#d93a2b" : "#15130f";
      context.font = "800 78px \"Golos Text\", sans-serif";
      context.fillText(formatNumber(stat[0]), 80, top);
      context.fillStyle = "#6e665a";
      context.font = "500 22px \"IBM Plex Mono\", monospace";
      context.fillText(stat[1], 80, top + 34);
    });
    context.fillStyle = "#d93a2b";
    context.fillRect(80, 1260, 64, 4);
    context.fillStyle = "#6e665a";
    context.font = "500 19px \"IBM Plex Mono\", monospace";
    context.fillText(`${dateShort(report.period.start)} — ${dateShort(report.period.end)}`, 164, 1268);
    context.fillText(T("report.cover.made").toUpperCase(), 760, 1268);
    return canvas;
  }

  async function downloadCard() {
    if (!state.report) return;
    try {
      await document.fonts.ready;
      const blob = await canvasBlob(drawShareCard(state.report));
      saveBlob(blob, `signal-${state.report.period.year}.png`);
    } catch (error) {
      console.error(error);
      showNotice(T("landing.error.title"));
    }
  }

  function encodeSummary(summary) {
    const bytes = new TextEncoder().encode(JSON.stringify(summary));
    const compressed = fflate.deflateSync(bytes, { level: 9 });
    let binary = "";
    const chunk = 0x8000;
    for (let index = 0; index < compressed.length; index += chunk) {
      binary += String.fromCharCode.apply(null, compressed.subarray(index, index + chunk));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeSummary(encoded) {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return JSON.parse(new TextDecoder().decode(fflate.inflateSync(bytes)));
  }

  function buildShareUrl() {
    if (!state.report) return location.href;
    return `${location.href.split("#")[0]}#s=${encodeSummary(state.report.summary)}`;
  }

  async function copyLink(button) {
    const url = buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      if (button) {
        const original = button.textContent;
        button.textContent = T("report.final.copied");
        setTimeout(() => {
          button.textContent = original;
        }, 2000);
      }
    } catch (error) {
      console.error(error);
      showNotice(T("report.final.copyFailed"));
    }
  }

  async function shareCard() {
    if (!state.report) return;
    const url = buildShareUrl();
    try {
      await document.fonts.ready;
      const blob = await canvasBlob(drawShareCard(state.report));
      const file = new File([blob], `signal-${state.report.period.year}.png`, { type: "image/png" });
      const data = { title: "SIGNAL", text: T("report.shared.title"), url };
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        data.files = [file];
      }
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await copyLink(null);
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error(error);
        showNotice(T("landing.error.title"));
      }
    }
  }

  function renderSharedView(summary) {
    if (!el.sharedView) return;
    el.sharedTitle.textContent = summary.n ? summary.n : T("report.shared.title");
    const stats = [
      [summary.t, T("report.shared.records")],
      [summary.h, T("report.shared.hours")],
      [summary.u, T("report.shared.unique")],
      [summary.r, T("report.shared.repeats")],
      [summary.m, T("report.shared.messages")],
      [summary.s, T("report.shared.searches")]
    ];
    el.sharedStats.innerHTML = stats.map((stat) => `<div class="shared-stat"><strong>${formatNumber(stat[0])}</strong><span>${esc(stat[1])}</span></div>`).join("");
    el.sharedCta.textContent = T("report.shared.cta");
    el.sharedBack.textContent = T("report.shared.back");
  }

  function showShared(summary) {
    el.siteHeader.hidden = true;
    el.landingView.hidden = true;
    el.reportView.hidden = true;
    el.sharedView.hidden = false;
    html.classList.add("shared-mode");
    html.classList.remove("report-mode");
    window.scrollTo(0, 0);
    applyTranslations();
    renderSharedView(summary);
    document.title = `${T("report.shared.title")} — SIGNAL`;
  }

  function checkHash() {
    if (!location.hash.startsWith("#s=")) return;
    try {
      const summary = decodeSummary(location.hash.slice(3));
      if (!summary || summary.v !== 1) throw new Error("Invalid summary");
      state.sharedSummary = summary;
      showShared(summary);
    } catch (error) {
      console.error(error);
      showNotice(T("report.shared.invalid"));
    }
  }

  function bindShared() {
    const goHome = () => {
      history.replaceState(null, "", location.pathname);
      state.sharedSummary = null;
      resetToLanding();
    };
    el.sharedCta.addEventListener("click", goHome);
    el.sharedBack.addEventListener("click", goHome);
    window.addEventListener("hashchange", () => {
      if (location.hash.startsWith("#s=")) checkHash();
    });
  }

  function init() {
    el.siteHeader = $("#siteHeader");
    el.landingView = $("#landingView");
    el.reportView = $("#reportView");
    el.sharedView = $("#sharedView");
    el.dropzone = $("#dropzone");
    el.fileInput = $("#fileInput");
    el.processing = $("#processing");
    el.processingFile = $("#processingFile");
    el.processingBar = $("#processingBar");
    el.processingStage = $("#processingStage");
    el.cancelBtn = $("#cancelBtn");
    el.notice = $("#notice");
    el.noticeText = $("#noticeText");
    el.noticeClose = $("#noticeClose");
    el.methodDialog = $("#methodDialog");
    el.methodBody = $("#methodBody");
    el.reportDeck = $("#reportDeck");
    el.reportRail = $("#reportRail");
    el.reportYear = $("#reportYear");
    el.reportChapter = $("#reportChapter");
    el.reportProgress = $("#reportProgress");
    el.namesBtn = $("#namesBtn");
    el.reportInfo = $("#reportInfo");
    el.reportClose = $("#reportClose");
    el.reportHome = $("#reportHome");
    el.sharedTitle = $("#sharedTitle");
    el.sharedStats = $("#sharedStats");
    el.sharedCta = $("#sharedCta");
    el.sharedBack = $("#sharedBack");
    applyConfig();
    bindLanding();
    bindReportEvents();
    bindMethod();
    bindShared();
    setLocale(detectLocale(), false);
    applyTranslations();
    checkHash();
  }

  init();
})();
