// Multi-subject switcher & Tickets/Cards SRS engine
// Supports:
// - Quiz subjects: english, math (reuses core engine in app.js)
// - Cards/Tickets subjects: kazakh, acad_writing, history_kz

let cardsState = {
  items: [],
  filtered: [],
  index: 0,
  topic: "ALL",
  status: "ALL",
  search: "",
  timerSec: 15 * 60,
  timerInterval: null
};

// Stored per subject in localStorage under getProgressKey(uid, subjectId)
// { ratings: { id: "hard"|"medium"|"known" }, notes: { id: "..." }, updatedAt: number }
let cardsProgress = { ratings: {}, notes: {}, updatedAt: 0 };
let cardsNoteTimer = null;

function restoreActiveSubject() {
  try {
    const saved = localStorage.getItem(ACTIVE_SUBJECT_KEY);
    if (saved && SUBJECTS.some(s => s.id === saved)) return saved;
  } catch (_) {}
  return "english";
}

function saveActiveSubject(sid) {
  try {
    localStorage.setItem(ACTIVE_SUBJECT_KEY, sid);
  } catch (_) {}
}

function renderSubjectSwitcher() {
  const bar = document.getElementById("subject-switcher");
  if (!bar) return;
  bar.innerHTML = SUBJECTS.map(s => {
    const active = s.id === activeSubjectId;
    return `
      <button type="button" data-subject-id="${escapeHtml(s.id)}" role="tab" aria-selected="${active}"
        class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition whitespace-nowrap ${
          active
            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
            : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600"
        }">
        <span class="inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold ${active ? "bg-white/20 text-white" : "text-white"}" style="${active ? "" : `background-color:${s.color}`}">${escapeHtml(s.badge)}</span>
        <span>${escapeHtml(s.short)}</span>
      </button>
    `;
  }).join("");
}

function updateSubjectHeader(meta) {
  const icon = document.getElementById("subject-badge-icon");
  const title = document.getElementById("subject-title");
  const subtitle = document.getElementById("bank-subtitle");
  if (icon) {
    icon.textContent = meta.badge;
    icon.style.backgroundColor = meta.color;
  }
  if (title) title.textContent = meta.title;
  if (subtitle) subtitle.textContent = meta.subtitle;
}

function setCardsModeUI(isCards) {
  const tabQuiz = document.getElementById("tab-quiz");
  const tabCards = document.getElementById("tab-cards");
  const tabMistakes = document.getElementById("tab-mistakes");
  const tabStats = document.getElementById("tab-stats");
  const tabBank = document.getElementById("tab-bank");
  const navMistakes = document.querySelector('.nav-tab[data-tab="mistakes"]');
  const navStats = document.querySelector('.nav-tab[data-tab="stats"]');
  const navBank = document.querySelector('.nav-tab[data-tab="bank"]');

  if (isCards) {
    tabQuiz.classList.add("hidden");
    tabMistakes.classList.add("hidden");
    tabStats.classList.add("hidden");
    tabBank.classList.add("hidden");
    tabCards.classList.remove("hidden");
    if (navMistakes) navMistakes.classList.add("hidden");
    if (navStats) navStats.classList.add("hidden");
    if (navBank) navBank.classList.add("hidden");
  } else {
    tabCards.classList.add("hidden");
    if (navMistakes) navMistakes.classList.remove("hidden");
    if (navStats) navStats.classList.remove("hidden");
    if (navBank) navBank.classList.remove("hidden");
    switchTab("quiz");
  }
}

async function fetchSubjectData(meta) {
  if (subjectDataCache[meta.id]) return subjectDataCache[meta.id];
  const res = await fetch(meta.file);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  subjectDataCache[meta.id] = data;
  return data;
}

function loadCardsProgress(sid) {
  cardsProgress = { ratings: {}, notes: {}, updatedAt: 0 };
  try {
    const raw = localStorage.getItem(getProgressKey(null, sid));
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        cardsProgress = {
          ratings: (p.ratings && typeof p.ratings === "object") ? p.ratings : {},
          notes: (p.notes && typeof p.notes === "object") ? p.notes : {},
          updatedAt: Number(p.updatedAt) || 0
        };
      }
    }
  } catch (_) {}
}

