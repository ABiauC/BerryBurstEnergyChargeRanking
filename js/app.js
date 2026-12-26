// =============================================================
//  app.js — 網站介面
// =============================================================
(function () {
  "use strict";
  const D = window.GAME_DATA;
  const C = window.SleepCalc;
  const $ = (sel, el) => (el || document).querySelector(sel);
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const fmt2 = (n) => n.toFixed(2);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SUB_BY_NAME = Object.fromEntries(C.SUBSKILLS.map((s) => [s.name, s]));
  const STORE_KEY = "skillSetRanking.v2";

  // ---- 狀態 ---------------------------------------------------
  const TABS = [
    { id: "chart", label: "🖼️ 技能組合強度表" },
    { id: "hb", label: "🤝 幫手獎勵層數比較" },
    { id: "compare", label: "📊 寶可夢互相比較" },
    { id: "info", label: "📋 寶可夢資訊" },
    { id: "method", label: "📖 計算說明" },
  ];
  const defaults = {
    tab: "chart",
    my: { subs: [], nature: "勤奮" },
    heat: false,
    uiVersion: 2,
    pk: D.pokemon[0].key,
    natures: C.NATURE_ORDER.slice(),
    sizes: [0, 1, 2, 3, 4, 5],
    sortHb: 0,
    compareMode: "best",
    compareSubs: "樹果數量S|幫手獎勵|技能機率提升M",
    compareNature: "自大",
    calibPk: D.pokemon[0].key,
    calibSort: "total",
    settings: JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS)),
    settingsVersion: C.SETTINGS_VERSION,
  };
  let state = load();

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (s) {
        const merged = Object.assign({}, defaults, s);
        merged.settings = s.settingsVersion === C.SETTINGS_VERSION
          ? Object.assign({}, C.DEFAULT_SETTINGS, s.settings || {})
          : JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
        merged.settingsVersion = C.SETTINGS_VERSION;
        if (!D.pokemon.find((p) => p.key === merged.pk)) merged.pk = defaults.pk;
        if (!TABS.find((t) => t.id === merged.tab)) merged.tab = defaults.tab;
        if (s.uiVersion !== defaults.uiVersion) { merged.heat = defaults.heat; merged.uiVersion = defaults.uiVersion; } // 新預設：圖表不上色
        return merged;
      }
    } catch (e) { /* 本機檔案或隱私模式下可能無法使用 localStorage */ }
    return JSON.parse(JSON.stringify(defaults));
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  // 重新繪製時保持捲動位置（避免改設定時畫面跳動）
  function keepScroll(fn) {
    const y = window.scrollY, w = document.querySelector(".chart-wrap"), wl = w ? w.scrollLeft : 0, wt = w ? w.scrollTop : 0;
    fn();
    window.scrollTo(0, y);
    const w2 = document.querySelector(".chart-wrap"); if (w2) { w2.scrollLeft = wl; w2.scrollTop = wt; }
  }
  function set(patch) { Object.assign(state, patch); save(); keepScroll(render); }
  function setSettings(patch) { state.settings = Object.assign({}, state.settings, patch); save(); keepScroll(render); }

  const pkByKey = (k) => D.pokemon.find((p) => p.key === k);

  // ---- 共用片段 -----------------------------------------------
  function chipsHtml(subs) {
    if (!subs.length) return '<span class="muted">（無）</span>';
    return '<span class="chips">' + subs.map((n) => `<span class="chip ${SUB_BY_NAME[n].key}">${esc(n)}</span>`).join("") + "</span>";
  }
  function natHtml(n) { return `<span class="nat">${esc(n)} <small>${esc(C.NATURES[n].effect)}</small></span>`; }
  function stackHtml(r, max) {
    const w = (v) => ((v / max) * 100).toFixed(2) + "%";
    return `<span class="stack" title="樹果 ${fmt(r.berry)} / 食材 ${fmt(r.ing)} / 技能 ${fmt(r.skill)}"><i class="b" style="width:${w(r.berry)}"></i><i class="g" style="width:${w(r.ing)}"></i><i class="s" style="width:${w(r.skill)}"></i></span>`;
  }
  const legendHtml = '<span class="legend"><span style="--c:var(--c-berry)">樹果</span><span style="--c:var(--c-ing)">食材</span><span style="--c:var(--c-skill)">技能</span></span>';
  function segHtml(id, options, current) {
    return `<div class="seg" data-seg="${id}">` + options.map((o) => `<button data-v="${o.v}" class="${String(o.v) === String(current) ? "on" : ""}">${o.label}</button>`).join("") + "</div>";
  }
  const GROUPS = [
    { id: "charge", label: "能量填充" },
    { id: "berry", label: "樹果遽增" },
    { id: "mythical", label: "幻獸" },
  ];
  function pkPickerHtml(id, current) {
    const btn = (p) => `<button class="pk-btn ${p.key === current ? "on" : ""}" data-v="${p.key}"><img src="${esc(p.img)}" alt="">${esc(p.name)}</button>`;
    return `<div class="pk-groups" data-pk="${id}">` + GROUPS.map((g) => {
      const list = D.pokemon.filter((p) => p.group === g.id);
      return list.length ? `<div class="pk-group"><span class="pk-group-lbl">${g.label}</span><div class="pk-picker">${list.map(btn).join("")}</div></div>` : "";
    }).join("") + "</div>";
  }
  // ---- 寶可夢專屬選項：食材組合、隊伍條件 ----------------------
  function ingName(id) { const i = D.ingredients[String(id)]; return i ? i.name : "?"; }
  function ingredientCtlHtml(pk) {
    const cur = C.ingredientSlots(pk, state.settings);
    const choice = (state.settings.ingredientChoice || {})[pk.key] || [];
    const sels = C.SLOT_LEVELS.map((lv, i) => {
      const list = pk.ingredientSlots[lv] || [];
      const c = cur[i];
      if (!c) return "";
      const qtyBox = c.qtyUnknown
        ? ` ×<input type="number" class="qty" min="1" max="20" step="1" data-ingqty="${pk.key}|${i}" value="${c.qty}" title="RaenonX 沒有這個數量，請自行輸入">`
        : "";
      return `<label class="ingsel">Lv${lv} <select data-ing="${pk.key}|${i}">${list.map((o) =>
        `<option value="${o.code}" ${o.code === c.code ? "selected" : ""}>${o.code}・${esc(ingName(o.id))}${o.qty != null ? " ×" + o.qty : ""}</option>`).join("")}</select>${qtyBox}</label>`;
    }).join("");
    const codes = cur.filter(Boolean).map((c) => c.code).join("");
    const changed = choice.length > 0;
    return `<div class="ctl"><span class="lbl">食材組合 <b>${codes}</b>${changed ? ` <a href="#" data-ingreset="${pk.key}">恢復預設</a>` : ""}</span><div class="checks">${sels}</div></div>`;
  }
  function teamCtlHtml(pk) {
    const s = state.settings;
    if (pk.skillId === 37) {
      return `<div class="ctl"><span class="lbl">隊伍中龍屬性數量（含拉帝歐斯）</span>${segHtml("dragonCount", [1, 2, 3, 4, 5].map((v) => ({ v, label: v + " 隻" })), Math.max(s.dragonCount, s.latiasInTeam ? 2 : 1))}</div>
        <div class="ctl"><span class="lbl">&nbsp;</span><label class="toggle"><input type="checkbox" data-set="latiasInTeam" ${s.latiasInTeam ? "checked" : ""}> 其中一隻是拉帝亞斯</label></div>`;
    }
    if (pk.skillId === 21) {
      return `<div class="ctl"><span class="lbl">隊伍中超能力屬性數量（含克雷色利亞）</span>${segHtml("psychicCount", [1, 2, 3, 4, 5].map((v) => ({ v, label: v + " 隻" })), s.psychicCount)}</div>`;
    }
    return "";
  }
  const BERRY_SKILLS = [16, 20, 21, 37];
  function isBerrySkill(pk) { return BERRY_SKILLS.includes(pk.skillId); }
  function favHtml() {
    return `<div class="ctl"><span class="lbl">&nbsp;</span><label class="toggle"><input type="checkbox" data-set="favoriteBerry" ${state.settings.favoriteBerry ? "checked" : ""}> 島嶼喜愛樹果（樹果 ×2）</label></div>`;
  }
  function pkOptionsHtml(pk) {
    const second = teamCtlHtml(pk); // 隊伍條件放第二行（計入隊友樹果只在詳細設定）
    return favHtml() + ingredientCtlHtml(pk) + (second ? `<div class="brk"></div>${second}` : "");
  }

  function rowFilter(r) { return state.natures.includes(r.nature) && state.sizes.includes(r.subs.length); }
  function settingsFor(hb) { return Object.assign({}, state.settings, { hbTeam: hb }); }

  function filtersHtml() {
    return `
      <div class="ctl"><span class="lbl">個性</span><div class="checks" data-checks="natures">
        ${C.NATURE_ORDER.map((n) => `<label><input type="checkbox" value="${n}" ${state.natures.includes(n) ? "checked" : ""}>${n}<small class="muted">${C.NATURES[n].effect}</small></label>`).join("")}
      </div></div>
      <div class="ctl"><span class="lbl">副技能數量</span><div class="checks" data-checks="sizes">
        ${[0, 1, 2, 3, 4, 5].map((n) => `<label><input type="checkbox" value="${n}" ${state.sizes.includes(n) ? "checked" : ""}>${n} 個</label>`).join("")}
      </div></div>`;
  }
  function hbHtml() {
    return `<div class="ctl"><span class="lbl">隊友幫手獎勵層數（不含自己）</span>${segHtml("hb", [0, 1, 2, 3, 4].map((v) => ({ v, label: v + " 層" })), state.settings.hbTeam)}</div>`;
  }

  // ---- 分頁：強度表・找我的寶可夢 ---------------------------------
  let lastSvg = "";
  function chartSubtitle(pk, base) {
    const s = state.settings;
    const codes = C.ingredientSlots(pk, s).filter(Boolean).map((c) => c.code).join("");
    const team = pk.skillId === 37 ? `; 龍屬性 ${Math.max(s.dragonCount, s.latiasInTeam ? 2 : 1)} 隻${s.latiasInTeam ? "（含拉帝亞斯）" : ""}`
      : pk.skillId === 21 ? `; 超能力屬性 ${s.psychicCount} 隻` : "";
    return `LV${s.level}; ${s.favoriteBerry ? "順果" : "非順果"}; 島嶼加成 ${s.islandBonus}%; 技能等級 LV${base.skillLevel}; 幫獎 ${s.hbTeam} 層; 全時最高活力; ${codes} 全邊角料; 睡眠 ${s.sleepHours} 小時${team}${isBerrySkill(pk) ? (s.teammateBerries ? "; 計入隊友樹果" : "; 不計隊友樹果") : ""}`;
  }
  let chartCache = { key: "", node: null };
  function renderChart() {
    const pk = pkByKey(state.pk);
    const natures = C.NATURE_ORDER.filter((n) => state.natures.includes(n));
    $("#controls").innerHTML = `<div class="ctl pk-pick" style="flex-basis:100%">${pkPickerHtml("pk", state.pk)}</div>` + hbHtml() + pkOptionsHtml(pk) + `
      <div class="ctl"><span class="lbl">顯示的個性</span><div class="checks" data-checks="natures">
        ${C.NATURE_ORDER.map((n) => `<label><input type="checkbox" value="${n}" ${state.natures.includes(n) ? "checked" : ""}>${n}<small class="muted">${C.NATURES[n].effect}</small></label>`).join("")}
      </div></div>`;
    const rows = C.rankAll(pk, state.settings, natures);
    const base = C.calc(pk, [], "勤奮", state.settings);
    const selKey = window.SkillChart.keyOf(state.my.subs, state.my.nature);
    // 強度表圖的內容沒變時（只是切換分頁回來），直接沿用上次畫好的圖，不重新產生
    const chartKey = JSON.stringify([pk.key, state.settings, natures, selKey, state.heat]);
    const reuse = chartCache.key === chartKey && chartCache.node;
    if (!reuse) {
      lastSvg = window.SkillChart.buildSVG({
        pk, rows, natures, settings: state.settings, selKey, heat: state.heat,
        subtitle: chartSubtitle(pk, base),
        imgs: { logo: "img/logo/PokemonSleep.png", pk: pk.img, discord: "img/logo/Discord-Symbol-White.png" },
      });
    }
    // 我的寶可夢
    const mine = rows.find((r) => window.SkillChart.keyOf(r.subs, r.nature) === selKey);
    const best = rows[0];
    const top = mine ? (mine.rank / rows.length) * 100 : 0;
    $("#app").innerHTML = `
      <div class="card my-panel">
        <h2>🔍 找我的寶可夢</h2>
        <p class="note">點選你的寶可夢有的副技能，再選個性。也可以直接點下面表格裡的格子。</p>
        <div class="my-row">
          <div class="my-subs">${C.SUBSKILLS.map((x) => `<button class="mysub chip ${x.key} ${state.my.subs.includes(x.name) ? "on" : ""}" data-mysub="${x.name}">${x.name}</button>`).join("")}</div>
          <div class="my-nats">${C.NATURE_ORDER.map((n) => `<button class="mynat ${state.my.nature === n ? "on" : ""}" data-mynat="${n}">${n}<small>${C.NATURES[n].effect}</small></button>`).join("")}</div>
          <button class="plain" data-myclear>清除</button>
        </div>
        ${!natures.includes(state.my.nature) ? `<p class="note">這個個性目前沒有顯示，請在上方勾選。</p>` : mine ? `
        <div class="my-result">
          <div class="big">#${mine.rank}<small> / ${rows.length}</small></div>
          <div><div>${chipsHtml(mine.subs)} ${natHtml(mine.nature)}</div>
            <div class="summary-line" style="margin:6px 0 0">
              <span>總分 <b>${fmt(mine.total)}</b></span><span>前 <b>${top.toFixed(1)}%</b></span>
              <span>是第 1 名的 <b>${((mine.total / best.total) * 100).toFixed(1)}%</b></span>
              <span>樹果 ${fmt(mine.berry)}・食材 ${fmt(mine.ing)}・技能 ${fmt(mine.skill)}</span>
              <span>技能 ${fmt2(mine.skillCount)} 次/天</span></div>
          </div>
        </div>` : ""}
      </div>
      <div class="card">
        <div class="chart-tools">
          <label class="toggle"><input type="checkbox" id="heat" ${state.heat ? "checked" : ""}> 依名次上色</label>
          <span class="muted" style="font-size:13px">金框 = 前 3 名，紅框 = 你選的組合</span>
          <span style="flex:1"></span>
          <button class="plain" data-download="png">⬇️ 下載 PNG</button>
          <button class="plain" data-download="svg">⬇️ 下載 SVG</button>
        </div>
        <div class="chart-wrap">${reuse ? "" : lastSvg}</div>
      </div>`;
    const wrap = document.querySelector(".chart-wrap");
    if (reuse) wrap.appendChild(chartCache.node);
    else chartCache = { key: chartKey, node: wrap.firstElementChild };
  }
  async function downloadChart(kind, btn) {
    const pk = pkByKey(state.pk);
    const name = `${pk.nameEn.replace(/[^A-Za-z0-9]+/g, "_")}_Ranking_HB${state.settings.hbTeam}.${kind}`;
    // 下載用的圖不要紅框
    const clean = lastSvg.replace(/<rect class="sel-box"[^>]*\/>/g, "");
    const old = btn.textContent; btn.textContent = "產生中…"; btn.disabled = true;
    try { kind === "png" ? await window.SkillChart.downloadPNG(clean, name, 2) : await window.SkillChart.downloadSVG(clean, name); }
    catch (err) { alert("下載失敗：" + err.message + "\n（直接開啟 index.html 時，瀏覽器可能不允許讀取圖片；請用網址或本機伺服器開啟）"); }
    finally { btn.textContent = old; btn.disabled = false; }
  }

  // ---- 分頁：幫手獎勵層數比較 ------------------------------------
  let hbToken = 0;
  function renderHb() {
    const pk = pkByKey(state.pk);
    $("#controls").innerHTML = `<div class="ctl pk-pick" style="flex-basis:100%">${pkPickerHtml("pk", state.pk)}</div>` + pkOptionsHtml(pk) + filtersHtml();
    const HB = [0, 1, 2, 3, 4];
    const byHb = HB.map((h) => {
      const rows = C.rankAll(pk, settingsFor(h)).filter(rowFilter);
      const map = new Map();
      rows.forEach((r, i) => map.set(r.subs.join("|") + "#" + r.nature, { rank: i + 1, total: r.total }));
      return { rows, map, max: rows.length ? rows[0].total : 1 };
    });
    const sortH = state.sortHb;
    const list = byHb[sortH].rows;
    const cell = (h, key) => {
      const v = byHb[h].map.get(key);
      const r0 = byHb[0].map.get(key).rank;
      const d = r0 - v.rank;
      const arrow = h === 0 || d === 0 ? "" : d > 0 ? `<span class="up">▲${d}</span>` : `<span class="down">▼${-d}</span>`;
      return `<td class="heat ${h === sortH ? "sorted-col" : ""}"><b>${v.rank}</b> ${arrow}<br><span class="pct">${fmt(v.total)}</span></td>`;
    };
    const rowHtml = (r) => {
      const key = r.subs.join("|") + "#" + r.nature;
      const gain = byHb[4].map.get(key).total / byHb[0].map.get(key).total - 1;
      return `<tr><td class="l">${chipsHtml(r.subs)}</td><td class="l">${natHtml(r.nature)}</td>${HB.map((h) => cell(h, key)).join("")}<td class="pct">+${(gain * 100).toFixed(1)}%</td></tr>`;
    };
    // 先畫到目前畫面位置所需的列數（重新繪製時捲動位置才不會跳掉），其餘分批補上
    const first = Math.min(list.length, Math.max(40, Math.ceil((window.scrollY + window.innerHeight) / 45) + 10));
    $("#app").innerHTML = `
      <div class="card">
        <h2>${esc(pk.name)} — 幫手獎勵 0～4 層的排名變化</h2>
        <p class="note">每一欄是「隊友帶的幫手獎勵層數」。自己身上有幫手獎勵時會再多 1 層（最多 5 層）。▲▼ 表示與 0 層相比的名次變化。點欄位標題可以改用該層數排序。</p>
        <table>
          <thead><tr><th class="l">副技能</th><th class="l">個性</th>
            ${HB.map((h) => `<th class="sortable ${h === sortH ? "sorted" : ""}" data-sorthb="${h}">${h} 層<br><span class="pct">名次 / 分數</span></th>`).join("")}
            <th>0→4 層增加</th></tr></thead>
          <tbody id="hb-body">${list.slice(0, first).map(rowHtml).join("")}</tbody>
        </table>
      </div>`;
    // 其餘的列分批補上：畫面先出現，不用等整張表（約 1 萬個元素）
    const token = ++hbToken;
    let i = first;
    const step = () => {
      if (token !== hbToken || state.tab !== "hb") return; // 已切換頁面或重新繪製
      const body = document.getElementById("hb-body"); if (!body) return;
      body.insertAdjacentHTML("beforeend", list.slice(i, i + 60).map(rowHtml).join(""));
      i += 60;
      if (i < list.length) requestAnimationFrame(step);
    };
    if (i < list.length) requestAnimationFrame(step);
  }

  // ---- 分頁：寶可夢互相比較 --------------------------------------
  // 兩張「分數 vs 名次」折線圖：能量填充類、樹果遽增類（幻獸依技能分到各自的圖）
  // 顏色依寶可夢固定（不依名次），用預設 8 色分類色盤；同色的夢幻兩種版本用實線 / 虛線區分
  const CHARGE_ORDER = ["ampharos", "espeon", "sudowoodo", "noivern", "golduck", "mewtwo", "darkrai", "mew_ss", "mew_sm"];
  const BERRY_ORDER = ["braviary", "sceptile", "infernape", "mimikyu", "latios", "cresselia", "mew_bb"];
  const SERIES_STYLE = {
    ampharos: [1], espeon: [2], sudowoodo: [3], noivern: [4], golduck: [5], mewtwo: [6], darkrai: [7], mew_ss: [8], mew_sm: [8, "6 4"],
    braviary: [1], sceptile: [2], infernape: [3], mimikyu: [4], latios: [5], cresselia: [6], mew_bb: [7],
  };
  const lcData = {};
  let lcFocus = {}; // chartId -> pk key 強調
  function niceTicks(min, max, n) {
    const step0 = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= step0);
    const t = []; for (let v = Math.floor(min / step) * step; v < max + step - 1e-9; v += step) t.push(v);
    return t; // 第一格 ≤ 最小值、最後一格 ≥ 最大值
  }
  function lineChartHtml(id, title, keys) {
    const series = keys.map(pkByKey).filter(Boolean).map((pk) => {
      const rows = C.rankAll(pk, state.settings).filter(rowFilter);
      const [slot, dash] = SERIES_STYLE[pk.key] || [1];
      return { pk, rows, color: `var(--s${slot})`, dash };
    }).filter((x) => x.rows.length);
    if (!series.length) return "";
    const N = Math.max(...series.map((x) => x.rows.length));
    const all = series.flatMap((x) => x.rows.map((r) => r.total));
    const yMin = Math.min(...all), yMax = Math.max(...all);
    const ticks = niceTicks(yMin, yMax, 5);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const W = 960, H = 400, L = 76, R = 16, T = 14, B = 42;
    const X = (rank) => L + ((rank - 1) / Math.max(1, N - 1)) * (W - L - R);
    const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const xt = niceTicks(1, N, 6).filter((v) => v >= 1 && v <= N);
    if (xt[0] !== 1) xt.unshift(1);
    const focus = lcFocus[id];
    lcData[id] = { N, series, L, R, W, X, Y, T, B, H };
    const paths = series.map((x) => {
      const d = x.rows.map((r, i) => `${i ? "L" : "M"}${X(i + 1).toFixed(1)},${Y(r.total).toFixed(1)}`).join("");
      const dim = focus && focus !== x.pk.key;
      return `<path d="${d}" fill="none" stroke="${x.color}" stroke-width="${focus === x.pk.key ? 3 : 2}" ${x.dash ? `stroke-dasharray="${x.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round" opacity="${dim ? 0.18 : 1}"/>`;
    }).join("");
    const svg = `<svg class="lc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
      ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="lc-grid"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end" class="lc-tick">${fmt(t)}</text>`).join("")}
      ${xt.map((t) => `<text x="${X(t)}" y="${H - B + 18}" text-anchor="middle" class="lc-tick">${t}</text>`).join("")}
      <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="lc-axis">名次（各寶可夢自己的組合由高到低排列）</text>
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="lc-base"/>
      ${paths}
      <line class="lc-cross" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/>
      <rect class="lc-hit" data-lc="${id}" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
    </svg>`;
    const legend = series.map((x) => `<button class="lc-leg ${focus === x.pk.key ? "on" : ""}" data-lcfocus="${id}|${x.pk.key}"><svg width="26" height="10"><line x1="1" x2="25" y1="5" y2="5" stroke="${x.color}" stroke-width="3" ${x.dash ? `stroke-dasharray="${x.dash.replace(" ", " ")}"` : ""} stroke-linecap="round"/></svg>${esc(x.pk.name)}</button>`).join("");
    const pick = [1, 10, 50, 100].filter((k) => k <= N);
    const table = `<table class="lc-table"><thead><tr><th class="l">寶可夢</th><th class="l">第 1 名組合</th>${pick.map((k) => `<th>第 ${k} 名</th>`).join("")}<th>中位數</th></tr></thead><tbody>
      ${series.slice().sort((a, b) => b.rows[0].total - a.rows[0].total).map((x) => `<tr><td class="l"><span class="sw" style="background:${x.color}"></span>${esc(x.pk.name)}</td><td class="l">${chipsHtml(x.rows[0].subs)} ${natHtml(x.rows[0].nature)}</td>
        ${pick.map((k) => `<td>${x.rows[k - 1] ? fmt(x.rows[k - 1].total) : "–"}</td>`).join("")}<td>${fmt(x.rows[Math.floor(x.rows.length / 2)].total)}</td></tr>`).join("")}
    </tbody></table>`;
    return `<div class="card">
      <h2>${esc(title)}</h2>
      <p class="note">每條線是一隻寶可夢：把它所有副技能 × 個性組合依每日總分由高到低排好，橫軸是名次、縱軸是分數。點圖例可以強調某一隻；滑過圖表看各名次的分數。</p>
      <div class="lc-legend">${legend}</div>
      <div class="lc-wrap">${svg}<div class="lc-tip" style="display:none"></div></div>
      <details class="lc-details"><summary>表格</summary>${table}</details>
    </div>`;
  }
  function renderCompare() {
    $("#controls").innerHTML = hbHtml() + favHtml() + filtersHtml();
    const hb = state.settings.hbTeam;
    $("#app").innerHTML =
      lineChartHtml("charge", `能量填充類 — 分數 vs 名次（隊友幫獎 ${hb} 層）`, CHARGE_ORDER) +
      lineChartHtml("berry", `樹果遽增類 — 分數 vs 名次（隊友幫獎 ${hb} 層）`, BERRY_ORDER);
  }
  // 滑鼠十字線 + 提示
  document.addEventListener("mousemove", (e) => {
    const hit = e.target.closest && e.target.closest(".lc-hit");
    document.querySelectorAll(".lc-wrap").forEach((w) => {
      if (hit && w.contains(hit)) return;
      w.querySelector(".lc-tip").style.display = "none";
      w.querySelector(".lc-cross").style.display = "none";
    });
    if (!hit) return;
    const d = lcData[hit.dataset.lc]; if (!d) return;
    const svg = hit.ownerSVGElement, pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const rank = Math.min(d.N, Math.max(1, Math.round(1 + ((p.x - d.L) / (d.W - d.L - d.R)) * (d.N - 1))));
    const wrap = svg.parentElement, cross = svg.querySelector(".lc-cross"), tip = wrap.querySelector(".lc-tip");
    cross.setAttribute("x1", d.X(rank)); cross.setAttribute("x2", d.X(rank)); cross.style.display = "";
    const items = d.series.map((x) => ({ x, r: x.rows[rank - 1] })).filter((o) => o.r).sort((a, b) => b.r.total - a.r.total);
    tip.innerHTML = `<b>第 ${rank} 名</b>` + items.map((o) => `<div><span class="sw" style="background:${o.x.color}"></span>${esc(o.x.pk.name)}<span class="v">${fmt(o.r.total)}</span></div>`).join("");
    tip.style.display = "";
    const box = wrap.getBoundingClientRect(), left = e.clientX - box.left;
    tip.style.left = (left > box.width / 2 ? left - tip.offsetWidth - 14 : left + 14) + "px";
    tip.style.top = Math.max(0, e.clientY - box.top - 20) + "px";
  });

  // ---- 分頁：計算說明 ------------------------------------------
  // ---- 分頁：寶可夢資訊 ------------------------------------------
  let infoSort = { k: null, dir: -1 };
  const GROUP_NAME = { charge: "能量填充", berry: "樹果遽增", mythical: "幻獸" };
  function renderInfo() {
    $("#controls").innerHTML = "";
    const s = state.settings;
    const rows = D.pokemon.map((pk, idx) => {
      const r = C.calc(pk, [], "勤奮", Object.assign({}, s, { hbTeam: 0 }));
      const berry = D.berries[String(pk.berryId || pk.berry)] || {};
      const rate = pk.skillPct * (pk.skillRateMult || 1);
      return {
        pk, idx, r, berryName: berry.name || "?",
        group: ["charge", "berry", "mythical"].indexOf(pk.group),
        baseFreq: pk.baseFreq, interval: r.interval, helps: r.helps,
        skillPct: rate, ingPct: pk.ingSplit * 100, pity: pk.pity,
        carry: r.carry, berryCount: pk.berryCount, berryEnergy: r.berryEnergy,
        skillCount: r.skillCount, skillLevel: r.skillLevel, evo: pk.evoStage,
      };
    });
    const order = GROUPS.flatMap((g) => D.pokemon.filter((p) => p.group === g.id).map((p) => p.key)); // 和選擇區相同順序
    rows.forEach((x) => (x.idx = order.indexOf(x.pk.key)));
    rows.sort((a, b) => (infoSort.k ? (a[infoSort.k] - b[infoSort.k]) * infoSort.dir : 0) || a.idx - b.idx);
    const cols = [
      { k: "baseFreq", label: "基礎幫忙間隔", unit: "秒", f: (v) => fmt(v) },
      { k: "interval", label: "實際間隔", unit: "秒", f: (v) => v.toFixed(1) },
      { k: "helps", label: "每日幫忙", unit: "次", f: (v) => v.toFixed(1) },
      { k: "skillPct", label: "技能發動率", unit: "", f: (v) => v.toFixed(1) + "%" },
      { k: "ingPct", label: "食材機率", unit: "", f: (v) => v.toFixed(1) + "%" },
      { k: "pity", label: "保底次數", unit: "次", f: (v) => v || "–" },
      { k: "carry", label: "持有上限", unit: "個", f: (v) => v },
      { k: "berryCount", label: "每次樹果", unit: "個", f: (v) => v },
      { k: "skillCount", label: "每日技能", unit: "次", f: (v) => fmt2(v) },
    ];
    const berryCol = { k: "berryEnergy", label: "樹果能量", unit: "", f: (v) => fmt(v) };
    const th = (c) => `<th class="sortable ${infoSort.k === c.k ? "sorted" : ""}" data-infosort="${c.k}">${c.label}${infoSort.k === c.k ? (infoSort.dir < 0 ? " ▼" : " ▲") : ""}<br><span class="pct">${c.unit}</span></th>`;
    const ingCell = (pk, lv) => ((pk.ingredientSlots && pk.ingredientSlots[lv]) || []).map((o) => `${o.code}・${esc(ingName(o.id))} ×${o.qty != null ? o.qty : "?"}`).join("<br>");
    $("#app").innerHTML = `
      <div class="card">
        <h2>寶可夢資訊</h2>
        <p class="note">計算用的基礎數值。「樹果能量、實際間隔、每日幫忙、每日技能」依目前的詳細設定（Lv${s.level}、睡眠 ${s.sleepHours} 小時、全時最高活力），以勤奮、無副技能、幫獎 0 層計算。點欄位標題可以排序，再點一次反向，第三次恢復原本順序。</p>
        <div class="table-wrap"><table class="info-table">
          <thead><tr><th class="l sortable ${infoSort.k === "group" ? "sorted" : ""}" data-infosort="group">寶可夢</th><th class="l">主技能</th>${th(berryCol)}${cols.map(th).join("")}</tr></thead>
          <tbody>${rows.map((x) => `<tr>
            <td class="l"><span class="nm"><img src="${esc(x.pk.img)}" alt="" class="info-img">${esc(x.pk.name)}</span></td>
            <td class="l" title="${esc(x.r.skillDesc)}">${esc(D.skills[String(x.pk.skillId)].name.replace(/\s*\(.*?\)\s*$/, ""))}<br><span class="pct">Lv${x.skillLevel}</span></td>
            <td>${berryCol.f(x.berryEnergy)}</td>
            ${cols.map((c) => `<td>${c.f(x[c.k])}</td>`).join("")}</tr>`).join("")}</tbody>
        </table></div>
        <p class="note">夢幻的技能發動率已依技能種類換算（能量填充S ×1.6、能量填充M ×1、樹果遽增 ×0.711）。持有上限 = 基礎持有上限 + 每進化一次 +5。</p>
      </div>
      <div class="card">
        <h2>食材</h2>
        <div class="table-wrap"><table class="info-table">
          <thead><tr><th class="l">寶可夢</th><th class="l">Lv1</th><th class="l">Lv30</th><th class="l">Lv60</th></tr></thead>
          <tbody>${rows.map((x) => `<tr><td class="l"><span class="nm"><img src="${esc(x.pk.img)}" alt="" class="info-img">${esc(x.pk.name)}</span></td>
            <td class="l">${ingCell(x.pk, "1")}</td><td class="l">${ingCell(x.pk, "30")}</td><td class="l">${ingCell(x.pk, "60")}</td></tr>`).join("")}</tbody>
        </table></div>
      </div>`;
  }

  function renderMethod() {
    $("#controls").innerHTML = "";
    const s = state.settings;
    $("#app").innerHTML = `
      <div class="card method">
        <h2>計算方式</h2>
        <p class="note">以「一天 24 小時的期望值」計算，不做隨機模擬。標「校正」的參數是用 RaenonX 的舊掃描結果反推，可以在「計算設定」修改。</p>
        <h3>1. 幫忙間隔</h3>
        <pre>間隔(秒) = 基礎間隔 × (1 − 0.002 × (等級 − 1)) × 個性速度 × (1 − 速度加成) × 活力倍率
速度加成 = 幫忙速度S 7% + 幫忙速度M 14% + 5% × 幫手獎勵層數，上限 ${s.speedCap * 100}%
個性速度：速↑ ×0.9、速↓ ×1.075　　活力倍率（全時最高活力）= ${s.energyMult}
幫手獎勵：每層固定 +5% 幫忙速度</pre>
        <h3>2. 一天的幫忙次數</h3>
        <pre>清醒幫忙 = ${24 - s.sleepHours} 小時 × 3600 ÷ 間隔
睡眠幫忙 = ${s.sleepHours} 小時 × 3600 ÷ 間隔</pre>
        <h3>3. 睡眠中的包包</h3>
        <pre>持有上限 = 寶可夢基礎上限 + ${s.carryPerEvo} × 進化次數${s.carryBonus ? " + " + s.carryBonus : ""}
每次幫忙平均物品數 = (1 − 食材機率) × 樹果個數 + 食材機率 × 平均食材個數
包包滿之前的睡眠幫忙 = min(睡眠幫忙, 持有上限 ÷ 每次物品數)
包包滿了以後：${s.overflowToBerry ? "幫忙只算樹果" : "幫忙不算"}；${s.skillStopsWhenFull ? "不再判定技能" : "仍會判定技能"}</pre>
        <h3>4. 樹果與食材分數</h3>
        <pre>樹果分 = 樹果幫忙次數 × 樹果個數(樹果數量S +1) × 樹果能量(等級) × (1 + 島嶼加成)
食材分 = 食材幫忙次數 × 已解鎖欄位的平均食材能量 × (1 + 島嶼加成) × ${s.ingredientMult}　（全邊角料）</pre>
        <h3>5. 技能次數</h3>
        <pre>技能機率 p = 基礎機率 × (1 + 技能機率提升S 18% + 技能機率提升M 36%) × 個性(技↑ ×1.2、技↓ ×0.8)　※ EXP 不影響每日能量
保底：連續 N 次幫忙沒發動，下一次必定發動（N = RaenonX 圖鑑的 Pity Proc Help Count，每隻不同）${s.usePity ? "" : "　※ 目前已關閉"}
清醒：每次幫忙以機率 p（或保底）發動
睡眠：包包滿之前的幫忙會判定技能，最多存 ${s.sleepSkillCap} 次（技能型、全能型相同）
以「距離上次發動的幫忙次數」為狀態，一次一次幫忙推算機率（馬可夫鏈），連續算幾天取穩定後的一天</pre>
        <h3>6. 技能分數 = 技能次數 × 每次價值 × (1 + 島嶼加成)</h3>
        <ul>
          <li><b>能量填充M / 夢魘</b>：固定能量</li>
          <li><b>精神擊破</b>：固定能量 + 樹果領域（每次發動超能力樹果 +x%，一週內累積到上限 24%，取一週平均加到自己的樹果分）</li>
          <li><b>能量填充S（隨機）</b>：範圍平均值</li>
          <li><b>樹果遽增</b>：自己的樹果數${s.teammateBerries ? ` + 隊友樹果數 × ${s.teammates} 位` : ""} × 自己的樹果能量（給隊友的樹果${s.teammateBerries ? "以自己的樹果能量計算" : "目前不計入"}）</li>
          <li><b>畫皮</b>：同上；大成功（×3）一天最多一次</li>
          <li><b>新月祈禱</b>：依隊伍中超能力屬性數量（目前 ${s.psychicCount} 隻）給樹果（活力回復不計算）</li>
          <li><b>流星群</b>：依隊伍中龍屬性數量（目前 ${s.dragonCount} 隻）給樹果${s.latiasInTeam ? " + 拉帝亞斯額外樹果" : ""}</li>
          <li><b>夢幻 十項全能</b>：分成三個版本（能量填充S ×1.6 機率、能量填充M ×1、樹果遽增 ×0.711）</li>
        </ul>
      </div>`;
  }

  // ---- 設定面板 -----------------------------------------------
  const SETTING_FIELDS = [
    { k: "level", label: "寶可夢等級", type: "number", min: 1, max: 100, step: 1 },
    { k: "islandBonus", label: "島嶼加成 %", type: "number", min: 0, max: 200, step: 1 },
    { k: "sleepHours", label: "睡眠時數", type: "number", min: 0, max: 24, step: 0.25 },
    { k: "energyMult", label: "滿活力間隔倍率", type: "number", min: 0.3, max: 1, step: 0.0025, hint: "校正值；遊戲研究常見 0.45" },
    { k: "ingredientMult", label: "食材能量倍率", type: "number", min: 0, max: 3, step: 0.01, hint: "1 = 食材本身的能量" },
    { k: "carryBonus", label: "持有上限額外加成", type: "number", min: 0, max: 100, step: 1 },
    { k: "overflowToBerry", label: "包包滿後幫忙只算樹果", type: "bool" },
    { k: "skillStopsWhenFull", label: "包包滿後不再判定技能", type: "bool" },
    { k: "usePity", label: "技能保底", type: "bool" },
    { k: "sleepSkillCap", label: "睡眠中技能最多存幾次", type: "number", min: 0, max: 10, step: 1 },
    { k: "teammateBerries", label: "樹果遽增計入給隊友的樹果", type: "bool", hint: "隊友的樹果用自己的樹果能量估計" },
    { k: "teammates", label: "隊友人數", type: "number", min: 0, max: 4, step: 1 },
    { k: "dragonCount", label: "拉帝歐斯：隊伍中龍屬性數量（含自己）", type: "number", min: 1, max: 5, step: 1 },
    { k: "latiasInTeam", label: "拉帝歐斯：其中一隻是拉帝亞斯", type: "bool" },
    { k: "psychicCount", label: "克雷色利亞：隊伍中超能力屬性數量（含自己）", type: "number", min: 1, max: 5, step: 1 },
  ];
  function renderSettings() {
    const s = state.settings;
    const skillLv = D.pokemon.map((pk) => {
      const max = D.skills[String(pk.skillId)].maxLevel;
      const cur = (s.skillLevelOverride || {})[pk.key] || pk.defaultSkillLevel;
      return `<label>${esc(pk.name)} <select data-skilllv="${pk.key}">${Array.from({ length: max }, (_, i) => i + 1).map((l) => `<option ${l === cur ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
    }).join("");
    $("#settings").innerHTML = SETTING_FIELDS.map((f) => `
      <div class="ctl">${f.type === "bool"
        ? `<label><input type="checkbox" data-set="${f.k}" ${s[f.k] ? "checked" : ""}> ${f.label}</label>`
        : `<span class="lbl">${f.label}</span><input type="number" data-set="${f.k}" value="${s[f.k]}" min="${f.min}" max="${f.max}" step="${f.step}">`}
        ${f.hint ? `<span class="hint">${f.hint}</span>` : ""}</div>`).join("") + `
      <div class="ctl full"><span class="lbl">技能等級</span><div class="checks">${skillLv}</div></div>
      <div class="ctl full"><div><button class="plain" id="resetSettings">恢復預設設定</button></div></div>`;
  }

  // ---- 主繪製 -------------------------------------------------
  function render() {
    $("#tabs").innerHTML = TABS.map((t) => `<button class="tab" role="tab" data-tab="${t.id}" aria-selected="${t.id === state.tab}">${t.label}</button>`).join("");
    ({ chart: renderChart, hb: renderHb, compare: renderCompare, info: renderInfo, method: renderMethod }[state.tab] || renderChart)();
    const ctl = $("#controls"); // 把選擇區包成一張卡片，和底下的設定區分開
    const pick = ctl.querySelector(".pk-pick");
    if (pick) pick.remove();
    const rest = ctl.innerHTML.trim();
    ctl.innerHTML = (pick ? `<div class="card ctl-card">${pick.outerHTML}</div>` : "") +
      (rest ? `<div class="calc-set"><div class="sec-title">⚙️ 計算設定</div><div class="calc-body">${rest}</div></div>` : "");
    renderSettings();
    $("#updated").textContent = `遊戲資料更新：${D.updated}`;
  }

  // ---- 事件 ---------------------------------------------------
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) return set({ tab: t.dataset.tab });
    const segBtn = e.target.closest("[data-seg] button");
    if (segBtn) {
      const id = segBtn.parentElement.dataset.seg, v = segBtn.dataset.v;
      if (id === "hb") return setSettings({ hbTeam: Number(v) });
      if (id === "dragonCount" || id === "psychicCount") return setSettings({ [id]: Number(v) });
      return set({ [id]: v });
    }
    const pkBtn = e.target.closest("[data-pk] button");
    if (pkBtn) return set({ [pkBtn.closest("[data-pk]").dataset.pk]: pkBtn.dataset.v });
    const is = e.target.closest("[data-infosort]");
    if (is) {
      const k = is.dataset.infosort;
      if (infoSort.k !== k) infoSort = { k, dir: k === "group" ? 1 : -1 };
      else if (infoSort.dir === (k === "group" ? 1 : -1)) infoSort.dir *= -1;
      else infoSort = { k: null, dir: -1 };
      return keepScroll(render);
    }
    const sh = e.target.closest("[data-sorthb]");
    if (sh) return set({ sortHb: Number(sh.dataset.sorthb) });
    const ir = e.target.closest("[data-ingreset]");
    if (ir) {
      e.preventDefault();
      const o = Object.assign({}, state.settings.ingredientChoice); delete o[ir.dataset.ingreset];
      return setSettings({ ingredientChoice: o });
    }
    const ms = e.target.closest("[data-mysub]");
    if (ms) {
      const n = ms.dataset.mysub, cur = state.my.subs;
      const subs = cur.includes(n) ? cur.filter((x) => x !== n) : cur.length >= 5 ? cur : cur.concat(n);
      return set({ my: Object.assign({}, state.my, { subs }) });
    }
    const mn = e.target.closest("[data-mynat]");
    if (mn) { return set({ my: Object.assign({}, state.my, { nature: mn.dataset.mynat }) }); }
    if (e.target.closest("[data-myclear]")) return set({ my: { subs: [], nature: "勤奮" } });
    const cell = e.target.closest("g.cell");
    if (cell) {
      const [subsStr, nature] = cell.dataset.key.split("#");
      return set({ my: { subs: subsStr ? subsStr.split("|") : [], nature } });
    }
    const dl = e.target.closest("[data-download]");
    if (dl) return downloadChart(dl.dataset.download, dl);
    const lf = e.target.closest("[data-lcfocus]");
    if (lf) { const [id, k] = lf.dataset.lcfocus.split("|"); lcFocus[id] = lcFocus[id] === k ? null : k; return keepScroll(render); }
    if (e.target.id === "resetSettings") return set({ settings: JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS)) });
  });
  document.addEventListener("change", (e) => {
    const box = e.target.closest("[data-checks]");
    if (box) {
      const vals = Array.from(box.querySelectorAll("input:checked")).map((i) => i.value);
      const key = box.dataset.checks;
      return set({ [key]: key === "sizes" ? vals.map(Number) : vals });
    }
    if (e.target.dataset.ing || e.target.dataset.ingqty) {
      const [key, idx] = (e.target.dataset.ing || e.target.dataset.ingqty).split("|");
      const pk = pkByKey(key);
      const cur = C.ingredientSlots(pk, state.settings).map((c) => (c ? { code: c.code, qty: c.qtyUnknown ? c.qty : undefined } : {}));
      if (e.target.dataset.ing) cur[idx] = { code: e.target.value, qty: cur[idx].qty };
      else { const q = Number(e.target.value); if (!(q > 0)) return; cur[idx].qty = q; }
      return setSettings({ ingredientChoice: Object.assign({}, state.settings.ingredientChoice, { [key]: cur }) });
    }
    if (e.target.id === "myNature") return set({ my: Object.assign({}, state.my, { nature: e.target.value }) });
    if (e.target.id === "heat") return set({ heat: e.target.checked });
    const sk = e.target.dataset.skilllv;
    if (sk) {
      const o = Object.assign({}, state.settings.skillLevelOverride || {}, { [sk]: Number(e.target.value) });
      return setSettings({ skillLevelOverride: o });
    }
    const k = e.target.dataset.set;
    if (k) {
      const v = e.target.type === "checkbox" ? e.target.checked : Number(e.target.value);
      if (e.target.type !== "checkbox" && !isFinite(v)) return;
      return setSettings({ [k]: v });
    }
  });

  render();

  // 背景預先計算：瀏覽器閒置時，一次算一隻寶可夢，先把「寶可夢互相比較」需要的結果放進快取，
  // 第一次打開那一頁時就不用等。設定改變後會重新排隊。
  const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 50));
  let warmKey = "", warmQueue = [];
  function warmTick(deadline) {
    while (warmQueue.length && deadline.timeRemaining() > 4) {
      const job = warmQueue.shift();
      C.rankAll(job.pk, job.settings);
    }
    if (warmQueue.length) idle(warmTick);
  }
  function warmup() {
    const base = Object.assign({}, state.settings, { hbTeam: 0 });
    const key = JSON.stringify(base);
    if (key === warmKey) return;
    const running = warmQueue.length > 0;
    warmKey = key;
    // 先算目前的幫獎層數，再算其他層數（切換幫獎層數時就不用等）
    const cur = state.settings.hbTeam || 0;
    const layers = [cur, 0, 1, 2, 3, 4].filter((v, i, a) => a.indexOf(v) === i);
    warmQueue = [];
    for (const hb of layers) {
      const st = Object.assign({}, state.settings, { hbTeam: hb });
      for (const pk of D.pokemon) warmQueue.push({ pk, settings: st });
    }
    if (!running) idle(warmTick);
  }
  const _render = render;
  render = function () { _render(); warmup(); };
  warmup();
})();
