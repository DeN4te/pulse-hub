import hashlib
import json
import os
import re
from typing import Any, Dict, List, Optional, Tuple
import pymupdf

SOURCE_DIR = r"C:\Users\proyy\Downloads\Telegram Desktop"
OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "local-exports", "programs.json")

BOILERPLATE_MARKERS = (
    "Эта программа предназначена",
    "Тренировки расписаны",
    "Выполняя эту программу",
    "Апдейт к этой программе",
)

def normalize_filename_meta(filename: str) -> Optional[Tuple[int, int, int]]:
    m_macro = re.search(r"макроц[икл]{2,3}[_\s]*(\d+)", filename, re.I)
    m_part = re.search(r"част[ь]?[_\s]*(\d+)", filename, re.I)
    m_week = re.search(r"недел[яи]?[_\s]*(\d+)", filename, re.I)
    if not (m_macro and m_week):
        return None
    macro = int(m_macro.group(1))
    # Known filename typo fixes verified across the dataset
    if macro in (71, 72):
        macro = 7
    elif macro == 101:
        macro = 10
    part = int(m_part.group(1)) if m_part else 1
    week = int(m_week.group(1))
    return (macro, part, week)


def clean_lines(text: str) -> List[str]:
    lines = []
    for raw in text.splitlines():
        s = re.sub(r"\s+", " ", raw.replace("\xa0", " ")).strip()
        if s:
            lines.append(s)
    return lines


def detect_base_lift(name: str) -> Optional[str]:
    low = name.lower()
    if "присед" in low:
        return "squat"
    if "становая" in low or "тяга становая" in low or "тяга с плинтов" in low or "тяга из ямы" in low:
        return "deadlift"
    if "жим лежа" in low or "жим с пауз" in low or "жим узким" in low or "жим обратным" in low or "жим с ногами" in low or "жим с цеп" in low or "жим с резин" in low:
        return "bench"
    return None


def parse_prescription(text: str) -> Dict[str, Any]:
    """Parse sets, reps, % of 1RM, RPE array, and notes from an exercise line."""
    # Extract parenthetical notes
    notes_list = re.findall(r"\(([^)]+)\)", text)
    notes = "; ".join(n.strip() for n in notes_list if n.strip())

    # Extract sets x reps like 5х3, 4x8, 2хRPE@9, 3х10-12, 4x12+
    sets = 1
    reps = ""
    rpes: List[float] = []
    percents: List[float] = []
    prescription_type = "none"

    m_sr = re.search(r"(\d+)\s*[xхXХ]\s*(RPE\s*@\s*[\d.,]+|\d+(?:\s*[-–]\s*\d+)?\+?)", text, re.I)
    if m_sr:
        sets = int(m_sr.group(1))
        rep_part = m_sr.group(2).strip()
        if "rpe" in rep_part.lower():
            reps = "AMRAP"
            m_rpe_val = re.search(r"([\d.,]+)", rep_part)
            if m_rpe_val:
                rpes = [float(m_rpe_val.group(1).replace(",", "."))] * sets
                prescription_type = "rpe"
        else:
            reps = rep_part.replace(" ", "")

    # Check percentages inside text/notes (e.g. "@70, 75, 75, 77.5% от ПМ", "65-70-72.5-75-70% от 1ПМ", "65%")
    pct_match = re.search(r"@?\s*([\d.,]+(?:\s*[,/\-–]\s*[\d.,]+)*)\s*%(?:\s*от\s*(?:1\s*)?ПМ)?", text, re.I)
    if pct_match:
        raw_nums = re.split(r"[,/\-–]", pct_match.group(1))
        parsed_pcts = []
        for n in raw_nums:
            n = n.strip().replace(",", ".")
            if re.match(r"^\d+(?:\.\d+)?$", n):
                parsed_pcts.append(float(n))
        if parsed_pcts:
            percents = parsed_pcts
            prescription_type = "percent"

    # Check RPE slash list like "@8/8.5/9/9" or "@7.5/8/8/8.5" or "@8/9" or "RPE@9"
    if prescription_type == "none":
        rpe_list_match = re.search(r"@\s*([\d.,]+(?:\s*/\s*[\d.,]+)+)", text)
        if rpe_list_match:
            vals = [float(v.strip().replace(",", ".")) for v in rpe_list_match.group(1).split("/") if v.strip()]
            if vals:
                rpes = vals
                prescription_type = "rpe"
        else:
            single_rpe = re.search(r"(?:RPE\s*)?@\s*([\d]+(?:[.,]5)?)\b(?!\s*%)", text, re.I)
            if single_rpe:
                val = float(single_rpe.group(1).replace(",", "."))
                if 5.0 <= val <= 10.5:
                    rpes = [val] * sets
                    prescription_type = "rpe"

    # Clean display name
    name = re.sub(r"^\d+[)\.]\s*", "", text)
    name = re.sub(r"^[АБВГA-Z]\)\s*", "", name)
    name = re.sub(r"^[-–•]\s*", "", name)
    name = re.sub(r"\([^)]*\)", "", name)
    if m_sr:
        name = name.replace(m_sr.group(0), "")
    name = re.sub(r"\s{2,}", " ", name).strip(" .,-:;")

    return {
        "name": name or text,
        "sets": sets,
        "reps": reps,
        "notes": notes,
        "prescriptionType": prescription_type,
        "percents": percents,
        "rpes": rpes,
    }


