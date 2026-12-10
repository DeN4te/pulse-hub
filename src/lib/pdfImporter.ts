import * as pdfjsLib from 'pdfjs-dist';
import { BaseLift, HypertrophyExercise, MainExercise, ProgramWeek, WorkoutDay } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';

const BOILERPLATE_MARKERS = [
  'Эта программа предназначена',
  'Тренировки расписаны',
  'Выполняя эту программу',
  'Апдейт к этой программе',
];

function detectBaseLift(name: string): BaseLift | null {
  const low = name.toLowerCase();
  if (low.includes('присед')) return 'squat';
  if (low.includes('становая') || low.includes('тяга становая') || low.includes('тяга с плинтов') || low.includes('тяга из ямы')) {
    return 'deadlift';
  }
  if (
    low.includes('жим лежа') ||
    low.includes('жим с пауз') ||
    low.includes('жим узким') ||
    low.includes('жим обратным') ||
    low.includes('жим с ногами') ||
    low.includes('жим с цеп') ||
    low.includes('жим с резин')
  ) {
    return 'bench';
  }
  return null;
}

function parsePrescription(text: string) {
  const notesList = Array.from(text.matchAll(/\(([^)]+)\)/g)).map((m) => m[1].trim()).filter(Boolean);
  const notes = notesList.join('; ');

  let sets = 1;
  let reps = '';
  let rpes: number[] = [];
  let percents: number[] = [];
  let prescriptionType: 'percent' | 'rpe' | 'none' = 'none';

  const mSr = text.match(/(\d+)\s*[xхXХ]\s*(RPE\s*@\s*[\d.,]+|\d+(?:\s*[-–]\s*\d+)?\+?)/i);
  if (mSr) {
    sets = parseInt(mSr[1], 10);
    const repPart = mSr[2].trim();
    if (repPart.toLowerCase().includes('rpe')) {
      reps = 'AMRAP';
      const mv = repPart.match(/([\d.,]+)/);
      if (mv) {
        const val = parseFloat(mv[1].replace(',', '.'));
        rpes = Array(sets).fill(val);
        prescriptionType = 'rpe';
      }
    } else {
      reps = repPart.replace(/\s+/g, '');
    }
  }

  const pctMatch = text.match(/@?\s*([\d.,]+(?:\s*[,/\-–]\s*[\d.,]+)*)\s*%(?:\s*от\s*(?:1\s*)?ПМ)?/i);
  if (pctMatch) {
    const parsed = pctMatch[1]
      .split(/[,/\-–]/)
      .map((s) => s.trim().replace(',', '.'))
      .filter((s) => /^\d+(?:\.\d+)?$/.test(s))
      .map(Number);
    if (parsed.length > 0) {
      percents = parsed;
      prescriptionType = 'percent';
    }
  }

  if (prescriptionType === 'none') {
    const rpeList = text.match(/@\s*([\d.,]+(?:\s*\/\s*[\d.,]+)+)/);
    if (rpeList) {
      const vals = rpeList[1].split('/').map((v) => parseFloat(v.trim().replace(',', '.'))).filter((n) => !isNaN(n));
      if (vals.length > 0) {
        rpes = vals;
        prescriptionType = 'rpe';
      }
    } else {
      const single = text.match(/(?:RPE\s*)?@\s*([\d]+(?:[.,]5)?)\b(?!\s*%)/i);
      if (single) {
        const val = parseFloat(single[1].replace(',', '.'));
        if (val >= 5 && val <= 10.5) {
          rpes = Array(sets).fill(val);
          prescriptionType = 'rpe';
        }
      }
    }
  }

  let name = text
    .replace(/^\d+[)\.]\s*/, '')
    .replace(/^[АБВГA-Z]\)\s*/, '')
    .replace(/^[-–•]\s*/, '')
    .replace(/\([^)]*\)/g, '');
  if (mSr) name = name.replace(mSr[0], '');
  name = name.replace(/\s{2,}/g, ' ').replace(/^[ .,-:;]+|[ .,-:;]+$/g, '');

  return {
    name: name || text,
    sets,
    reps,
    notes,
    prescriptionType,
    percents,
    rpes,
  };
}

function mergeWrapped(lines: string[], mode: 'warmup' | 'main' | 'hypertrophy'): string[] {
  const items: string[] = [];
  for (const line of lines) {
    if (mode === 'warmup') {
      if (/^\d+\s*круг/i.test(line)) continue;
      const openParen = items.length > 0 && (items[items.length - 1].split('(').length > items[items.length - 1].split(')').length);
      if (/^[-–•]/.test(line) || /^\d+[)\.]/.test(line)) {
        items.push(line);
      } else if (!openParen && /\d+\s*[xхXХ]\s*\d+/.test(line)) {
        items.push(line);
      } else if (items.length > 0) {
        items[items.length - 1] += ' ' + line;
      } else {
        items.push(line);
      }
    } else if (mode === 'main') {
      if (line.startsWith('**') || /^\d+[)\.]/.test(line) || /^[АБВГA-Z]\)/.test(line)) {
        items.push(line);
      } else if (items.length > 0) {
        items[items.length - 1] += ' ' + line;
      } else {
        items.push(line);
      }
    } else {
      if (line.startsWith('**') || /^[-–•]/.test(line) || /^\d+[)\.]/.test(line)) {
        items.push(line);
      } else if (items.length > 0) {
        items[items.length - 1] += ' ' + line;
      } else {
        items.push(line);
      }
    }
  }
  return items;
}

