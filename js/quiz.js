// Deterministic Ear Detective Quiz & Era Boss Challenge Generator (works across all 99 pieces!)

import { seededShuffle, stripMarkdown } from './utils.js';

function maskTermInText(detail, label) {
  const cleanDetail = stripMarkdown(detail);
  const cleanLabel = stripMarkdown(label).replace(/^["']|["']$/g, '').trim();
  if (!cleanLabel || cleanLabel.length < 4) return cleanDetail;
  const escaped = cleanLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, 'gi');
  return cleanDetail.replace(re, '______');
}

function getAllPieces(guide) {
  return guide.eras.flatMap((era) =>
    era.pieces.map((p) => ({ ...p, eraName: era.name, eraPeriod: era.period, eraSubtitle: era.subtitle }))
  );
}

function pickDistinct(pool, excludeSet, count, seed) {
  const filtered = [];
  const seen = new Set(Array.from(excludeSet).map((s) => s.toLowerCase().trim()));
  for (const item of seededShuffle(pool, seed)) {
    const key = String(item || '').toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    filtered.push(item);
    if (filtered.length >= count) break;
  }
  return filtered;
}

/** Build a Clue-Matcher question from a specific listen_for item */
function buildClueQuestion(piece, clueIdx, allPieces, seedPrefix) {
  const clues = piece.listen_for || [];
  if (!clues.length) return null;
  const target = clues[clueIdx % clues.length];
  const answer = stripMarkdown(target.label);
  const maskedDetail = maskTermInText(target.detail, answer);

  // Pull other clue labels from same piece first, then from other pieces
  const samePieceLabels = clues
    .map((c) => stripMarkdown(c.label))
    .filter((l) => l.toLowerCase() !== answer.toLowerCase());
  const globalLabels = allPieces.flatMap((p) => (p.listen_for || []).map((c) => stripMarkdown(c.label)));

  const distractors = pickDistinct(
    [...samePieceLabels, ...globalLabels],
    new Set([answer]),
    3,
    `${seedPrefix}-clue-${clueIdx}`
  );
  if (distractors.length < 3) return null;

  const options = seededShuffle([answer, ...distractors], `${seedPrefix}-clue-opts-${clueIdx}`);
  return {
    id: `${piece.id}-q-clue-${clueIdx}`,
    tag: '🔎 Ear Detective Clue',
    prompt: `Which "Listen For" trick in "${piece.title}" matches this clue?\n"${maskedDetail}"`,
    options,
    correctIndex: options.indexOf(answer),
    explanation: `That's "${answer}" — ${stripMarkdown(target.detail)}`
  };
}

/** Build a Composer Detective question */
function buildComposerQuestion(piece, allPieces, seedPrefix) {
  const answer = piece.composer;
  // Avoid giveaway if composer surname appears verbatim in title
  const words = answer.split(/\s+/).filter((w) => w.length >= 4);
  const titleLower = piece.title.toLowerCase();
  if (words.some((w) => titleLower.includes(w.toLowerCase()))) {
    return null;
  }

  const allComposers = allPieces.map((p) => p.composer);
  const distractors = pickDistinct(allComposers, new Set([answer]), 3, `${seedPrefix}-comp`);
  if (distractors.length < 3) return null;

  const options = seededShuffle([answer, ...distractors], `${seedPrefix}-comp-opts`);
  return {
    id: `${piece.id}-q-composer`,
    tag: '🎼 Composer Detective',
    prompt: `Who composed "${piece.title}" (${piece.year})?`,
    options,
    correctIndex: options.indexOf(answer),
    explanation: `${answer} wrote "${piece.title}" (${piece.year})!`
  };
}

/** Build a Time-Traveler Era question */
function buildEraQuestion(piece, era, guide, seedPrefix) {
  const answer = era.name;
  const otherEras = guide.eras.map((e) => e.name);
  const distractors = pickDistinct(otherEras, new Set([answer]), 3, `${seedPrefix}-era`);
  const options = seededShuffle([answer, ...distractors], `${seedPrefix}-era-opts`);

  return {
    id: `${piece.id}-q-era`,
    tag: '🧭 Time Traveler',
    prompt: `Which musical era or tradition does "${piece.title}" by ${piece.composer} belong to?`,
    options,
    correctIndex: options.indexOf(answer),
    explanation: `It belongs to ${era.name} (${era.period}) — "${era.subtitle}".`
  };
}

/** Build a Performer / Year Spotter fallback question */
function buildYearOrPerformerQuestion(piece, allPieces, seedPrefix) {
  if (piece.performer && piece.performer.length > 2) {
    const answer = piece.performer;
    const allPerformers = allPieces.map((p) => p.performer).filter(Boolean);
    const distractors = pickDistinct(allPerformers, new Set([answer]), 3, `${seedPrefix}-perf`);
    if (distractors.length === 3) {
      const options = seededShuffle([answer, ...distractors], `${seedPrefix}-perf-opts`);
      return {
        id: `${piece.id}-q-performer`,
        tag: '🎙️ Concert Program',
        prompt: `Who performs this featured recording of "${piece.title}"?`,
        options,
        correctIndex: options.indexOf(answer),
        explanation: `This recording is performed by ${answer}!`
      };
    }
  }
  const answer = piece.year || 'Unknown';
  const years = allPieces.map((p) => p.year).filter(Boolean);
  const distractors = pickDistinct(years, new Set([answer]), 3, `${seedPrefix}-yr`);
  const options = seededShuffle([answer, ...distractors], `${seedPrefix}-yr-opts`);
  return {
    id: `${piece.id}-q-year`,
    tag: '📅 History Clue',
    prompt: `When was "${piece.title}" by ${piece.composer} written?`,
    options,
    correctIndex: options.indexOf(answer),
    explanation: `"${piece.title}" dates from ${answer}!`
  };
}

/**
 * Generate 3 tailored Ear Detective questions for a single piece
 */
export function generatePieceQuiz(piece, era, guide, attemptSeed = '') {
  const allPieces = getAllPieces(guide);
  const seed = `${piece.id}-${attemptSeed}`;
  const questions = [];

  // 1. Primary Clue Matcher question
  const clueQ1 = buildClueQuestion(piece, 0, allPieces, seed);
  if (clueQ1) questions.push(clueQ1);

  // 2. Composer Detective (or second clue if composer name is in the title)
  const compQ = buildComposerQuestion(piece, allPieces, seed);
  if (compQ) {
    questions.push(compQ);
  } else if ((piece.listen_for || []).length > 1) {
    const clueQ2 = buildClueQuestion(piece, 1, allPieces, seed);
    if (clueQ2) questions.push(clueQ2);
  }

  // 3. Era / Time Traveler question
  const eraQ = buildEraQuestion(piece, era, guide, seed);
  if (eraQ) questions.push(eraQ);

  // Ensure always 3 crisp questions
  if (questions.length < 3 && (piece.listen_for || []).length > 1) {
    const extraClue = buildClueQuestion(piece, 1, allPieces, `${seed}-extra`);
    if (extraClue && !questions.some((q) => q.id === extraClue.id)) {
      questions.push(extraClue);
    }
  }
  if (questions.length < 3) {
    questions.push(buildYearOrPerformerQuestion(piece, allPieces, `${seed}-fb`));
  }

  return questions.slice(0, 3);
}

/**
 * Generate a 5-question Era Boss Challenge mixing pieces from the era!
 */
export function generateEraBossQuiz(era, guide, attemptSeed = '') {
  const allPieces = getAllPieces(guide);
  const seed = `boss-${era.id}-${attemptSeed}`;
  const eraPieces = seededShuffle(era.pieces, seed);
  const questions = [];

  // First, one question about the era's period / subtitle
  const periodAnswer = era.period;
  const periodDistractors = pickDistinct(
    guide.eras.map((e) => e.period),
    new Set([periodAnswer]),
    3,
    `${seed}-period`
  );
  if (periodDistractors.length === 3) {
    const opts = seededShuffle([periodAnswer, ...periodDistractors], `${seed}-period-opts`);
    questions.push({
      id: `boss-${era.id}-period`,
      tag: '🛡️ Era Boss • Timeline',
      prompt: `What time period covers the ${era.name} unit?`,
      options: opts,
      correctIndex: opts.indexOf(periodAnswer),
      explanation: `${era.name} spans ${era.period} — "${era.subtitle}".`
    });
  }

  // Pull varied clue + composer questions across pieces in this era
  let idx = 0;
  while (questions.length < 5 && idx < eraPieces.length * 3) {
    const piece = eraPieces[idx % eraPieces.length];
    const mode = idx % 2;
    let q = null;
    if (mode === 0) {
      q = buildClueQuestion(piece, Math.floor(idx / eraPieces.length), allPieces, `${seed}-${idx}`);
    } else {
      q = buildComposerQuestion(piece, allPieces, `${seed}-${idx}`) ||
          buildClueQuestion(piece, 1, allPieces, `${seed}-alt-${idx}`);
    }
    if (q && !questions.some((existing) => existing.prompt === q.prompt)) {
      q.tag = `🛡️ Era Boss • ${q.tag.replace(/^[^\s]+\s/, '')}`;
      questions.push(q);
    }
    idx++;
  }

  // Fallback for single-piece eras (like Medieval)
  if (questions.length < 5 && eraPieces.length) {
    const piece = eraPieces[0];
    const fallbacks = [
      buildEraQuestion(piece, era, guide, `${seed}-fb1`),
      buildYearOrPerformerQuestion(piece, allPieces, `${seed}-fb2`),
      buildClueQuestion(piece, 2, allPieces, `${seed}-fb3`)
    ].filter(Boolean);
    for (const q of fallbacks) {
      if (questions.length >= 5) break;
      if (!questions.some((e) => e.prompt === q.prompt)) {
        questions.push(q);
      }
    }
  }

  return questions.slice(0, 5);
}