def merge_wrapped_items(lines: List[str], mode: str) -> List[str]:
    """Merge PDF line wraps into logical items or callouts."""
    items: List[str] = []
    for line in lines:
        if mode == "warmup":
            if re.match(r"^\d+\s*круг", line, re.I):
                continue
            has_unclosed_paren = bool(items and items[-1].count("(") > items[-1].count(")"))
            if re.match(r"^[-–•]", line) or re.match(r"^\d+[)\.]", line):
                items.append(line)
            elif not has_unclosed_paren and re.search(r"\d+\s*[xхXХ]\s*\d+", line):
                items.append(line)
            elif items:
                items[-1] += " " + line
            else:
                items.append(line)
        elif mode == "main":
            if line.startswith("**") or re.match(r"^\d+[)\.]", line) or re.match(r"^[АБВГA-Z]\)", line):
                items.append(line)
            elif items:
                items[-1] += " " + line
            else:
                items.append(line)
        elif mode == "hypertrophy":
            if line.startswith("**") or re.match(r"^[-–•]", line) or re.match(r"^\d+[)\.]", line):
                items.append(line)
            elif items:
                items[-1] += " " + line
            else:
                items.append(line)
    return items


def parse_day_block(day_num: int, block_text: str, week_id: str) -> Dict[str, Any]:
    # Split into warmup, main, hypertrophy
    m_main = re.search(r"Развивающ[а-я]+\s+тренировк[а-я]*\s*:?", block_text, re.I)
    m_hyp = re.search(r"Гипертрофи[яи]\s*:?", block_text, re.I)

    warmup_raw = block_text[: m_main.start()] if m_main else ""
    main_raw = block_text[m_main.end() : m_hyp.start()] if (m_main and m_hyp) else (block_text[m_main.end() :] if m_main else "")
    hyp_raw = block_text[m_hyp.end() :] if m_hyp else ""

    # Warmup
    w_lines = clean_lines(warmup_raw)
    rounds = 2
    for wl in w_lines:
        mr = re.search(r"(\d+)\s*круг", wl, re.I)
        if mr:
            rounds = int(mr.group(1))
            break
    w_filtered = [
        l for l in w_lines
        if not re.search(r"Разминк[аи]|выполняется кругов|\d+\s*круг", l, re.I)
    ]
    warmup_items = [re.sub(r"^[-–•]\s*", "", it).strip() for it in merge_wrapped_items(w_filtered, "warmup")]
    warmup_items = [it for it in warmup_items if it]

    # Main
    m_lines = clean_lines(main_raw)
    m_merged = merge_wrapped_items(m_lines, "main")
    main_exercises = []
    main_callouts = []
    ex_idx = 0
    for item in m_merged:
        if item.startswith("**"):
            main_callouts.append(item.lstrip("*").strip())
        else:
            ex_idx += 1
            parsed = parse_prescription(item)
            main_exercises.append({
                "id": f"{week_id}-d{day_num}-m{ex_idx}",
                "raw": item,
                "name": parsed["name"],
                "sets": parsed["sets"],
                "reps": parsed["reps"],
                "notes": parsed["notes"],
                "prescriptionType": parsed["prescriptionType"],
                "percents": parsed["percents"],
                "rpes": parsed["rpes"],
                "baseLift": detect_base_lift(parsed["name"]),
            })

    # Hypertrophy
    h_lines = clean_lines(hyp_raw)
    h_merged = merge_wrapped_items(h_lines, "hypertrophy")
    hyp_exercises = []
    hyp_callouts = []
    h_idx = 0
    for item in h_merged:
        if item.startswith("**"):
            hyp_callouts.append(item.lstrip("*").strip())
        else:
            h_idx += 1
            parsed = parse_prescription(item)
            hyp_exercises.append({
                "id": f"{week_id}-d{day_num}-h{h_idx}",
                "raw": item,
                "name": parsed["name"],
                "sets": parsed["sets"],
                "reps": parsed["reps"],
                "rpe": parsed["rpes"][0] if parsed["rpes"] else None,
                "notes": parsed["notes"],
            })

    return {
        "dayNumber": day_num,
        "warmup": {"rounds": rounds, "items": warmup_items},
        "main": main_exercises,
        "mainCallouts": main_callouts,
        "hypertrophy": hyp_exercises,
        "hypertrophyCallouts": hyp_callouts,
    }