function saveCardsProgress(skipCloud) {
  cardsProgress.updatedAt = Date.now();
  try {
    localStorage.setItem(getProgressKey(null, activeSubjectId), JSON.stringify(cardsProgress));
  } catch (_) {}
  if (!skipCloud) scheduleCloudSync();
}

function updateCardsMetrics() {
  const total = cardsState.items.length;
  let known = 0, medium = 0, hard = 0;
  cardsState.items.forEach(it => {
    const r = cardsProgress.ratings[it.id];
    if (r === "known") known++;
    else if (r === "medium") medium++;
    else if (r === "hard") hard++;
  });
  const rated = known + medium + hard;
  const pct = rated > 0 ? Math.round((known / rated) * 100) : 0;

  document.getElementById("stat-mastered").textContent = known;
  document.getElementById("stat-total-bank").textContent = `/ ${total}`;
  document.getElementById("stat-answered").textContent = rated;
  document.getElementById("stat-accuracy").textContent = pct + "%";
  document.getElementById("stat-streak").textContent = medium;
  document.getElementById("stat-best-streak").textContent = "(плав.)";
  document.getElementById("stat-mistakes").textContent = hard;

  const badge = document.getElementById("nav-mistakes-badge");
  if (badge) badge.classList.add("hidden");

  const countsEl = document.getElementById("cards-counts-label");
  if (countsEl) {
    countsEl.textContent = `Знаю: ${known} · Плаваю: ${medium} · Не знаю: ${hard} · Не учил: ${Math.max(0, total - rated)}`;
  }
  const bar = document.getElementById("cards-progress-bar");
  if (bar) {
    bar.style.width = total > 0 ? `${Math.round((known / total) * 100)}%` : "0%";
  }
}

function populateCardsTopics() {
  const sel = document.getElementById("cards-topic-filter");
  if (!sel) return;
  const topics = Array.from(new Set(cardsState.items.map(i => i.topic)));
  sel.innerHTML = `<option value="ALL">Все разделы (${cardsState.items.length})</option>` +
    topics.map(t => {
      const cnt = cardsState.items.filter(i => i.topic === t).length;
      return `<option value="${escapeHtml(t)}">${escapeHtml(t)} (${cnt})</option>`;
    }).join("");
  sel.value = topics.includes(cardsState.topic) ? cardsState.topic : "ALL";
}

