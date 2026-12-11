// ==========================================================================
// KenKen單字大冒險 - 遊戲主邏輯 (app.js)
// ==========================================================================
(function () {
  "use strict";

  const ALL_WORDS = window.VOCAB_DATA || [];
  const STORAGE_KEY = "kenken_vocab_adventure_v1";

  // 玩家進度狀態
  const state = {
    unit: 1,
    lesson: 1,
    starredOnly: false,
    xp: 0,
    starredIds: new Set(),
    currentMode: "lobby",

    // Quiz 狀態
    quizList: [],
    quizIndex: 0,
    quizScore: 0,
    quizCombo: 0,
    quizCorrectCount: 0,
    quizMissed: [],
    quizLocked: false,

    // Spell 狀態
    spellList: [],
    spellIndex: 0,
    spellScore: 0,
    spellStreak: 0,
    spellCorrectCount: 0,
    spellMissed: [],
    spellTarget: "",
    spellInput: [], // 每個位置存放 { char, tileIdx, hinted }
    spellTiles: [], // 可點擊的字母方塊
    spellLocked: false,

    // Match 狀態
    matchSelected: null,
    matchMatchedPairs: 0,
    matchTotalPairs: 6,
    matchStartTime: 0,
    matchTimerId: null,
    matchMissed: [],

    // Study 狀態
    fcIndex: 0,
    fcFlipped: false
  };

  // 讀取與儲存 localStorage
  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) {
        state.xp = Number(saved.xp) || 0;
        state.starredIds = new Set(saved.starredIds || []);
      }
    } catch (e) {
      console.warn("無法讀取本機存檔", e);
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          xp: state.xp,
          starredIds: Array.from(state.starredIds)
        })
      );
    } catch (e) {
      console.warn("無法寫入本機存檔", e);
    }
  }

  // 語音發音 (Web Speech API)
  function speakWord(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  }

  // 洗牌演算法
  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // 取得目前篩選範圍的單字
  function getActiveWords() {
    if (state.starredOnly) {
      const starred = ALL_WORDS.filter((w) => state.starredIds.has(w.id));
      return starred.length > 0 ? starred : ALL_WORDS.filter((w) => w.unit === state.unit && w.lesson === state.lesson);
    }
    if (state.lesson === "all") {
      return ALL_WORDS.filter((w) => w.unit === state.unit);
    }
    return ALL_WORDS.filter((w) => w.unit === state.unit && w.lesson === Number(state.lesson));
  }

  // 更新頂部等級與經驗值顯示
  function updateStatsUI() {
    document.getElementById("total-xp").textContent = state.xp;
    document.getElementById("starred-count").textContent = state.starredIds.size;

    const level = Math.floor(state.xp / 200) + 1;
    const progressPct = ((state.xp % 200) / 200) * 100;
    const titles = [
      "見習探險家",
      "單字小獵人",
      "拼字魔法學徒",
      "知識尋寶家",
      "字彙大領主",
      "傳奇單字王"
    ];
    const titleName = titles[Math.min(level - 1, titles.length - 1)];

    document.getElementById("player-title").textContent = `Lv.${level} ${titleName}`;
    document.getElementById("xp-bar").style.width = `${progressPct}%`;

    const starBtn = document.getElementById("btn-starred-mode");
    starBtn.classList.toggle("active", state.starredOnly);

    const words = getActiveWords();
    const scopeEl = document.getElementById("scope-summary");
    if (state.starredOnly) {
      scopeEl.textContent = `⭐ 不熟單字特訓 (${words.length} 個單字)`;
    } else if (state.lesson === "all") {
      scopeEl.textContent = `Unit ${state.unit} 全單元總複習 (${words.length} 個單字)`;
    } else {
      scopeEl.textContent = `Unit ${state.unit} - Lesson ${state.lesson} (${words.length} 個單字)`;
    }
  }

  function addXP(amount) {
    state.xp += amount;
    saveProgress();
    updateStatsUI();
  }

  function toggleStar(wordId) {
    if (state.starredIds.has(wordId)) {
      state.starredIds.delete(wordId);
    } else {
      state.starredIds.add(wordId);
    }
    saveProgress();
    updateStatsUI();
  }

  // 切換畫面 View
  function switchView(viewName) {
    if (state.matchTimerId) {
      clearInterval(state.matchTimerId);
      state.matchTimerId = null;
    }
    state.currentMode = viewName;
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add("active");
  }

  // 初始化 Unit / Lesson 下拉選單
  function initSelectors() {
    const unitSelect = document.getElementById("unit-select");
    const lessonSelect = document.getElementById("lesson-select");
    const units = [...new Set(ALL_WORDS.map((w) => w.unit))].sort((a, b) => a - b);

    unitSelect.innerHTML = units
      .map((u) => `<option value="${u}">Unit ${u}</option>`)
      .join("");

    function populateLessons(unitNum) {
      const lessons = [...new Set(ALL_WORDS.filter((w) => w.unit === unitNum).map((w) => w.lesson))].sort((a, b) => a - b);
      lessonSelect.innerHTML =
        lessons.map((l) => `<option value="${l}">Lesson ${l}</option>`).join("") +
        `<option value="all">全部 Lesson (全單元)</option>`;
      state.lesson = lessons[0];
      lessonSelect.value = String(state.lesson);
    }

    populateLessons(state.unit);

    unitSelect.addEventListener("change", () => {
      state.starredOnly = false;
      state.unit = Number(unitSelect.value);
      populateLessons(state.unit);
      updateStatsUI();
      refreshCurrentMode();
    });

    lessonSelect.addEventListener("change", () => {
      state.starredOnly = false;
      state.lesson = lessonSelect.value === "all" ? "all" : Number(lessonSelect.value);
      updateStatsUI();
      refreshCurrentMode();
    });

    document.getElementById("btn-starred-mode").addEventListener("click", () => {
      if (!state.starredOnly && state.starredIds.size === 0) {
        alert("目前還沒有收藏任何不熟單字喔！在遊戲或單字卡中點擊「☆」即可加入特訓清單。");
        return;
      }
      state.starredOnly = !state.starredOnly;
      updateStatsUI();
      refreshCurrentMode();
    });
  }

  function refreshCurrentMode() {
    if (state.currentMode === "quiz") startQuiz();
    else if (state.currentMode === "spell") startSpell();
    else if (state.currentMode === "match") startMatch();
    else if (state.currentMode === "study") startStudy();
  }

  // ========================================================================
  // 模式一：單字神射手 (Quiz)
  // ========================================================================
  function startQuiz() {
    const pool = getActiveWords();
    state.quizList = shuffle(pool);
    state.quizIndex = 0;
    state.quizScore = 0;
    state.quizCombo = 0;
    state.quizCorrectCount = 0;
    state.quizMissed = [];
    switchView("quiz");
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const total = state.quizList.length;
    if (state.quizIndex >= total) {
      showResult("quiz", state.quizScore, Math.round((state.quizCorrectCount / total) * 100), state.quizMissed);
      return;
    }

    state.quizLocked = false;
    const current = state.quizList[state.quizIndex];

    document.getElementById("quiz-progress-text").textContent = `第 ${state.quizIndex + 1} / ${total} 題`;
    document.getElementById("quiz-progress-bar").style.width = `${(state.quizIndex / total) * 100}%`;
    document.getElementById("quiz-score").textContent = state.quizScore;

    const comboBadge = document.getElementById("quiz-combo-badge");
    if (state.quizCombo >= 2) {
      comboBadge.textContent = `🔥 ${state.quizCombo} Combo!`;
      comboBadge.classList.remove("hidden");
    } else {
      comboBadge.classList.add("hidden");
    }

    document.getElementById("quiz-pos").textContent = current.pos;
    document.getElementById("quiz-definition").textContent = current.definition;

    const starBtn = document.getElementById("quiz-star");
    const isStarred = state.starredIds.has(current.id);
    starBtn.textContent = isStarred ? "★" : "☆";
    starBtn.classList.toggle("starred", isStarred);
    starBtn.onclick = () => {
      toggleStar(current.id);
      const nowStar = state.starredIds.has(current.id);
      starBtn.textContent = nowStar ? "★" : "☆";
      starBtn.classList.toggle("starred", nowStar);
    };

    document.getElementById("quiz-speak").onclick = () => speakWord(current.word);

    // 產生 4 個選項（優先同詞性干擾項）
    const samePosDistractors = ALL_WORDS.filter((w) => w.id !== current.id && w.pos === current.pos);
    const otherDistractors = ALL_WORDS.filter((w) => w.id !== current.id);
    const distractorPool = samePosDistractors.length >= 3 ? samePosDistractors : otherDistractors;
    const options = shuffle([current, ...shuffle(distractorPool).slice(0, 3)]);

    const optionsEl = document.getElementById("quiz-options");
    const feedbackEl = document.getElementById("quiz-feedback");
    feedbackEl.className = "feedback-banner hidden";

    optionsEl.innerHTML = "";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.textContent = opt.word;
      btn.onclick = () => handleQuizAnswer(btn, opt, current);
      optionsEl.appendChild(btn);
    });
  }

  function handleQuizAnswer(btnEl, selectedOpt, currentWord) {
    if (state.quizLocked) return;
    state.quizLocked = true;

    const allBtns = document.querySelectorAll("#quiz-options .option-btn");
    allBtns.forEach((b) => {
      b.disabled = true;
      if (b.textContent === currentWord.word) {
        b.classList.add("correct");
      }
    });

    const feedbackEl = document.getElementById("quiz-feedback");
    speakWord(currentWord.word);

    if (selectedOpt.id === currentWord.id) {
      state.quizCombo += 1;
      state.quizCorrectCount += 1;
      const gained = 10 + Math.min(state.quizCombo * 2, 10);
      state.quizScore += gained;
      addXP(gained);

      feedbackEl.className = "feedback-banner success";
      feedbackEl.innerHTML = `<span>🎉 答對了！<strong>${currentWord.word}</strong> (+${gained} 分)</span><button class="btn-primary btn-sm" id="btn-quiz-next">下一題 →</button>`;
    } else {
      btnEl.classList.add("wrong");
      state.quizCombo = 0;
      if (!state.quizMissed.some((m) => m.id === currentWord.id)) {
        state.quizMissed.push(currentWord);
        state.starredIds.add(currentWord.id);
        saveProgress();
        updateStatsUI();
      }
      feedbackEl.className = "feedback-banner error";
      feedbackEl.innerHTML = `<span>❌ 正確答案是：<strong>${currentWord.word}</strong></span><button class="btn-primary btn-sm" id="btn-quiz-next">下一題 →</button>`;
    }

    document.getElementById("quiz-score").textContent = state.quizScore;
    document.getElementById("btn-quiz-next").onclick = () => {
      state.quizIndex += 1;
      renderQuizQuestion();
    };
  }

  // ========================================================================
  // 模式二：拼字魔法師 (Spelling Bee)
  // ========================================================================
  function startSpell() {
    const pool = getActiveWords();
    state.spellList = shuffle(pool);
    state.spellIndex = 0;
    state.spellScore = 0;
    state.spellStreak = 0;
    state.spellCorrectCount = 0;
    state.spellMissed = [];
    switchView("spell");
    renderSpellQuestion();
  }

  function renderSpellQuestion() {
    const total = state.spellList.length;
    if (state.spellIndex >= total) {
      showResult("spell", state.spellScore, Math.round((state.spellCorrectCount / total) * 100), state.spellMissed);
      return;
    }

    state.spellLocked = false;
    const current = state.spellList[state.spellIndex];
    state.spellTarget = current.word;

    document.getElementById("spell-progress-text").textContent = `第 ${state.spellIndex + 1} / ${total} 題`;
    document.getElementById("spell-streak-text").textContent = `連續答對：${state.spellStreak}`;
    document.getElementById("spell-progress-bar").style.width = `${(state.spellIndex / total) * 100}%`;
    document.getElementById("spell-score").textContent = state.spellScore;

    document.getElementById("spell-pos").textContent = current.pos;
    document.getElementById("spell-definition").textContent = current.definition;
    document.getElementById("spell-speak").onclick = () => speakWord(current.word);

    const starBtn = document.getElementById("spell-star");
    const isStarred = state.starredIds.has(current.id);
    starBtn.textContent = isStarred ? "★" : "☆";
    starBtn.classList.toggle("starred", isStarred);
    starBtn.onclick = () => {
      toggleStar(current.id);
      const nowStar = state.starredIds.has(current.id);
      starBtn.textContent = nowStar ? "★" : "☆";
      starBtn.classList.toggle("starred", nowStar);
    };

    // 初始化拼字格子與字母方塊（包含干擾字母）
    const chars = current.word.split("");
    state.spellInput = chars.map((ch) => (ch === " " ? { char: " ", tileIdx: -1, fixed: true } : null));

    const lettersOnly = chars.filter((ch) => ch !== " ");
    const extraAlphabet = "abcdefghijklmnopqrstuvwxyz";
    const distractors = [];
    while (distractors.length < Math.min(3, Math.max(2, Math.floor(lettersOnly.length / 3)))) {
      const randCh = extraAlphabet[Math.floor(Math.random() * extraAlphabet.length)];
      distractors.push(randCh);
    }

    state.spellTiles = shuffle([...lettersOnly, ...distractors]).map((ch, idx) => ({
      id: idx,
      char: ch,
      used: false
    }));

    document.getElementById("spell-feedback").className = "feedback-banner hidden";
    renderSpellBoard();
    speakWord(current.word);
  }

  function renderSpellBoard() {
    const slotsEl = document.getElementById("spell-slots");
    slotsEl.innerHTML = "";

    state.spellInput.forEach((slot, idx) => {
      const div = document.createElement("div");
      if (state.spellTarget[idx] === " ") {
        div.className = "letter-slot space-slot";
      } else {
        div.className = "letter-slot";
        if (slot) {
          div.textContent = slot.char;
          div.classList.add(slot.hinted ? "hinted" : "filled");
          if (!slot.hinted && !state.spellLocked) {
            div.style.cursor = "pointer";
            div.title = "點擊移除此字母";
            div.onclick = () => removeSpellLetter(idx);
          }
        }
      }
      slotsEl.appendChild(div);
    });

    const bankEl = document.getElementById("spell-letter-bank");
    bankEl.innerHTML = "";
    state.spellTiles.forEach((tile) => {
      const btn = document.createElement("button");
      btn.className = "tile-btn";
      btn.textContent = tile.char;
      btn.disabled = tile.used || state.spellLocked;
      btn.onclick = () => pickSpellTile(tile.id);
      bankEl.appendChild(btn);
    });
  }

  function pickSpellTile(tileId) {
    if (state.spellLocked) return;
    const tile = state.spellTiles.find((t) => t.id === tileId);
    if (!tile || tile.used) return;

    const emptyIdx = state.spellInput.findIndex((s) => s === null);
    if (emptyIdx === -1) return;

    tile.used = true;
    state.spellInput[emptyIdx] = { char: tile.char, tileIdx: tile.id, hinted: false };
    renderSpellBoard();
  }

  function removeSpellLetter(slotIdx) {
    const slot = state.spellInput[slotIdx];
    if (!slot || slot.hinted || slot.fixed) return;
    if (slot.tileIdx >= 0) {
      const tile = state.spellTiles.find((t) => t.id === slot.tileIdx);
      if (tile) tile.used = false;
    }
    state.spellInput[slotIdx] = null;
    renderSpellBoard();
  }

  function useSpellHint() {
    if (state.spellLocked) return;
    const targetIdx = state.spellInput.findIndex(
      (s, i) => state.spellTarget[i] !== " " && (!s || s.char !== state.spellTarget[i])
    );
    if (targetIdx === -1) return;

    // 若該格原本有放錯的字母，先退回
    if (state.spellInput[targetIdx]) {
      removeSpellLetter(targetIdx);
    }

    const neededChar = state.spellTarget[targetIdx];
    const matchingTile = state.spellTiles.find((t) => !t.used && t.char === neededChar);
    if (matchingTile) {
      matchingTile.used = true;
      state.spellInput[targetIdx] = { char: neededChar, tileIdx: matchingTile.id, hinted: true };
    } else {
      state.spellInput[targetIdx] = { char: neededChar, tileIdx: -1, hinted: true };
    }

    state.spellScore = Math.max(0, state.spellScore - 5);
    document.getElementById("spell-score").textContent = state.spellScore;
    renderSpellBoard();
  }

  function clearSpellInput() {
    if (state.spellLocked) return;
    state.spellInput.forEach((slot, idx) => {
      if (slot && !slot.hinted && !slot.fixed) {
        if (slot.tileIdx >= 0) {
          const tile = state.spellTiles.find((t) => t.id === slot.tileIdx);
          if (tile) tile.used = false;
        }
        state.spellInput[idx] = null;
      }
    });
    renderSpellBoard();
  }

  function checkSpellAnswer() {
    if (state.spellLocked) return;
    const userWord = state.spellInput.map((s) => (s ? s.char : "")).join("");
    if (userWord.length < state.spellTarget.length) {
      alert("還有空格還沒填完喔！");
      return;
    }

    state.spellLocked = true;
    const current = state.spellList[state.spellIndex];
    const feedbackEl = document.getElementById("spell-feedback");
    speakWord(current.word);

    if (userWord.toLowerCase() === current.word.toLowerCase()) {
      state.spellStreak += 1;
      state.spellCorrectCount += 1;
      const gained = 15;
      state.spellScore += gained;
      addXP(gained);

      feedbackEl.className = "feedback-banner success";
      feedbackEl.innerHTML = `<span>🪄 拼字完全正確！<strong>${current.word}</strong> (+${gained} 分)</span><button class="btn-primary btn-sm" id="btn-spell-next">下一題 →</button>`;
    } else {
      state.spellStreak = 0;
      if (!state.spellMissed.some((m) => m.id === current.id)) {
        state.spellMissed.push(current);
        state.starredIds.add(current.id);
        saveProgress();
        updateStatsUI();
      }
      feedbackEl.className = "feedback-banner error";
      feedbackEl.innerHTML = `<span>❌ 正確拼法是：<strong>${current.word}</strong></span><button class="btn-primary btn-sm" id="btn-spell-next">下一題 →</button>`;
    }

    document.getElementById("spell-score").textContent = state.spellScore;
    renderSpellBoard();

    document.getElementById("btn-spell-next").onclick = () => {
      state.spellIndex += 1;
      renderSpellQuestion();
    };
  }

  // 支援實體鍵盤輸入拼字
  document.addEventListener("keydown", (e) => {
    if (state.currentMode !== "spell" || state.spellLocked) return;
    if (e.key === "Backspace") {
      e.preventDefault();
      for (let i = state.spellInput.length - 1; i >= 0; i--) {
        const s = state.spellInput[i];
        if (s && !s.hinted && !s.fixed) {
          removeSpellLetter(i);
          break;
        }
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      checkSpellAnswer();
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      const ch = e.key.toLowerCase();
      const tile = state.spellTiles.find((t) => !t.used && t.char.toLowerCase() === ch);
      if (tile) pickSpellTile(tile.id);
    }
  });

  // ========================================================================
  // 模式三：記憶配對大挑戰 (Match)
  // ========================================================================
  function startMatch() {
    const pool = shuffle(getActiveWords()).slice(0, 6);
    state.matchTotalPairs = pool.length;
    state.matchMatchedPairs = 0;
    state.matchSelected = null;
    state.matchMissed = [];
    switchView("match");

    document.getElementById("match-pairs-count").textContent = `0 / ${state.matchTotalPairs}`;
    state.matchStartTime = performance.now();
    state.matchTimerId = setInterval(() => {
      const elapsed = ((performance.now() - state.matchStartTime) / 1000).toFixed(1);
      document.getElementById("match-timer").textContent = elapsed;
    }, 100);

    const cards = [];
    pool.forEach((item) => {
      cards.push({ uid: `${item.id}-w`, wordObj: item, type: "word", text: item.word });
      cards.push({ uid: `${item.id}-d`, wordObj: item, type: "def", text: item.definition });
    });

    const boardEl = document.getElementById("match-board");
    boardEl.innerHTML = "";

    shuffle(cards).forEach((card) => {
      const el = document.createElement("div");
      el.className = `match-card type-${card.type}`;
      el.textContent = card.text;
      el.dataset.uid = card.uid;
      el.dataset.wordId = card.wordObj.id;
      el.dataset.type = card.type;

      el.onclick = () => handleMatchCardClick(el, card);
      boardEl.appendChild(el);
    });
  }

  function handleMatchCardClick(el, card) {
    if (el.classList.contains("matched") || el.classList.contains("selected")) return;
    if (card.type === "word") speakWord(card.text);

    if (!state.matchSelected) {
      state.matchSelected = { el, card };
      el.classList.add("selected");
      return;
    }

    const first = state.matchSelected;
    state.matchSelected = null;

    if (first.card.wordObj.id === card.wordObj.id && first.card.type !== card.type) {
      first.el.classList.remove("selected");
      first.el.classList.add("matched");
      el.classList.add("matched");
      state.matchMatchedPairs += 1;
      document.getElementById("match-pairs-count").textContent = `${state.matchMatchedPairs} / ${state.matchTotalPairs}`;

      if (state.matchMatchedPairs === state.matchTotalPairs) {
        const finalSec = ((performance.now() - state.matchStartTime) / 1000).toFixed(1);
        clearInterval(state.matchTimerId);
        state.matchTimerId = null;
        const gained = Math.max(30, Math.round(120 - Number(finalSec) * 1.5));
        addXP(gained);
        setTimeout(() => {
          showResult("match", gained, `${finalSec} 秒通關`, []);
        }, 400);
      }
    } else {
      first.el.classList.remove("selected");
      first.el.classList.add("wrong-flash");
      el.classList.add("wrong-flash");
      setTimeout(() => {
        first.el.classList.remove("wrong-flash");
        el.classList.remove("wrong-flash");
      }, 420);
    }
  }

  // ========================================================================
  // 模式四：單字圖鑑 / 複習本 (Study)
  // ========================================================================
  function startStudy() {
    switchView("study");
    state.fcIndex = 0;
    state.fcFlipped = false;
    renderFlashcard();
    renderWordTable("");
  }

  function renderFlashcard() {
    const words = getActiveWords();
    if (state.fcIndex >= words.length) state.fcIndex = 0;
    if (state.fcIndex < 0) state.fcIndex = words.length - 1;

    const current = words[state.fcIndex];
    const cardEl = document.getElementById("flashcard");
    state.fcFlipped = false;
    cardEl.classList.remove("flipped");

    document.getElementById("fc-unit-tag").textContent = `Unit ${current.unit} · Lesson ${current.lesson}`;
    document.getElementById("fc-word").textContent = current.word;
    document.getElementById("fc-pos").textContent = `(${current.pos})`;
    document.getElementById("fc-back-word").textContent = current.word;
    document.getElementById("fc-back-pos").textContent = `(${current.pos})`;
    document.getElementById("fc-definition").textContent = current.definition;
    document.getElementById("fc-counter").textContent = `${state.fcIndex + 1} / ${words.length}`;

    const starBtn = document.getElementById("fc-star");
    const isStar = state.starredIds.has(current.id);
    starBtn.textContent = isStar ? "★" : "☆";
    starBtn.classList.toggle("starred", isStar);

    starBtn.onclick = (e) => {
      e.stopPropagation();
      toggleStar(current.id);
      renderFlashcard();
      renderWordTable(document.getElementById("study-search").value);
    };

    document.getElementById("fc-speak").onclick = (e) => {
      e.stopPropagation();
      speakWord(current.word);
    };
  }

  function renderWordTable(keyword) {
    const q = keyword.trim().toLowerCase();
    const list = q
      ? ALL_WORDS.filter(
          (w) => w.word.toLowerCase().includes(q) || w.definition.toLowerCase().includes(q)
        )
      : getActiveWords();

    const tbody = document.getElementById("study-table-body");
    tbody.innerHTML = list
      .map((item) => {
        const isStar = state.starredIds.has(item.id);
        return `
          <tr>
            <td>
              <button class="btn-star-toggle ${isStar ? "starred" : ""}" style="width:32px;height:32px;font-size:1rem;margin:0" data-star-id="${item.id}">
                ${isStar ? "★" : "☆"}
              </button>
            </td>
            <td>U${item.unit} - L${item.lesson}</td>
            <td class="table-word">${item.word}</td>
            <td>${item.pos}</td>
            <td>${item.definition}</td>
            <td>
              <button class="btn-audio btn-sm" data-say="${item.word}">🔊</button>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-star-id]").forEach((btn) => {
      btn.onclick = () => {
        toggleStar(btn.dataset.starId);
        renderWordTable(keyword);
        renderFlashcard();
      };
    });

    tbody.querySelectorAll("[data-say]").forEach((btn) => {
      btn.onclick = () => speakWord(btn.dataset.say);
    });
  }

  // ========================================================================
  // 結算畫面
  // ========================================================================
  function showResult(mode, score, metricText, missedWords) {
    switchView("result");
    document.getElementById("res-score").textContent = `+${score}`;
    document.getElementById("res-accuracy").textContent =
      typeof metricText === "number" ? `${metricText}%` : metricText;
    document.getElementById("res-missed").textContent = `${missedWords.length} 個`;

    const missedBox = document.getElementById("res-missed-box");
    const missedTags = document.getElementById("res-missed-tags");
    if (missedWords.length > 0) {
      missedBox.classList.remove("hidden");
      missedTags.innerHTML = missedWords.map((w) => `<span>${w.word}</span>`).join("");
    } else {
      missedBox.classList.add("hidden");
    }

    document.getElementById("btn-play-again").onclick = () => {
      if (mode === "quiz") startQuiz();
      else if (mode === "spell") startSpell();
      else if (mode === "match") startMatch();
    };
  }

  // ========================================================================
  // 綁定全域事件與啟動
  // ========================================================================
  function bindEvents() {
    document.getElementById("btn-home").addEventListener("click", () => switchView("lobby"));
    document.querySelectorAll("[data-back]").forEach((btn) => {
      btn.addEventListener("click", () => switchView("lobby"));
    });

    document.querySelectorAll(".mode-card").forEach((card) => {
      card.addEventListener("click", () => {
        const mode = card.dataset.mode;
        if (mode === "quiz") startQuiz();
        else if (mode === "spell") startSpell();
        else if (mode === "match") startMatch();
        else if (mode === "study") startStudy();
      });
    });

    // Spelling controls
    document.getElementById("btn-spell-hint").addEventListener("click", useSpellHint);
    document.getElementById("btn-spell-clear").addEventListener("click", clearSpellInput);
    document.getElementById("btn-spell-check").addEventListener("click", checkSpellAnswer);

    // Match restart
    document.getElementById("btn-match-restart").addEventListener("click", startMatch);

    // Study controls
    document.querySelectorAll("[data-study-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll("[data-study-tab]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const targetPane = tab.dataset.studyTab;
        document.querySelectorAll(".study-pane").forEach((p) => p.classList.remove("active"));
        document.getElementById(`study-${targetPane}-pane`).classList.add("active");
      });
    });

    document.getElementById("flashcard").addEventListener("click", () => {
      state.fcFlipped = !state.fcFlipped;
      document.getElementById("flashcard").classList.toggle("flipped", state.fcFlipped);
    });

    document.getElementById("fc-prev").addEventListener("click", () => {
      state.fcIndex -= 1;
      renderFlashcard();
    });

    document.getElementById("fc-next").addEventListener("click", () => {
      state.fcIndex += 1;
      renderFlashcard();
    });

    document.getElementById("study-search").addEventListener("input", (e) => {
      renderWordTable(e.target.value);
    });
  }

  // App Entry
  loadProgress();
  initSelectors();
  bindEvents();
  updateStatsUI();
})();
