// AI Exam Studio & Admin Privilege Manager (calls Appwrite Function `ai-tutor`)
// API keys never touch the browser — Gemini / DeepSeek run server-side inside the Appwrite Function.

let appwriteFunctions = null;
let aiAccessState = {
  checked: false,
  isAdmin: false,
  hasAiAccess: false,
  labels: [],
  error: ""
};

// State
let aiChatByCard = {}; // cardId -> [{ role, content, mode?, provider?, model?, evaluation?, isError?, appliedRate?, savedToNotes? }]
let aiBusy = false;
let aiCurrentMode = "oral_exam"; // "oral_exam" | "blitz" | "coach" | "cheat_sheet"
let aiStudioFullscreen = false;
let aiSessionStats = {
  practicedIds: new Set(),
  scores: []
};

// Voice recognition state
let aiSpeechRecognition = null;
let aiVoiceListening = false;
let aiVoiceBaseText = "";

const AI_MODES = {
  oral_exam: {
    label: "🎓 Устный экзамен",
    emptyTitle: "Режим устного экзамена",
    emptyHint: "ИИ выступает как строгий, но доброжелательный экзаменатор: задаст вопрос по билету, оценит ответ от 0 до 10 и покажет пропущенные даты и факты.",
    startPrompt: "Начни устный экзамен по этому билету: задай первый короткий вопрос по главной части, без подсказок и готового ответа."
  },
  blitz: {
    label: "⚡ Блиц",
    emptyTitle: "Режим блиц-опроса",
    emptyHint: "Быстрая проверка ключевых дат, имён, терминов и понятий по билету короткими вопросами один за другим.",
    startPrompt: "Запусти блиц по этому билету: задай первый быстрый вопрос на ключевую дату, имя или термин."
  },
  coach: {
    label: "🧭 С нуля",
    emptyTitle: "Режим разбора с нуля",
    emptyHint: "Если билет совсем незнаком: ИИ объяснит суть простым языком по шагам и сразу проверит понимание.",
    startPrompt: "Я пока плохо знаю этот билет. Объясни его с нуля простым языком: начни с первого главного блока и задай простой вопрос на понимание."
  },
  cheat_sheet: {
    label: "📄 Шпаргалка",
    emptyTitle: "Режим шпаргалки",
    emptyHint: "Структурированный эталонный план ответа с датами, именами и терминами — можно в 1 клик сохранить в личный конспект билета.",
    startPrompt: "Составь структурированную шпаргалку по этому билету: главный тезис, ключевые даты/имена/термины, краткий план ответа и типовые вопросы экзаменатора."
  }
};

function initAiTutorClient() {
  if (!isAppwriteConfigured() || !appwriteClient || typeof Appwrite.Functions !== "function") {
    appwriteFunctions = null;
    return false;
  }
  try {
    appwriteFunctions = new Appwrite.Functions(appwriteClient);
    return true;
  } catch (_) {
    appwriteFunctions = null;
    return false;
  }
}

function getAiFunctionId() {
  const cfg = window.APPWRITE_CONFIG || {};
  return (cfg.aiFunctionId && String(cfg.aiFunctionId).trim()) || "ai-tutor";
}

async function execAiFunction(payload) {
  if (!appwriteFunctions) initAiTutorClient();
  if (!appwriteFunctions) {
    throw new Error("Appwrite Functions SDK не инициализирован.");
  }
  const exec = await appwriteFunctions.createExecution({
    functionId: getAiFunctionId(),
    body: JSON.stringify(payload || {}),
    async: false,
    path: "/",
    method: "POST",
    headers: { "Content-Type": "application/json" }
  });
  const raw = exec.responseBody || "{}";
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    data = { ok: false, error: raw || `HTTP ${exec.responseStatusCode}` };
  }
  if (!data || data.ok === false) {
    const err = new Error((data && data.error) || `Ошибка функции (${exec.responseStatusCode || exec.status})`);
    err.code = data && data.code;
    throw err;
  }
  return data;
}