def extract_unique_annotations(annot_text: str) -> List[str]:
    # Split on "!)" markers
    parts = re.split(r"!\)", annot_text)
    notes: List[str] = []
    for p in parts:
        cleaned = re.sub(r"\s+", " ", p.replace("\xa0", " ")).strip()
        if not cleaned:
            continue
        if any(cleaned.startswith(marker) for marker in BOILERPLATE_MARKERS):
            break
        notes.append(cleaned)
    return notes


def parse_regular_pdf(filepath: str, filename: str, meta: Tuple[int, int, int]) -> Dict[str, Any]:
    macro, part, week = meta
    week_id = f"m{macro}-p{part}-w{week}"
    doc = pymupdf.open(filepath)
    full_text = "\n".join(page.get_text("text") for page in doc)

    split_annot = re.split(r"\bАннотаци[яи]\s*:?", full_text, maxsplit=1, flags=re.I)
    body = split_annot[0]
    annot_text = split_annot[1] if len(split_annot) > 1 else ""

    # Split days reliably even when "День 1.Разминки..." or "День 3 Разминка" is on the same line
    day_matches = list(re.finditer(r"(?mi)^\s*День\s*(\d+)[\.\s:]*", body))
    days = []
    for i, m in enumerate(day_matches):
        day_num = int(m.group(1))
        start = m.end()
        end = day_matches[i + 1].start() if i + 1 < len(day_matches) else len(body)
        days.append(parse_day_block(day_num, body[start:end], week_id))

    is_archived = (macro, part, week) < (7, 2, 2)
    return {
        "id": week_id,
        "macrocycle": macro,
        "part": part,
        "week": week,
        "title": f"Макроцикл {macro} · Часть {part} · Неделя {week}",
        "shortTitle": f"М{macro} · Ч{part} · Н{week}",
        "sourceFile": filename,
        "isArchived": is_archived,
        "annotations": extract_unique_annotations(annot_text),
        "days": days,
    }


