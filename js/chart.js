// =============================================================
//  chart.js — 「技能組合強度表」圖（SVG），版面跟以前的強度表一樣：
//    4 個區塊：果S+幫獎 / 果S / 幫獎 / 都沒有
//    每欄：剩下的 幫忙速度S/M、技能機率提升S/M 組合
//    每列：個性
//  可以直接下載成 PNG / SVG。
// =============================================================
(function () {
  "use strict";
  const C = window.SleepCalc;
  const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n) => Math.round(n).toLocaleString("en-US");

  const REST = ["幫忙速度S", "幫忙速度M", "技能機率提升S", "技能機率提升M"];
  const CHIP = {
    幫忙速度S: { t: "幫S", bg: "#dbeafe", fg: "#1e4fa8", bd: "#93b4e6" },
    幫忙速度M: { t: "幫M", bg: "#dbeafe", fg: "#1e4fa8", bd: "#93b4e6" },
    技能機率提升S: { t: "技S", bg: "#dcfce7", fg: "#16794a", bd: "#8fd3ab" },
    技能機率提升M: { t: "技M", bg: "#dcfce7", fg: "#16794a", bd: "#8fd3ab" },
    樹果數量S: { t: "果S", bg: "#fef3c7", fg: "#8a5a00", bd: "#e9c46a" },
    幫手獎勵: { t: "幫獎", bg: "#fef3c7", fg: "#8a5a00", bd: "#e9c46a" },
  };
  const BLOCKS = [["樹果數量S", "幫手獎勵"], ["樹果數量S"], ["幫手獎勵"], []];

  // 某區塊的所有欄：剩下 4 種副技能的組合，數量多的在前，同數量時依舊表順序
  function blockColumns(fixed) {
    const maxRest = 5 - fixed.length;
    const cols = [];
    for (let size = Math.min(4, maxRest); size >= 0; size--) {
      const subsets = [];
      (function rec(start, cur) {
        if (cur.length === size) { subsets.push(cur.slice()); return; }
        for (let i = start; i < 4; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); }
      })(0, []);
      subsets.reverse(); // 反向字典序，與舊強度表相同
      subsets.forEach((idx) => cols.push(idx.map((i) => REST[i])));
    }
    return cols;
  }
  // 與 calc.js allCombos 相同的副技能排列順序，用來當 key
  const ORDER = C.SUBSKILLS.map((s) => s.name);
  const canon = (subs) => subs.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const keyOf = (subs, nature) => canon(subs).join("|") + "#" + nature;

  function chips(list, cx, cy, gap) {
    if (!list.length) return `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="18" fill="#9aa1a6">–</text>`;
    const w = 38, h = 26;
    const total = list.length * w + (list.length - 1) * gap;
    let x = cx - total / 2;
    return list.map((n) => {
      const c = CHIP[n];
      const s = `<rect x="${x}" y="${cy - h / 2}" width="${w}" height="${h}" rx="7" fill="${c.bg}" stroke="${c.bd}"/>` +
        `<text x="${x + w / 2}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="${c.fg}">${c.t}</text>`;
      x += w + gap;
      return s;
    }).join("");
  }
  function chipsVertical(list, cx, cy) {
    if (!list.length) return `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="20" fill="#9aa1a6">–</text>`;
    const h = 26, gap = 6, w = 44;
    let y = cy - (list.length * h + (list.length - 1) * gap) / 2;
    return list.map((n) => {
      const c = CHIP[n];
      const s = `<rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="7" fill="${c.bg}" stroke="${c.bd}"/>` +
        `<text x="${cx}" y="${y + 18}" text-anchor="middle" font-size="14" font-weight="700" fill="${c.fg}">${c.t}</text>`;
      y += h + gap;
      return s;
    }).join("");
  }
  function heatFill(p) {
    // p = 1 最好、0 最差
    const l = 97 - 14 * p, sat = 20 + 45 * p, hue = 200 - 155 * p;
    return `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${l.toFixed(1)}%)`;
  }

  // opts: { pk, rows (含 rank), natures, settings, selKey, heat, subtitle, imgs:{logo,pk,discord} }
  function buildSVG(opts) {
    const { pk, rows, natures } = opts;
    const byKey = new Map(rows.map((r) => [keyOf(r.subs, r.nature), r]));
    const N = rows.length;
    const M = 24, LBL = 104, GAP = 6, HEAD = 62, CH = 76, BGAP = 30, TOP = 168;
    const colW = (n) => Math.max(98, 14 + n * 38 + (n - 1) * 4);
    const blocks = BLOCKS.map((fixed) => {
      const cols = blockColumns(fixed);
      return { fixed, cols, widths: cols.map((c) => colW(c.length)) };
    });
    const blockWidth = (b) => b.widths.reduce((a, w) => a + w + GAP, 0);
    const contentW = Math.max(...blocks.map(blockWidth));
    const W = M * 2 + LBL + GAP + contentW;
    const blockH = HEAD + GAP + natures.length * (CH + GAP);
    const H = TOP + blocks.length * (blockH + BGAP) + 30;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'>`);
    out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

    // ---- 標題 ----
    const im = opts.imgs || {};
    if (im.logo) out.push(`<image href="${esc(im.logo)}" x="${M + 10}" y="14" width="200" height="110" preserveAspectRatio="xMidYMid meet"/>`);
    if (im.pk) out.push(`<image href="${esc(im.pk)}" x="${M + 250}" y="10" width="130" height="130" preserveAspectRatio="xMidYMid meet"/>`);
    out.push(`<text x="${W / 2}" y="92" text-anchor="middle" font-size="64" font-weight="900" fill="#3a3f44">${esc(pk.name)}技能組合強度表</text>`);
    out.push(`<text x="${W / 2}" y="130" text-anchor="middle" font-size="17" fill="#8a9197">${esc(opts.subtitle || "")}</text>`);
    const rx = W - M - 420;
    // 右上：分享至 / 計算 / 遊戲資料，各佔一行
    const lx = rx + 104;
    out.push(`<text x="${rx}" y="40" font-size="20" font-weight="700" fill="#3a3f44">分享至:</text>`);
    out.push(`<rect x="${lx}" y="16" width="40" height="34" rx="9" fill="#5865f2"/>`);
    if (im.discord) out.push(`<image href="${esc(im.discord)}" x="${lx + 4}" y="20" width="32" height="26" preserveAspectRatio="xMidYMid meet"/>`);
    out.push(`<text x="${lx + 50}" y="34" font-size="19" font-weight="800" fill="#2b2f33">Pokémon Sleep 研究室</text>`);
    out.push(`<text x="${lx + 50}" y="51" font-size="13" fill="#8a9197">https://discord.gg/pokemon-sleep</text>`);
    out.push(`<text x="${rx}" y="86" font-size="20" font-weight="700" fill="#3a3f44">計算:</text>`);
    out.push(`<text x="${lx}" y="86" font-size="16" fill="#2b2f33">BerryBurstEnergyChargeRanking 自行計算</text>`);
    out.push(`<text x="${rx}" y="126" font-size="20" font-weight="700" fill="#3a3f44">遊戲資料:</text>`);
    out.push(`<text x="${lx}" y="126" font-size="18" fill="#2b2f33">RaenonX pks.raenonx.cc</text>`);
    out.push(`<line x1="0" y1="150" x2="${W}" y2="150" stroke="#e3e5e8" stroke-width="2"/>`);

    // ---- 區塊 ----
    let y = TOP;
    const sel = [];
    blocks.forEach((b, bi) => {
      const x0 = M + LBL + GAP;
      // 左上：區塊標籤
      out.push(`<rect x="${M}" y="${y}" width="${LBL}" height="${HEAD}" rx="8" fill="#eceef3" stroke="#d9dce2"/>`);
      out.push(chipsVertical(b.fixed, M + LBL / 2, y + HEAD / 2));
      // 欄標題
      let x = x0;
      b.cols.forEach((col, ci) => {
        const w = b.widths[ci];
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${HEAD}" rx="8" fill="#eceef3" stroke="#d9dce2"/>`);
        out.push(chips(col, x + w / 2, y + HEAD / 2, 4));
        x += w + GAP;
      });
      // 列
      natures.forEach((nat, ni) => {
        const ry = y + HEAD + GAP + ni * (CH + GAP);
        const nd = C.NATURES[nat];
        out.push(`<rect x="${M}" y="${ry}" width="${LBL}" height="${CH}" rx="8" fill="#eceef3"/>`);
        out.push(natureLabel(nd.mark, nat, M + LBL / 2, ry + CH / 2));
        let cx = x0;
        b.cols.forEach((col, ci) => {
          const w = b.widths[ci];
          const subs = b.fixed.concat(col);
          const k = keyOf(subs, nat);
          const r = byKey.get(k);
          if (r) {
            const p = N > 1 ? 1 - (r.rank - 1) / (N - 1) : 1;
            const fill = opts.heat ? heatFill(p) : "#f6f7f9";
            const top3 = r.rank <= 3;
            out.push(`<g class="cell" data-key="${esc(k)}" style="cursor:pointer">`);
            out.push(`<rect x="${cx}" y="${ry}" width="${w}" height="${CH}" rx="6" fill="${fill}" stroke="${top3 ? "#d4a017" : "#e6e8ec"}" stroke-width="${top3 ? 2.5 : 1}"/>`);
            out.push(`<text x="${cx + w / 2}" y="${ry + 19}" text-anchor="middle" font-size="14" font-weight="700" fill="#2b2f33">#${r.rank}</text>`);
            out.push(`<text x="${cx + w / 2}" y="${ry + 38}" text-anchor="middle" font-size="17" font-weight="800" fill="#b07d0a">${fmt(r.total)}</text>`);
            out.push(`<text x="${cx + w / 2}" y="${ry + 54}" text-anchor="middle" font-size="12.5" fill="#2f8a4c">${fmt(r.berry)}</text>`);
            out.push(`<text x="${cx + w / 2}" y="${ry + 69}" text-anchor="middle" font-size="12.5" fill="#2f63b5">${fmt(r.skill)}</text>`);
            out.push(`</g>`);
            if (k === opts.selKey) sel.push(`<rect class="sel-box" x="${cx - 3}" y="${ry - 3}" width="${w + 6}" height="${CH + 6}" rx="8" fill="none" stroke="#e4572e" stroke-width="5"/>`);
          }
          cx += w + GAP;
        });
      });
      // 圖例放在第一區塊的空位
      if (bi === 0) {
        const lx = x0 + blockWidth(b) + 10, lw = contentW - blockWidth(b) - 10;
        if (lw > 120) {
          const ly = y + HEAD + GAP + 10, lh = Math.min(300, natures.length * (CH + GAP) - 20);
          out.push(`<rect x="${lx}" y="${ly}" width="${lw - 4}" height="${lh}" rx="10" fill="#f6f7f9" stroke="#e3e5e8"/>`);
          const items = [["排名", "#2b2f33"], ["總分", "#b07d0a"], ["樹果分", "#2f8a4c"], ["技能分", "#2f63b5"]];
          items.forEach(([t, c], i) => {
            const iy = ly + 46 + i * ((lh - 60) / 3.3);
            out.push(`<rect x="${lx + 22}" y="${iy - 13}" width="14" height="14" fill="${c}"/>`);
            out.push(`<text x="${lx + 46}" y="${iy}" font-size="22" font-weight="800" fill="${c}">${t}</text>`);
          });
        }
      }
      y += blockH + BGAP;
    });
    out.push(sel.join(""));
    out.push(`<text x="${W - M}" y="${H - 10}" text-anchor="end" font-size="13" fill="#a0a6ab">排名為本表 ${N} 個組合中的名次・食材分已含在總分中</text>`);
    out.push(`</svg>`);
    return out.join("");
  }
  function natureLabel(mark, name, cx, cy) {
    // 例：「▲速▼技」分兩行
    const parts = mark.match(/[▲▼][^▲▼]+/g) || [mark];
    const color = (s) => (s[0] === "▲" ? (s.includes("速") ? "#1e6fd9" : "#16a34a") : s[0] === "▼" ? "#e0662d" : "#8a9197");
    const lines = parts.map((s, i) => `<text x="${cx}" y="${cy - (parts.length - 1) * 13 + i * 26 + 4}" text-anchor="middle" font-size="22" font-weight="800" fill="${color(s)}">${esc(s)}</text>`);
    lines.push(`<text x="${cx}" y="${cy + (parts.length === 1 ? 26 : 34)}" text-anchor="middle" font-size="12" fill="#8a9197">${esc(name)}</text>`);
    return lines.join("");
  }

  // ---- 下載 ----
  async function toDataUrl(url) {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  }
  async function inlineImages(svgText) {
    const urls = Array.from(new Set(Array.from(svgText.matchAll(/href="([^"]+)"/g)).map((m) => m[1]).filter((u) => !u.startsWith("data:"))));
    for (const u of urls) {
      try { svgText = svgText.split(`href="${u}"`).join(`href="${await toDataUrl(u.replace(/&amp;/g, "&"))}"`); } catch (e) { /* 圖片讀不到就略過 */ }
    }
    return svgText;
  }
  function download(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  async function downloadSVG(svgText, name) {
    download(new Blob([await inlineImages(svgText)], { type: "image/svg+xml" }), name);
  }
  async function downloadPNG(svgText, name, scale) {
    const text = await inlineImages(svgText);
    const m = text.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const w = Number(m[1]), h = Number(m[2]), s = scale || 2;
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const cv = document.createElement("canvas");
    cv.width = w * s; cv.height = h * s;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    await new Promise((res) => cv.toBlob((b) => { download(b, name); res(); }, "image/png"));
  }

  window.SkillChart = { buildSVG, downloadPNG, downloadSVG, keyOf, canon };
})();