function updateAiAccessUI() {
  const pill = document.getElementById("ai-tutor-access-pill");
  const locked = document.getElementById("ai-tutor-locked");
  const lockedText = document.getElementById("ai-tutor-locked-text");
  const loginBtn = document.getElementById("ai-studio-login-btn");
  const active = document.getElementById("ai-tutor-active");
  const adminPanel = document.getElementById("admin-ai-panel");

  if (!pill || !locked || !active) return;

  const setLocked = (msg, showLogin) => {
    if (lockedText) lockedText.textContent = msg;
    else locked.textContent = msg;
    if (loginBtn) loginBtn.classList.toggle("hidden", !showLogin);
    locked.classList.remove("hidden");
    active.classList.add("hidden");
  };

  if (!cloudUser) {
    pill.textContent = "Нужен вход";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200";
    setLocked("Войдите в облачный аккаунт Appwrite, чтобы готовиться по билетам в ИИ-Студии и сохранять конспекты в облако.", true);
    if (adminPanel) adminPanel.classList.add("hidden");
    return;
  }

  if (!aiAccessState.checked) {
    pill.textContent = "Проверка...";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
    setLocked("Проверяем ваши привилегии доступа к ИИ...", false);
    if (adminPanel) adminPanel.classList.add("hidden");
    return;
  }

  if (aiAccessState.error) {
    pill.textContent = "Недоступно";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300";
    setLocked(`ИИ-функция временно недоступна: ${aiAccessState.error}`, false);
    if (adminPanel) adminPanel.classList.add("hidden");
    return;
  }

  if (aiAccessState.hasAiAccess) {
    pill.textContent = aiAccessState.isAdmin ? "Админ · ИИ вкл." : "Доступ есть";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300";
    locked.classList.add("hidden");
    active.classList.remove("hidden");
  } else {
    pill.textContent = "Нет доступа";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300";
    setLocked("У вашего аккаунта пока нет доступа к ИИ-Студии. Попросите администратора выдать привилегию.", false);
  }

  if (adminPanel) {
    adminPanel.classList.toggle("hidden", !aiAccessState.isAdmin);
  }
}

