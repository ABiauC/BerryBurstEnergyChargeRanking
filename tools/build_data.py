"""
build_data.py — 產生網站用的資料檔 js/gamedata.js

讀取：
  data/raw/raenonx_raw.json   遊戲基礎資料（幫忙間隔、樹果、食材、主技能數值）
  data/raw/ingredient_slots.json   各等級食材欄位（A/B/C…、數量、出現機率）
  data/pokemon_config.json    每隻寶可夢的設定（英文名、圖片、預設技能等級、舊 CSV 位置）
  archive/<Pokemon>/summary_*.csv   以前從 RaenonX 掃描的分數，用來比對我們自己的計算

使用方式（在專案資料夾執行）：
  python tools/build_data.py
"""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = json.loads((ROOT / "data/raw/raenonx_raw.json").read_text(encoding="utf-8"))
CFG = json.loads((ROOT / "data/pokemon_config.json").read_text(encoding="utf-8"))
SLOTS = json.loads((ROOT / "data/raw/ingredient_slots.json").read_text(encoding="utf-8"))

SUB_COLS = [f"副技能{i}" for i in range(1, 6)]
INCLUDE_REFERENCE = False


def read_reference(path):
    """Read one old RaenonX scan CSV -> list of compact rows."""
    out = []
    with open(ROOT / path, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            subs = [r[c] for c in SUB_COLS if r.get(c)]
            row = {
                "subs": subs,
                "nature": r["個性"],
                "berry": int(r["樹果"]),
                "ing": int(r["食材"]),
                "skill": int(r["技能"]),
            }
            if r.get("技發數"):
                row["count"] = float(r["技發數"])
            out.append(row)
    return out


def main():
    entries = []
    for e in CFG["entries"]:
        p = RAW["pokemon"][str(e["pokedexId"])]
        sl = SLOTS[str(e["pokedexId"])]
        entry = {
            "key": e["key"],
            "pokedexId": e["pokedexId"],
            "name": e.get("nameOverride", p["name"]),
            "nameEn": e["nameEn"],
            "img": e["img"],
            "berry": p["berry"],
            "baseFreq": p["baseFreq"],
            "berryCount": p["berryCount"],
            "specialty": p["specialty"],
            "maxCarry": p["maxCarry"],
            "evoStage": p["evoStage"],
            "ingSplit": sl["ingSplit"],   # 最新的 RaenonX 社群統計
            "skillPct": sl["skillPct"],
            "dataCount": sl["dataCount"],
            "skillId": e.get("skillOverride", p["mainSkillId"]),
            "skillRateMult": e.get("skillRateMult", 1),
            "defaultSkillLevel": e["defaultSkillLevel"],
            "ingredientSlots": sl["slots"],
            "defaultIngredients": e.get("defaultIngredients", ["A", "A", "A"]),
            "pity": e.get("pity", 0),
            "group": e.get("group", "charge"),
            # 舊 RaenonX 掃描結果：網站已不顯示比對分頁，預設不放進網站資料（要比對時改成 True）
            "reference": read_reference(e["reference"]) if INCLUDE_REFERENCE and e.get("reference") else [],
            "referenceNote": e.get("referenceNote", ""),
        }
        entries.append(entry)

    data = {
        "updated": RAW["fetched"],
        "source": RAW["source"],
        "pokemon": entries,
        "berries": RAW["berries"],
        "ingredients": RAW["ingredients"],
        "skills": RAW["skills"],
    }
    out = ROOT / "js/gamedata.js"
    out.write_text(
        "// 由 tools/build_data.py 自動產生，請勿手動修改\n"
        "window.GAME_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {out}  ({len(entries)} entries, {out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
