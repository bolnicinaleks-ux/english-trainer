// AI Exam Tutor & Admin Privilege Manager (calls Appwrite Function `ai-tutor`)
// API keys never touch the browser — OpenRouter runs server-side inside the Appwrite Function.

let appwriteFunctions = null;
let aiAccessState = {
  checked: false,
  isAdmin: false,
  hasAiAccess: false,
  labels: [],
  error: ""
};
let aiChatByCard = {}; // cardId -> [{ role, content }]
let aiBusy = false;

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
  const active = document.getElementById("ai-tutor-active");
  const adminPanel = document.getElementById("admin-ai-panel");

  if (!pill || !locked || !active) return;

  if (!cloudUser) {
    pill.textContent = "Нужен вход";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200";
    locked.textContent = "Войдите в облачный аккаунт Appwrite (кнопка профиля в правом верхнем углу), чтобы готовиться по билетам с ИИ.";
    locked.classList.remove("hidden");
    active.classList.add("hidden");
    if (adminPanel) adminPanel.classList.add("hidden");
    return;
  }

  if (!aiAccessState.checked) {
    pill.textContent = "Проверка...";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
    locked.textContent = "Проверяем ваши привилегии доступа к ИИ...";
    locked.classList.remove("hidden");
    active.classList.add("hidden");
    if (adminPanel) adminPanel.classList.add("hidden");
    return;
  }

  if (aiAccessState.error) {
    pill.textContent = "Недоступно";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300";
    locked.textContent = `ИИ-функция временно недоступна: ${aiAccessState.error}`;
    locked.classList.remove("hidden");
    active.classList.add("hidden");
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
    locked.textContent = "У вашего аккаунта пока нет доступа к подготовке с ИИ. Попросите администратора выдать привилегию.";
    locked.classList.remove("hidden");
    active.classList.add("hidden");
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

function formatAiReply(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
}

function renderAiChatMessages() {
  const box = document.getElementById("ai-tutor-messages");
  if (!box) return;
  const item = getCurrentCardItem();
  const msgs = (item && aiChatByCard[item.id]) || [];
  if (msgs.length === 0) {
    box.innerHTML = `<div class="text-slate-500 dark:text-slate-400 text-xs py-1">Нажми <b>«▶ Начать опрос»</b>, чтобы ИИ проверил тебя по этому билету, или напиши свой ответ ниже.</div>`;
    return;
  }
  box.innerHTML = msgs.map(m => {
    const isUser = m.role === "user";
    return `<div class="p-2.5 rounded-xl leading-relaxed ${
      isUser
        ? "bg-indigo-600 text-white ml-6"
        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 mr-4"
    }">${isUser ? escapeHtml(m.content) : formatAiReply(m.content)}</div>`;
  }).join("");
  box.scrollTop = box.scrollHeight;
}

async function sendAiTutorMessage(userText) {
  if (aiBusy) return;
  const item = getCurrentCardItem();
  if (!item || !userText.trim()) return;

  const meta = getSubjectMeta(activeSubjectId);
  const cardId = item.id;
  if (!aiChatByCard[cardId]) aiChatByCard[cardId] = [];
  aiChatByCard[cardId].push({ role: "user", content: userText.trim() });
  renderAiChatMessages();

  const sendBtn = document.getElementById("ai-tutor-send-btn");
  aiBusy = true;
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = "Думает...";
  }

  try {
    const ticketText = Array.isArray(item.items) && item.items.length > 0
      ? item.items.map((it, i) => `${i + 1}. ${it}`).join("\n")
      : (item.q || "");
    const res = await execAiFunction({
      action: "chat",
      subject: meta.title,
      ticketTitle: item.title || item.topic,
      ticketText,
      messages: aiChatByCard[cardId].slice(-12)
    });
    aiChatByCard[cardId].push({ role: "assistant", content: res.reply });
  } catch (err) {
    aiChatByCard[cardId].push({ role: "assistant", content: `⚠️ ${err.message || "Ошибка обращения к ИИ"}` });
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

function bindAiTutorEvents() {
  const toggleBtn = document.getElementById("ai-tutor-toggle-btn");
  const box = document.getElementById("ai-tutor-box");
  if (toggleBtn && box) {
    toggleBtn.addEventListener("click", () => {
      box.classList.toggle("hidden");
      if (!box.classList.contains("hidden")) {
        renderAiChatMessages();
        if (cloudUser && !aiAccessState.checked) refreshAiAccessState();
      }
    });
  }

  document.querySelectorAll("button[data-ai-quick]").forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.aiQuick;
      if (mode === "quiz") sendAiTutorMessage("Прогони меня по этому билету: начни с короткого вопроса по самой главной части, без подсказок и готового ответа.");
      else if (mode === "hint") sendAiTutorMessage("Дай короткую подсказку: 3–4 ключевые даты, имена или термина по этому билету, но не пиши весь ответ.");
      else if (mode === "answer") sendAiTutorMessage("Дай краткий эталонный план ответа по этому билету с главными датами, именами и фактами, чтобы легко выучить.");
    });
  });

  const form = document.getElementById("ai-tutor-form");
  const inp = document.getElementById("ai-tutor-input");
  if (form && inp) {
    form.addEventListener("submit", e => {
      e.preventDefault();
      const val = inp.value.trim();
      if (!val) return;
      inp.value = "";
      sendAiTutorMessage(val);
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
    const tutorBox = document.getElementById("ai-tutor-box");
    if (tutorBox) tutorBox.classList.remove("hidden");
    renderCardsView();
    if (!aiAccessState.checked && cloudUser) await refreshAiAccessState();
    if (cloudUser && aiAccessState.hasAiAccess) {
      const item = getCurrentCardItem();
      if (item && (!aiChatByCard[item.id] || aiChatByCard[item.id].length === 0)) {
        sendAiTutorMessage("Прогони меня по этому билету: задай короткий вопрос по главной части, без подсказок и готового ответа.");
      }
    }
    document.getElementById("card-view").scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const drillBtn = document.getElementById("ai-drill-mode-btn");
  if (drillBtn) {
    drillBtn.addEventListener("click", () => {
      showToast("Режим прогона с ИИ: вопросы перемешаны!");
      startAiRandomDrill(true);
    });
  }

  const nextRandomBtn = document.getElementById("ai-next-random-btn");
  if (nextRandomBtn) {
    nextRandomBtn.addEventListener("click", () => startAiRandomDrill(false));
  }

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
