/* Ejen Ali Calculator — Intuitive Portrait-First Logic */
(function () {
  "use strict";

  const STORAGE_KEY = "ea_simple_calc_v2";
  const MAX_HP = 2;
  const SYNERGY_BONUS = 500;
  const MAX_UNDO = 40;

  let state = loadState();
  let undoStack = [];
  let toastTimer = null;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function makePlayer(name) {
    return {
      name,
      hp: MAX_HP,
      turns: [0, 0, 0],
      synergy: false,
      intel: 0
    };
  }

  function makeInitialState() {
    return {
      round: 1,
      phase: 0, // 0 = Turn 1, 1 = Turn 2, 2 = Turn 3, 3 = Squad Battle
      flipped: false,
      players: [makePlayer("P1"), makePlayer("P2")],
      history: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && Array.isArray(s.players) && s.players.length === 2) {
          s.phase = typeof s.phase === "number" ? Math.max(0, Math.min(3, s.phase)) : 0;
          s.history = Array.isArray(s.history) ? s.history : [];
          return s;
        }
      }
    } catch (_) { /* ignore */ }
    return makeInitialState();
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* ignore */ }
  }

  function pushUndo() {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }

  function undo() {
    if (!undoStack.length) return;
    state = JSON.parse(undoStack.pop());
    save();
    render();
    showToast("Undone");
  }

  function getSquadTotal(p) {
    return (Number(p.turns[0]) || 0)
      + (Number(p.turns[1]) || 0)
      + (Number(p.turns[2]) || 0)
      + (p.synergy ? SYNERGY_BONUS : 0);
  }

  function popScore(pIdx) {
    const el = document.getElementById(`score${pIdx}`);
    if (!el) return;
    el.classList.remove("is-pop");
    void el.offsetWidth;
    el.classList.add("is-pop");
    setTimeout(() => el.classList.remove("is-pop"), 140);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 1850);
  }

  function hpHtml(pIdx) {
    const hp = state.players[pIdx].hp;
    return `<span class="hp-lbl">HP</span>` + [0, 1].map(i => {
      const on = i < hp;
      return `<button type="button" class="hp-btn ${on ? "is-on" : ""}" data-p="${pIdx}" data-hp="${on ? -1 : 1}" title="${on ? "Tap to lose 1 HP" : "Tap to restore 1 HP"}" aria-label="${on ? "Lose 1 HP" : "Restore 1 HP"}">♥</button>`;
    }).join("");
  }

  function updateStatusBar() {
    const p0 = state.players[0];
    const p1 = state.players[1];
    const isSquad = state.phase === 3;
    const v0 = isSquad ? getSquadTotal(p0) : (Number(p0.turns[state.phase]) || 0);
    const v1 = isSquad ? getSquadTotal(p1) : (Number(p1.turns[state.phase]) || 0);

    const denom = Math.max(1, Math.max(0, v0) + Math.max(0, v1));
    const pct = (v0 === 0 && v1 === 0) ? 50 : Math.max(8, Math.min(92, (Math.max(0, v0) / denom) * 100));
    document.getElementById("tugP1").style.width = `${pct.toFixed(1)}%`;
    document.getElementById("tugP2").style.width = `${(100 - pct).toFixed(1)}%`;

    const el = document.getElementById("statusText");
    el.className = "status-text";
    if (v0 === 0 && v1 === 0) {
      el.textContent = isSquad ? `Round ${state.round} Squad Battle` : `Turn ${state.phase + 1} — Tap buttons to add`;
    } else if (v0 > v1) {
      el.textContent = isSquad
        ? `${p0.name} wins by +${v0 - v1} (${p1.name} −1 HP)`
        : `T${state.phase + 1}: ${p0.name} +${v0 - v1} · Draw 2 / 1`;
      el.classList.add("is-p1");
    } else if (v1 > v0) {
      el.textContent = isSquad
        ? `${p1.name} wins by +${v1 - v0} (${p0.name} −1 HP)`
        : `T${state.phase + 1}: ${p1.name} +${v1 - v0} · Draw 2 / 1`;
      el.classList.add("is-p2");
    } else {
      el.textContent = isSquad
        ? "Squad Tie — Both lose 1 HP"
        : `T${state.phase + 1} Tie — Both draw 1`;
      el.classList.add("is-tie");
    }

    const prevBtn = document.getElementById("btnPrevPhase");
    const nextBtn = document.getElementById("btnNextPhase");
    const flowBar = document.getElementById("flowBar");

    if (state.phase === 0) {
      prevBtn.classList.add("hidden");
      nextBtn.textContent = "Go to Turn 2 →";
      nextBtn.classList.remove("is-gold");
      flowBar.classList.remove("hidden");
    } else if (state.phase === 1) {
      prevBtn.classList.remove("hidden");
      prevBtn.textContent = "← Turn 1";
      nextBtn.textContent = "Go to Turn 3 →";
      nextBtn.classList.remove("is-gold");
      flowBar.classList.remove("hidden");
    } else if (state.phase === 2) {
      prevBtn.classList.remove("hidden");
      prevBtn.textContent = "← Turn 2";
      nextBtn.textContent = "Go to Squad Battle →";
      nextBtn.classList.add("is-gold");
      flowBar.classList.remove("hidden");
    } else {
      prevBtn.classList.remove("hidden");
      prevBtn.textContent = "← Turn 3";
      nextBtn.textContent = `Save Round ${state.round} & Next →`;
      nextBtn.classList.add("is-gold");
      flowBar.classList.remove("hidden");
    }
  }

  function renderTurnView() {
    const t = state.phase;
    document.getElementById("card1").classList.toggle("is-flipped", Boolean(state.flipped));

    [0, 1].forEach(i => {
      const p = state.players[i];
      const nameEl = document.getElementById(`name${i}`);
      if (document.activeElement !== nameEl) nameEl.value = p.name;

      document.getElementById(`hp${i}`).innerHTML = hpHtml(i);
      document.getElementById(`saved${i}`).innerHTML = [0, 1, 2].map(ti =>
        `<button type="button" class="st-pill ${ti === t ? "is-now" : ""}" data-phase="${ti}" title="Jump to Turn ${ti + 1}">T${ti + 1} ${p.turns[ti]}</button>`
      ).join("");

      document.getElementById(`score${i}`).textContent = p.turns[t];
      document.getElementById(`scoreLbl${i}`).textContent = `Turn ${t + 1} Power`;
      document.getElementById(`clrLbl${i}`).textContent = `Clear T${t + 1}`;
      document.getElementById(`sqBadge${i}`).textContent = `Squad: ${getSquadTotal(p)}`;
      document.getElementById(`intel${i}`).textContent = p.intel;
    });
  }

  function renderSquadView() {
    const p0 = state.players[0];
    const p1 = state.players[1];
    const s0 = getSquadTotal(p0);
    const s1 = getSquadTotal(p1);

    const turnRows = [0, 1, 2].map(t => `
      <div class="sq-row">
        <span class="sq-lbl">TURN ${t + 1}</span>
        <button type="button" class="sq-cell" data-phase="${t}" title="Tap to edit Turn ${t + 1}">
          <span>${p0.turns[t]}</span>
          <span class="sq-cell-hint">Tap to edit</span>
        </button>
        <button type="button" class="sq-cell" data-phase="${t}" title="Tap to edit Turn ${t + 1}">
          <span>${p1.turns[t]}</span>
          <span class="sq-cell-hint">Tap to edit</span>
        </button>
      </div>`).join("");

    document.getElementById("squadCard").innerHTML = `
      <div class="sq-head-grid">
        <span class="sq-lbl">R${state.round}</span>
        <div class="sq-p-name sq-p-name--p1">
          <span>${esc(p0.name)}</span>
          <div class="hp-row">${hpHtml(0)}</div>
        </div>
        <div class="sq-p-name sq-p-name--p2">
          <span>${esc(p1.name)}</span>
          <div class="hp-row">${hpHtml(1)}</div>
        </div>
      </div>

      <div class="sq-rows">
        ${turnRows}
        <div class="sq-row">
          <span class="sq-lbl">SYNERGY</span>
          <button type="button" class="sq-syn-btn ${p0.synergy ? "is-on" : ""}" data-syn="0">
            ${p0.synergy ? "✓ +500 ON" : "Tap for +500"}
          </button>
          <button type="button" class="sq-syn-btn ${p1.synergy ? "is-on" : ""}" data-syn="1">
            ${p1.synergy ? "✓ +500 ON" : "Tap for +500"}
          </button>
        </div>
        <div class="sq-row">
          <span class="sq-lbl">INTEL</span>
          <div class="sq-intel-cell">
            <button type="button" class="mini-btn" data-p="0" data-intel="-1">−</button>
            <span>${p0.intel}</span>
            <button type="button" class="mini-btn" data-p="0" data-intel="1">+</button>
          </div>
          <div class="sq-intel-cell">
            <button type="button" class="mini-btn" data-p="1" data-intel="-1">−</button>
            <span>${p1.intel}</span>
            <button type="button" class="mini-btn" data-p="1" data-intel="1">+</button>
          </div>
        </div>
      </div>

      <div class="sq-row sq-total-row">
        <span class="sq-lbl">TOTAL</span>
        <div class="sq-total-num sq-total-num--p1">${s0}</div>
        <div class="sq-total-num sq-total-num--p2">${s1}</div>
      </div>
    `;
  }

  function render() {
    document.getElementById("roundLabel").textContent = `R${state.round}`;
    document.getElementById("histCount").textContent = state.history.length;
    document.getElementById("btnUndo").disabled = undoStack.length === 0;
    document.getElementById("btnRotate").classList.toggle("is-on", Boolean(state.flipped));

    document.querySelectorAll(".phase-btn").forEach(btn => {
      btn.classList.toggle("is-active", Number(btn.dataset.phase) === state.phase);
    });

    const isSquad = state.phase === 3;
    document.getElementById("turnView").classList.toggle("hidden", isSquad);
    document.getElementById("squadView").classList.toggle("hidden", !isSquad);

    updateStatusBar();
    if (isSquad) renderSquadView();
    else renderTurnView();
  }

  function endRound() {
    pushUndo();
    const p0 = state.players[0];
    const p1 = state.players[1];
    const s0 = getSquadTotal(p0);
    const s1 = getSquadTotal(p1);
    let winner = "tie";
    let msg = `Started Round ${state.round + 1}`;

    if (s0 > 0 || s1 > 0) {
      if (s0 > s1) {
        winner = 0;
        p1.hp = Math.max(0, p1.hp - 1);
        msg = `${p0.name} won Round ${state.round} · ${p1.name} −1 HP`;
      } else if (s1 > s0) {
        winner = 1;
        p0.hp = Math.max(0, p0.hp - 1);
        msg = `${p1.name} won Round ${state.round} · ${p0.name} −1 HP`;
      } else {
        p0.hp = Math.max(0, p0.hp - 1);
        p1.hp = Math.max(0, p1.hp - 1);
        msg = `Round ${state.round} tied · Both −1 HP`;
      }

      state.history.unshift({
        round: state.round,
        p0Name: p0.name,
        p1Name: p1.name,
        p0Turns: [...p0.turns],
        p1Turns: [...p1.turns],
        p0Syn: p0.synergy,
        p1Syn: p1.synergy,
        p0Total: s0,
        p1Total: s1,
        hpAfter: [p0.hp, p1.hp],
        winner
      });
    }

    state.round += 1;
    state.phase = 0;
    state.players.forEach(p => {
      p.turns = [0, 0, 0];
      p.synergy = false;
      p.intel = 0;
    });
    save();
    render();
    showToast(msg);
  }

  function renderHistory() {
    const list = document.getElementById("histList");
    if (!state.history.length) {
      list.innerHTML = `<div class="hist-empty">No saved rounds yet. Tap <strong>Save Round</strong> in Squad Battle to record per-turn scores.</div>`;
      return;
    }
    list.innerHTML = state.history.map(h => {
      const res = h.winner === "tie"
        ? "TIE"
        : `${h.winner === 0 ? h.p0Name : h.p1Name} wins`;
      return `<div class="hist-item">
        <div class="hist-top">
          <span>Round ${h.round} · ${esc(res)}</span>
          <span>HP ${h.hpAfter[0]}–${h.hpAfter[1]}</span>
        </div>
        <div class="hist-turns">
          <span style="color:var(--p1)">${esc(h.p0Name)}</span>: ${h.p0Turns.join(" / ")}${h.p0Syn ? " +500" : ""} = <strong>${h.p0Total}</strong>
        </div>
        <div class="hist-turns">
          <span style="color:var(--p2)">${esc(h.p1Name)}</span>: ${h.p1Turns.join(" / ")}${h.p1Syn ? " +500" : ""} = <strong>${h.p1Total}</strong>
        </div>
      </div>`;
    }).join("");
  }

  // Click delegation
  document.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;

    if (btn.dataset.phase !== undefined) {
      state.phase = Number(btn.dataset.phase);
      save();
      render();
    } else if (btn.dataset.add !== undefined && state.phase < 3) {
      pushUndo();
      const pIdx = Number(btn.dataset.p);
      const p = state.players[pIdx];
      p.turns[state.phase] = (Number(p.turns[state.phase]) || 0) + Number(btn.dataset.add);
      save();
      render();
      popScore(pIdx);
    } else if (btn.dataset.clear !== undefined && state.phase < 3) {
      pushUndo();
      const pIdx = Number(btn.dataset.p);
      state.players[pIdx].turns[state.phase] = 0;
      save();
      render();
      popScore(pIdx);
    } else if (btn.dataset.hp !== undefined) {
      pushUndo();
      const p = state.players[Number(btn.dataset.p)];
      p.hp = Math.max(0, Math.min(MAX_HP, p.hp + Number(btn.dataset.hp)));
      save();
      render();
    } else if (btn.dataset.intel !== undefined) {
      pushUndo();
      const p = state.players[Number(btn.dataset.p)];
      p.intel = Math.max(0, (Number(p.intel) || 0) + Number(btn.dataset.intel));
      save();
      render();
    } else if (btn.dataset.syn !== undefined) {
      pushUndo();
      const p = state.players[Number(btn.dataset.syn)];
      p.synergy = !p.synergy;
      save();
      render();
    }
  });

  // Live player rename
  [0, 1].forEach(i => {
    document.getElementById(`name${i}`).addEventListener("input", ev => {
      state.players[i].name = ev.target.value.trim() || `P${i + 1}`;
      save();
      updateStatusBar();
    });
  });

  document.getElementById("btnPrevPhase").addEventListener("click", () => {
    if (state.phase > 0) {
      state.phase -= 1;
      save();
      render();
    }
  });

  document.getElementById("btnNextPhase").addEventListener("click", () => {
    if (state.phase < 3) {
      state.phase += 1;
      save();
      render();
    } else {
      endRound();
    }
  });

  document.getElementById("btnUndo").addEventListener("click", undo);
  document.getElementById("btnRotate").addEventListener("click", () => {
    state.flipped = !state.flipped;
    save();
    render();
    showToast(state.flipped ? "P2 flipped 180°" : "P2 upright");
  });
  document.getElementById("btnReset").addEventListener("click", () => {
    pushUndo();
    const names = [state.players[0].name, state.players[1].name];
    const flipped = state.flipped;
    state = makeInitialState();
    state.players[0].name = names[0];
    state.players[1].name = names[1];
    state.flipped = flipped;
    save();
    render();
    showToast("Match reset");
  });

  // Coin flip modal
  const coinModal = document.getElementById("coinModal");
  const coinText = document.getElementById("coinText");
  function doFlip() {
    coinText.textContent = "...";
    setTimeout(() => { coinText.textContent = Math.random() < 0.5 ? "HEADS" : "TAILS"; }, 260);
  }
  document.getElementById("btnFlip").addEventListener("click", () => {
    coinModal.classList.remove("hidden");
    doFlip();
  });
  document.getElementById("btnDoFlip").addEventListener("click", doFlip);
  document.getElementById("btnCloseCoin").addEventListener("click", () => coinModal.classList.add("hidden"));
  coinModal.addEventListener("click", ev => { if (ev.target === coinModal) coinModal.classList.add("hidden"); });

  // Saved rounds modal
  const histModal = document.getElementById("histModal");
  function closeHist() { histModal.classList.add("hidden"); }
  document.getElementById("btnHistory").addEventListener("click", () => {
    renderHistory();
    histModal.classList.remove("hidden");
  });
  document.getElementById("btnCloseHist").addEventListener("click", closeHist);
  document.getElementById("btnCloseHist2").addEventListener("click", closeHist);
  document.getElementById("btnClearHist").addEventListener("click", () => {
    pushUndo();
    state.history = [];
    save();
    renderHistory();
    render();
  });
  histModal.addEventListener("click", ev => { if (ev.target === histModal) closeHist(); });

  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape") { coinModal.classList.add("hidden"); closeHist(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== "INPUT") { ev.preventDefault(); undo(); }
    }
  });

  render();
})();