async function refreshAiAccessState() {
  if (!cloudUser) {
    aiAccessState = { checked: true, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
    updateAiAccessUI();
    return;
  }
  aiAccessState = { checked: false, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
  updateAiAccessUI();
  try {
    const data = await execAiFunction({ action: "me" });
    aiAccessState = {
      checked: true,
      isAdmin: Boolean(data.isAdmin),
      hasAiAccess: Boolean(data.hasAiAccess),
      labels: Array.isArray(data.labels) ? data.labels : [],
      error: ""
    };
    updateAiAccessUI();
    if (aiAccessState.isAdmin) {
      loadAdminUsersList();
    }
  } catch (err) {
    aiAccessState = {
      checked: true,
      isAdmin: false,
      hasAiAccess: false,
      labels: [],
      error: (err && err.message) || "Ошибка проверки доступа"
    };
    updateAiAccessUI();
  }
}

async function loadAdminUsersList() {
  const box = document.getElementById("admin-users-list");
  if (!box || !aiAccessState.isAdmin) return;
  box.innerHTML = `<div class="text-slate-500">Загрузка пользователей...</div>`;
  try {
    const data = await execAiFunction({ action: "admin_list_users" });
    const users = data.users || [];
    if (users.length === 0) {
      box.innerHTML = `<div class="text-slate-500">Пользователей пока нет.</div>`;
      return;
    }
    box.innerHTML = users.map(u => {
      const labelHtml = u.isAdmin
        ? `<span class="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold text-[11px] shrink-0">Админ</span>`
        : `<button type="button" data-admin-toggle-user="${escapeHtml(u.id)}" data-admin-grant="${u.hasAiAccess ? "0" : "1"}" class="px-2 py-1 rounded-lg text-[11px] font-semibold transition shrink-0 ${
            u.hasAiAccess
              ? "bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 hover:bg-rose-200"
              : "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200"
          }">${u.hasAiAccess ? "Забрать ИИ" : "Выдать ИИ"}</button>`;
      return `
        <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div class="min-w-0">
            <div class="font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(u.name || "Без имени")}</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(u.email || u.id)}</div>
          </div>
          ${labelHtml}
        </div>
      `;
    }).join("");
  } catch (err) {
    box.innerHTML = `<div class="text-rose-600 dark:text-rose-400">${escapeHtml(err.message || "Ошибка загрузки")}</div>`;
  }
}

function getCurrentCardItem() {
  if (typeof cardsState === "undefined" || !Array.isArray(cardsState.filtered)) return null;
  return cardsState.filtered[cardsState.index] || null;
}

function getTicketTextForAi(item) {
  if (!item) return "";
  if (Array.isArray(item.items) && item.items.length > 0) {
    return item.items.map((it, i) => `${i + 1}. ${it}`).join("\n");
  }
  return item.q || "";
}

function getTicketDisplayTitle(item) {
  if (!item) return "Нет билета";
  if (item.title) return item.title;
  if (item.number != null) return `Билет № ${item.number}`;
  return item.topic || `Вопрос #${item.id}`;
}

function updateAiStudioHeaderAndStats() {
  const item = getCurrentCardItem();
  const badge = document.getElementById("ai-studio-ticket-badge");
  const shortEl = document.getElementById("ai-studio-ticket-short");
  const previewEl = document.getElementById("ai-studio-ticket-preview");
  const countEl = document.getElementById("ai-stat-count");
  const avgEl = document.getElementById("ai-stat-avg");

  const title = getTicketDisplayTitle(item);
  if (badge) badge.textContent = title;
  if (shortEl) shortEl.textContent = item ? `${title}${item.topic && item.topic !== title ? ` · ${item.topic}` : ""}` : "Нет билета";
  if (previewEl) {
    if (!item) {
      previewEl.innerHTML = `<span class="text-slate-400">Билет не выбран</span>`;
    } else if (Array.isArray(item.items) && item.items.length > 0) {
      previewEl.innerHTML = `<ol class="list-decimal list-inside space-y-1">${item.items.map(line => `<li>${escapeHtml(line)}</li>`).join("")}</ol>`;
    } else {
      previewEl.textContent = item.q || "";
    }
  }
  if (countEl) countEl.textContent = String(aiSessionStats.practicedIds.size);
  if (avgEl) {
    if (aiSessionStats.scores.length === 0) {
      avgEl.textContent = "★ —/10";
    } else {
      const avg = aiSessionStats.scores.reduce((a, b) => a + b, 0) / aiSessionStats.scores.length;
      avgEl.textContent = `★ ${avg.toFixed(1)}/10`;
    }
  }
}

function updateAiModeTabsUI() {
  document.querySelectorAll("button[data-ai-mode]").forEach(btn => {
    const active = btn.dataset.aiMode === aiCurrentMode;
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
}

function setAiMode(mode) {
  if (!AI_MODES[mode]) return;
  aiCurrentMode = mode;
  updateAiModeTabsUI();
  renderAiChatMessages();
}

function setAiStudioOpen(isOpen) {
  const box = document.getElementById("ai-tutor-box");
  const toggleBtn = document.getElementById("ai-tutor-toggle-btn");
  if (!box) return;
  if (isOpen) {
    box.classList.remove("hidden");
    if (toggleBtn) toggleBtn.textContent = "🤖 Свернуть ИИ-Студию";
    updateAiModeTabsUI();
    renderAiChatMessages();
    if (cloudUser && !aiAccessState.checked) refreshAiAccessState();
  } else {
    setAiStudioFullscreen(false);
    stopVoiceRecognition();
    box.classList.add("hidden");
    if (toggleBtn) toggleBtn.textContent = "🤖 Открыть ИИ-Студию";
  }
}

function setAiStudioFullscreen(enable) {
  const box = document.getElementById("ai-tutor-box");
  const expandBtn = document.getElementById("ai-studio-expand-btn");
  if (!box) return;
  aiStudioFullscreen = Boolean(enable);
  box.classList.toggle("ai-studio-fullscreen", aiStudioFullscreen);
  document.body.classList.toggle("overflow-hidden", aiStudioFullscreen);
  if (expandBtn) {
    expandBtn.textContent = aiStudioFullscreen ? "🗗 Свернуть" : "⛶ Фокус";
    expandBtn.title = aiStudioFullscreen ? "Выйти из полноэкранного режима" : "Развернуть на весь экран";
  }
}

// Safe Markdown renderer: headings, bold, italic, inline code, bullet & numbered lists
function formatInlineMarkdown(escapedLine) {
  return escapedLine
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, "$1<em>$2</em>");
}

function formatAiReply(text) {
  const raw = String(text || "").replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  const out = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }
    const esc = escapeHtml(trimmed);

    // Headings
    const hMatch = esc.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const tag = hMatch[1].length <= 2 ? "h3" : "h4";
      out.push(`<${tag}>${formatInlineMarkdown(hMatch[2])}</${tag}>`);
      continue;
    }

    // Bullet list
    const ulMatch = esc.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (inOl) { out.push("</ol>"); inOl = false; }
      if (!inUl) { out.push("<ul>"); inUl = true; }
      out.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    // Numbered list
    const olMatch = esc.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (!inOl) { out.push("<ol>"); inOl = true; }
      out.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    out.push(`<p>${formatInlineMarkdown(esc)}</p>`);
  }
  closeLists();
  return `<div class="ai-md">${out.join("")}</div>`;
}