def parse_bonus_hangover(filepath: str, filename: str) -> Dict[str, Any]:
    doc = pymupdf.open(filepath)
    full_text = "\n".join(page.get_text("text") for page in doc)
    split_annot = re.split(r"\bАннотаци[яи]\s*:?", full_text, maxsplit=1, flags=re.I)
    body = split_annot[0]
    annot_text = split_annot[1] if len(split_annot) > 1 else ""

    m_lfk = re.search(r"Лфк\s*/\s*мобильност[ья][^:]*:?", body, re.I)
    hyp_raw = body[: m_lfk.start()] if m_lfk else body
    lfk_raw = body[m_lfk.end() :] if m_lfk else ""

    hyp_lines = [l for l in clean_lines(hyp_raw) if not re.match(r"Гипертрофийн", l, re.I)]
    hyp_merged = merge_wrapped_items(hyp_lines, "main")
    hyp_items = []
    for idx, item in enumerate(hyp_merged, 1):
        parsed = parse_prescription(item)
        hyp_items.append({
            "id": f"bonus-hangover-h{idx}",
            "raw": item,
            "name": parsed["name"],
            "sets": parsed["sets"],
            "reps": parsed["reps"],
            "rpe": 8,
            "notes": parsed["notes"],
        })

    lfk_lines = clean_lines(lfk_raw)
    lfk_items = [re.sub(r"^[-–•]\s*", "", it).strip() for it in merge_wrapped_items(lfk_lines, "warmup")]

    annot_bullets = [
        re.sub(r"\s+", " ", p.replace("\xa0", " ")).strip()
        for p in re.split(r"!\)", annot_text)
        if p.strip()
    ]

    return {
        "id": "bonus-hangover",
        "title": "Похмельный день",
        "subtitle": "Тонизирующая / восстановительная тренировка (RPE @8)",
        "sourceFile": filename,
        "hypertrophy": hyp_items,
        "lfk": [it for it in lfk_items if it],
        "annotations": annot_bullets,
    }


def main() -> None:
    pdfs = sorted(
        f for f in os.listdir(SOURCE_DIR)
        if f.lower().endswith(".pdf") and re.search(r"протруз|братств|браств", f, re.I)
    )
    seen_hashes = set()
    weeks: List[Dict[str, Any]] = []
    bonus_workouts: List[Dict[str, Any]] = []
    skipped = []

    for fname in pdfs:
        fpath = os.path.join(SOURCE_DIR, fname)
        with open(fpath, "rb") as f:
            h = hashlib.md5(f.read()).hexdigest()
        if h in seen_hashes:
            continue
        seen_hashes.add(h)

        if "похмельный" in fname.lower():
            bonus_workouts.append(parse_bonus_hangover(fpath, fname))
            continue

        meta = normalize_filename_meta(fname)
        if not meta:
            skipped.append(fname)
            continue

        weeks.append(parse_regular_pdf(fpath, fname, meta))

    weeks.sort(key=lambda w: (w["macrocycle"], w["part"], w["week"]))

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        "generatedAt": "2026-12-11",
        "defaultActiveWeekId": "m7-p2-w2",
        "stats": {
            "totalWeeks": len(weeks),
            "archivedWeeks": sum(1 for w in weeks if w["isArchived"]),
            "activeWeeks": sum(1 for w in weeks if not w["isArchived"]),
            "bonusCount": len(bonus_workouts),
        },
        "weeks": weeks,
        "bonusWorkouts": bonus_workouts,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as out:
        json.dump(payload, out, ensure_ascii=False, separators=(",", ":"))

    # Diagnostics
    empty_sections = []
    for w in weeks:
        if len(w["days"]) != 3:
            empty_sections.append((w["id"], f"days={len(w['days'])}"))
        for d in w["days"]:
            if not d["warmup"]["items"]:
                empty_sections.append((w["id"], f"d{d['dayNumber']} empty warmup"))
            if not d["main"]:
                empty_sections.append((w["id"], f"d{d['dayNumber']} empty main"))
            if not d["hypertrophy"]:
                empty_sections.append((w["id"], f"d{d['dayNumber']} empty hypertrophy"))

    print("Saved:", OUT_PATH)
    print("Stats:", payload["stats"])
    print("Skipped:", skipped)
    print("Empty/abnormal sections:", len(empty_sections), empty_sections[:20])


if __name__ == "__main__":
    main()