function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function parseDayBlock(dayNumber: number, blockText: string, weekId: string): WorkoutDay {
  const mMain = blockText.match(/Развивающ[а-я]+\s+тренировк[а-я]*\s*:?/i);
  const mHyp = blockText.match(/Гипертрофи[яи]\s*:?/i);

  const mainStart = mMain?.index ?? -1;
  const hypStart = mHyp?.index ?? -1;

  const warmupRaw = mainStart >= 0 ? blockText.slice(0, mainStart) : '';
  const mainRaw =
    mainStart >= 0
      ? blockText.slice(mainStart + (mMain?.[0].length ?? 0), hypStart >= 0 ? hypStart : undefined)
      : '';
  const hypRaw = hypStart >= 0 ? blockText.slice(hypStart + (mHyp?.[0].length ?? 0)) : '';

  const wLines = cleanLines(warmupRaw);
  let rounds = 2;
  for (const wl of wLines) {
    const mr = wl.match(/(\d+)\s*круг/i);
    if (mr) {
      rounds = parseInt(mr[1], 10);
      break;
    }
  }
  const wFiltered = wLines.filter((l) => !/Разминк[аи]|выполняется кругов|\d+\s*круг/i.test(l));
  const warmupItems = mergeWrapped(wFiltered, 'warmup')
    .map((it) => it.replace(/^[-–•]\s*/, '').trim())
    .filter(Boolean);

  const mainMerged = mergeWrapped(cleanLines(mainRaw), 'main');
  const main: MainExercise[] = [];
  const mainCallouts: string[] = [];
  let mIdx = 0;
  for (const item of mainMerged) {
    if (item.startsWith('**')) {
      mainCallouts.push(item.replace(/^\*+/, '').trim());
    } else {
      mIdx += 1;
      const p = parsePrescription(item);
      main.push({
        id: `${weekId}-d${dayNumber}-m${mIdx}`,
        raw: item,
        name: p.name,
        sets: p.sets,
        reps: p.reps,
        notes: p.notes,
        prescriptionType: p.prescriptionType,
        percents: p.percents,
        rpes: p.rpes,
        baseLift: detectBaseLift(p.name),
      });
    }
  }

  const hypMerged = mergeWrapped(cleanLines(hypRaw), 'hypertrophy');
  const hypertrophy: HypertrophyExercise[] = [];
  const hypertrophyCallouts: string[] = [];
  let hIdx = 0;
  for (const item of hypMerged) {
    if (item.startsWith('**')) {
      hypertrophyCallouts.push(item.replace(/^\*+/, '').trim());
    } else {
      hIdx += 1;
      const p = parsePrescription(item);
      hypertrophy.push({
        id: `${weekId}-d${dayNumber}-h${hIdx}`,
        raw: item,
        name: p.name,
        sets: p.sets,
        reps: p.reps,
        rpe: p.rpes[0] ?? null,
        notes: p.notes,
      });
    }
  }

  return {
    dayNumber,
    warmup: { rounds, items: warmupItems },
    main,
    mainCallouts,
    hypertrophy,
    hypertrophyCallouts,
  };
}

async function extractTextFromPdfFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const pages: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : 0;
      if (lastY !== null && Math.abs(y - lastY) > 4) {
        lines.push(currentLine);
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (currentLine) lines.push(currentLine);
    pages.push(lines.join('\n'));
  }
  return pages.join('\n');
}

export async function parseProgramPdfFile(file: File): Promise<ProgramWeek> {
  const fullText = await extractTextFromPdfFile(file);
  const fname = file.name;

  const mMacro = fname.match(/макроц[икл]{2,3}[_\s]*(\d+)/i);
  const mPart = fname.match(/част[ь]?[_\s]*(\d+)/i);
  const mWeek = fname.match(/недел[яи]?[_\s]*(\d+)/i) || fullText.match(/Неделя\s*(\d+)/i);

  let macro = mMacro ? parseInt(mMacro[1], 10) : 99;
  if (macro === 71 || macro === 72) macro = 7;
  if (macro === 101) macro = 10;
  const part = mPart ? parseInt(mPart[1], 10) : 1;
  const week = mWeek ? parseInt(mWeek[1], 10) : 1;

  const weekId = mMacro
    ? `m${macro}-p${part}-w${week}`
    : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const splitAnnot = fullText.split(/\bАннотаци[яи]\s*:?/i);
  const body = splitAnnot[0] || fullText;
  const annotRaw = splitAnnot.slice(1).join('\n');

  const annotations: string[] = [];
  for (const partTxt of annotRaw.split(/!\)/)) {
    const cleaned = partTxt.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (BOILERPLATE_MARKERS.some((mk) => cleaned.startsWith(mk))) break;
    annotations.push(cleaned);
  }

  const dayRegex = /(?:^|\n)\s*День\s*(\d+)[\.\s:]*/gi;
  const matches = Array.from(body.matchAll(dayRegex));
  const days: WorkoutDay[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const dayNumber = parseInt(m[1], 10);
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
    days.push(parseDayBlock(dayNumber, body.slice(start, end), weekId));
  }

  const isArchived =
    macro < 7 || (macro === 7 && part < 2) || (macro === 7 && part === 2 && week < 2);

  return {
    id: weekId,
    macrocycle: macro,
    part,
    week,
    title: mMacro
      ? `Макроцикл ${macro} · Часть ${part} · Неделя ${week}`
      : fname.replace(/\.pdf$/i, ''),
    shortTitle: mMacro ? `М${macro} · Ч${part} · Н${week}` : fname.replace(/\.pdf$/i, '').slice(0, 18),
    sourceFile: fname,
    isArchived,
    annotations,
    days,
    isCustom: true,
  };
}