function normalizeEvaluation(ev) {
  if (!ev || typeof ev !== "object") return null;
  const numScore = Number(ev.score);
  if (!Number.isFinite(numScore)) return null;
  const score = Math.max(0, Math.min(10, Math.round(numScore)));
  let srsRate = "medium";
  if (ev.verdict === "hard" || ev.verdict === "medium" || ev.verdict === "known") {
    srsRate = ev.verdict;
  } else if (score >= 8) {
    srsRate = "known";
  } else if (score <= 4) {
    srsRate = "hard";
  }
  const missing = Array.isArray(ev.missing)
    ? ev.missing.map(x => String(x || "").trim()).filter(Boolean)
    : [];
  return { score, srsRate, rawVerdict: String(ev.verdict || ""), missing };
}

function renderEvaluationCard(msg, msgIdx) {
  const ev = normalizeEvaluation(msg.evaluation);
  if (!ev) return "";

  const metaByRate = {
    known: {
      label: "Знаю ✓",
      badgeCls: "bg-emerald-600 text-white",
      cardCls: "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/80",
      verdictCls: "text-emerald-800 dark:text-emerald-200"
    },
    medium: {
      label: "Плаваю",
      badgeCls: "bg-amber-500 text-white",
      cardCls: "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/80",
      verdictCls: "text-amber-800 dark:text-amber-200"
    },
    hard: {
      label: "Не знаю",
      badgeCls: "bg-rose-600 text-white",
      cardCls: "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/80",
      verdictCls: "text-rose-800 dark:text-rose-200"
    }
  };
  const ui = metaByRate[ev.srsRate] || metaByRate.medium;

  const missingHtml = ev.missing.length > 0
    ? `
      <div class="space-y-1">
        <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-400">📌 Пропущено / стоит добавить:</div>
        <div class="flex flex-wrap gap-1.5">
          ${ev.missing.map(item => `<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">${escapeHtml(item)}</span>`).join("")}
        </div>
      </div>
    `
    : `<div class="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">✓ Ключевые факты и даты названы!</div>`;

  const applyBtn = msg.appliedRate
    ? `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">✓ Оценка применена (${ui.label})</span>`
    : `<button type="button" data-ai-apply-eval="${msgIdx}" data-ai-eval-rate="${ev.srsRate}" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition shadow-xs">Применить оценку к билету (${ui.label})</button>`;

  return `
    <div class="mt-2.5 p-3 rounded-xl border ${ui.cardCls} space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold ${ui.badgeCls}">${ev.score}/10</span>
          <span class="text-xs font-bold ${ui.verdictCls}">Рекомендация: ${ui.label}</span>
        </div>
        ${applyBtn}
      </div>
      ${missingHtml}
    </div>
  `;
}

