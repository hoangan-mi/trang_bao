(function () {
  const LETTERS = ["A", "B", "C", "D"];
  const QUESTIONS = window.QUESTIONS_DATA || [];
  const BOOKMARK_KEY = "qtct_bookmarks_v1";
  const HISTORY_KEY = "qtct_exam_history_v1";

  let bookmarks = new Set(JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]"));
  let studyUserChoices = {}; // { qId: selectedIdx }

  // Exam state
  let examQuestions = [];
  let examAnswers = {}; // { indexInExam: selectedOptionIdx }
  let examFlags = new Set();
  let examTimerId = null;
  let examSecondsLeft = 0;
  let examTotalSeconds = 0;
  let examStartTime = 0;

  // DOM Elements
  const navBtns = document.querySelectorAll(".nav-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  const studySearch = document.getElementById("study-search");
  const studyChapter = document.getElementById("study-chapter");
  const studyShowAnswers = document.getElementById("study-show-answers");
  const studyOnlyBookmarks = document.getElementById("study-only-bookmarks");
  const studyList = document.getElementById("study-list");
  const studyStats = document.getElementById("study-stats");
  const bookmarkCountEl = document.getElementById("bookmark-count");

  const examStartEl = document.getElementById("exam-start");
  const examActiveEl = document.getElementById("exam-active");
  const examResultEl = document.getElementById("exam-result");
  const examDurationEl = document.getElementById("exam-duration");
  const examShuffleOptionsEl = document.getElementById("exam-shuffle-options");
  const examQuestionsEl = document.getElementById("exam-questions");
  const examPaletteEl = document.getElementById("exam-palette");
  const examTimerEl = document.getElementById("exam-timer");
  const examAnsweredCountEl = document.getElementById("exam-answered-count");
  const examTotalCountEl = document.getElementById("exam-total-count");
  const examReviewListEl = document.getElementById("exam-review-list");

  const historyListEl = document.getElementById("history-list");

  // Init
  function init() {
    populateChapters();
    updateBookmarkCount();
    renderStudy();
    renderHistory();
    bindEvents();
  }

  function populateChapters() {
    const chapters = {};
    QUESTIONS.forEach((q) => {
      chapters[q.chapter] = (chapters[q.chapter] || 0) + 1;
    });
    Object.keys(chapters).forEach((ch) => {
      const opt = document.createElement("option");
      opt.value = ch;
      opt.textContent = `${ch} (${chapters[ch]} câu)`;
      studyChapter.appendChild(opt);
    });
  }

  function bindEvents() {
    navBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        navBtns.forEach((b) => b.classList.toggle("active", b === btn));
        tabPanels.forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
        if (target === "history") renderHistory();
      });
    });

    studySearch.addEventListener("input", renderStudy);
    studyChapter.addEventListener("change", renderStudy);
    studyShowAnswers.addEventListener("change", renderStudy);
    studyOnlyBookmarks.addEventListener("change", renderStudy);

    document.getElementById("btn-start-exam").addEventListener("click", startExam);
    document.getElementById("btn-submit-exam").addEventListener("click", () => confirmSubmitExam());
    document.getElementById("btn-submit-exam-bottom").addEventListener("click", () => confirmSubmitExam());
    document.getElementById("btn-retake-exam").addEventListener("click", startExam);
    document.getElementById("btn-review-wrong").addEventListener("click", () => renderExamReview(true));
    document.getElementById("btn-review-all").addEventListener("click", () => renderExamReview(false));
    document.getElementById("btn-clear-history").addEventListener("click", () => {
      if (confirm("Bạn có chắc muốn xóa toàn bộ lịch sử thi?")) {
        localStorage.removeItem(HISTORY_KEY);
        renderHistory();
      }
    });
  }

  function saveBookmarks() {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify([...bookmarks]));
    updateBookmarkCount();
  }

  function updateBookmarkCount() {
    bookmarkCountEl.textContent = bookmarks.size;
  }

  function toggleBookmark(qId) {
    if (bookmarks.has(qId)) bookmarks.delete(qId);
    else bookmarks.add(qId);
    saveBookmarks();
    renderStudy();
  }

  // STUDY MODE
  function renderStudy() {
    const query = studySearch.value.trim().toLowerCase();
    const chapter = studyChapter.value;
    const showAns = studyShowAnswers.checked;
    const onlyBm = studyOnlyBookmarks.checked;

    const filtered = QUESTIONS.filter((q) => {
      if (chapter !== "all" && q.chapter !== chapter) return false;
      if (onlyBm && !bookmarks.has(q.id)) return false;
      if (query) {
        const inQ = q.question.toLowerCase().includes(query);
        const inOpts = q.options.some((o) => o.toLowerCase().includes(query));
        if (!inQ && !inOpts) return false;
      }
      return true;
    });

    studyStats.textContent = `Hiển thị ${filtered.length} / ${QUESTIONS.length} câu hỏi`;
    studyList.innerHTML = "";

    if (filtered.length === 0) {
      studyList.innerHTML = `<div class="card">Không tìm thấy câu hỏi phù hợp.</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    filtered.forEach((q) => {
      const card = document.createElement("div");
      card.className = "q-card";

      const isBm = bookmarks.has(q.id);
      const userChoice = studyUserChoices[q.id];

      const header = document.createElement("div");
      header.className = "q-header";
      header.innerHTML = `
        <div class="q-meta">
          <span class="q-num">Câu ${q.id}</span>
          <span class="q-chapter">${escapeHtml(q.chapter)}</span>
        </div>
      `;

      const bmBtn = document.createElement("button");
      bmBtn.className = `icon-btn ${isBm ? "active" : ""}`;
      bmBtn.textContent = isBm ? "★ Đã đánh dấu" : "☆ Đánh dấu";
      bmBtn.addEventListener("click", () => toggleBookmark(q.id));
      header.appendChild(bmBtn);

      const qText = document.createElement("div");
      qText.className = "q-text";
      qText.textContent = q.question;

      const optsDiv = document.createElement("div");
      optsDiv.className = "options-list";

      q.options.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.className = "option-item";
        if (showAns) {
          if (idx === q.answer) btn.classList.add("correct");
          btn.classList.add("disabled");
        } else if (userChoice !== undefined) {
          if (idx === q.answer) btn.classList.add("correct");
          else if (idx === userChoice) btn.classList.add("wrong");
        }

        btn.innerHTML = `<span class="option-letter">${LETTERS[idx]}.</span><span>${escapeHtml(opt)}</span>`;
        if (!showAns) {
          btn.addEventListener("click", () => {
            studyUserChoices[q.id] = idx;
            renderStudy();
          });
        }
        optsDiv.appendChild(btn);
      });

      card.appendChild(header);
      card.appendChild(qText);
      card.appendChild(optsDiv);
      frag.appendChild(card);
    });

    studyList.appendChild(frag);
  }

  // EXAM MODE
  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function startExam() {
    const shuffleOpts = examShuffleOptionsEl.checked;
    const picked = shuffleArray(QUESTIONS).slice(0, 40);

    examQuestions = picked.map((q) => {
      if (!shuffleOpts) {
        return { ...q, options: q.options.slice() };
      }
      const indexed = q.options.map((text, idx) => ({ text, isCorrect: idx === q.answer }));
      const shuffled = shuffleArray(indexed);
      return {
        ...q,
        options: shuffled.map((x) => x.text),
        answer: shuffled.findIndex((x) => x.isCorrect),
      };
    });

    examAnswers = {};
    examFlags = new Set();

    const mins = parseInt(examDurationEl.value, 10);
    examTotalSeconds = mins * 60;
    examSecondsLeft = examTotalSeconds;
    examStartTime = Date.now();

    examStartEl.classList.add("hidden");
    examResultEl.classList.add("hidden");
    examActiveEl.classList.remove("hidden");

    examTotalCountEl.textContent = examQuestions.length;
    updateExamProgress();
    renderExamQuestions();
    renderExamPalette();
    startTimer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startTimer() {
    if (examTimerId) clearInterval(examTimerId);
    examTimerEl.classList.remove("warning");

    if (examTotalSeconds === 0) {
      examTimerEl.textContent = "Không giới hạn";
      return;
    }

    const updateDisplay = () => {
      const m = Math.floor(examSecondsLeft / 60);
      const s = examSecondsLeft % 60;
      examTimerEl.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      if (examSecondsLeft <= 120) examTimerEl.classList.add("warning");
    };

    updateDisplay();
    examTimerId = setInterval(() => {
      examSecondsLeft--;
      updateDisplay();
      if (examSecondsLeft <= 0) {
        clearInterval(examTimerId);
        alert("Hết giờ làm bài! Hệ thống sẽ tự động nộp bài.");
        submitExam();
      }
    }, 1000);
  }

  function renderExamQuestions() {
    examQuestionsEl.innerHTML = "";
    const frag = document.createDocumentFragment();

    examQuestions.forEach((q, idx) => {
      const card = document.createElement("div");
      card.className = "q-card";
      card.id = `exam-q-${idx}`;

      const isFlagged = examFlags.has(idx);
      const header = document.createElement("div");
      header.className = "q-header";
      header.innerHTML = `
        <div class="q-meta">
          <span class="q-num">Câu ${idx + 1} / ${examQuestions.length}</span>
          <span class="q-chapter">${escapeHtml(q.chapter)}</span>
        </div>
      `;

      const flagBtn = document.createElement("button");
      flagBtn.className = `icon-btn ${isFlagged ? "active" : ""}`;
      flagBtn.textContent = isFlagged ? "⚑ Đã đánh dấu" : "⚐ Đánh dấu";
      flagBtn.addEventListener("click", () => {
        if (examFlags.has(idx)) examFlags.delete(idx);
        else examFlags.add(idx);
        flagBtn.classList.toggle("active", examFlags.has(idx));
        flagBtn.textContent = examFlags.has(idx) ? "⚑ Đã đánh dấu" : "⚐ Đánh dấu";
        renderExamPalette();
      });
      header.appendChild(flagBtn);

      const qText = document.createElement("div");
      qText.className = "q-text";
      qText.textContent = q.question;

      const optsDiv = document.createElement("div");
      optsDiv.className = "options-list";

      q.options.forEach((opt, optIdx) => {
        const btn = document.createElement("button");
        btn.className = "option-item";
        if (examAnswers[idx] === optIdx) btn.classList.add("selected");
        btn.innerHTML = `<span class="option-letter">${LETTERS[optIdx]}.</span><span>${escapeHtml(opt)}</span>`;
        btn.addEventListener("click", () => {
          examAnswers[idx] = optIdx;
          optsDiv.querySelectorAll(".option-item").forEach((el, i) => {
            el.classList.toggle("selected", i === optIdx);
          });
          updateExamProgress();
          renderExamPalette();
        });
        optsDiv.appendChild(btn);
      });

      card.appendChild(header);
      card.appendChild(qText);
      card.appendChild(optsDiv);
      frag.appendChild(card);
    });

    examQuestionsEl.appendChild(frag);
  }

  function renderExamPalette() {
    examPaletteEl.innerHTML = "";
    examQuestions.forEach((_, idx) => {
      const btn = document.createElement("button");
      btn.className = "palette-btn";
      if (examAnswers[idx] !== undefined) btn.classList.add("answered");
      if (examFlags.has(idx)) btn.classList.add("flagged");
      btn.textContent = idx + 1;
      btn.addEventListener("click", () => {
        const target = document.getElementById(`exam-q-${idx}`);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      examPaletteEl.appendChild(btn);
    });
  }

  function updateExamProgress() {
    examAnsweredCountEl.textContent = Object.keys(examAnswers).length;
  }

  function confirmSubmitExam() {
    const answered = Object.keys(examAnswers).length;
    const total = examQuestions.length;
    const msg =
      answered < total
        ? `Bạn mới trả lời ${answered}/${total} câu. Bạn có chắc muốn nộp bài?`
        : "Bạn đã hoàn thành tất cả câu hỏi. Nộp bài ngay?";
    if (confirm(msg)) submitExam();
  }

  function submitExam() {
    if (examTimerId) clearInterval(examTimerId);

    const elapsedSec = Math.floor((Date.now() - examStartTime) / 1000);
    let correct = 0;
    examQuestions.forEach((q, idx) => {
      if (examAnswers[idx] === q.answer) correct++;
    });

    const total = examQuestions.length;
    const score = ((correct / total) * 10).toFixed(2);
    const timeStr = `${String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:${String(elapsedSec % 60).padStart(2, "0")}`;

    document.getElementById("result-score").textContent = score;
    document.getElementById("result-correct").textContent = correct;
    document.getElementById("result-wrong").textContent = total - correct;
    document.getElementById("result-time").textContent = timeStr;

    saveHistory({
      date: new Date().toLocaleString("vi-VN"),
      score,
      correct,
      total,
      time: timeStr,
    });

    examActiveEl.classList.add("hidden");
    examResultEl.classList.remove("hidden");
    renderExamReview(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderExamReview(onlyWrong) {
    examReviewListEl.innerHTML = "";
    const frag = document.createDocumentFragment();

    examQuestions.forEach((q, idx) => {
      const userChoice = examAnswers[idx];
      const isCorrect = userChoice === q.answer;
      if (onlyWrong && isCorrect) return;

      const card = document.createElement("div");
      card.className = "q-card";

      const statusBadge = isCorrect
        ? `<span class="q-chapter" style="background:var(--success-bg);color:var(--success)">✓ Đúng</span>`
        : `<span class="q-chapter" style="background:var(--danger-bg);color:var(--danger)">✕ ${userChoice === undefined ? "Bỏ trống" : "Sai"}</span>`;

      card.innerHTML = `
        <div class="q-header">
          <div class="q-meta">
            <span class="q-num">Câu ${idx + 1}</span>
            <span class="q-chapter">${escapeHtml(q.chapter)}</span>
            ${statusBadge}
          </div>
        </div>
        <div class="q-text">${escapeHtml(q.question)}</div>
      `;

      const optsDiv = document.createElement("div");
      optsDiv.className = "options-list";
      q.options.forEach((opt, optIdx) => {
        const div = document.createElement("div");
        div.className = "option-item disabled";
        if (optIdx === q.answer) div.classList.add("correct");
        else if (optIdx === userChoice) div.classList.add("wrong");
        div.innerHTML = `<span class="option-letter">${LETTERS[optIdx]}.</span><span>${escapeHtml(opt)}</span>`;
        optsDiv.appendChild(div);
      });

      card.appendChild(optsDiv);
      frag.appendChild(card);
    });

    if (!frag.hasChildNodes()) {
      examReviewListEl.innerHTML = `<div class="card">Tuyệt vời! Bạn không có câu sai nào.</div>`;
    } else {
      examReviewListEl.appendChild(frag);
    }
  }

  // HISTORY
  function saveHistory(entry) {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    list.unshift(entry);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 30)));
  }

  function renderHistory() {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    if (list.length === 0) {
      historyListEl.innerHTML = `<p style="color:var(--muted)">Chưa có lịch sử làm bài nào.</p>`;
      return;
    }
    historyListEl.innerHTML = list
      .map(
        (item) => `
      <div class="history-item">
        <div>
          <strong>Điểm: ${escapeHtml(item.score)} / 10</strong>
          <span style="color:var(--muted); margin-left:8px;">(${item.correct}/${item.total} câu đúng)</span>
        </div>
        <div style="color:var(--muted); font-size:13px;">
          ⏱ ${escapeHtml(item.time)} &nbsp;|&nbsp; ${escapeHtml(item.date)}
        </div>
      </div>`
      )
      .join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  init();
})();