function applyCardsFilter(keepItemId) {
  const q = (cardsState.search || "").trim().toLowerCase();
  cardsState.filtered = cardsState.items.filter(it => {
    if (cardsState.topic !== "ALL" && it.topic !== cardsState.topic) return false;
    const r = cardsProgress.ratings[it.id] || "new";
    if (cardsState.status === "new" && r !== "new") return false;
    if (cardsState.status === "repeat" && r !== "hard" && r !== "medium") return false;
    if ((cardsState.status === "hard" || cardsState.status === "medium" || cardsState.status === "known") && r !== cardsState.status) return false;
    if (q) {
      const hay = `${it.title || ""} ${it.q || ""} ${(cardsProgress.notes[it.id] || "")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (keepItemId) {
    const idx = cardsState.filtered.findIndex(i => i.id === keepItemId);
    cardsState.index = idx >= 0 ? idx : 0;
  } else if (cardsState.index >= cardsState.filtered.length) {
    cardsState.index = Math.max(0, cardsState.filtered.length - 1);
  }
  renderCardsView();
}

function renderCardContent(item) {
  let html = "";
  if (Array.isArray(item.items) && item.items.length > 0) {
    html = `<ol class="list-decimal list-inside space-y-2 text-base font-medium text-slate-900 dark:text-white">` +
      item.items.map(line => `<li class="leading-relaxed">${escapeHtml(line)}</li>`).join("") +
      `</ol>`;
  } else {
    html = `<div>${escapeHtml(item.q || "")}</div>`;
  }
  if (item.sourceUrl && /^https:\/\/docs\.google\.com\//.test(item.sourceUrl)) {
    html += `<div class="mt-3"><a href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Открыть презентацию лекции ↗</a></div>`;
  }
  return html;
}

function renderCardsGrid() {
  const grid = document.getElementById("cards-grid");
  if (!grid) return;
  const activeItem = cardsState.filtered[cardsState.index];
  grid.innerHTML = cardsState.items.map(it => {
    const r = cardsProgress.ratings[it.id];
    const isCur = activeItem && activeItem.id === it.id;
    let cls = "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700";
    if (r === "known") cls = "bg-emerald-500 text-white border-emerald-600";
    else if (r === "medium") cls = "bg-amber-400 text-slate-950 border-amber-500";
    else if (r === "hard") cls = "bg-rose-500 text-white border-rose-600";
    const ring = isCur ? "ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900" : "";
    const shortLbl = it.number != null ? String(it.number) : it.id;
    return `<button type="button" data-card-jump="${escapeHtml(it.id)}" title="${escapeHtml(it.title || it.q)}" class="h-8 rounded-lg border text-xs font-semibold transition ${cls} ${ring}">${escapeHtml(shortLbl)}</button>`;
  }).join("");
}

function renderCardsView() {
  updateCardsMetrics();
  const total = cardsState.filtered.length;
  const progLabel = document.getElementById("cards-progress-label");
  const topicBadge = document.getElementById("card-topic-badge");
  const titleBadge = document.getElementById("card-title-badge");
  const statusBadge = document.getElementById("card-status-badge");
  const textEl = document.getElementById("card-text");
  const noteInput = document.getElementById("card-note-input");
  const noteBox = document.getElementById("card-note-box");
  const prevBtn = document.getElementById("card-prev-btn");
  const nextBtn = document.getElementById("card-next-btn");

  if (total === 0) {
    progLabel.textContent = "0 из 0";
    topicBadge.textContent = "Фильтр";
    titleBadge.textContent = "—";
    statusBadge.textContent = "—";
    statusBadge.className = "px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
    textEl.innerHTML = `<div class="text-sm font-normal text-slate-500 dark:text-slate-400">По выбранному фильтру карточек нет. Сбросьте фильтр статуса или поиск.</div>`;
    noteInput.value = "";
    noteInput.disabled = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    renderCardsGrid();
    return;
  }

  const item = cardsState.filtered[cardsState.index];
  progLabel.textContent = `Карточка ${cardsState.index + 1} из ${total}`;
  topicBadge.textContent = item.topic;
  titleBadge.textContent = item.title || `№ ${item.number || cardsState.index + 1}`;

  const r = cardsProgress.ratings[item.id] || "new";
  const statusMap = {
    new: ["Не учил", "px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"],
    hard: ["Не знаю", "px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300"],
    medium: ["Плаваю", "px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200"],
    known: ["Знаю ✓", "px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300"]
  };
  statusBadge.textContent = statusMap[r][0];
  statusBadge.className = statusMap[r][1];

  textEl.innerHTML = renderCardContent(item);
  noteInput.disabled = false;
  const savedNote = cardsProgress.notes[item.id] || "";
  noteInput.value = savedNote;
  if (savedNote.trim().length > 0) {
    noteBox.classList.remove("hidden");
  } else {
    noteBox.classList.add("hidden");
  }
  document.getElementById("card-note-saved-indicator").classList.add("hidden");

  prevBtn.disabled = cardsState.index <= 0;
  nextBtn.disabled = cardsState.index >= total - 1;
  renderCardsGrid();
  if (typeof renderAiChatMessages === "function") renderAiChatMessages();
}

function stopCardsTimer() {
  if (cardsState.timerInterval) {
    clearInterval(cardsState.timerInterval);
    cardsState.timerInterval = null;
  }
  const badge = document.getElementById("cards-timer-badge");
  if (badge) badge.classList.add("hidden");
}

function startCardsTimer(minutes) {
  stopCardsTimer();
  cardsState.timerSec = (minutes || 15) * 60;
  const badge = document.getElementById("cards-timer-badge");
  if (!badge) return;
  badge.classList.remove("hidden");
  const draw = () => {
    const m = String(Math.floor(cardsState.timerSec / 60)).padStart(2, "0");
    const s = String(cardsState.timerSec % 60).padStart(2, "0");
    badge.textContent = `⏱ ${m}:${s}`;
  };
  draw();
  cardsState.timerInterval = setInterval(() => {
    if (cardsState.timerSec > 0) {
      cardsState.timerSec -= 1;
      draw();
    } else {
      stopCardsTimer();
      showToast("Время на подготовку вышло!");
    }
  }, 1000);
}

function drawRandomTicket() {
  if (cardsState.items.length === 0) return;
  const meta = getSubjectMeta(activeSubjectId);
  let topics = Array.from(new Set(cardsState.items.map(i => i.topic)));
  const picked = [];
  if (topics.length === 1) {
    const idx = Math.floor(Math.random() * cardsState.items.length);
    picked.push(cardsState.items[idx]);
  } else {
    if (meta.ticketSize && topics.length > meta.ticketSize) {
      topics = shuffle(topics).slice(0, meta.ticketSize);
    }
    topics.forEach(t => {
      const pool = cardsState.items.filter(i => i.topic === t);
      if (pool.length > 0) {
        picked.push(pool[Math.floor(Math.random() * pool.length)]);
      }
    });
  }

  const panel = document.getElementById("cards-draw-panel");
  const body = document.getElementById("cards-draw-body");
  body.innerHTML = picked.map(it => `
    <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/60 space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-indigo-700 dark:text-indigo-300">${escapeHtml(it.topic)} · ${escapeHtml(it.title || "")}</span>
        <button type="button" data-card-jump="${escapeHtml(it.id)}" class="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline">Открыть</button>
      </div>
      <div class="text-sm">${renderCardContent(it)}</div>
    </div>
  `).join("");
  panel.classList.remove("hidden");
  startCardsTimer(15);
  showToast("Билет вытянут! Таймер 15 мин запущен");
}

function bindCardsEvents() {
  const switcher = document.getElementById("subject-switcher");
  if (switcher) {
    switcher.addEventListener("click", e => {
      const btn = e.target.closest("button[data-subject-id]");
      if (!btn) return;
      const sid = btn.dataset.subjectId;
      if (sid && sid !== activeSubjectId) switchSubject(sid);
    });
  }

  const topicSel = document.getElementById("cards-topic-filter");
  if (topicSel) {
    topicSel.addEventListener("change", () => {
      cardsState.topic = topicSel.value;
      cardsState.index = 0;
      applyCardsFilter();
    });
  }

  const statusSel = document.getElementById("cards-status-filter");
  if (statusSel) {
    statusSel.addEventListener("change", () => {
      cardsState.status = statusSel.value;
      cardsState.index = 0;
      applyCardsFilter();
    });
  }

  const searchInp = document.getElementById("cards-search");
  if (searchInp) {
    searchInp.addEventListener("input", () => {
      cardsState.search = searchInp.value;
      cardsState.index = 0;
      applyCardsFilter();
    });
  }

  document.getElementById("cards-draw-btn").addEventListener("click", drawRandomTicket);
  document.getElementById("cards-draw-close-btn").addEventListener("click", () => {
    document.getElementById("cards-draw-panel").classList.add("hidden");
    stopCardsTimer();
  });

  document.getElementById("card-prev-btn").addEventListener("click", () => {
    if (cardsState.index > 0) {
      cardsState.index -= 1;
      renderCardsView();
    }
  });
  document.getElementById("card-next-btn").addEventListener("click", () => {
    if (cardsState.index < cardsState.filtered.length - 1) {
      cardsState.index += 1;
      renderCardsView();
    }
  });

  document.getElementById("card-note-toggle-btn").addEventListener("click", () => {
    document.getElementById("card-note-box").classList.toggle("hidden");
  });

  document.getElementById("card-note-input").addEventListener("input", e => {
    const item = cardsState.filtered[cardsState.index];
    if (!item) return;
    cardsProgress.notes[item.id] = e.target.value;
    clearTimeout(cardsNoteTimer);
    cardsNoteTimer = setTimeout(() => {
      saveCardsProgress();
      const ind = document.getElementById("card-note-saved-indicator");
      if (ind) {
        ind.classList.remove("hidden");
        setTimeout(() => ind.classList.add("hidden"), 1500);
      }
    }, 500);
  });

  document.querySelectorAll("button[data-card-rate]").forEach(btn => {
    btn.addEventListener("click", () => {
      const item = cardsState.filtered[cardsState.index];
      if (!item) return;
      const rate = btn.dataset.cardRate;
      cardsProgress.ratings[item.id] = rate;
      saveCardsProgress();
      const nextIdx = Math.min(cardsState.index + 1, Math.max(0, cardsState.filtered.length - 1));
      if (cardsState.status === "ALL") {
        cardsState.index = nextIdx;
        renderCardsView();
      } else {
        applyCardsFilter();
      }
      const labels = { hard: "Отмечено: Не знаю", medium: "Отмечено: Плаваю", known: "Отмечено: Знаю ✓" };
      showToast(labels[rate] || "Сохранено");
    });
  });

  const handleJump = e => {
    const btn = e.target.closest("button[data-card-jump]");
    if (!btn) return;
    const id = btn.dataset.cardJump;
    cardsState.topic = "ALL";
    cardsState.status = "ALL";
    cardsState.search = "";
    document.getElementById("cards-topic-filter").value = "ALL";
    document.getElementById("cards-status-filter").value = "ALL";
    document.getElementById("cards-search").value = "";
    applyCardsFilter(id);
    document.getElementById("card-view").scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const openSheetBtn = document.getElementById("math-cheatsheet-btn");
  const sheetModal = document.getElementById("math-cheatsheet-modal");
  const closeSheetBtn = document.getElementById("close-math-cheatsheet-btn");
  if (openSheetBtn && sheetModal) {
    openSheetBtn.addEventListener("click", () => sheetModal.classList.remove("hidden"));
  }
  if (closeSheetBtn && sheetModal) {
    closeSheetBtn.addEventListener("click", () => sheetModal.classList.add("hidden"));
  }
  if (sheetModal) {
    sheetModal.addEventListener("click", e => {
      if (e.target === sheetModal) sheetModal.classList.add("hidden");
    });
  }

  document.getElementById("cards-grid").addEventListener("click", handleJump);
  document.getElementById("cards-draw-body").addEventListener("click", handleJump);
}

async function switchSubject(sid, isInitial) {
  const meta = SUBJECTS.find(s => s.id === sid);
  if (!meta) return;

  // Save previous subject state before switching
  if (!isInitial) {
    const prevMeta = getSubjectMeta(activeSubjectId);
    if (prevMeta.type === "quiz") {
      stopExamTimer();
      saveProgress(true);
      saveSessionState(true);
    } else {
      stopCardsTimer();
      saveCardsProgress(true);
    }
  }

  activeSubjectId = meta.id;
  saveActiveSubject(meta.id);
  renderSubjectSwitcher();
  updateSubjectHeader(meta);
  document.getElementById("cards-draw-panel").classList.add("hidden");
  const sheetBtn = document.getElementById("math-cheatsheet-btn");
  if (sheetBtn) sheetBtn.classList.toggle("hidden", meta.id !== "math" && meta.id !== "math_express");

  try {
    const data = await fetchSubjectData(meta);
    if (meta.type === "quiz") {
      setCardsModeUI(false);
      isCustomBank = false;
      document.getElementById("restore-default-bank-btn").classList.add("hidden");
      defaultQuestions = data;
      questionBank = data.map(q => ({ ...q }));
      progress = { answered: 0, correct: 0, streak: 0, bestStreak: 0, mistakes: {}, mastery: {}, topicStats: {} };
      loadProgress();
      populateTopicSelects();
      updateMetricsBar();
      if (restoreSessionState()) {
        startExamTimer();
        renderCurrentQuestion();
      } else {
        startSession("srs", "ALL");
      }
    } else {
      setCardsModeUI(true);
      cardsState.items = data;
      cardsState.topic = "ALL";
      cardsState.status = "ALL";
      cardsState.search = "";
      cardsState.index = 0;
      document.getElementById("cards-status-filter").value = "ALL";
      document.getElementById("cards-search").value = "";
      loadCardsProgress(meta.id);
      populateCardsTopics();
      applyCardsFilter();
    }
  } catch (err) {
    showToast(`Не удалось загрузить ${meta.title}: ${err.message || err}`);
  }
}

// --- Cloud sync helpers for non-English subjects ---
function collectOtherSubjectsProgress() {
  const out = {};
  SUBJECTS.forEach(s => {
    if (s.id === "english") return;
    try {
      const raw = localStorage.getItem(getProgressKey(null, s.id));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          out[s.id] = parsed;
        }
      }
    } catch (_) {}
  });
  return out;
}

function collectOtherSubjectsSessions() {
  const out = {};
  SUBJECTS.forEach(s => {
    if (s.id === "english" || s.type !== "quiz") return;
    try {
      const raw = localStorage.getItem(getSessionKey(null, s.id));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.queueIds) && parsed.queueIds.length > 0) {
          out[s.id] = parsed;
        }
      }
    } catch (_) {}
  });
  return out;
}

function mergeCardsProgress(localRaw, cloudRaw) {
  const l = localRaw && typeof localRaw === "object" ? localRaw : { ratings: {}, notes: {}, updatedAt: 0 };
  const c = cloudRaw && typeof cloudRaw === "object" ? cloudRaw : { ratings: {}, notes: {}, updatedAt: 0 };
  const localNewer = (Number(l.updatedAt) || 0) >= (Number(c.updatedAt) || 0);
  const ratings = localNewer ? { ...(c.ratings || {}), ...(l.ratings || {}) } : { ...(l.ratings || {}), ...(c.ratings || {}) };
  const notes = localNewer ? { ...(c.notes || {}), ...(l.notes || {}) } : { ...(l.notes || {}), ...(c.notes || {}) };
  return {
    ratings,
    notes,
    updatedAt: Math.max(Number(l.updatedAt) || 0, Number(c.updatedAt) || 0, Date.now())
  };
}

function mergeCloudOtherSubjectsProgress(cloudSubjects) {
  if (!cloudSubjects || typeof cloudSubjects !== "object") return;
  SUBJECTS.forEach(s => {
    if (s.id === "english" || !cloudSubjects[s.id]) return;
    let localObj = null;
    try {
      const raw = localStorage.getItem(getProgressKey(null, s.id));
      if (raw) localObj = JSON.parse(raw);
    } catch (_) {}

    const merged = s.type === "quiz"
      ? mergeProgress(localObj || {}, cloudSubjects[s.id])
      : mergeCardsProgress(localObj, cloudSubjects[s.id]);

    try {
      localStorage.setItem(getProgressKey(null, s.id), JSON.stringify(merged));
    } catch (_) {}

    if (activeSubjectId === s.id) {
      if (s.type === "quiz") {
        progress = merged;
        updateMetricsBar();
      } else {
        cardsProgress = merged;
        renderCardsView();
      }
    }
  });
}

function mergeCloudOtherSubjectsSessions(cloudSessions) {
  if (!cloudSessions || typeof cloudSessions !== "object") return;
  SUBJECTS.forEach(s => {
    if (s.id === "english" || s.type !== "quiz" || !cloudSessions[s.id]) return;
    const cSess = cloudSessions[s.id];
    let lSess = null;
    try {
      const raw = localStorage.getItem(getSessionKey(null, s.id));
      if (raw) lSess = JSON.parse(raw);
    } catch (_) {}
    if (!lSess || (Number(cSess.updatedAt) || 0) > (Number(lSess.updatedAt) || 0)) {
      try {
        localStorage.setItem(getSessionKey(null, s.id), JSON.stringify(cSess));
      } catch (_) {}
    }
  });
}