function renderAiChatMessages() {
  updateAiStudioHeaderAndStats();
  const box = document.getElementById("ai-tutor-messages");
  if (!box) return;
  const item = getCurrentCardItem();
  const msgs = (item && aiChatByCard[item.id]) || [];

  if (msgs.length === 0 && !aiBusy) {
    const modeInfo = AI_MODES[aiCurrentMode] || AI_MODES.oral_exam;
    box.innerHTML = `
      <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
        <div class="text-sm font-bold text-slate-800 dark:text-slate-100">${escapeHtml(modeInfo.emptyTitle)}</div>
        <p class="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">${escapeHtml(modeInfo.emptyHint)}</p>
        <div class="pt-1">
          <button type="button" data-ai-empty-start="1" class="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition">▶ Начать: ${escapeHtml(modeInfo.label)}</button>
        </div>
      </div>
    `;
    return;
  }

  const bubbles = msgs.map((m, idx) => {
    const isUser = m.role === "user";
    if (isUser) {
      return `
        <div class="flex justify-end">
          <div class="max-w-[88%] sm:max-w-[80%] px-3.5 py-2.5 rounded-2xl rounded-br-sm bg-indigo-600 text-white leading-relaxed whitespace-pre-wrap shadow-xs">${escapeHtml(m.content)}</div>
        </div>
      `;
    }

    const modeBadge = m.mode && AI_MODES[m.mode]
      ? `<span class="text-[10px] font-semibold text-teal-700 dark:text-teal-300">${escapeHtml(AI_MODES[m.mode].label)}</span>`
      : "";
    const saveNoteBtn = !m.isError
      ? (m.savedToNotes
          ? `<span class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">✓ В конспекте</span>`
          : `<button type="button" data-ai-save-note="${idx}" class="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-slate-700 dark:text-slate-200 hover:text-teal-800 dark:hover:text-teal-200 text-[11px] font-semibold transition">💾 В конспект</button>`)
      : "";

    const evalHtml = renderEvaluationCard(m, idx);

    return `
      <div class="flex justify-start">
        <div class="w-full max-w-[95%] sm:max-w-[88%] p-3.5 rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border ${m.isError ? "border-rose-300 dark:border-rose-800" : "border-slate-200 dark:border-slate-800"} text-slate-800 dark:text-slate-100 leading-relaxed shadow-xs">
          <div class="flex items-center justify-between gap-2 mb-1.5 pb-1.5 border-b border-slate-100 dark:border-slate-800/80">
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-bold text-slate-700 dark:text-slate-200">🤖 ИИ-Экзаменатор</span>
              ${modeBadge}
            </div>
            ${saveNoteBtn}
          </div>
          ${formatAiReply(m.content)}
          ${evalHtml}
        </div>
      </div>
    `;
  });

  if (aiBusy) {
    bubbles.push(`
      <div class="flex justify-start">
        <div class="px-4 py-3 rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs inline-flex items-center gap-2.5">
          <span class="ai-typing-dots"><span></span><span></span><span></span></span>
          <span class="text-xs text-slate-500 dark:text-slate-400 font-medium">ИИ анализирует ответ...</span>
        </div>
      </div>
    `);
  }

  box.innerHTML = bubbles.join("");
  box.scrollTop = box.scrollHeight;
}

