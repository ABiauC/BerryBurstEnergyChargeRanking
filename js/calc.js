// =============================================================
//  calc.js — 每日能量（分數）計算引擎
//  一隻寶可夢 + 副技能組合 + 個性 + 設定  →  樹果 / 食材 / 技能 分數
//
//  模型說明請看網站「計算說明」分頁，或 README.md。
//  所有可調整的參數都在 DEFAULT_SETTINGS，網站上也可以直接改。
// =============================================================
(function () {
  "use strict";

  // ---- 副技能 ------------------------------------------------
  const SUBSKILLS = [
    { key: "BFS", name: "樹果數量S", short: "樹S" },
    { key: "HB", name: "幫手獎勵", short: "幫獎" },
    { key: "HSS", name: "幫忙速度S", short: "速S" },
    { key: "HSM", name: "幫忙速度M", short: "速M" },
    { key: "STS", name: "技能機率提升S", short: "技S" },
    { key: "STM", name: "技能機率提升M", short: "技M" },
  ];
  const SUB_EFFECT = {
    樹果數量S: { berry: 1 },
    幫手獎勵: { hb: 1 },
    幫忙速度S: { speed: 0.07 },
    幫忙速度M: { speed: 0.14 },
    技能機率提升S: { skill: 0.18 },
    技能機率提升M: { skill: 0.36 },
  };

  // ---- 個性（技能型會用到的 7 種；EXP 不影響每日能量）-------------
  // speed: 幫忙間隔倍率（越小越快；速↑ ×0.9、速↓ ×1.075，依 RaenonX 校正）  skill: 技能機率倍率  mark: 強度表的列標籤
  const NATURES = {
    勇敢: { speed: 0.9, skill: 1.0, effect: "速↑ EXP↓", mark: "▲速" },
    自大: { speed: 1.0, skill: 1.2, effect: "技↑ EXP↓", mark: "▲技" },
    頑皮: { speed: 0.9, skill: 0.8, effect: "速↑ 技↓", mark: "▲速▼技" },
    溫和: { speed: 1.075, skill: 1.2, effect: "技↑ 速↓", mark: "▲技▼速" },
    膽小: { speed: 1.075, skill: 1.0, effect: "EXP↑ 速↓", mark: "▼速" },
    天真: { speed: 1.0, skill: 0.8, effect: "EXP↑ 技↓", mark: "▼技" },
    勤奮: { speed: 1.0, skill: 1.0, effect: "無加減", mark: "/" },
  };
  const NATURE_ORDER = ["勇敢", "自大", "頑皮", "溫和", "膽小", "天真", "勤奮"];

  // ---- 預設設定 ----------------------------------------------
  // 標「校正」的值是用以前 RaenonX 的掃描結果反推出來的，之後可以慢慢調。
  // 改了預設值時，把版本號也改掉，使用者瀏覽器裡存的舊設定就會被重設
  const SETTINGS_VERSION = "2026-12-28b";
  const DEFAULT_SETTINGS = {
    level: 80,               // 寶可夢等級
    hbTeam: 0,               // 隊友帶的幫手獎勵層數（0–4），自己有幫獎會再 +1
    islandBonus: 95,         // 島嶼加成 %
    favoriteBerry: false,    // 是否為島嶼喜愛樹果（樹果 ×2）
    sleepHours: 8.5,         // 睡眠時數（21:30–6:00 = 8.5 小時）
    energyMult: 0.45,        // 滿活力的幫忙間隔倍率（遊戲研究值 0.45）
    speedCap: 0.35,          // 幫忙速度加成上限 35%
    carryBonus: 0,           // 持有上限額外加成
    carryPerEvo: 5,          // 每進化一次 +5 持有上限
    overflowToBerry: true,   // 睡眠中包包滿了以後，幫忙只算樹果（校正）
    skillStopsWhenFull: true,// 包包滿了以後不再判定技能（校正）
    sleepSkillCap: 2,        // 睡眠中最多存幾次技能（技能型、全能型都是 2）
    ingredientMult: 1,       // 食材能量倍率（1 = 食材本身的能量；RaenonX 可能含料理加成，約高 18%）
    teammates: 4,            // 樹果遽增類技能：隊伍中拿到樹果的隊友人數（5 隻隊伍 = 自己 + 4 位隊友）
    teammateBerries: true,   // 樹果遽增類技能：是否計入給隊友的樹果（以自己的樹果能量計算）
    dragonCount: 5,          // 流星群（拉帝歐斯）：隊伍中龍屬性寶可夢數量，含自己（1–5）；5 = 與 RaenonX 相同
    latiasInTeam: false,     // 流星群：其中一隻是拉帝亞斯
    psychicCount: 1,         // 新月祈禱（克雷色利亞）：隊伍中超能力屬性寶可夢數量，含自己（1–5）
    usePity: true,           // 技能保底
    pityCountsWhenStored: true, // 睡眠中技能存滿後，保底計數是否繼續累積
    skillLevelOverride: {},  // { key: level }，沒填就用每隻寶可夢的預設技能等級
    ingredientChoice: {},    // { key: [{code, qty?}, {code, qty?}, {code, qty?}] }（Lv1 / Lv30 / Lv60），沒填就用預設（多為 AAA）
  };

  // ---- 副技能組合（6 種副技能任選 0–5 個 = 63 組）--------------
  function allCombos() {
    const names = SUBSKILLS.map((s) => s.name);
    const out = [];
    for (let size = 0; size <= 5; size++) {
      (function rec(start, cur) {
        if (cur.length === size) { out.push(cur.slice()); return; }
        for (let i = start; i < names.length; i++) { cur.push(names[i]); rec(i + 1, cur); cur.pop(); }
      })(0, []);
    }
    return out; // 1 + 6 + 15 + 20 + 15 + 6 = 63
  }

  // ---- 小工具 -------------------------------------------------
  // X ~ Binomial(n, p)，n 可為小數；回傳 E[min(X, cap)]
  function expectedMinBinomial(n, p, cap) {
    if (n <= 0 || p <= 0) return 0;
    if (p >= 1) return Math.min(n, cap);
    let sub = 0;
    let coef = 1; // C(n, k)
    for (let k = 0; k < cap; k++) {
      if (k > 0) coef *= (n - k + 1) / k;
      if (coef <= 0) break;
      const pk = coef * Math.pow(p, k) * Math.pow(1 - p, n - k);
      sub += (cap - k) * pk;
    }
    return cap - sub;
  }

  // 一隻寶可夢目前選的食材組合（Lv1 / Lv30 / Lv60 各一格）
  const SLOT_LEVELS = ["1", "30", "60"];
  // ---- 技能次數（含保底）-----------------------------------------
  // 保底：連續 pity 次幫忙都沒發動技能，下一次幫忙必定發動。
  // 用「距離上次發動的幫忙次數」當狀態，一次一次幫忙推進機率分布（馬可夫鏈），
  // 連續算幾天直到每天的狀態穩定，回傳一天的期望發動次數。
  // 睡眠中：技能最多存 cap 次；存滿後 pityCountsWhenStored 決定保底計數是否繼續累積。
  const skillCache = new Map();
  function skillCountPerDay(p, awakeHelps, sleepRolls, cap, pity, countWhenStored) {
    const key = [p, awakeHelps, sleepRolls, cap, pity, countWhenStored].join(",");
    const hit = skillCache.get(key);
    if (hit) return hit;
    let res;
    if (!pity) {
      res = { awake: awakeHelps * p, sleep: expectedMinBinomial(sleepRolls, p, cap) };
    } else {
      const N = pity + 1; // 計數 0..pity；計數 = pity 時必定發動
      // 用固定的緩衝區來回交換（不在每次幫忙時建立新陣列），並在每天結果穩定後提早結束
      let cur = new Float64Array(N), nxt = new Float64Array(N);
      cur[0] = 1;
      const S = cap + 1;
      let sc = new Float64Array(S * N), sn = new Float64Array(S * N);
      const nA = Math.ceil(awakeHelps), nS = Math.ceil(sleepRolls);
      let awake = 0, sleep = 0, prevA = -1, prevS = -1;
      for (let day = 0; day < 8; day++) {
        awake = 0; sleep = 0;
        // 清醒：每次幫忙都可能發動
        for (let k = 0; k < nA; k++) {
          const w = Math.min(1, awakeHelps - k); // 最後一次幫忙可能只算一部分
          nxt.fill(0);
          for (let c = 0; c < N; c++) {
            const m = cur[c]; if (!m) continue;
            const t = (c >= pity ? 1 : p) * w;
            awake += m * t; nxt[0] += m * t;
            nxt[c < pity ? c + 1 : pity] += m * (1 - t);
          }
          const tmp = cur; cur = nxt; nxt = tmp;
        }
        // 睡眠：狀態 = (已存技能數 s, 計數 c)，存在 sc[s * N + c]
        sc.fill(0); sc.set(cur, 0);
        for (let k = 0; k < nS; k++) {
          const w = Math.min(1, sleepRolls - k);
          sn.fill(0);
          for (let si = 0; si < S; si++) {
            const base = si * N;
            for (let c = 0; c < N; c++) {
              const m = sc[base + c]; if (!m) continue;
              const up = c < pity ? c + 1 : pity;
              if (si >= cap) { // 已存滿
                if (countWhenStored) { sn[base + up] += m * w; sn[base + c] += m * (1 - w); }
                else sn[base + c] += m;
                continue;
              }
              const t = (c >= pity ? 1 : p) * w;
              sn[base + N] += m * t;
              sn[base + up] += m * (1 - t);
            }
          }
          const tmp = sc; sc = sn; sn = tmp;
        }
        cur.fill(0);
        for (let si = 0; si < S; si++) for (let c = 0; c < N; c++) { const m = sc[si * N + c]; sleep += si * m; cur[c] += m; }
        if (Math.abs(awake - prevA) < 1e-9 && Math.abs(sleep - prevS) < 1e-9) break; // 已穩定
        prevA = awake; prevS = sleep;
      }
      res = { awake, sleep };
    }
    if (skillCache.size > 50000) skillCache.clear();
    skillCache.set(key, res);
    return res;
  }

  function ingredientSlots(pk, s) {
    const choice = (s.ingredientChoice && s.ingredientChoice[pk.key]) || [];
    return SLOT_LEVELS.map((lv, i) => {
      const list = (pk.ingredientSlots && pk.ingredientSlots[lv]) || [];
      const want = (choice[i] && choice[i].code) || pk.defaultIngredients[i];
      const opt = list.find((o) => o.code === want) || list[0];
      if (!opt) return null;
      const ov = choice[i] && choice[i].qty;
      const qty = ov > 0 ? ov : opt.qty != null ? opt.qty : 1;
      return { level: Number(lv), id: opt.id, code: opt.code, prob: opt.prob, qty, qtyUnknown: opt.qty == null };
    });
  }
  function ingredientPerHelp(pk, s, data) {
    // 每次「食材幫忙」平均得到：從已解鎖的欄位中平均抽一格
    const slots = ingredientSlots(pk, s).filter((x) => x && s.level >= x.level);
    let qty = 0, energy = 0;
    for (const it of slots) {
      const ie = data.ingredients[String(it.id)];
      qty += it.qty;
      energy += it.qty * (ie ? ie.energy : 0);
    }
    const n = slots.length || 1;
    return { qty: qty / n, energy: energy / n };
  }

  function skillLevelOf(pk, s) {
    const o = s.skillLevelOverride && s.skillLevelOverride[pk.key];
    return o || pk.defaultSkillLevel;
  }

  // 技能每次發動的價值（尚未乘島嶼加成）
  function skillValuePerTrigger(pk, s, data, berryValue) {
    const sk = data.skills[String(pk.skillId)];
    const lv = Math.min(skillLevelOf(pk, s), sk.maxLevel);
    const i = lv - 1;
    const clamp5 = (v) => Math.min(Math.max(Math.round(v) || 1, 1), 5) - 1;
    const mates = s.teammateBerries ? s.teammates : 0; // 隊友的樹果（開關）
    const mateTxt = (n) => (s.teammateBerries ? ` + ${n}×${s.teammates} 隊友` : "");
    switch (pk.skillId) {
      case 2: // 能量填充M
      case 22: // 夢魘（能量填充M）
        return { value: sk.strength[i], level: lv, desc: `能量 ${sk.strength[i]}` };
      case 40: // 精神擊破（樹果領域）：能量 + 超能力樹果加成（一週內累積，上限）
        return { value: sk.strength[i], level: lv, zone: { add: sk.berryZoneAddRate[i], max: sk.berryZoneMax },
          desc: `能量 ${sk.strength[i]}，樹果領域 +${(sk.berryZoneAddRate[i] * 100).toFixed(1)}%/次（上限 ${sk.berryZoneMax * 100}%）` };
      case 5: { // 能量填充S（隨機範圍，取平均）
        const avg = (sk.rangeStart[i] + sk.rangeEnd[i]) / 2;
        return { value: avg, level: lv, desc: `能量 ${sk.rangeStart[i]}–${sk.rangeEnd[i]}（平均 ${avg}）` };
      }
      case 20: { // 樹果遽增
        const berries = sk.berrySelf[i] + sk.berryOther[i] * mates;
        return { value: berries * berryValue, level: lv, desc: `樹果 ${sk.berrySelf[i]}${mateTxt(sk.berryOther[i])}` };
      }
      case 16: { // 畫皮（樹果遽增），大成功一天最多一次（在 calc 裡依發動次數計算）
        const berries = sk.berrySelf[i] + sk.berryOther[i] * mates;
        return { value: berries * berryValue, level: lv, crit: { rate: sk.critRate, mult: sk.critMult }, desc: `樹果 ${berries}，大成功 ${sk.critRate * 100}% ×${sk.critMult}（一天最多一次）` };
      }
      case 21: { // 新月祈禱（活力回復不計算）
        const sp = clamp5(s.psychicCount);
        const berries = sk.bySpeciesSelf[i][sp] + sk.bySpeciesOther[i][sp] * mates;
        return { value: berries * berryValue, level: lv, desc: `超能力 ${sp + 1} 隻：樹果 ${sk.bySpeciesSelf[i][sp]}${mateTxt(sk.bySpeciesOther[i][sp])}（活力回復不計）` };
      }
      case 37: { // 流星群
        const sp = clamp5(Math.max(s.dragonCount, s.latiasInTeam ? 2 : 1));
        const latias = s.latiasInTeam ? sk.latiasExtra[i] : 0;
        const berries = sk.bySpeciesSelf[i][sp] + sk.bySpeciesOther[i][sp] * mates + latias;
        return { value: berries * berryValue, level: lv, desc: `龍屬性 ${sp + 1} 隻：樹果 ${sk.bySpeciesSelf[i][sp]}${mateTxt(sk.bySpeciesOther[i][sp])}${latias ? ` + 拉帝亞斯 ${latias}` : ""}` };
      }
      default:
        return { value: 0, level: lv, desc: "未支援的技能" };
    }
  }

  // ---- 主計算 -------------------------------------------------
  function calc(pk, subs, natureName, settings, data) {
    const s = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    data = data || window.GAME_DATA;
    const nature = NATURES[natureName] || NATURES["勤奮"];

    // 1) 副技能效果
    let subSpeed = 0, subSkill = 0, extraBerry = 0, ownHB = 0;
    for (const name of subs) {
      const e = SUB_EFFECT[name] || {};
      subSpeed += e.speed || 0;
      subSkill += e.skill || 0;
      extraBerry += e.berry || 0;
      ownHB += e.hb || 0;
    }
    const hbLayers = Math.min(5, s.hbTeam + ownHB);
    const speedBonus = Math.min(s.speedCap, subSpeed + 0.05 * hbLayers);

    // 2) 幫忙間隔與次數
    const levelMult = 1 - 0.002 * (s.level - 1);
    const interval = pk.baseFreq * levelMult * nature.speed * (1 - speedBonus) * s.energyMult;
    const awakeHelps = ((24 - s.sleepHours) * 3600) / interval;
    const sleepHelps = (s.sleepHours * 3600) / interval;

    // 3) 睡眠中的包包
    const q = pk.ingSplit;
    const berryPerHelp = pk.berryCount + extraBerry;
    const ing = ingredientPerHelp(pk, s, data);
    const itemsPerHelp = (1 - q) * berryPerHelp + q * ing.qty;
    const carry = pk.maxCarry + s.carryPerEvo * (pk.evoStage - 1) + s.carryBonus;
    const helpsUntilFull = Math.min(sleepHelps, carry / itemsPerHelp);
    const overflowHelps = sleepHelps - helpsUntilFull;

    // 4) 樹果與食材
    const K = 1 + s.islandBonus / 100;
    const berryEnergy = data.berries[String(pk.berry)].energy[s.level - 1] * (s.favoriteBerry ? 2 : 1);
    const normalHelps = awakeHelps + helpsUntilFull;
    const berryHelps = (1 - q) * normalHelps + (s.overflowToBerry ? overflowHelps : 0);
    const ingHelps = q * normalHelps;
    const berryScore = berryHelps * berryPerHelp * berryEnergy * K;
    const ingScore = ingHelps * ing.energy * K * s.ingredientMult;

    // 5) 技能
    const skillP = Math.min(1, (pk.skillPct / 100) * pk.skillRateMult * (1 + subSkill) * nature.skill);
    const sleepRolls = s.skillStopsWhenFull ? helpsUntilFull : sleepHelps;
    const cap = s.sleepSkillCap;
    const pity = s.usePity && pk.pity > 0 ? pk.pity : 0;
    const sc = skillCountPerDay(skillP, awakeHelps, sleepRolls, cap, pity, s.pityCountsWhenStored);
    const skillAwake = sc.awake, skillSleep = sc.sleep;
    const skillCount = skillAwake + skillSleep;
    const per = skillValuePerTrigger(pk, s, data, berryEnergy);
    let skillValueTotal = skillCount * per.value;
    if (per.crit) { // 大成功一天最多一次
      skillValueTotal += (per.crit.mult - 1) * per.value * (1 - Math.pow(1 - per.crit.rate, skillCount));
    }
    const skillScore = skillValueTotal * K;
    let zoneBonus = 0;
    if (per.zone) { // 樹果領域：每次發動 +add，一週內累積到上限，取一週平均
      const slope = per.zone.add * skillCount; // 每天增加
      const tCap = slope > 0 ? per.zone.max / slope : Infinity;
      zoneBonus = tCap >= 7 ? (slope * 7) / 2 : per.zone.max - (per.zone.max * tCap) / 14;
    }
    const berryScoreFinal = berryScore * (1 + zoneBonus);

    return {
      total: berryScoreFinal + ingScore + skillScore,
      berry: berryScoreFinal,
      zoneBonus,
      ing: ingScore,
      skill: skillScore,
      skillCount,
      skillAwake,
      skillSleep,
      skillP,
      skillLevel: per.level,
      skillDesc: per.desc,
      interval,
      helps: awakeHelps + sleepHelps,
      awakeHelps,
      sleepHelps,
      helpsUntilFull,
      carry,
      itemsPerHelp,
      speedBonus,
      hbLayers,
      berryEnergy,
    };
  }

  // 一隻寶可夢的所有組合（63 組 × 個性）
  function rankAll(pk, settings, natures, data) {
    const combos = allCombos();
    const rows = [];
    for (const subs of combos) {
      for (const nat of natures || NATURE_ORDER) {
        rows.push(Object.assign({ subs, nature: nat }, calc(pk, subs, nat, settings, data)));
      }
    }
    rows.sort((a, b) => b.total - a.total);
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  }

  window.SleepCalc = { SETTINGS_VERSION, SLOT_LEVELS, ingredientSlots, SUBSKILLS, NATURES, NATURE_ORDER, DEFAULT_SETTINGS, allCombos, calc, rankAll, expectedMinBinomial, skillCountPerDay };
})();