async function sendAiTutorMessage(userText, overrideMode) {
  if (aiBusy) return;
  const item = getCurrentCardItem();
  if (!item || !userText.trim()) return;

  stopVoiceRecognition();

  const useMode = (overrideMode && AI_MODES[overrideMode]) ? overrideMode : aiCurrentMode;
  if (useMode !== aiCurrentMode) {
    aiCurrentMode = useMode;
    updateAiModeTabsUI();
  }

  const meta = getSubjectMeta(activeSubjectId);
  const cardId = item.id;
  if (!aiChatByCard[cardId]) aiChatByCard[cardId] = [];
  aiChatByCard[cardId].push({ role: "user", content: userText.trim(), mode: useMode });

  const sendBtn = document.getElementById("ai-tutor-send-btn");
  aiBusy = true;
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = "Думает...";
  }
  renderAiChatMessages();

  try {
    const ticketText = getTicketTextForAi(item);
    const payloadMessages = aiChatByCard[cardId]
      .filter(m => !m.isError)
      .slice(-14)
      .map(m => ({ role: m.role, content: m.content }));

    const res = await execAiFunction({
      action: "chat",
      mode: useMode,
      subject: meta.title,
      ticketTitle: getTicketDisplayTitle(item),
      ticketText,
      messages: payloadMessages
    });

    const ev = normalizeEvaluation(res.evaluation);
    aiChatByCard[cardId].push({
      role: "assistant",
      content: res.reply,
      mode: res.mode || useMode,
      provider: res.provider || "",
      model: res.model || "",
      evaluation: res.evaluation || null
    });

    aiSessionStats.practicedIds.add(cardId);
    if (ev) {
      aiSessionStats.scores.push(ev.score);
    }

    const modelBadge = document.getElementById("ai-studio-model-badge");
    if (modelBadge && (res.provider || res.model)) {
      modelBadge.textContent = res.model || res.provider;
      modelBadge.classList.remove("hidden");
    }
  } catch (err) {
    aiChatByCard[cardId].push({
      role: "assistant",
      content: `⚠️ ${err.message || "Ошибка обращения к ИИ"}`,
      isError: true
    });
    if (err && err.code === "NO_AI_ACCESS") {
      aiAccessState.hasAiAccess = false;
      updateAiAccessUI();
    }
  } finally {
    aiBusy = false;
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.textContent = "Отправить";
    }
    renderAiChatMessages();
  }
}

function saveAiReplyToCardNote(msgIdx) {
  const item = getCurrentCardItem();
  if (!item) return;
  const msgs = aiChatByCard[item.id] || [];
  const msg = msgs[msgIdx];
  if (!msg || msg.role !== "assistant" || msg.isError) return;

  const existing = (cardsProgress.notes[item.id] || "").trim();
  const addition = msg.content.trim();
  const combined = existing
    ? `${existing}\n\n---\n${addition}`
    : addition;

  cardsProgress.notes[item.id] = combined;
  saveCardsProgress();

  const noteInput = document.getElementById("card-note-input");
  const noteBox = document.getElementById("card-note-box");
  const savedInd = document.getElementById("card-note-saved-indicator");
  if (noteInput) noteInput.value = combined;
  if (noteBox) noteBox.classList.remove("hidden");
  if (savedInd) {
    savedInd.classList.remove("hidden");
    setTimeout(() => savedInd.classList.add("hidden"), 2000);
  }

  msg.savedToNotes = true;
  renderAiChatMessages();
  showToast("Сохранено в конспект билета ✓");
}

function applyAiEvaluationToCard(msgIdx, rate) {
  const item = getCurrentCardItem();
  if (!item) return;
  if (rate !== "hard" && rate !== "medium" && rate !== "known") return;
  const msgs = aiChatByCard[item.id] || [];
  if (msgs[msgIdx]) msgs[msgIdx].appliedRate = rate;

  cardsProgress.ratings[item.id] = rate;
  saveCardsProgress();
  renderCardsView();

  const labels = { hard: "Не знаю", medium: "Плаваю", known: "Знаю ✓" };
  showToast(`Оценка применена к билету: ${labels[rate]}`);
}

// ===== Voice Input (SpeechRecognition, ru-RU) =====
function initVoiceInput() {
  const voiceBtn = document.getElementById("ai-voice-btn");
  if (!voiceBtn) return;
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    voiceBtn.classList.add("hidden");
    return;
  }

  voiceBtn.classList.remove("hidden");
  const recognition = new SpeechRec();
  recognition.lang = "ru-RU";
  recognition.interimResults = true;
  recognition.continuous = true;
  aiSpeechRecognition = recognition;

  recognition.onstart = () => {
    aiVoiceListening = true;
    const inp = document.getElementById("ai-tutor-input");
    aiVoiceBaseText = inp ? inp.value.trim() : "";
    voiceBtn.classList.add("ai-voice-recording");
    voiceBtn.title = "Остановить запись голоса";
  };

  recognition.onresult = event => {
    const inp = document.getElementById("ai-tutor-input");
    if (!inp) return;
    let transcript = "";
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    const clean = transcript.trim();
    inp.value = aiVoiceBaseText ? `${aiVoiceBaseText} ${clean}` : clean;
  };

  recognition.onerror = event => {
    if (event && event.error && event.error !== "aborted" && event.error !== "no-speech") {
      showToast(`Ошибка микрофона: ${event.error}`);
    }
    stopVoiceRecognition();
  };

  recognition.onend = () => {
    aiVoiceListening = false;
    voiceBtn.classList.remove("ai-voice-recording");
    voiceBtn.title = "Ответить голосом (ru-RU)";
  };

  voiceBtn.addEventListener("click", () => {
    if (!aiSpeechRecognition) return;
    if (aiVoiceListening) {
      stopVoiceRecognition();
    } else {
      try {
        aiSpeechRecognition.start();
      } catch (_) {
        stopVoiceRecognition();
      }
    }
  });
}

function stopVoiceRecognition() {
  if (aiSpeechRecognition && aiVoiceListening) {
    try {
      aiSpeechRecognition.stop();
    } catch (_) {}
  }
  aiVoiceListening = false;
  const voiceBtn = document.getElementById("ai-voice-btn");
  if (voiceBtn) {
    voiceBtn.classList.remove("ai-voice-recording");
    voiceBtn.title = "Ответить голосом (ru-RU)";
  }
}

function bindAiTutorEvents() {
  const toggleBtn = document.getElementById("ai-tutor-toggle-btn");
  const box = document.getElementById("ai-tutor-box");
  if (toggleBtn && box) {
    toggleBtn.addEventListener("click", () => {
      const willOpen = box.classList.contains("hidden");
      setAiStudioOpen(willOpen);
      if (willOpen) {
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  const closeBtn = document.getElementById("ai-studio-close-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => setAiStudioOpen(false));
  }

  const expandBtn = document.getElementById("ai-studio-expand-btn");
  if (expandBtn) {
    expandBtn.addEventListener("click", () => setAiStudioFullscreen(!aiStudioFullscreen));
  }

  const loginBtn = document.getElementById("ai-studio-login-btn");
  if (loginBtn) {
    loginBtn.addEventListener("click", () => {
      setAiStudioFullscreen(false);
      const modal = document.getElementById("users-modal");
      if (modal) modal.classList.remove("hidden");
    });
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && aiStudioFullscreen) {
      setAiStudioFullscreen(false);
    }
  });

  // 4-mode pill tabs
  document.querySelectorAll("button[data-ai-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.aiMode;
      if (mode) setAiMode(mode);
    });
  });

  // Quick action buttons
  document.querySelectorAll("button[data-ai-quick]").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.aiQuick;
      if (action === "start") {
        const modeInfo = AI_MODES[aiCurrentMode] || AI_MODES.oral_exam;
        sendAiTutorMessage(modeInfo.startPrompt, aiCurrentMode);
      } else if (action === "hint") {
        sendAiTutorMessage("Дай короткую подсказку: 3–4 ключевые даты, имена или термина по этому билету, но не пиши весь ответ.");
      } else if (action === "cheatsheet") {
        sendAiTutorMessage(AI_MODES.cheat_sheet.startPrompt, "cheat_sheet");
      }
    });
  });

  // Delegated clicks inside chat messages (empty-state start, save to note, apply evaluation)
  const msgBox = document.getElementById("ai-tutor-messages");
  if (msgBox) {
    msgBox.addEventListener("click", e => {
      const emptyStart = e.target.closest("button[data-ai-empty-start]");
      if (emptyStart) {
        const modeInfo = AI_MODES[aiCurrentMode] || AI_MODES.oral_exam;
        sendAiTutorMessage(modeInfo.startPrompt, aiCurrentMode);
        return;
      }
      const saveBtn = e.target.closest("button[data-ai-save-note]");
      if (saveBtn) {
        saveAiReplyToCardNote(Number(saveBtn.dataset.aiSaveNote));
        return;
      }
      const applyBtn = e.target.closest("button[data-ai-apply-eval]");
      if (applyBtn) {
        applyAiEvaluationToCard(Number(applyBtn.dataset.aiApplyEval), applyBtn.dataset.aiEvalRate);
      }
    });
  }

  // Composer form & Enter-to-send (Shift+Enter for newline)
  const form = document.getElementById("ai-tutor-form");
  const inp = document.getElementById("ai-tutor-input");
  if (form && inp) {
    const submitCurrent = () => {
      const val = inp.value.trim();
      if (!val || aiBusy) return;
      inp.value = "";
      sendAiTutorMessage(val);
    };
    form.addEventListener("submit", e => {
      e.preventDefault();
      submitCurrent();
    });
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitCurrent();
      }
    });
  }

  const clearBtn = document.getElementById("ai-tutor-clear-btn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      const item = getCurrentCardItem();
      if (item) delete aiChatByCard[item.id];
      renderAiChatMessages();
    });
  }

  // Random AI-only drill mode
  const startAiRandomDrill = async (shuffleAll) => {
    if (typeof cardsState === "undefined" || !Array.isArray(cardsState.filtered) || cardsState.filtered.length === 0) {
      showToast("Нет вопросов по выбранному фильтру");
      return;
    }
    stopVoiceRecognition();
    if (shuffleAll) {
      cardsState.filtered = shuffle(cardsState.filtered);
      cardsState.index = 0;
    } else {
      if (cardsState.index < cardsState.filtered.length - 1) {
        cardsState.index += 1;
      } else {
        cardsState.filtered = shuffle(cardsState.filtered);
        cardsState.index = 0;
      }
    }
    const noteBox = document.getElementById("card-note-box");
    if (noteBox) noteBox.classList.add("hidden");
    setAiStudioOpen(true);
    renderCardsView();
    if (!aiAccessState.checked && cloudUser) await refreshAiAccessState();
    if (cloudUser && aiAccessState.hasAiAccess) {
      const item = getCurrentCardItem();
      if (item && (!aiChatByCard[item.id] || aiChatByCard[item.id].length === 0)) {
        const modeInfo = AI_MODES[aiCurrentMode] || AI_MODES.oral_exam;
        sendAiTutorMessage(modeInfo.startPrompt, aiCurrentMode);
      }
    }
    const studioBox = document.getElementById("ai-tutor-box");
    if (studioBox && !aiStudioFullscreen) {
      studioBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const drillBtn = document.getElementById("ai-drill-mode-btn");
  if (drillBtn) {
    drillBtn.addEventListener("click", () => {
      showToast("Прогон вразброс: билеты перемешаны!");
      startAiRandomDrill(true);
    });
  }

  const nextRandomBtn = document.getElementById("ai-next-random-btn");
  if (nextRandomBtn) {
    nextRandomBtn.addEventListener("click", () => startAiRandomDrill(false));
  }

  initVoiceInput();

  // Admin AI Access Panel inside #users-modal
  const refreshBtn = document.getElementById("admin-refresh-users-btn");
  if (refreshBtn) refreshBtn.addEventListener("click", loadAdminUsersList);

  const adminList = document.getElementById("admin-users-list");
  if (adminList) {
    adminList.addEventListener("click", async e => {
      const btn = e.target.closest("button[data-admin-toggle-user]");
      if (!btn) return;
      const uid = btn.dataset.adminToggleUser;
      const grant = btn.dataset.adminGrant === "1";
      btn.disabled = true;
      try {
        await execAiFunction({ action: "admin_set_ai_access", userId: uid, grant });
        showToast(grant ? "Доступ к ИИ выдан" : "Доступ к ИИ отозван");
        await loadAdminUsersList();
      } catch (err) {
        showToast(err.message || "Не удалось изменить доступ");
        btn.disabled = false;
      }
    });
  }
}
