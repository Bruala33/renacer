/**
 * PARSERS & PACKAGING ENGINE - BEATSTAR 3-LANE ADAPTATION
 * Supports: osu! Mania (.osu / .osz), Clone Hero (.chart / .mid / .sng / .7z / .rar / .zip)
 * Fixed 3-lane remap with polyphonic collision avoidance and hold-tail clearance.
 */

const _PARSERS_SCRIPT_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src)
  ? document.currentScript.src
  : null;

// ==========================================
// 1. DETERMINISTIC 3-LANE REMAPPER & STRICT 2-FINGER COLLISION RESOLVER
// ==========================================

class LaneRemapper {
  /**
   * Remapea un carril de origen (4K, 5K, 6K, 7K o X de osu!) a N carriles (3 o 4)
   * preservando el contorno direccional melódico (izquierda/centro/derecha).
   */
  static mapToLanes(originalLane, totalLanes = 4, targetLanes = 3, prevMappedLane = -1, prevOriginalLane = -1) {
    const numTarget = targetLanes === 4 ? 4 : 3;
    const clampedOrig = Math.max(0, Math.min(Math.max(1, totalLanes) - 1, originalLane ?? 0));

    if (numTarget === 4) {
      if (totalLanes <= 4) {
        return Math.min(3, Math.max(0, clampedOrig));
      }
      if (totalLanes === 5) {
        // 5K (Clone Hero 0..4) -> 4 carriles (0..3) con preservación de contorno en trastes centrales
        if (clampedOrig === 0) return 0;
        if (clampedOrig === 1) return 1;
        if (clampedOrig === 4) return 3;
        if (clampedOrig === 3) return prevMappedLane === 3 ? 2 : 3;
        // clampedOrig === 2 (traste amarillo central)
        if (prevOriginalLane !== -1 && prevMappedLane !== -1) {
          if (clampedOrig > prevOriginalLane) return Math.min(3, Math.max(1, prevMappedLane + 1));
          if (clampedOrig < prevOriginalLane) return Math.max(0, Math.min(2, prevMappedLane - 1));
        }
        return prevMappedLane === 1 ? 2 : 1;
      }
      const ratio4 = (clampedOrig + 0.5) / totalLanes;
      return Math.min(3, Math.max(0, Math.floor(ratio4 * 4)));
    }

    // Modo 3 carriles (0, 1, 2)
    if (totalLanes <= 3) {
      return Math.min(2, Math.max(0, clampedOrig));
    }
    if (totalLanes === 4) {
      if (clampedOrig === 0) return 0;
      if (clampedOrig === 3) return 2;
      // Columnas centrales (1 y 2): preservar dirección y alternancia en lugar de colapsar todo al carril 1
      if (prevOriginalLane !== -1 && prevMappedLane !== -1) {
        if (clampedOrig > prevOriginalLane && prevMappedLane < 2) return prevMappedLane + 1;
        if (clampedOrig < prevOriginalLane && prevMappedLane > 0) return prevMappedLane - 1;
        if (clampedOrig === prevOriginalLane) return prevMappedLane;
      }
      if (clampedOrig === 1) return prevMappedLane === 1 ? 0 : 1;
      return prevMappedLane === 1 ? 2 : 1;
    }
    if (totalLanes === 5) {
      // Clone Hero 5 trastes (0=Verde, 1=Rojo, 2=Amarillo, 3=Azul, 4=Naranja)
      if (clampedOrig === 0) return 0;
      if (clampedOrig === 4) return 2;
      if (clampedOrig === 2) return 1;
      if (clampedOrig === 1) {
        if (prevOriginalLane >= 2 && prevMappedLane === 2) return 1;
        return prevMappedLane === 0 ? 1 : 0;
      }
      if (clampedOrig === 3) {
        if (prevOriginalLane <= 2 && prevMappedLane === 0) return 1;
        return prevMappedLane === 2 ? 1 : 2;
      }
    }
    if (totalLanes === 6) {
      if (clampedOrig <= 1) return 0;
      if (clampedOrig <= 3) return 1;
      return 2;
    }
    const ratio = (clampedOrig + 0.5) / totalLanes;
    if (ratio <= 0.334) return 0;
    if (ratio <= 0.667) return 1;
    return 2;
  }

  static mapTo3K(originalLane, totalLanes = 4, prevMappedLane = -1, prevOriginalLane = -1) {
    return this.mapToLanes(originalLane, totalLanes, 3, prevMappedLane, prevOriginalLane);
  }

  /**
   * Downsampler Rítmico Inteligente y Balanceador de Dificultad para 2 Pulgares
   * IMPORTANTE: Mantiene intacto el timestamp_ms real de cada nota para sincronía exacta con el audio
   * de osu! y Clone Hero (cero notas fantasma o desplazadas).
   */
  static thinMultiLaneChart(rawNotes, totalLanes = 4, bpm = 120, stars = 3.0, densityMode = 'hard') {
    if (!rawNotes || rawNotes.length === 0) return [];

    const effectiveBpm = Math.max(60, Math.min(260, bpm || 120));
    const beatDurationMs = 60000 / effectiveBpm;
    const halfBeatMs = beatDurationMs / 2;
    const quarterBeatMs = beatDurationMs / 4;
    const s = Math.max(1.0, Math.min(10.0, parseFloat(stars) || 3.0));

    // Normalizar tiempos reales y ordenar primero
    const normalized = rawNotes.map(n => {
      const rawT = Number.isFinite(n.original_timestamp)
        ? n.original_timestamp
        : (Number.isFinite(n.timestamp_ms)
            ? n.timestamp_ms
            : (Number.isFinite(n.timeMs)
                ? n.timeMs
                : (Number.isFinite(n.timestamp) ? n.timestamp : (Number.isFinite(n.time) ? (n.time > 100 ? n.time : n.time * 1000) : 0))));
      const t = Math.round(Number.isFinite(rawT) ? rawT : 0);
      const isHold = n.type === 'hold' || (n.duration_ms && n.duration_ms > 140) || (n.duration && n.duration > 0.14) || (n.holdDuration && n.holdDuration > 0.14);
      return {
        ...n,
        type: isHold ? 'hold' : (n.type || 'tap'),
        timestamp_ms: t,
        original_timestamp: t,
        _isHold: isHold
      };
    }).sort((a, b) => a.timestamp_ms - b.timestamp_ms);

    // Anclar la rejilla métrica al primer ataque real de la canción
    const gridAnchorMs = normalized.length > 0 ? normalized[0].timestamp_ms : 0;

    // 1. Puntuación de importancia musical real (sin alterar timestamp_ms)
    const scoredNotes = normalized.map((n, idx) => {
      const t = n.timestamp_ms;
      const relT = Math.max(0, t - gridAnchorMs);

      const wholeRem = ((relT % beatDurationMs) + beatDurationMs) % beatDurationMs;
      const distWhole = Math.min(wholeRem, beatDurationMs - wholeRem);

      const halfRem = ((relT % halfBeatMs) + halfBeatMs) % halfBeatMs;
      const distHalf = Math.min(halfRem, halfBeatMs - halfRem);

      const quartRem = ((relT % quarterBeatMs) + quarterBeatMs) % quarterBeatMs;
      const distQuart = Math.min(quartRem, quarterBeatMs - quartRem);

      let score = 40;
      if (distWhole <= 60) {
        score = 100;
      } else if (distHalf <= 48) {
        score = 82;
      } else if (distQuart <= 36) {
        score = 64;
      }

      // Inicio de frase musical tras un silencio o respiro (>= 300ms): prioridad máxima para nunca perder el ataque
      const prevT = idx > 0 ? normalized[idx - 1].timestamp_ms : -Infinity;
      const nextT = idx + 1 < normalized.length ? normalized[idx + 1].timestamp_ms : Infinity;
      if (t - prevT >= 300) {
        score = Math.max(score, 95) + 25;
      }
      // Acordes reales compuestos por el mapper en osu!/Clone Hero tienen énfasis rítmico
      if (Math.abs(t - prevT) <= 18 || Math.abs(nextT - t) <= 18) {
        score += 18;
      }
      if (n._isHold) {
        score += 35;
      }

      return {
        ...n,
        timestamp_ms: t,
        original_timestamp: t,
        priority: score
      };
    });

    // 2. Parámetros según modo de densidad / dificultad (5 niveles calibrados: easy, medium, hard, extreme, impossible)
    let minEventGap = 88;
    let maxChordSize = 2;
    let minChordSpacing = 140;

    if (densityMode === 'easy') {
      minEventGap = 225; // ~225ms mínimo entre notas
      maxChordSize = 1;  // CERO acordes simultáneos
      minChordSpacing = Infinity;
    } else if (densityMode === 'medium') {
      minEventGap = 132; // ~132ms mínimo entre notas (streams divididos limpiamente a la mitad)
      maxChordSize = 2;
      minChordSpacing = 260;
    } else if (densityMode === 'impossible') {
      minEventGap = 24;  // MODO IMPOSIBLE (Solo osu!/BeatSaver/Clone Hero): conserva prácticamente el 100% de las ráfagas brutales del mapa
      maxChordSize = 2;
      minChordSpacing = 24;
    } else if (densityMode === 'extreme') {
      // Nivel EXTREMA intermedio entre Difícil e Imposible (equiparado físicamente a Extrema de Karaoke/Top: 5.4★ - 7.4★)
      minEventGap = Math.max(88, Math.min(104, Math.round(108 - (s - 5.0) * 7.5)));
      maxChordSize = 2;
      minChordSpacing = 135;
    } else {
      minEventGap = Math.max(106, Math.min(165, Math.round(165 - (s - 1.0) * 12.0)));
      maxChordSize = 2;
      minChordSpacing = 155;
    }

    const thinned = [];
    let lastEventTimestamp = -Infinity;
    let lastChordTimestamp = -Infinity;

    for (let i = 0; i < scoredNotes.length; i++) {
      const n = scoredNotes[i];
      const t = n.timestamp_ms;

      // Manejo de acordes simultáneos reales (<= 32ms)
      if (Math.abs(t - lastEventTimestamp) <= 32) {
        if (maxChordSize <= 1) {
          // En Fácil nos quedamos con la nota de mayor prioridad o hold del acorde
          const lastIdx = thinned.length - 1;
          if (lastIdx >= 0 && n.priority > thinned[lastIdx].priority) {
            thinned[lastIdx] = n;
          }
          continue;
        }
        if (t - lastChordTimestamp < minChordSpacing) {
          continue;
        }

        const chordNotes = thinned.filter(prev => Math.abs(prev.timestamp_ms - t) <= 32);
        const minChordPrio = densityMode === 'medium' ? 68 : (densityMode === 'impossible' ? 0 : (densityMode === 'extreme' ? 46 : 56));
        if (chordNotes.length < maxChordSize && n.priority >= minChordPrio) {
          thinned.push(n);
          lastChordTimestamp = t;
        }
        continue;
      }

      const gap = t - lastEventTimestamp;
      if (gap < minEventGap) {
        // Permitir inicios de hold o downbeats marcados según el escalón de dificultad
        if (densityMode === 'easy') continue;
        if (densityMode === 'medium') {
          if (gap < minEventGap * 0.82 || n.priority < 95) continue;
        } else if (densityMode === 'impossible') {
          if (gap < 18) continue;
        } else if (densityMode === 'extreme') {
          if (gap < 74 || (gap < minEventGap * 0.86 && n.priority < 88)) continue;
        } else {
          if (gap < minEventGap * 0.80 || n.priority < 82) continue;
        }
      }

      // Límite de densidad en ventana móvil de 600ms (solo en Imposible se eliminan por completo los topes)
      if (densityMode !== 'impossible') {
        const windowStart = t - 600;
        const notesInRecentWindow = thinned.filter(prev => prev.timestamp_ms >= windowStart);
        const maxWindowEvents = densityMode === 'easy'
          ? 3
          : (densityMode === 'medium'
              ? 4
              : (densityMode === 'extreme'
                  ? 6
                  : 5));
        if (notesInRecentWindow.length >= maxWindowEvents && n.priority < 110) {
          continue;
        }
      }

      lastEventTimestamp = t;
      thinned.push(n);

      // En Imposible (frecuente) y Extrema (moderado en acentos muy marcados): potenciar golpes fuertes con acorde doble de 2 pulgares
      const nextRaw = (i + 1 < scoredNotes.length) ? scoredNotes[i + 1] : null;
      const isSimultaneousWithNext = nextRaw && Math.abs(nextRaw.timestamp_ms - t) <= 32;
      const allowPowerChord = densityMode === 'impossible'
        ? (n.priority >= 80 && (t - lastChordTimestamp >= 145) && (!nextRaw || (nextRaw.timestamp_ms - t >= 85)))
        : (densityMode === 'extreme' && n.priority >= 98 && (t - lastChordTimestamp >= 340) && (!nextRaw || (nextRaw.timestamp_ms - t >= 145)));
      if (
        allowPowerChord &&
        !isSimultaneousWithNext &&
        n.type !== 'hold' &&
        !(n.duration_ms && n.duration_ms > 140)
      ) {
        const origLane = n.originalLane ?? n.lane ?? 0;
        const maxOrig = Math.max(2, (totalLanes || 4) - 1);
        const partnerOrig = origLane <= Math.floor(maxOrig / 2) ? maxOrig : 0;
        thinned.push({
          ...n,
          originalLane: partnerOrig,
          lane: partnerOrig,
          type: 'tap',
          duration_ms: null,
          end_timestamp_ms: null,
          _isExtremeChordCompanion: true
        });
        lastChordTimestamp = t;
      }
    }

    return thinned;
  }

  /**
   * Sanitizador Universal para 2 Dedos (Soporta 3 o 4 carriles)
   */
  static sanitizeForTwoFingers(notes, bpm = 120, stars = 3.0, densityMode = 'hard', targetLanes = 3) {
    if (!notes || notes.length === 0) return [];
    const numLanes = targetLanes === 4 ? 4 : 3;
    const maxLaneIdx = numLanes - 1;

    if (numLanes === 4 && notes.length > 0) {
      let lane3Count = 0;
      for (let i = 0; i < notes.length; i++) {
        if (Math.round(notes[i].lane ?? 0) === 3) lane3Count++;
      }
      // Si el chart original viene de 3 carriles (0, 1, 2) o casi no usa el 4to carril (lane 3),
      // redistribuir equilibradamente entre los 4 carriles (0, 1, 2, 3) antes de procesar holds
      if (lane3Count < notes.length * 0.10) {
        let c0 = 0, c1 = 0, c2 = 0;
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          const rawL = Math.max(0, Math.min(3, Math.round(n.lane ?? 0)));
          if (rawL === 0) {
            n.lane = (c0++ % 3 === 2) ? 1 : 0;
          } else if (rawL === 1) {
            n.lane = (c1++ % 2 === 0) ? 1 : 2;
          } else if (rawL === 2) {
            n.lane = (c2++ % 3 === 0) ? 2 : 3;
          }
        }
      }
    }

    const preThinned = this.thinMultiLaneChart(notes, numLanes, bpm, stars, densityMode);
    const sorted = [...preThinned].sort((a, b) => a.timestamp_ms - b.timestamp_ms);

    const maxChordLimit = densityMode === 'easy' ? 1 : 2;

    // 1. Agrupar en acordes instantáneos (<= 35ms)
    const chordGroups = [];
    let currentGroup = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
      const curr = sorted[i];
      const anchor = currentGroup[0];
      if (Math.abs(curr.timestamp_ms - anchor.timestamp_ms) <= 35) {
        currentGroup.push(curr);
      } else {
        chordGroups.push(currentGroup);
        currentGroup = [curr];
      }
    }
    if (currentGroup.length > 0) chordGroups.push(currentGroup);

    // 2. En cada acorde: Máximo maxChordLimit notas, cada una en carril distinto
    const pass1Notes = [];
    const allLaneIndices = numLanes === 4 ? [0, 1, 2, 3] : [0, 1, 2];

    for (const group of chordGroups) {
      // Ordenar el acorde de izquierda a derecha según su carril original para mantener coherencia espacial
      group.sort((a, b) => (a.originalLane ?? a.lane ?? 0) - (b.originalLane ?? b.lane ?? 0));
      const usedLanes = new Set();
      const kept = [];

      for (const n of group) {
        if (kept.length >= maxChordLimit) break;

        let targetLane = Math.max(0, Math.min(maxLaneIdx, n.lane ?? 1));
        if (usedLanes.has(targetLane)) {
          const candidates = allLaneIndices
            .filter(l => !usedLanes.has(l))
            .sort((a, b) => Math.abs(a - targetLane) - Math.abs(b - targetLane));
          if (candidates.length > 0) {
            targetLane = candidates[0];
          } else {
            continue;
          }
        }

        usedLanes.add(targetLane);
        n.lane = targetLane;
        kept.push(n);
      }
      pass1Notes.push(...kept);
    }

    // 3. Anti-Jackhammer (evita ráfagas imposibles en el mismo carril alternando al carril vecino libre)
    const minSameLaneGap = densityMode === 'easy'
      ? 240
      : (densityMode === 'medium'
          ? 170
          : (densityMode === 'impossible'
              ? 48
              : (densityMode === 'extreme'
                  ? 82
                  : (stars < 5.0 ? 150 : 125))));
    const pass2Notes = [];
    const laneLastHitTime = new Array(numLanes).fill(-Infinity);

    for (let i = 0; i < pass1Notes.length; i++) {
      const n = pass1Notes[i];
      const t = n.timestamp_ms;
      n.lane = Math.max(0, Math.min(maxLaneIdx, n.lane ?? 1));

      const lastSameLaneTime = laneLastHitTime[n.lane];
      if (t - lastSameLaneTime < minSameLaneGap && n.type === 'tap') {
        const candidates = allLaneIndices
          .filter(l => l !== n.lane)
          .sort((a, b) => Math.abs(a - n.lane) - Math.abs(b - n.lane));
        let alternated = false;
        for (const alt of candidates) {
          if (t - laneLastHitTime[alt] >= minSameLaneGap) {
            const recentAroundT = pass2Notes.filter(prev => Math.abs(prev.timestamp_ms - t) <= 24);
            const usedLanesAroundT = new Set(recentAroundT.map(r => r.lane));
            if (!usedLanesAroundT.has(alt) && usedLanesAroundT.size < maxChordLimit) {
              n.lane = alt;
              alternated = true;
              break;
            }
          }
        }
        if (!alternated) {
          // En Imposible conservar ráfagas ultra rápidas si hay >= 38ms; en Extrema >= 64ms
          const minJackFloor = densityMode === 'impossible' ? 38 : (densityMode === 'extreme' ? 64 : Infinity);
          if (t - lastSameLaneTime < minJackFloor) {
            continue;
          }
        }
      }

      const recent = pass2Notes.filter(prev => Math.abs(prev.timestamp_ms - t) <= 24);
      const recentLanes = new Set(recent.map(r => r.lane));
      if (!recentLanes.has(n.lane) && recentLanes.size >= maxChordLimit) {
        continue;
      }

      laneLastHitTime[n.lane] = t;
      pass2Notes.push(n);
    }

    // 4. Regla Estricta de Holds (Solo laterales extremos y Cero Solapamiento)
    return this.enforceStrictLateralHoldsAndAntiOverlap(pass2Notes, numLanes, densityMode);
  }

  /**
   * REGLA ESTRICTA DE HOLDS (SOLO LATERALES Y SIN SOLAPAMIENTO):
   * 1. Las notas largas se ubican en los carriles exteriores (0 o maxLaneIdx) para ergonomía de pulgares.
   * 2. Ninguna nota puede aparecer en el mismo carril mientras un hold esté activo (+60ms margen).
   * 3. Nunca hay más de 1 Hold activo a la vez.
   */
  static enforceStrictLateralHoldsAndAntiOverlap(notes, targetLanes = 3, densityMode = 'hard') {
    if (!notes || notes.length === 0) return [];
    const numLanes = targetLanes === 4 ? 4 : 3;
    const maxLaneIdx = numLanes - 1;
    const allLaneIndices = numLanes === 4 ? [0, 1, 2, 3] : [0, 1, 2];
    const isImpossible = (densityMode === 'impossible');
    const isHighSpeed = (isImpossible || densityMode === 'extreme');

    const sorted = [...notes].sort((a, b) => a.timestamp_ms - b.timestamp_ms);
    const SAFETY_MARGIN_MS = isImpossible ? 32 : (densityMode === 'extreme' ? 46 : 60);

    const processedHolds = [];
    const nonHoldNotes = [];

    for (const n of sorted) {
      const isHold = n.type === 'hold' || (n.duration_ms && n.duration_ms > 140);
      if (isHold) {
        n.type = 'hold';
        n.duration_ms = Math.max(200, n.duration_ms || 600);
        n.end_timestamp_ms = n.end_timestamp_ms || (n.timestamp_ms + n.duration_ms);
        processedHolds.push(n);
      } else {
        n.type = n.type || 'tap';
        nonHoldNotes.push(n);
      }
    }

    const finalHolds = [];
    const holdIntervals = []; // { lane, start, end }

    for (const h of processedHolds) {
      const start = h.timestamp_ms;
      let end = h.end_timestamp_ms || (start + (h.duration_ms || 600));

      // En Extrema e Imposible: si un hold taparía ráfagas rápidas o acordes dobles siguientes, acortarlo o convertirlo en tap
      if (isHighSpeed) {
        for (let k = 0; k < nonHoldNotes.length; k++) {
          const nt = nonHoldNotes[k].timestamp_ms;
          if (nt > start + 35 && nt <= end + SAFETY_MARGIN_MS) {
            end = Math.min(end, nt - SAFETY_MARGIN_MS - 10);
            break;
          }
        }
        if (end - start < 220) {
          h.type = 'tap';
          h.lane = Math.max(0, Math.min(maxLaneIdx, h.lane ?? 1));
          h.duration_ms = 0;
          delete h.end_timestamp_ms;
          nonHoldNotes.push(h);
          continue;
        }
      }

      const anyHoldActive = holdIntervals.some(i => !(end + SAFETY_MARGIN_MS <= i.start || start >= i.end + SAFETY_MARGIN_MS));

      if (anyHoldActive) {
        h.type = 'tap';
        h.lane = Math.max(0, Math.min(maxLaneIdx, h.lane ?? 1));
        h.duration_ms = 0;
        delete h.end_timestamp_ms;
        nonHoldNotes.push(h);
        continue;
      }

      let chosenLane = (h.lane === 0 || h.lane === maxLaneIdx)
        ? h.lane
        : (h.lane < numLanes / 2 ? 0 : maxLaneIdx);

      h.lane = chosenLane;
      h.end_timestamp_ms = end;
      h.duration_ms = end - start;
      holdIntervals.push({
        lane: chosenLane,
        start: start,
        end: end
      });
      finalHolds.push(h);
    }

    nonHoldNotes.sort((a, b) => a.timestamp_ms - b.timestamp_ms);

    const finalTaps = [];
    const conflictWindowMs = isImpossible ? 20 : (densityMode === 'extreme' ? 32 : 45);
    for (const n of nonHoldNotes) {
      const t = n.timestamp_ms;
      const activeHold = holdIntervals.find(h => t >= h.start - 30 && t <= h.end + SAFETY_MARGIN_MS);

      if (activeHold) {
        const alreadyHasTapDuringHold = finalTaps.some(prev => Math.abs(prev.timestamp_ms - t) <= (isImpossible ? 26 : (densityMode === 'extreme' ? 42 : 60)));
        if (alreadyHasTapDuringHold) {
          continue;
        }

        const freeLanes = allLaneIndices.filter(l => l !== activeHold.lane);
        let targetLane = freeLanes.includes(n.lane) ? n.lane : freeLanes[0];

        n.lane = targetLane;
        finalTaps.push(n);
        continue;
      }

      let targetLane = Math.max(0, Math.min(maxLaneIdx, n.lane ?? 1));
      const tapConflict = finalTaps.some(prev => prev.lane === targetLane && Math.abs(prev.timestamp_ms - t) <= conflictWindowMs);
      if (tapConflict) {
        const freeCandidate = allLaneIndices.find(l => {
          const hasTap = finalTaps.some(prev => prev.lane === l && Math.abs(prev.timestamp_ms - t) <= conflictWindowMs);
          return !hasTap;
        });
        if (freeCandidate !== undefined) {
          const simultaneousCount = finalTaps.filter(prev => Math.abs(prev.timestamp_ms - t) <= conflictWindowMs).length;
          if (simultaneousCount >= 2) {
            continue;
          }
          n.lane = freeCandidate;
        } else {
          continue;
        }
      }

      finalTaps.push(n);
    }

    // 3. Fusionar y estilizar swipes
    const merged = [...finalHolds, ...finalTaps].sort((a, b) => a.timestamp_ms - b.timestamp_ms);
    merged.forEach((n, idx) => {
      n.id = idx + 1;
      if (n.type === 'tap' && idx % 22 === 21) {
        n.type = 'swipe';
        if (n.lane === 0) n.direction = 'left';
        else if (n.lane === maxLaneIdx) n.direction = 'right';
        else n.direction = (idx % 2 === 0) ? 'up' : 'down';
      }
    });

    return merged;
  }

  /**
   * Resuelve colisiones iniciales y sanitiza para 2 dedos en 3 o 4 carriles
   */
  static resolveCollisions(rawNotes, totalLanes = 4, bpm = 120, stars = 3.0, densityMode = 'hard', targetLanes = 3) {
    if (!rawNotes || rawNotes.length === 0) return [];
    const numLanes = targetLanes === 4 ? 4 : 3;

    // Paso 1: Poda de canales múltiples manteniendo timestamps exactos
    const thinned = this.thinMultiLaneChart(rawNotes, totalLanes, bpm, stars, densityMode);

    // Paso 2: Mapear carriles preservando el contorno melódico entre notas consecutivas
    let prevMapped = -1;
    let prevOrig = -1;
    const mapped = thinned.map(n => {
      const orig = n.originalLane ?? n.lane ?? 0;
      const lane = this.mapToLanes(orig, totalLanes, numLanes, prevMapped, prevOrig);
      prevMapped = lane;
      prevOrig = orig;
      return {
        ...n,
        originalLane: orig,
        sourceKeys: totalLanes,
        lane
      };
    });

    // Paso 3: Sanitización universal a 2 dedos + Holds laterales
    return this.sanitizeForTwoFingers(mapped, bpm, stars, densityMode, numLanes);
  }

  /**
   * Infiere el tier de densidad ('easy', 'medium', 'hard', 'extreme', 'impossible') a partir de ID/nombre/estrellas
   */
  static inferDensityModeFromDiff(diffIdOrName, stars = null) {
    const raw = String(diffIdOrName || '').toLowerCase().trim();
    if (raw.startsWith('easy::') || raw === 'easy' || raw === 'tier_easy' || raw === 'diff_easy' || raw.includes('fácil') || raw.includes('facil') || raw.includes('beginner')) {
      return 'easy';
    }
    if (raw.startsWith('medium::') || raw === 'medium' || raw === 'tier_medium' || raw === 'diff_normal' || raw === 'diff_medium' || raw.includes('media') || raw.includes('medio') || raw.includes('normal') || raw.includes('medium')) {
      return 'medium';
    }
    if (raw.startsWith('impossible::') || raw === 'impossible' || raw === 'tier_impossible' || raw === 'diff_impossible' || raw.includes('imposible') || raw.includes('impossible')) {
      return 'impossible';
    }
    if (raw.startsWith('extreme::') || raw === 'extreme' || raw === 'tier_extreme' || raw === 'diff_extreme' || raw.includes('extrema') || raw.includes('extremo') || raw.includes('extreme')) {
      return 'extreme';
    }
    if (raw.startsWith('hard::') || raw === 'hard' || raw === 'tier_hard' || raw === 'diff_hard' || raw.includes('difícil') || raw.includes('dificil') || raw.includes('hard')) {
      return 'hard';
    }
    // Etiquetas nativas de mappers (cuando no llevan prefijo de tier explícito)
    if (raw.includes('expert+') || raw.includes('lunatic') || raw.includes('hell') || raw.includes('god')) {
      return 'impossible';
    }
    if (raw.includes('insana') || raw.includes('insane') || raw.includes('master')) {
      return 'extreme';
    }
    if (raw.includes('expert')) {
      return 'hard';
    }
    const s = parseFloat(stars);
    if (Number.isFinite(s)) {
      if (s <= 2.35) return 'easy';
      if (s <= 3.75) return 'medium';
      if (s >= 7.55) return 'impossible';
      if (s >= 5.35) return 'extreme';
    }
    return 'hard';
  }

  static extractSourceDiffId(diffId) {
    const raw = String(diffId || '').trim();
    if (raw.includes('::')) {
      return raw.split('::').slice(1).join('::');
    }
    return raw;
  }

  static getStandardTierName(densityMode) {
    if (densityMode === 'easy') return 'Fácil';
    if (densityMode === 'medium') return 'Media';
    if (densityMode === 'impossible') return 'Imposible';
    if (densityMode === 'extreme') return 'Extrema';
    return 'Difícil';
  }

  /**
   * Calcula las estrellas reales y objetivas (1.2★ a 10.0★) de un chart jugable de 2 pulgares.
   * Garantiza que Extrema (5.4★ - 7.4★) tenga la misma exigencia física entre Karaoke/Top y mapas osu!,
   * mientras que Imposible (7.6★ - 10.0★) queda reservada a la barbaridad real sin recortes de osu!/BeatSaver/Clone Hero.
   */
  static calculateObjectiveStars(notes, bpm = 120, densityMode = null, fallbackStars = null) {
    const mode = densityMode || this.inferDensityModeFromDiff('', fallbackStars);
    if (!Array.isArray(notes) || notes.length < 8) {
      if (mode === 'easy') return 1.6;
      if (mode === 'medium') return 2.9;
      if (mode === 'impossible') return 8.2;
      if (mode === 'extreme') return 6.0;
      return 4.3;
    }

    const valid = notes
      .filter(n => n && !n.isMine)
      .map(n => {
        const t = Number.isFinite(n.timestamp_ms)
          ? n.timestamp_ms
          : (Number.isFinite(n.timeMs) ? n.timeMs : (Number.isFinite(n.timestamp) ? n.timestamp : (Number.isFinite(n.time) ? (n.time > 100 ? n.time : n.time * 1000) : 0)));
        const dur = Number.isFinite(n.duration_ms) ? n.duration_ms : (Number.isFinite(n.holdDuration) ? n.holdDuration * 1000 : 0);
        return { t: Math.round(t), isHold: n.type === 'hold' || dur >= 180 };
      })
      .sort((a, b) => a.t - b.t);

    if (valid.length < 8) return mode === 'easy' ? 1.5 : 3.0;

    // Agrupar notas simultáneas (<= 35ms) en eventos rítmicos reales
    const events = [];
    let curGroup = [valid[0]];
    for (let i = 1; i < valid.length; i++) {
      if (Math.abs(valid[i].t - curGroup[0].t) <= 35) {
        curGroup.push(valid[i]);
      } else {
        events.push(curGroup);
        curGroup = [valid[i]];
      }
    }
    if (curGroup.length > 0) events.push(curGroup);

    const spanSec = Math.max(18, (events[events.length - 1][0].t - events[0][0].t) / 1000);
    const eventCount = events.length;
    const avgEps = eventCount / spanSec;

    let chordEvents = 0;
    let holdNotes = 0;
    let fastGaps = 0;
    let burstGaps = 0;
    let ultraBurstGaps = 0;

    for (let i = 0; i < events.length; i++) {
      const g = events[i];
      if (g.length >= 2) chordEvents++;
      for (const item of g) {
        if (item.isHold) holdNotes++;
      }
      if (i > 0) {
        const gap = g[0].t - events[i - 1][0].t;
        if (gap < 145) fastGaps++;
        if (gap < 95) burstGaps++;
        if (gap < 62) ultraBurstGaps++;
      }
    }

    // Densidad pico sostenida en ventanas de 4 segundos (percentil 85 y percentil 95)
    const windowEpsList = [];
    let leftIdx = 0;
    for (let rightIdx = 0; rightIdx < events.length; rightIdx++) {
      const rightT = events[rightIdx][0].t;
      while (leftIdx < rightIdx && rightT - events[leftIdx][0].t > 4000) {
        leftIdx++;
      }
      if (rightT - events[0][0].t >= 3000) {
        windowEpsList.push((rightIdx - leftIdx + 1) / 4.0);
      }
    }
    windowEpsList.sort((a, b) => a - b);
    const p85Eps = windowEpsList.length > 0
      ? windowEpsList[Math.min(windowEpsList.length - 1, Math.floor(windowEpsList.length * 0.85))]
      : avgEps * 1.25;
    const p95Eps = windowEpsList.length > 0
      ? windowEpsList[Math.min(windowEpsList.length - 1, Math.floor(windowEpsList.length * 0.95))]
      : p85Eps * 1.15;

    const chordRatio = chordEvents / Math.max(1, eventCount);
    const holdRatio = holdNotes / Math.max(1, valid.length);
    const fastRatio = fastGaps / Math.max(1, eventCount - 1);
    const burstRatio = burstGaps / Math.max(1, eventCount - 1);
    const ultraRatio = ultraBurstGaps / Math.max(1, eventCount - 1);

    const rawStars = 0.65 + (avgEps * 0.56) + (p85Eps * 0.34) + (chordRatio * 1.15) + (holdRatio * 0.35) + (fastRatio * 1.05) + (burstRatio * 1.25) + (ultraRatio * 1.65);

    // Calibrar dentro de la banda física real del tier elegido para consistencia total entre catálogos
    let finalStars = rawStars;
    if (mode === 'easy') {
      finalStars = Math.max(1.2, Math.min(2.3, 1.15 + (rawStars - 1.0) * 0.42));
    } else if (mode === 'medium') {
      finalStars = Math.max(2.4, Math.min(3.7, 2.35 + (rawStars - 1.8) * 0.48));
    } else if (mode === 'hard') {
      finalStars = Math.max(3.8, Math.min(5.3, 3.75 + (rawStars - 2.6) * 0.52));
    } else if (mode === 'extreme') {
      // Tanto Karaoke Extrema como osu! Extrema intermedio viven en [5.4★ - 7.4★] con el mismo baremo físico
      finalStars = Math.max(5.4, Math.min(7.4, 5.35 + Math.max(0, rawStars - 3.6) * 0.52));
    } else if (mode === 'impossible') {
      // Exclusivo de mapas salvajes osu!/BeatSaver/Clone Hero: [7.6★ - 10.0★]
      const impScore = rawStars + (p95Eps * 0.18);
      finalStars = Math.max(7.6, Math.min(10.0, 7.55 + Math.max(0, impScore - 5.2) * 0.44));
    }

    return Math.round(finalStars * 10) / 10;
  }

  /**
   * Normaliza las dificultades de cualquier canción del catálogo a:
   * - Karaoke / Top / Comunidad: { Fácil, Media, Difícil, Extrema } (máximo Extrema 5.4★-7.3★)
   * - Mapas osu! / BeatSaver / Clone Hero: { Fácil, Media, Difícil, Extrema (intermedia), Imposible (solo mapas salvajes) }
   */
  static normalizeSongDifficulties(item, fallbackId = '') {
    if (!item || typeof item !== 'object') return [];
    if (Array.isArray(item)) {
      const normalizedArr = item.map((d, idx) => {
        if (!d || typeof d !== 'object') return null;
        const mode = d.densityMode || this.inferDensityModeFromDiff(d.id || d.name, d.stars);
        const stdName = this.getStandardTierName(mode);
        const starsVal = Math.round((parseFloat(d.stars) || (mode === 'easy' ? 1.7 : mode === 'medium' ? 3.0 : mode === 'hard' ? 4.5 : mode === 'extreme' ? 6.2 : 8.4)) * 10) / 10;
        const dId = d.id || (fallbackId ? `${fallbackId}_${mode}` : mode);
        return {
          ...d,
          id: dId,
          sourceDiffId: d.sourceDiffId || dId,
          densityMode: mode,
          name: stdName,
          stars: starsVal,
          keys: d.keys || 3,
          label: `${stdName} (${starsVal.toFixed(1)}★)`
        };
      }).filter(Boolean);
      return normalizedArr;
    }
    if (item._diffsNormalizedVersion === 2 && Array.isArray(item.difficulties) && item.difficulties.length > 0) {
      if (Array.isArray(item.diffs) && item.diffs !== item.difficulties) {
        item.diffs = item.difficulties;
      }
      return item.difficulties;
    }

    const srcLower = String(item.source || item.source_name || '').toLowerCase();
    const idStr = String(item.id || '');
    const isAutoOrMagic = Boolean(
      item._isAutoGeneratedDsp ||
      item._isMagicKey ||
      srcLower === 'auto_dsp' ||
      srcLower === 'magic_youtube' ||
      idStr.startsWith('auto_dsp_') ||
      idStr.startsWith('dsp_') ||
      idStr.startsWith('magic_yt_')
    );
    if (isAutoOrMagic && Array.isArray(item.difficulties) && item.difficulties.length > 0) {
      const preserved = this.normalizeSongDifficulties(item.difficulties, idStr);
      item.difficulties = preserved;
      item.diffs = preserved;
      item._diffsNormalizedVersion = 2;
      return preserved;
    }

    const isExplicitMapped = Boolean(
      srcLower.includes('osu') ||
      srcLower.includes('beatsaver') ||
      srcLower.includes('beat saber') ||
      srcLower.includes('clonehero') ||
      srcLower.includes('clone hero') ||
      srcLower.includes('catboy') ||
      srcLower.includes('nerinyan') ||
      idStr.startsWith('osu_') ||
      idStr.startsWith('bs_') ||
      idStr.startsWith('clonehero_') ||
      idStr.startsWith('ch_') ||
      item.sng_url ||
      item.bs_hash
    );

    let effBpm = Number(item.bpm || item.metadata?.bpm) || 120;
    while (effBpm > 195) effBpm /= 2;
    while (effBpm < 75) effBpm *= 2;
    const tempoFactor = Math.max(0.85, Math.min(1.22, effBpm / 120));

    const standardized = [];

    if (!isExplicitMapped) {
      // Karaoke / Canciones Top / Catálogo vocal / Comunidad: máximo 4 categorías (NUNCA Imposible)
      const rawNotesCount = Number(
        item.total_notes ||
        item.notes_count ||
        (Array.isArray(item.notes) ? item.notes.length : 0) ||
        item.metadata?.total_notes ||
        340
      );
      // Índice objetivo de densidad natural de la canción según sus notas reales y tempo
      const naturalDensity = (rawNotesCount / 108) * (0.76 + 0.24 * tempoFactor);

      // 1. Fácil (Siempre disponible, filtra suavemente las notas reales a tempo)
      const easyStars = Math.max(1.2, Math.min(2.3, Math.round((1.25 + Math.min(0.95, naturalDensity * 0.16)) * 10) / 10));
      standardized.push({
        id: 'easy',
        sourceDiffId: 'easy',
        densityMode: 'easy',
        name: 'Fácil',
        stars: easyStars,
        keys: 3,
        label: `Fácil (${easyStars.toFixed(1)}★)`
      });

      // 2. Media (Solo si la canción tiene suficientes notas reales para nivel intermedio: >= 200 notas)
      if (rawNotesCount >= 200 || naturalDensity >= 2.15) {
        const medStars = Math.max(2.4, Math.min(3.7, Math.round((2.4 + Math.min(1.25, (naturalDensity - 1.7) * 0.30)) * 10) / 10));
        standardized.push({
          id: 'medium',
          sourceDiffId: 'medium',
          densityMode: 'medium',
          name: 'Media',
          stars: medStars,
          keys: 3,
          label: `Media (${medStars.toFixed(1)}★)`
        });
      }

      // 3. Difícil (Solo si la canción tiene ritmo real suficiente sin inventar rellenos artificiales: >= 325 notas)
      if (rawNotesCount >= 325 || naturalDensity >= 3.25) {
        const hardStars = Math.max(3.8, Math.min(5.2, Math.round((3.75 + Math.min(1.40, (naturalDensity - 2.9) * 0.36)) * 10) / 10));
        standardized.push({
          id: 'hard',
          sourceDiffId: 'hard',
          densityMode: 'hard',
          name: 'Difícil',
          stars: hardStars,
          keys: 3,
          label: `Difícil (${hardStars.toFixed(1)}★)`
        });
      }

      // 4. Extrema (Techo máximo de canciones Karaoke/Top/Comunidad: 5.4★ - 7.3★, equiparada al nuevo Extrema intermedio de osu!)
      if (rawNotesCount >= 340 || naturalDensity >= 3.35) {
        const extStars = Math.max(5.4, Math.min(7.3, Math.round((5.4 + Math.min(1.85, Math.max(0, naturalDensity - 3.2) * 0.42)) * 10) / 10));
        standardized.push({
          id: 'extreme',
          sourceDiffId: 'extreme',
          densityMode: 'extreme',
          name: 'Extrema',
          stars: extStars,
          keys: 3,
          label: `Extrema (${extStars.toFixed(1)}★)`
        });
      }
    } else {
      // Canciones mapeadas externas (osu!, BeatSaver, Clone Hero)
      const incomingDiffs = Array.isArray(item.difficulties) && item.difficulties.length > 0
        ? item.difficulties
        : (Array.isArray(item.diffs) && item.diffs.length > 0 ? item.diffs : null);

      if (!Array.isArray(item._rawDifficulties) && incomingDiffs) {
        const looksLikeLegacyNormalized = incomingDiffs.every(d => d && ['easy', 'medium', 'hard', 'extreme', 'impossible'].includes(d.densityMode));
        if (looksLikeLegacyNormalized) {
          // Reconstruir fielmente estrellas crudas de origen si venía guardado en caché/IndexedDB con el esquema antiguo de 4 niveles
          item._rawDifficulties = incomingDiffs.map(d => {
            let origStars = parseFloat(d.stars) || 3.5;
            if (d.densityMode === 'extreme' && origStars >= 5.4) {
              origStars = 3.5 + ((origStars - 5.35) / (0.48 * tempoFactor));
            }
            return {
              id: this.extractSourceDiffId(d.sourceDiffId || d.id || 'default'),
              name: d.name || 'Normal',
              stars: Math.round(origStars * 10) / 10,
              keys: d.keys || 4,
              nps: d.nps || 0,
              notes_count: d.notes_count || d.notesCount || 0
            };
          });
        } else {
          item._rawDifficulties = incomingDiffs.map(d => ({ ...d }));
        }
      }

      const baseList = Array.isArray(item._rawDifficulties) && item._rawDifficulties.length > 0
        ? item._rawDifficulties
        : (incomingDiffs || [{ id: 'default', name: 'Normal', stars: parseFloat(item.stars) || 4.2, keys: 4 }]);

      const rawDiffs = [...baseList].sort((a, b) => (parseFloat(a.stars) || 3.0) - (parseFloat(b.stars) || 3.0));

      const minRawStars = Math.max(0.8, parseFloat(rawDiffs[0]?.stars) || 2.0);
      const maxRawDiff = rawDiffs[rawDiffs.length - 1];
      const maxRawStars = Math.max(minRawStars, parseFloat(maxRawDiff?.stars) || 4.2);
      const maxRawNotes = Math.max(
        Number(item.notes_count || item.total_notes || 0),
        ...rawDiffs.map(d => Number(d.notes_count || d.notesCount || 0))
      );
      const maxRawNps = Math.max(
        0,
        ...rawDiffs.map(d => parseFloat(d.nps) || 0)
      );

      const pickClosestRawDiff = (targetStar) => {
        let best = rawDiffs[0];
        let bestDist = Infinity;
        for (const d of rawDiffs) {
          const s = parseFloat(d.stars) || 3.0;
          const dist = Math.abs(s - targetStar);
          if (dist < bestDist) {
            bestDist = dist;
            best = d;
          }
        }
        return best || maxRawDiff;
      };

      // 1. Fácil (1.2★ - 2.3★)
      const easySource = pickClosestRawDiff(1.8);
      const easySrcId = this.extractSourceDiffId(easySource.sourceDiffId || easySource.id || 'default');
      const easyStars = Math.max(1.2, Math.min(2.3, Math.round((1.25 + Math.min(0.95, minRawStars * 0.22 * tempoFactor)) * 10) / 10));
      standardized.push({
        id: `easy::${easySrcId}`,
        sourceDiffId: easySrcId,
        densityMode: 'easy',
        name: 'Fácil',
        stars: easyStars,
        keys: easySource.keys || 4,
        label: `Fácil (${easyStars.toFixed(1)}★)`
      });

      // 2. Media (2.4★ - 3.7★, si el mapa real supera 2.2★)
      if (maxRawStars >= 2.2) {
        const medSource = pickClosestRawDiff(3.1);
        const medSrcId = this.extractSourceDiffId(medSource.sourceDiffId || medSource.id || 'default');
        const medBase = Math.min(maxRawStars, Math.max(2.2, parseFloat(medSource.stars) || 3.0));
        const medStars = Math.max(2.4, Math.min(3.7, Math.round((2.4 + Math.min(1.25, (medBase - 1.6) * 0.36 * tempoFactor)) * 10) / 10));
        standardized.push({
          id: `medium::${medSrcId}`,
          sourceDiffId: medSrcId,
          densityMode: 'medium',
          name: 'Media',
          stars: medStars,
          keys: medSource.keys || 4,
          label: `Media (${medStars.toFixed(1)}★)`
        });
      }

      // 3. Difícil (3.8★ - 5.3★, si el mapa real supera 3.2★)
      if (maxRawStars >= 3.2) {
        const hardSource = pickClosestRawDiff(4.2);
        const hardSrcId = this.extractSourceDiffId(hardSource.sourceDiffId || hardSource.id || 'default');
        const hardBase = Math.min(maxRawStars, Math.max(3.2, parseFloat(hardSource.stars) || 4.1));
        const hardStars = Math.max(3.8, Math.min(5.3, Math.round((3.78 + Math.min(1.45, (hardBase - 3.0) * 0.46 * tempoFactor)) * 10) / 10));
        standardized.push({
          id: `hard::${hardSrcId}`,
          sourceDiffId: hardSrcId,
          densityMode: 'hard',
          name: 'Difícil',
          stars: hardStars,
          keys: hardSource.keys || 4,
          label: `Difícil (${hardStars.toFixed(1)}★)`
        });
      }

      // 4. Extrema INTERMEDIA (5.4★ - 7.4★): Escalón real entre Difícil e Imposible, coherente en estrellas con Extrema de Karaoke/Top
      if (maxRawStars >= 4.0) {
        // Si el pack tiene varias dificultades altas (ej. Insane 5.2★ y Extra 7.1★), elegir la intermedia-alta (~5.3★) como fuente de Extrema
        const extSource = (rawDiffs.length >= 3 && maxRawStars >= 5.6) ? pickClosestRawDiff(5.3) : maxRawDiff;
        const extSrcId = this.extractSourceDiffId(extSource.sourceDiffId || extSource.id || 'default');
        const extBase = Math.min(maxRawStars, Math.max(4.0, parseFloat(extSource.stars) || maxRawStars));
        const extStars = Math.max(5.4, Math.min(7.4, Math.round((5.4 + Math.min(1.95, Math.max(0, extBase - 3.85) * 0.46 * tempoFactor)) * 10) / 10));
        standardized.push({
          id: `extreme::${extSrcId}`,
          sourceDiffId: extSrcId,
          densityMode: 'extreme',
          name: 'Extrema',
          stars: extStars,
          keys: extSource.keys || maxRawDiff.keys || 4,
          label: `Extrema (${extStars.toFixed(1)}★)`
        });
      }

      // 5. IMPOSIBLE (7.6★ - 10.0★): EXCLUSIVA para mapas salvajes de osu!, BeatSaver y Clone Hero con densidad extrema real
      const qualifiesForImpossible = (
        maxRawStars >= 5.1 ||
        maxRawNps >= 6.2 ||
        (maxRawStars >= 4.8 && maxRawNotes >= 650) ||
        (maxRawStars >= 4.85 && effBpm >= 175)
      );
      if (qualifiesForImpossible) {
        const impSrcId = this.extractSourceDiffId(maxRawDiff.sourceDiffId || maxRawDiff.id || 'default');
        const noteBonus = maxRawNotes >= 700 ? Math.min(0.65, (maxRawNotes - 700) / 1400) : 0;
        const impStars = Math.max(
          7.6,
          Math.min(10.0, Math.round((7.6 + Math.min(2.4, (Math.max(0, maxRawStars - 4.9) * 0.58 * tempoFactor) + noteBonus)) * 10) / 10)
        );
        standardized.push({
          id: `impossible::${impSrcId}`,
          sourceDiffId: impSrcId,
          densityMode: 'impossible',
          name: 'Imposible',
          stars: impStars,
          keys: maxRawDiff.keys || 4,
          isImpossibleTier: true,
          label: `Imposible (${impStars.toFixed(1)}★)`
        });
      }
    }

    item.difficulties = standardized;
    if (Array.isArray(item.diffs)) {
      item.diffs = standardized;
    }
    item._diffsNormalized = true;
    item._diffsNormalizedVersion = 2;
    const defaultDiff = standardized.find(d => d.densityMode === 'hard') || standardized[standardized.length - 1];
    if (defaultDiff) {
      item.stars = defaultDiff.stars;
      item.difficulty_name = defaultDiff.name;
    }
    return standardized;
  }
}

// ==========================================
// 2. PARSER: OSU! MANIA & OSU! STANDARD (.osu)
// ==========================================

class OsuManiaParser {
  static parse(osuText, targetLanes = 3, densityMode = 'hard') {
    const lines = osuText.split(/\r?\n/);
    let currentSection = '';
    
    let audioFilename = 'audio.mp3';
    let audioLeadIn = 0;
    let mode = 0; // 0 = osu!standard, 3 = osu!mania
    let title = 'Canción';
    let artist = 'Artista';
    let creator = 'osu! Mapper';
    let version = 'Normal';
    let circleSize = 4; // Columns / Keys
    let overallDifficulty = 5;
    let sliderMultiplier = 1.4;

    const timingPoints = [];
    const allTimingPoints = [];
    const hitObjectsRaw = [];
    let taikoKatToggle = 0;
    let taikoDonToggle = 0;
    let stdPrevCol = -1;
    let stdPrevTime = -9999;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('//')) continue;

      if (line.startsWith('[') && line.endsWith(']')) {
        currentSection = line.slice(1, -1);
        continue;
      }

      if (currentSection === 'General') {
        const [k, ...v] = line.split(':');
        const key = k.trim();
        const val = v.join(':').trim();
        if (key === 'AudioFilename') audioFilename = val;
        if (key === 'AudioLeadIn') audioLeadIn = parseInt(val, 10) || 0;
        if (key === 'Mode') mode = parseInt(val, 10) || 0;
      } else if (currentSection === 'Metadata') {
        const [k, ...v] = line.split(':');
        const key = k.trim();
        const val = v.join(':').trim();
        if (key === 'Title') title = val;
        if (key === 'Artist') artist = val;
        if (key === 'Creator') creator = val;
        if (key === 'Version') version = val;
      } else if (currentSection === 'Difficulty') {
        const [k, ...v] = line.split(':');
        const key = k.trim();
        const val = v.join(':').trim();
        if (key === 'CircleSize') circleSize = Math.max(1, parseInt(val, 10) || 4);
        if (key === 'OverallDifficulty') overallDifficulty = parseFloat(val) || 5;
        if (key === 'SliderMultiplier') sliderMultiplier = parseFloat(val) || 1.4;
      } else if (currentSection === 'TimingPoints') {
        const parts = line.split(',');
        if (parts.length >= 2) {
          const time = parseFloat(parts[0]);
          const beatLength = parseFloat(parts[1]);
          const uninherited = parts.length > 6 ? parseInt(parts[6], 10) : (beatLength > 0 ? 1 : 0);
          allTimingPoints.push({ time, beatLength, uninherited });
          if (uninherited === 1 && beatLength > 0) {
            timingPoints.push({ time, bpm: 60000 / beatLength, beatLength });
          }
        }
      } else if (currentSection === 'HitObjects') {
        const parts = line.split(',');
        if (parts.length >= 4) {
          const x = parseInt(parts[0], 10) || 0;
          const y = parseInt(parts[1], 10) || 0;
          const time = parseInt(parts[2], 10);
          const type = parseInt(parts[3], 10);
          const hitSound = parts.length > 4 ? (parseInt(parts[4], 10) || 0) : 0;

          const effectiveColumns = mode === 3 ? Math.max(3, Math.min(9, circleSize)) : 4;
          let originalLane = 0;

          if (mode === 3) {
            // osu!mania: columna directa por coordenada X
            originalLane = Math.max(0, Math.min(effectiveColumns - 1, Math.floor((x * effectiveColumns) / 512)));
          } else if (mode === 1) {
            // osu!taiko: Don (centro: carriles 1 y 2) vs Kat (borde: carriles 0 y 3)
            const isKat = (hitSound & 2) !== 0 || (hitSound & 8) !== 0;
            if (isKat) {
              originalLane = (taikoKatToggle++ % 2 === 0) ? 0 : 3;
            } else {
              originalLane = (taikoDonToggle++ % 2 === 0) ? 1 : 2;
            }
          } else {
            // osu!standard / osu!catch: combinar posición (X, Y) para repartir por los 4 carriles y evitar pilas en el mismo carril
            const normPos = Math.max(0, Math.min(0.999, ((x / 512) * 0.78) + ((y / 384) * 0.22)));
            originalLane = Math.floor(normPos * effectiveColumns);
            if (originalLane === stdPrevCol && (time - stdPrevTime) > 15 && (time - stdPrevTime) < 260) {
              originalLane = (originalLane + 1 + ((x + y) % (effectiveColumns - 1))) % effectiveColumns;
            }
            stdPrevCol = originalLane;
            stdPrevTime = time;
          }

          const isManiaHold = (type & 128) !== 0;
          const isSlider = (type & 2) !== 0;
          const isSpinner = (type & 8) !== 0;
          let endTime = time;
          let isHold = false;

          if (isManiaHold && parts.length >= 6) {
            const endPart = parts[5].split(':')[0];
            endTime = parseInt(endPart, 10) || (time + 400);
            isHold = true;
          } else if (isSpinner && parts.length >= 6) {
            const spinEnd = parseInt(parts[5].split(':')[0], 10) || 0;
            if (spinEnd > time + 180) {
              endTime = Math.min(time + 5000, spinEnd);
              isHold = true;
            }
          } else if (isSlider && parts.length >= 8) {
            const slides = Math.max(1, parseInt(parts[6], 10) || 1);
            const pixelLength = parseFloat(parts[7]) || 0;
            if (pixelLength > 0) {
              let baseBeatLength = timingPoints.length > 0 ? timingPoints[0].beatLength : 500;
              let svMult = 1.0;
              for (const tp of allTimingPoints) {
                if (tp.time <= time + 5) {
                  if (tp.uninherited === 1 && tp.beatLength > 0) {
                    baseBeatLength = tp.beatLength;
                    svMult = 1.0;
                  } else if (tp.uninherited === 0 && tp.beatLength < 0) {
                    svMult = Math.max(0.1, Math.min(10.0, -100.0 / tp.beatLength));
                  }
                } else {
                  break;
                }
              }
              const pxPerBeat = 100 * sliderMultiplier * svMult;
              const singleSlideMs = Math.round((pixelLength / pxPerBeat) * baseBeatLength);
              const sliderDurationMs = singleSlideMs * slides;
              if (slides >= 2 && singleSlideMs >= 75 && sliderDurationMs <= 6000) {
                // En sliders con rebote (repeat sliders), emitir los golpes rítmicos reales de cada rebote del mapper
                for (let sIdx = 1; sIdx <= slides; sIdx++) {
                  const repTime = time + sIdx * singleSlideMs;
                  const repLane = (originalLane + sIdx) % effectiveColumns;
                  hitObjectsRaw.push({
                    originalLane: repLane,
                    sourceKeys: effectiveColumns,
                    timestamp_ms: repTime,
                    original_timestamp: repTime,
                    type: 'tap',
                    duration_ms: null,
                    end_timestamp_ms: null
                  });
                }
              } else if (sliderDurationMs >= 340 && sliderDurationMs <= 6000) {
                endTime = time + sliderDurationMs;
                isHold = true;
              }
            }
          }

          const duration = Math.max(0, endTime - time);

          hitObjectsRaw.push({
            originalLane: originalLane,
            sourceKeys: effectiveColumns,
            timestamp_ms: time,
            original_timestamp: time,
            type: (isHold && duration >= 140) ? 'hold' : 'tap',
            duration_ms: (isHold && duration >= 140) ? duration : null,
            end_timestamp_ms: (isHold && duration >= 140) ? endTime : null
          });

          // En osu!standard y osu!taiko, las notas con acento fuerte (Finish=4 o Clap=8) generan acorde doble real
          if ((mode === 0 || mode === 1) && ((hitSound & 4) !== 0 || (hitSound & 8) !== 0) && !isHold) {
            const partnerLane = originalLane === 0 ? 3 : (originalLane === 3 ? 0 : (originalLane === 1 ? 2 : 1));
            hitObjectsRaw.push({
              originalLane: partnerLane,
              sourceKeys: effectiveColumns,
              timestamp_ms: time,
              original_timestamp: time,
              type: 'tap',
              duration_ms: null,
              end_timestamp_ms: null
            });
          }
        }
      }
    }

    const bpm = timingPoints.length > 0 ? timingPoints[0].bpm : 120;
    const effectiveKeys = mode === 3 ? Math.max(3, Math.min(9, circleSize)) : 4;
    const finalNotes = LaneRemapper.resolveCollisions(hitObjectsRaw, effectiveKeys, Math.round(bpm), overallDifficulty, densityMode, targetLanes);

    return {
      audioFilename,
      audioLeadIn,
      title,
      artist,
      creator,
      difficultyName: version,
      stars: Math.max(1.0, Math.min(10.0, overallDifficulty)),
      bpm: Math.round(bpm),
      keys: effectiveKeys,
      rawNotes: hitObjectsRaw,
      notes: finalNotes
    };
  }
}

// ==========================================
// 3. HELPER: SONG.INI & MULTIFORMAT ARCHIVE (7z / RAR / ZIP)
// ==========================================

class SongIniParser {
  static parse(iniText) {
    const meta = {};
    if (!iniText) return meta;
    const lines = iniText.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('[') || trimmed.startsWith(';') || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim().toLowerCase();
        const val = trimmed.slice(eqIdx + 1).trim();
        meta[key] = val;
      }
    }
    return meta;
  }
}

class ArchiveHelper {
  static is7zOrRar(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 8) return false;
    const bytes = new Uint8Array(arrayBuffer.slice(0, 8));
    // 7z: 37 7a bc af
    if (bytes[0] === 0x37 && bytes[1] === 0x7a && bytes[2] === 0xbc && bytes[3] === 0xaf) return true;
    // Rar: 52 61 72 21
    if (bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) return true;
    return false;
  }

  static async extractWithLibarchive(arrayBuffer, onLog = null) {
    const log = (step, title, detail, st = 'info') => {
      if (typeof onLog === 'function') onLog(step, title, detail, st);
      else if (window.VisualLogger && typeof window.VisualLogger.step === 'function') window.VisualLogger.step(step, title, detail, st);
    };

    if (typeof Archive === 'undefined' && typeof window.ensureLibarchiveReady === 'function') {
      try {
        await window.ensureLibarchiveReady();
      } catch (_) {}
    }

    if (typeof Archive === 'undefined') {
      log(4, 'Módulo libarchive no encontrado', 'window.Archive no está inicializado en la página.', 'error');
      throw new Error('libarchive.js / WebAssembly no está disponible en el cliente.');
    }

    try {
      const workerUrl = new URL('./assets/vendor/libarchive/worker-bundle.js', window.location.href).href;
      Archive.init({ workerUrl });
      log(4, 'WebAssembly Worker configurado', `Ruta: ${workerUrl}`, 'info');
    } catch (e) {
      log(4, 'Worker libarchive listo', e.message, 'info');
    }

    log(4, 'Abriendo contenedor 7z/RAR', `Tamaño buffer: ${(arrayBuffer.byteLength / 1024 / 1024).toFixed(2)} MB`, 'info');
    const blob = new Blob([arrayBuffer]);
    const archive = await Archive.open(blob);

    log(4, 'Extrayendo con WebAssembly', 'Descomprimiendo ficheros en memoria...', 'info');
    const extracted = await archive.extractFiles();
    
    // Flatten nested directory structure from libarchive output
    const fileMap = {}; // { 'path/to/file.ext': File }
    
    const traverse = async (node, prefix = '') => {
      for (const key of Object.keys(node)) {
        const item = node[key];
        const fullPath = prefix ? `${prefix}/${key}` : key;
        if (item instanceof File || item instanceof Blob) {
          fileMap[fullPath] = item;
        } else if (typeof item === 'object' && item !== null) {
          await traverse(item, fullPath);
        }
      }
    };

    await traverse(extracted);
    log(4, 'Descompresión WebAssembly lista', `Archivos extraídos: ${Object.keys(fileMap).length} (${Object.keys(fileMap).slice(0, 4).join(', ')})`, 'success');
    return fileMap;
  }
}

// ==========================================
// 4. PARSER: CLONE HERO (.chart)
// ==========================================

class CloneHeroParser {
  static getAvailableDifficulties(chartText) {
    const diffs = [];
    const diffMap = [
      { section: 'ExpertSingle', name: 'Expert Single', stars: 4.5 },
      { section: 'HardSingle', name: 'Hard Single', stars: 3.5 },
      { section: 'MediumSingle', name: 'Medium Single', stars: 2.5 },
      { section: 'EasySingle', name: 'Easy Single', stars: 1.5 },
      { section: 'ExpertDoubleBass', name: 'Expert Double Bass', stars: 5.0 },
      { section: 'ExpertGuitar', name: 'Expert Guitar', stars: 4.5 }
    ];

    for (const d of diffMap) {
      if (chartText.includes(`[${d.section}]`)) {
        diffs.push({
          id: d.section,
          name: d.name,
          stars: d.stars,
          label: `${d.name} (${d.stars.toFixed(1)}★)`
        });
      }
    }

    if (diffs.length === 0) {
      diffs.push({
        id: 'ExpertSingle',
        name: 'Expert',
        stars: 3.5,
        label: 'Expert (3.5★)'
      });
    }

    return diffs;
  }

  static parse(chartText, chosenDiff = 'ExpertSingle') {
    const lines = chartText.split(/\r?\n/);
    let currentSection = '';

    let resolution = 192;
    let offsetSec = 0;
    let title = 'Canción Clone Hero';
    let artist = 'Artista';
    let charter = 'Charter';
    let audioFilename = 'song.ogg';

    const bpms = [];
    const rawEvents = [];

    // Fallback search if chosen section not found directly
    const targetSections = [chosenDiff, 'ExpertSingle', 'HardSingle', 'MediumSingle', 'EasySingle'];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (line.startsWith('[') && line.endsWith(']')) {
        currentSection = line.slice(1, -1);
        continue;
      }

      if (currentSection === 'Song') {
        const [k, ...v] = line.split('=');
        const key = k.trim();
        const val = v.join('=').trim().replace(/^"|"$/g, '');
        if (key === 'Resolution') resolution = parseInt(val, 10) || 192;
        if (key === 'Offset') offsetSec = parseFloat(val) || 0;
        if (key === 'Name') title = val;
        if (key === 'Artist') artist = val;
        if (key === 'Charter') charter = val;
        if (key === 'MusicStream') audioFilename = val;
      } else if (currentSection === 'SyncTrack') {
        const parts = line.split(/\s*=\s*/);
        if (parts.length === 2) {
          const tick = parseInt(parts[0].trim(), 10);
          const evParts = parts[1].trim().split(/\s+/);
          if (evParts[0] === 'B') {
            const rawBpm = parseInt(evParts[1], 10) / 1000;
            bpms.push({ tick, bpm: rawBpm });
          }
        }
      } else if (currentSection === chosenDiff || (!rawEvents.length && targetSections.includes(currentSection))) {
        const parts = line.split(/\s*=\s*/);
        if (parts.length === 2) {
          const tick = parseInt(parts[0].trim(), 10);
          const evParts = parts[1].trim().split(/\s+/);
          if (evParts[0] === 'N') {
            const fret = parseInt(evParts[1], 10);
            const length = parseInt(evParts[2], 10) || 0;
            if (fret <= 4) {
              rawEvents.push({ tick, fret, length });
            }
          }
        }
      }
    }

    if (bpms.length === 0) bpms.push({ tick: 0, bpm: 120 });
    bpms.sort((a, b) => a.tick - b.tick);

    const tickToMs = (targetTick) => {
      let accumulatedMs = offsetSec * 1000;
      let lastTick = 0;
      let currentBpm = bpms[0].bpm;

      for (const bp of bpms) {
        if (targetTick <= bp.tick) break;
        const deltaTicks = bp.tick - lastTick;
        const msPerTick = (60000 / currentBpm) / resolution;
        accumulatedMs += deltaTicks * msPerTick;
        lastTick = bp.tick;
        currentBpm = bp.bpm;
      }

      const remTicks = targetTick - lastTick;
      const msPerTick = (60000 / currentBpm) / resolution;
      accumulatedMs += remTicks * msPerTick;
      return accumulatedMs;
    };

    const rawNotes = [];
    for (const ev of rawEvents) {
      const startMs = tickToMs(ev.tick);
      const isHold = ev.length > resolution / 4;
      const endMs = isHold ? tickToMs(ev.tick + ev.length) : startMs;
      const duration = isHold ? Math.max(0, endMs - startMs) : null;

      rawNotes.push({
        originalLane: ev.fret,
        sourceKeys: 5,
        timestamp_ms: Math.max(0, startMs),
        original_timestamp: Math.max(0, startMs),
        type: isHold ? 'hold' : 'tap',
        duration_ms: duration,
        end_timestamp_ms: isHold ? endMs : null
      });
    }

    const finalNotes = LaneRemapper.resolveCollisions(rawNotes, 5, Math.round(bpms[0].bpm), 4.5);

    return {
      audioFilename,
      title,
      artist,
      creator: charter,
      difficultyName: chosenDiff,
      stars: 4.5,
      bpm: Math.round(bpms[0].bpm),
      keys: 5,
      rawNotes: rawNotes,
      notes: finalNotes
    };
  }
}

// ==========================================
// 5. PARSER: CLONE HERO MIDI (.mid / notes.mid)
// ==========================================

class MidiChartParser {
  static parse(arrayBuffer, chosenDiff = 'Expert') {
    const data = new Uint8Array(arrayBuffer);
    let pos = 0;

    const readString = (len) => {
      let str = '';
      for (let i = 0; i < len; i++) str += String.fromCharCode(data[pos++]);
      return str;
    };

    const readUint32 = () => {
      const val = (data[pos] << 24) | (data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3];
      pos += 4;
      return val >>> 0;
    };

    const readUint16 = () => {
      const val = (data[pos] << 8) | data[pos + 1];
      pos += 2;
      return val;
    };

    const readVarLen = () => {
      let val = 0;
      let byte;
      do {
        byte = data[pos++];
        val = (val << 7) | (byte & 0x7F);
      } while (byte & 0x80);
      return val;
    };

    const header = readString(4);
    if (header !== 'MThd') throw new Error('Archivo MIDI inválido.');

    pos += 4; // header length (6)
    const format = readUint16();
    const numTracks = readUint16();
    const division = readUint16();
    const resolution = division & 0x7FFF;

    const tempoEvents = [{ tick: 0, bpm: 120 }];
    const noteEvents = [];

    for (let t = 0; t < numTracks; t++) {
      if (pos >= data.length) break;
      const trackHeader = readString(4);
      if (trackHeader !== 'MTrk') break;
      const trackLen = readUint32();
      const trackEnd = pos + trackLen;

      let currentTick = 0;
      let lastStatus = 0;
      let trackName = '';
      const activeNotes = new Map();

      while (pos < trackEnd && pos < data.length) {
        const delta = readVarLen();
        currentTick += delta;

        let status = data[pos];
        if (status < 0x80) {
          status = lastStatus;
        } else {
          pos++;
          lastStatus = status;
        }

        const msgType = status & 0xF0;

        if (status === 0xFF) {
          const metaType = data[pos++];
          const metaLen = readVarLen();
          if (metaType === 0x03) {
            let name = '';
            for (let i = 0; i < metaLen; i++) name += String.fromCharCode(data[pos + i]);
            trackName = name.trim().toUpperCase();
          } else if (metaType === 0x51 && metaLen === 3) {
            const microSec = (data[pos] << 16) | (data[pos + 1] << 8) | data[pos + 2];
            const bpm = 60000000 / microSec;
            tempoEvents.push({ tick: currentTick, bpm });
          }
          pos += metaLen;
        } else if (msgType === 0x90 || msgType === 0x80) {
          const pitch = data[pos++];
          const vel = data[pos++];
          const isNoteOn = msgType === 0x90 && vel > 0;

          // Target guitar track notes (Expert: 96-100, Hard: 84-88, Medium: 72-76, Easy: 60-64)
          // Siempre capturamos también Expert (96-100) como respaldo si la pista inferior está vacía
          const basePitch = (chosenDiff.includes('Hard') ? 84 : (chosenDiff.includes('Medium') ? 72 : (chosenDiff.includes('Easy') ? 60 : 96)));
          const isGuitarTrack = trackName.includes('GUITAR') || trackName.includes('PART ') || trackName.includes('T1 GEMS');
          if (pitch >= basePitch && pitch <= basePitch + 4) {
            const fret = pitch - basePitch;
            if (isNoteOn) {
              activeNotes.set(fret, currentTick);
            } else if (activeNotes.has(fret)) {
              const startTick = activeNotes.get(fret);
              const durationTicks = currentTick - startTick;
              noteEvents.push({ tick: startTick, fret, length: durationTicks, pitch, _isGuitarTrack: isGuitarTrack });
              activeNotes.delete(fret);
            }
          } else if (basePitch !== 96 && pitch >= 96 && pitch <= 100) {
            const expKey = 10 + (pitch - 96);
            if (isNoteOn) {
              activeNotes.set(expKey, currentTick);
            } else if (activeNotes.has(expKey)) {
              const startTick = activeNotes.get(expKey);
              const durationTicks = currentTick - startTick;
              noteEvents.push({ tick: startTick, fret: pitch - 96, length: durationTicks, pitch, _isFallbackExpert: true, _isGuitarTrack: isGuitarTrack });
              activeNotes.delete(expKey);
            }
          }

          // Captura universal para archivos MIDI estándar de piano / melodía polifónica (rango 21..108)
          const ch = status & 0x0F;
          if (ch !== 9 && pitch >= 21 && pitch <= 108) {
            const genKey = 1000 + pitch;
            if (isNoteOn) {
              activeNotes.set(genKey, { tick: currentTick, vel });
            } else if (activeNotes.has(genKey)) {
              const startObj = activeNotes.get(genKey);
              const durationTicks = Math.max(1, currentTick - startObj.tick);
              noteEvents.push({
                tick: startObj.tick,
                pitch,
                vel: startObj.vel,
                length: durationTicks,
                _isGeneralMidi: true
              });
              activeNotes.delete(genKey);
            }
          }
        } else if (msgType === 0xC0 || msgType === 0xD0) {
          pos++;
        } else if (msgType === 0x80 || msgType === 0xA0 || msgType === 0xB0 || msgType === 0xE0) {
          pos += 2;
        } else if (status === 0xF0 || status === 0xF7) {
          const sysexLen = readVarLen();
          pos += sysexLen;
        }
      }
      pos = trackEnd;
    }

    const chPrimaryEvents = noteEvents.filter(e => !e._isGeneralMidi && !e._isFallbackExpert);
    const chFallbackEvents = noteEvents.filter(e => !e._isGeneralMidi);
    const generalMidiEvents = noteEvents.filter(e => e._isGeneralMidi);

    let activeNoteEvents = chPrimaryEvents.length >= 15 ? chPrimaryEvents : chFallbackEvents;
    let isStandardPianoMidi = false;

    // Si no es un MIDI de Clone Hero (o tiene menos de 20 notas de guitarra pero sí notas MIDI melódicas)
    if (activeNoteEvents.length < 20 && generalMidiEvents.length > 0) {
      isStandardPianoMidi = true;
      generalMidiEvents.sort((a, b) => a.tick - b.tick || b.pitch - a.pitch);
      const pitches = generalMidiEvents.map(e => e.pitch).sort((a, b) => a - b);
      const p20 = pitches[Math.floor(pitches.length * 0.20)] || 48;
      const p40 = pitches[Math.floor(pitches.length * 0.40)] || 56;
      const p60 = pitches[Math.floor(pitches.length * 0.60)] || 64;
      const p80 = pitches[Math.floor(pitches.length * 0.80)] || 72;

      activeNoteEvents = generalMidiEvents.map(ev => {
        let fret = 2;
        if (ev.pitch <= p20) fret = 0;
        else if (ev.pitch <= p40) fret = 1;
        else if (ev.pitch <= p60) fret = 2;
        else if (ev.pitch <= p80) fret = 3;
        else fret = 4;
        return {
          tick: ev.tick,
          fret,
          pitch: ev.pitch,
          vel: ev.vel || 90,
          length: ev.length
        };
      });
    }

    tempoEvents.sort((a, b) => a.tick - b.tick);
    const tickToMs = (targetTick) => {
      let accumulatedMs = 0;
      let lastTick = 0;
      let currentBpm = tempoEvents[0].bpm;

      for (const bp of tempoEvents) {
        if (targetTick <= bp.tick) break;
        const deltaTicks = bp.tick - lastTick;
        const msPerTick = (60000 / currentBpm) / resolution;
        accumulatedMs += deltaTicks * msPerTick;
        lastTick = bp.tick;
        currentBpm = bp.bpm;
      }

      const remTicks = targetTick - lastTick;
      const msPerTick = (60000 / currentBpm) / resolution;
      accumulatedMs += remTicks * msPerTick;
      return accumulatedMs;
    };

    const rawNotes = activeNoteEvents.map(ev => {
      const startMs = tickToMs(ev.tick);
      const isHold = ev.length > resolution / 3;
      const endMs = isHold ? tickToMs(ev.tick + ev.length) : startMs;
      const duration = isHold ? Math.max(0, endMs - startMs) : null;
      return {
        originalLane: ev.fret,
        sourceKeys: 5,
        timestamp_ms: Math.max(0, Math.round(startMs)),
        original_timestamp: Math.max(0, Math.round(startMs)),
        type: isHold ? 'hold' : 'tap',
        duration_ms: duration ? Math.round(duration) : null,
        end_timestamp_ms: isHold ? Math.round(endMs) : null,
        midiPitch: ev.pitch || (60 + (ev.fret || 0) * 4),
        midiVel: ev.vel || 95
      };
    });

    const finalNotes = LaneRemapper.resolveCollisions(rawNotes, 5, Math.round(tempoEvents[0].bpm), 4.5);

    return {
      audioFilename: 'song.ogg',
      title: isStandardPianoMidi ? 'Partitura MIDI de Piano' : 'Clone Hero MIDI',
      artist: 'MIDI',
      creator: 'MIDI Importer',
      difficultyName: chosenDiff,
      stars: 4.5,
      bpm: Math.round(tempoEvents[0].bpm),
      keys: 5,
      isStandardPianoMidi,
      rawNotes: rawNotes,
      notes: finalNotes
    };
  }

  /**
   * Sintetiza un archivo WAV PCM de piano acústico a partir de las notas de un archivo .mid independiente
   * para que cualquier MIDI descargado de internet se pueda jugar con sonido real sin requerir un MP3 externo.
   */
  static synthesizeWavBlobFromNotes(rawNotes = []) {
    const sampleRate = 22050;
    const valid = Array.isArray(rawNotes) ? rawNotes : [];
    const lastMs = valid.reduce((max, n) => Math.max(max, (n.end_timestamp_ms || n.timestamp_ms || 0) + 1200), 5000);
    const durationSec = Math.min(360, Math.max(4, Math.ceil(lastMs / 1000) + 2));
    const totalSamples = sampleRate * durationSec;
    const pcm = new Float32Array(totalSamples);

    for (let i = 0; i < valid.length; i++) {
      const n = valid[i];
      const startSample = Math.max(0, Math.floor(((n.timestamp_ms || 0) / 1000) * sampleRate));
      if (startSample >= totalSamples) continue;
      const pitch = n.midiPitch || (60 + ((n.originalLane || 0) * 4));
      const freq = 440 * Math.pow(2, (pitch - 69) / 12);
      const durSec = Math.min(3.2, Math.max(0.28, ((n.duration_ms || 260) / 1000) + 0.22));
      const lenSamples = Math.min(totalSamples - startSample, Math.floor(durSec * sampleRate));
      const amp = Math.min(0.22, ((n.midiVel || 90) / 127) * 0.18);

      for (let s = 0; s < lenSamples; s++) {
        const t = s / sampleRate;
        const env = s < 140 ? (s / 140) : Math.exp(-t * 4.2);
        const wave =
          Math.sin(2 * Math.PI * freq * t) +
          0.45 * Math.sin(4 * Math.PI * freq * t) * Math.exp(-t * 6.0) +
          0.18 * Math.sin(6 * Math.PI * freq * t) * Math.exp(-t * 9.0);
        pcm[startSample + s] += wave * env * amp;
      }
    }

    // Normalización suave y empaquetado RIFF WAV 16-bit mono
    const wavBuffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(wavBuffer);
    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, totalSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
      const clamped = Math.max(-1, Math.min(1, Math.tanh(pcm[i])));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF, true);
      offset += 2;
    }
    return new Blob([wavBuffer], { type: 'audio/wav' });
  }
}

// ==========================================
// 6. UNPACKER: SNG PACKAGE CONTAINER (.sng)
// ==========================================

class SngUnpacker {
  static isSng(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 26) return false;
    const b = new Uint8Array(arrayBuffer, 0, 6);
    return b[0] === 0x53 && b[1] === 0x4E && b[2] === 0x47 && b[3] === 0x50 && b[4] === 0x4B && b[5] === 0x47; // "SNGPKG"
  }

  static unpack(arrayBuffer) {
    const dataView = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);

    if (!this.isSng(arrayBuffer)) {
      throw new Error('El archivo no es un paquete .sng válido.');
    }

    const version = dataView.getUint32(6, true);
    const xorMask = bytes.slice(10, 26);

    let offset = 26;
    const metadataLen = Number(dataView.getBigUint64(offset, true));
    offset += 8;

    const metadataEnd = offset + metadataLen;
    const metadata = {};
    const textDecoder = new TextDecoder('utf-8');

    if (metadataLen > 0 && offset + 8 <= metadataEnd) {
      const metadataCount = Number(dataView.getBigUint64(offset, true));
      offset += 8;
      for (let i = 0; i < metadataCount && offset < metadataEnd; i++) {
        const keyLen = dataView.getInt32(offset, true);
        offset += 4;
        const key = textDecoder.decode(bytes.subarray(offset, offset + keyLen));
        offset += keyLen;

        const valLen = dataView.getInt32(offset, true);
        offset += 4;
        const val = textDecoder.decode(bytes.subarray(offset, offset + valLen));
        offset += valLen;
        metadata[key] = val;
      }
    }
    offset = metadataEnd;

    // FileIndex Section
    const fileIndexLen = Number(dataView.getBigUint64(offset, true));
    offset += 8;
    const fileIndexEnd = offset + fileIndexLen;
    const fileCount = Number(dataView.getBigUint64(offset, true));
    offset += 8;

    const fileEntries = [];
    for (let i = 0; i < fileCount && offset < fileIndexEnd; i++) {
      const filenameLen = bytes[offset++];
      const filename = textDecoder.decode(bytes.subarray(offset, offset + filenameLen));
      offset += filenameLen;

      const contentsLen = Number(dataView.getBigUint64(offset, true));
      offset += 8;
      const contentsIndex = Number(dataView.getBigUint64(offset, true));
      offset += 8;

      fileEntries.push({ filename, contentsLen, contentsIndex });
    }
    offset = fileIndexEnd;

    // FileData Section
    const fileDataLen = Number(dataView.getBigUint64(offset, true));
    offset += 8;
    const fileDataStart = offset;

    const files = {};
    for (const entry of fileEntries) {
      const start = entry.contentsIndex;
      const len = entry.contentsLen;
      const masked = bytes.subarray(start, start + len);
      const unmasked = new Uint8Array(len);
      for (let j = 0; j < len; j++) {
        unmasked[j] = masked[j] ^ xorMask[j % 16] ^ (j & 0xFF);
      }
      files[entry.filename] = unmasked;
    }

    return { metadata, files };
  }
}

// ==========================================
// 7. PACKAGE UNPACKER (Multi-format: SNG, 7z, RAR, ZIP, OSZ)
// ==========================================

class PackageUnpacker {
  static async ensureJSZip() {
    if (typeof JSZip !== 'undefined') return true;
    const sources = [
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
      './assets/vendor/jszip.min.js',
      './vendor/jszip.min.js',
      '/static/assets/vendor/jszip.min.js'
    ];
    for (const src of sources) {
      try {
        await new Promise((resolve, reject) => {
          if (typeof document === 'undefined') return resolve();
          const script = document.createElement('script');
          script.src = src;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed ' + src));
          document.head.appendChild(script);
        });
        if (typeof JSZip !== 'undefined') return true;
      } catch (e) {
        // try next
      }
    }
    return typeof JSZip !== 'undefined';
  }

  static async unpack(arrayBuffer, fileType = 'osz', selectedDiffId = null, onLog = null) {
    const textDecoder = new TextDecoder('utf-8');
    const log = (step, title, detail, st = 'info') => {
      if (typeof onLog === 'function') onLog(step, title, detail, st);
      else if (window.VisualLogger && typeof window.VisualLogger.step === 'function') window.VisualLogger.step(step, title, detail, st);
    };

    // 1. Manejo de paquete binario .sng (Clone Hero / Chorus Encore SNGPKG)
    if (fileType === 'sng' || SngUnpacker.isSng(arrayBuffer)) {
      log(4, 'Contenedor binario SNG detectado', 'Extrayendo pistas de audio y mapa con SngUnpacker...', 'info');
      const sng = SngUnpacker.unpack(arrayBuffer);
      const fileNames = Object.keys(sng.files);

      let parsedBeatmap = null;
      let extractedDiffs = [];

      // Buscar archivo de notas (.chart o .mid)
      const chartFileName = fileNames.find(f => f.toLowerCase().endsWith('.chart'));
      const midiFileName = fileNames.find(f => f.toLowerCase().endsWith('.mid') || f.toLowerCase().endsWith('.midi'));

      if (chartFileName) {
        log(5, 'Notas Clone Hero (.chart) encontradas', `Archivo: ${chartFileName}`, 'info');
        const chartText = textDecoder.decode(sng.files[chartFileName]);
        extractedDiffs = CloneHeroParser.getAvailableDifficulties(chartText);
        parsedBeatmap = CloneHeroParser.parse(chartText, LaneRemapper.extractSourceDiffId(selectedDiffId) || 'ExpertSingle');
      } else if (midiFileName) {
        log(5, 'Notas Clone Hero MIDI (.mid) encontradas', `Archivo: ${midiFileName}`, 'info');
        parsedBeatmap = MidiChartParser.parse(sng.files[midiFileName], LaneRemapper.extractSourceDiffId(selectedDiffId) || 'Expert');
        extractedDiffs = [{ id: 'Expert', name: 'Expert Single', stars: 4.5, label: 'Expert Single (4.5★)' }];
      } else {
        log(5, 'Faltan notas en paquete SNG', 'No se encontró .chart ni .mid dentro del archivo .sng', 'error');
        throw new Error('No se encontró archivo de notas (.chart o .mid) en el paquete .sng');
      }

      // Metadata adicional del contenedor SNG
      if (sng.metadata) {
        if (sng.metadata.name) parsedBeatmap.title = sng.metadata.name;
        if (sng.metadata.artist) parsedBeatmap.artist = sng.metadata.artist;
        if (sng.metadata.charter) parsedBeatmap.creator = sng.metadata.charter;
      }

      // Buscar archivo de audio en el paquete SNG (Prioridad: song.* > guitar.* > rhythm.* > resto)
      const priorityNames = ['song.ogg', 'song.opus', 'song.mp3', 'guitar.ogg', 'guitar.opus', 'guitar.mp3', 'rhythm.ogg', 'rhythm.opus', 'drums.ogg', 'drums.opus'];
      let audioFileName = priorityNames.find(p => fileNames.some(fn => fn.toLowerCase() === p));
      if (!audioFileName) {
        audioFileName = fileNames.find(f => {
          const l = f.toLowerCase();
          return l.endsWith('.ogg') || l.endsWith('.mp3') || l.endsWith('.opus') || l.endsWith('.wav') || l.endsWith('.m4a');
        });
      }

      if (!audioFileName) {
        log(5, 'Audio no encontrado en SNG', 'No se encontró archivo .ogg/.mp3 en el contenedor', 'error');
        throw new Error('No se encontró archivo de audio dentro del paquete .sng');
      }

      log(5, 'Pista de audio encontrada', `Archivo: ${audioFileName}`, 'info');
      const audioBytes = sng.files[audioFileName];
      const ext = audioFileName.split('.').pop().toLowerCase();
      const mime = ext === 'ogg' || ext === 'opus' ? 'audio/ogg' : (ext === 'wav' ? 'audio/wav' : 'audio/mpeg');
      const audioBlob = new Blob([audioBytes], { type: mime });
      const audioUrl = URL.createObjectURL(audioBlob);

      log(5, 'Parseo SNG completado', `${parsedBeatmap.notes.length} notas | 3 carriles`, 'success');
      return {
        metadata: {
          id: parsedBeatmap.title.toLowerCase().replace(/\s+/g, '_'),
          title: parsedBeatmap.title,
          artist: parsedBeatmap.artist,
          creator: parsedBeatmap.creator,
          difficulty_name: parsedBeatmap.difficultyName,
          stars: parsedBeatmap.stars,
          bpm: parsedBeatmap.bpm,
          total_notes: parsedBeatmap.notes.length,
          source_keys: parsedBeatmap.keys || 5,
          num_lanes: 3
        },
        rawNotes: parsedBeatmap.rawNotes || parsedBeatmap.notes,
        notes: parsedBeatmap.notes,
        audioBlob: audioBlob,
        audioUrl: audioUrl,
        availableDifficulties: extractedDiffs
      };
    }

    // 2. Manejo de paquetes comprimidos .7z o .rar con libarchive.js (WebAssembly)
    if (ArchiveHelper.is7zOrRar(arrayBuffer) || fileType === '7z' || fileType === 'rar') {
      log(4, 'Formato 7-Zip / RAR detectado', 'Iniciando descompresión con WebAssembly...', 'info');
      const fileMap = await ArchiveHelper.extractWithLibarchive(arrayBuffer, onLog);
      const filePaths = Object.keys(fileMap);

      if (filePaths.length === 0) {
        log(4, 'Archivo 7z vacío', 'No se pudieron extraer archivos del contenedor.', 'error');
        throw new Error('El archivo comprimido .7z/.rar está vacío o no se pudo extraer.');
      }

      let parsedBeatmap = null;
      let extractedDiffs = [];
      let songIniMeta = {};

      // Parsear song.ini si existe
      const iniPath = filePaths.find(p => p.toLowerCase().endsWith('song.ini'));
      if (iniPath) {
        try {
          const iniTxt = await fileMap[iniPath].text();
          songIniMeta = SongIniParser.parse(iniTxt);
          log(5, 'Configuración song.ini leída', `Canción: ${songIniMeta.name || 'Sin título'} • Artista: ${songIniMeta.artist || 'Desconocido'}`, 'info');
        } catch (iniErr) {
          console.debug('Error reading song.ini:', iniErr);
        }
      }
// Buscar archivo de notas (.chart o .mid) de forma flexible en cualquier subcarpeta
      const chartPath = filePaths.find(p => p && p.toLowerCase().trim().includes('.chart'));
      const midiPath = filePaths.find(p => p && (p.toLowerCase().trim().includes('.mid') || p.toLowerCase().trim().includes('.midi')));

      if (chartPath) {
        log(5, 'Archivo de notas .chart detectado', `Ruta: ${chartPath}`, 'info');
        const chartTxt = await fileMap[chartPath].text();
        extractedDiffs = CloneHeroParser.getAvailableDifficulties(chartTxt);
        parsedBeatmap = CloneHeroParser.parse(chartTxt, LaneRemapper.extractSourceDiffId(selectedDiffId) || 'ExpertSingle');
      } else if (midiPath) {
        log(5, 'Archivo de notas MIDI (.mid) detectado', `Ruta: ${midiPath}`, 'info');
        const midiBuf = await fileMap[midiPath].arrayBuffer();
        parsedBeatmap = MidiChartParser.parse(midiBuf, LaneRemapper.extractSourceDiffId(selectedDiffId) || 'Expert');
        extractedDiffs = [{ id: 'Expert', name: 'Expert Single', stars: 4.5, label: 'Expert Single (4.5★)' }];
      } else {
        log(5, 'Faltan notas en paquete 7z', `Archivos encontrados: ${filePaths.slice(0, 4).join(', ')}`, 'error');
        throw new Error('No se encontró archivo de notas (.chart o .mid) en el paquete .7z/.rar');
      }


      // Aplicar metadata de song.ini
      if (songIniMeta.name) parsedBeatmap.title = songIniMeta.name;
      if (songIniMeta.artist) parsedBeatmap.artist = songIniMeta.artist;
      if (songIniMeta.charter || songIniMeta.frets) parsedBeatmap.creator = songIniMeta.charter || songIniMeta.frets;
      if (songIniMeta.diff_guitar && parseFloat(songIniMeta.diff_guitar) > 0) {
        parsedBeatmap.stars = parseFloat(songIniMeta.diff_guitar);
      }

      // Buscar archivo de audio
      let audioFile = null;
      let targetAudio = parsedBeatmap.audioFilename ? parsedBeatmap.audioFilename.toLowerCase() : '';
      if (targetAudio) {
        const match = filePaths.find(p => p.toLowerCase() === targetAudio || p.toLowerCase().endsWith('/' + targetAudio));
        if (match) audioFile = fileMap[match];
      }

      if (!audioFile) {
        const match = filePaths.find(p => {
          const l = p.toLowerCase();
          return l.endsWith('.ogg') || l.endsWith('.mp3') || l.endsWith('.opus') || l.endsWith('.wav') || l.endsWith('.m4a');
        });
        if (match) audioFile = fileMap[match];
      }

      if (!audioFile) {
        log(5, 'Audio no encontrado en 7z', 'No se encontró pista de audio (.ogg/.mp3)', 'error');
        throw new Error('No se encontró archivo de audio (.ogg, .mp3, .wav) en el paquete .7z/.rar');
      }

      log(5, 'Pista de audio cargada', `Archivo: ${audioFile.name || 'audio'} (${(audioFile.size / 1024 / 1024).toFixed(2)} MB)`, 'info');
      const audioArrayBuffer = await audioFile.arrayBuffer();
      const ext = (audioFile.name || 'audio.mp3').split('.').pop().toLowerCase();
      const mime = ext === 'ogg' || ext === 'opus' ? 'audio/ogg' : (ext === 'wav' ? 'audio/wav' : 'audio/mpeg');
      const audioBlob = new Blob([audioArrayBuffer], { type: mime });
      const audioUrl = URL.createObjectURL(audioBlob);

      log(5, 'Parseo 7z/RAR completado', `${parsedBeatmap.notes.length} notas mapeadas a 3 carriles`, 'success');
      return {
        metadata: {
          id: parsedBeatmap.title.toLowerCase().replace(/\s+/g, '_'),
          title: parsedBeatmap.title,
          artist: parsedBeatmap.artist,
          creator: parsedBeatmap.creator,
          difficulty_name: parsedBeatmap.difficultyName,
          stars: parsedBeatmap.stars,
          bpm: parsedBeatmap.bpm,
          total_notes: parsedBeatmap.notes.length,
          source_keys: parsedBeatmap.keys || 5,
          num_lanes: 3
        },
        rawNotes: parsedBeatmap.rawNotes || parsedBeatmap.notes,
        notes: parsedBeatmap.notes,
        audioBlob: audioBlob,
        audioUrl: audioUrl,
        availableDifficulties: extractedDiffs
      };
    }

    // 3. Manejo de paquetes ZIP / OSZ estándar con JSZip
    if (typeof JSZip === 'undefined') {
      log(4, 'JSZip no encontrado en memoria', 'Intentando carga dinámica de JSZip...', 'info');
      await PackageUnpacker.ensureJSZip();
    }

    if (typeof JSZip === 'undefined') {
      // Fallback to libarchive if JSZip is still missing
      if (typeof Archive !== 'undefined') {
        log(4, 'Descomprimiendo con libarchive', 'Usando motor WebAssembly alternativo...', 'info');
        const fileMap = await ArchiveHelper.extractWithLibarchive(arrayBuffer, onLog);
        const filePaths = Object.keys(fileMap);
        const osuFiles = filePaths.filter(f => f.toLowerCase().endsWith('.osu'));
        if (osuFiles.length > 0) {
          let extractedDiffs = [];
          for (const f of osuFiles) {
            const txt = await fileMap[f].text();
            const parsed = OsuManiaParser.parse(txt);
            const nCnt = (parsed.notes && Array.isArray(parsed.notes)) ? parsed.notes.length : 0;
            extractedDiffs.push({
              file: f,
              id: f,
              name: parsed.difficultyName,
              stars: parsed.stars,
              keys: parsed.keys,
              notesCount: nCnt,
              label: `${parsed.difficultyName} (${parsed.stars}★)`,
              parsedData: parsed
            });
          }
          const playable = extractedDiffs.filter(d => d.notesCount >= 10);
          const pool = playable.length > 0 ? playable : extractedDiffs;
          const cleanFallbackId = LaneRemapper.extractSourceDiffId(selectedDiffId);
          let targetDiff = pool.find(d => d.id === cleanFallbackId || d.name === cleanFallbackId) || pool[pool.length - 1];
          const parsedBeatmap = targetDiff.parsedData;
          const audioName = parsedBeatmap.audioFilename.toLowerCase();
          const audioPath = filePaths.find(p => p.toLowerCase().endsWith(audioName) || p.toLowerCase().endsWith('.mp3') || p.toLowerCase().endsWith('.ogg'));
          if (!audioPath) throw new Error('Audio no encontrado en osu! pack');
          const audioBlob = fileMap[audioPath];
          return {
            metadata: {
              title: parsedBeatmap.title,
              artist: parsedBeatmap.artist,
              creator: parsedBeatmap.creator,
              difficulty_name: parsedBeatmap.difficultyName,
              stars: parsedBeatmap.stars,
              bpm: parsedBeatmap.bpm,
              total_notes: parsedBeatmap.notes.length,
              source_keys: parsedBeatmap.keys || 4,
              num_lanes: 3
            },
            rawNotes: parsedBeatmap.rawNotes || parsedBeatmap.notes,
            notes: parsedBeatmap.notes,
            audioBlob: audioBlob,
            audioUrl: URL.createObjectURL(audioBlob),
            availableDifficulties: extractedDiffs
          };
        }
      }
      log(4, 'JSZip no encontrado', 'La librería JSZip no está disponible.', 'error');
      throw new Error('La librería JSZip no está cargada en el cliente.');
    }

    log(4, 'Descomprimiendo ZIP con JSZip', `Tamaño buffer: ${(arrayBuffer.byteLength / 1024 / 1024).toFixed(2)} MB`, 'info');
    const zip = await JSZip.loadAsync(arrayBuffer);
    const files = Object.keys(zip.files);

    let parsedBeatmap = null;
    let audioBlob = null;
    let targetAudioName = '';
    let extractedDiffs = [];

    // Comprobar si el ZIP contiene un archivo .sng comprimido
    const innerSng = files.find(f => f.toLowerCase().endsWith('.sng'));
    if (innerSng) {
      log(4, 'Archivo .sng interno en ZIP', `Ruta: ${innerSng}`, 'info');
      const sngBuf = await zip.file(innerSng).async('arraybuffer');
      return this.unpack(sngBuf, 'sng', selectedDiffId, onLog);
    }

    if (fileType === 'osz' || files.some(f => f.toLowerCase().endsWith('.osu'))) {
      const osuFiles = files.filter(f => f.toLowerCase().endsWith('.osu'));
      if (osuFiles.length === 0) throw new Error('No se encontraron archivos .osu en el paquete.');

      const osuTexts = await Promise.all(osuFiles.map(f => zip.file(f).async('text')));
      for (let i = 0; i < osuFiles.length; i++) {
        const f = osuFiles[i];
        const txt = osuTexts[i];
        const parsed = OsuManiaParser.parse(txt);
        const noteCount = (parsed.notes && Array.isArray(parsed.notes)) ? parsed.notes.length : 0;
        extractedDiffs.push({
          file: f,
          id: f,
          name: parsed.difficultyName,
          stars: parsed.stars,
          notesCount: noteCount,
          label: `${parsed.difficultyName} (${parsed.stars.toFixed(1)}★)`,
          parsedData: parsed
        });
      }

      // Filtrar dificultades auxiliares/hitsounds/dummy con <= 2 notas si existen dificultades completas
      const playableDiffs = extractedDiffs.filter(d => d.notesCount >= 10);
      const candidates = playableDiffs.length > 0 ? playableDiffs : extractedDiffs.filter(d => d.notesCount > 0);
      const finalPool = candidates.length > 0 ? candidates : extractedDiffs;

      finalPool.sort((a, b) => (a.notesCount || 0) - (b.notesCount || 0) || a.stars - b.stars);
      const reqDensity = LaneRemapper.inferDensityModeFromDiff(selectedDiffId);
      const cleanDiffId = LaneRemapper.extractSourceDiffId(selectedDiffId);

      // Construir mapa ligero de rawNotes por tier (easy, medium, hard, extreme, impossible) a partir de los .osu reales del paquete
      const pickPoolByFraction = (frac) => finalPool[Math.min(finalPool.length - 1, Math.max(0, Math.round((finalPool.length - 1) * frac)))];
      const easyEntry = finalPool[0].notesCount >= 45 ? finalPool[0] : finalPool[finalPool.length - 1];
      const medEntry = pickPoolByFraction(0.42);
      const hardEntry = finalPool.length <= 2 ? finalPool[finalPool.length - 1] : pickPoolByFraction(0.68);
      const extEntry = finalPool.length >= 4 ? pickPoolByFraction(0.84) : finalPool[finalPool.length - 1];
      const impEntry = finalPool[finalPool.length - 1];

      const tierRawNotes = {
        easy: easyEntry.parsedData.rawNotes || easyEntry.parsedData.notes,
        medium: medEntry.parsedData.rawNotes || medEntry.parsedData.notes,
        hard: hardEntry.parsedData.rawNotes || hardEntry.parsedData.notes,
        extreme: extEntry.parsedData.rawNotes || extEntry.parsedData.notes,
        impossible: impEntry.parsedData.rawNotes || impEntry.parsedData.notes
      };

      let chosen = finalPool.find(d => d.id === cleanDiffId || d.name === cleanDiffId);
      if (!chosen && cleanDiffId && !['easy', 'medium', 'hard', 'extreme', 'impossible'].includes(cleanDiffId.toLowerCase())) {
        chosen = finalPool.find(d => d.name.toLowerCase().includes(String(cleanDiffId).toLowerCase()) || d.file.toLowerCase().includes(String(cleanDiffId).toLowerCase()));
      }
      if (!chosen) {
        chosen = reqDensity === 'easy' ? easyEntry : (reqDensity === 'medium' ? medEntry : (reqDensity === 'impossible' ? impEntry : (reqDensity === 'extreme' ? extEntry : hardEntry)));
      }

      parsedBeatmap = chosen.parsedData;
      parsedBeatmap.tierRawNotes = tierRawNotes;
      targetAudioName = parsedBeatmap.audioFilename;
      extractedDiffs = finalPool.map(d => ({
        id: d.id,
        name: d.name,
        stars: d.stars,
        notesCount: d.notesCount,
        label: d.label
      }));

    } else if (
      fileType === 'beatsaver' ||
      files.some(f => {
        const lower = f.toLowerCase();
        return lower === 'info.dat' || lower.endsWith('/info.dat') || lower.endsWith('\\info.dat');
      })
    ) {
      log(5, 'Paquete Beat Saber (Info.dat) detectado', 'Extrayendo metadatos y dificultades...', 'info');
      const infoPath = files.find(f => {
        const lower = f.toLowerCase();
        return lower === 'info.dat' || lower.endsWith('/info.dat') || lower.endsWith('\\info.dat');
      });
      let infoJson = {};
      if (infoPath) {
        try {
          infoJson = JSON.parse(await zip.file(infoPath).async('text'));
        } catch (e) {}
      }

      const bsDiffList = BeatSaberParser.extractDifficultiesFromInfo(infoJson, files);
      const parsedDiffs = [];
      for (const dMeta of bsDiffList) {
        const matchFile = files.find(f => {
          const lower = f.toLowerCase();
          const targetLower = dMeta.file.toLowerCase();
          return lower === targetLower || lower.endsWith('/' + targetLower) || lower.endsWith('\\' + targetLower);
        });
        if (!matchFile) continue;
        try {
          const datTxt = await zip.file(matchFile).async('text');
          const datJson = JSON.parse(datTxt);
          const parsed = BeatSaberParser.parse(datJson, infoJson, dMeta, 3, 'hard');
          if (parsed && parsed.notes && parsed.notes.length > 0) {
            parsedDiffs.push({
              id: dMeta.id,
              name: dMeta.name,
              stars: parsed.stars,
              notesCount: parsed.notes.length,
              label: `${dMeta.name} (${parsed.stars.toFixed(1)}★)`,
              file: matchFile,
              parsedData: parsed
            });
          }
        } catch (e) {}
      }

      // Fallback si Info.dat no listaba los archivos .dat estándar
      if (parsedDiffs.length === 0) {
        const datFiles = files.filter(f => {
          const lower = f.toLowerCase();
          return lower.endsWith('.dat') && !lower.endsWith('info.dat') && !lower.includes('audioclip');
        });
        for (const df of datFiles) {
          try {
            const datJson = JSON.parse(await zip.file(df).async('text'));
            const baseName = df.split('/').pop().replace(/\.dat$/i, '');
            const parsed = BeatSaberParser.parse(datJson, infoJson, { id: baseName, name: baseName }, 3, 'hard');
            if (parsed && parsed.notes && parsed.notes.length > 0) {
              parsedDiffs.push({
                id: baseName,
                name: baseName,
                stars: parsed.stars,
                notesCount: parsed.notes.length,
                label: `${baseName} (${parsed.stars.toFixed(1)}★)`,
                file: df,
                parsedData: parsed
              });
            }
          } catch (e) {}
        }
      }

      if (parsedDiffs.length > 0) {
        parsedDiffs.sort((a, b) => (a.notesCount || 0) - (b.notesCount || 0) || a.stars - b.stars);
        const reqDensity = LaneRemapper.inferDensityModeFromDiff(selectedDiffId);
        const cleanDiffId = LaneRemapper.extractSourceDiffId(selectedDiffId);
        const pickBsByFraction = (frac) => parsedDiffs[Math.min(parsedDiffs.length - 1, Math.max(0, Math.round((parsedDiffs.length - 1) * frac)))];
        const easyBs = parsedDiffs[0].notesCount >= 40 ? parsedDiffs[0] : parsedDiffs[parsedDiffs.length - 1];
        const medBs = pickBsByFraction(0.42);
        const hardBs = parsedDiffs.length <= 2 ? parsedDiffs[parsedDiffs.length - 1] : pickBsByFraction(0.68);
        const extBs = parsedDiffs.length >= 4 ? pickBsByFraction(0.84) : parsedDiffs[parsedDiffs.length - 1];
        const impBs = parsedDiffs[parsedDiffs.length - 1];

        const tierRawNotes = {
          easy: easyBs.parsedData.rawNotes || easyBs.parsedData.notes,
          medium: medBs.parsedData.rawNotes || medBs.parsedData.notes,
          hard: hardBs.parsedData.rawNotes || hardBs.parsedData.notes,
          extreme: extBs.parsedData.rawNotes || extBs.parsedData.notes,
          impossible: impBs.parsedData.rawNotes || impBs.parsedData.notes
        };

        let chosen = parsedDiffs.find(d => d.id === cleanDiffId || d.name === cleanDiffId);
        if (!chosen && cleanDiffId && !['easy', 'medium', 'hard', 'extreme', 'impossible'].includes(cleanDiffId.toLowerCase())) {
          chosen = parsedDiffs.find(d => d.name.toLowerCase().includes(String(cleanDiffId).toLowerCase()) || d.id.toLowerCase().includes(String(cleanDiffId).toLowerCase()));
        }
        if (!chosen) {
          chosen = reqDensity === 'easy' ? easyBs : (reqDensity === 'medium' ? medBs : (reqDensity === 'impossible' ? impBs : (reqDensity === 'extreme' ? extBs : hardBs)));
        }
        parsedBeatmap = chosen.parsedData;
        parsedBeatmap.tierRawNotes = tierRawNotes;
        targetAudioName = parsedBeatmap.audioFilename;
        // Liberar referencias pesadas a JSZip (file) y arrays de notas de otras dificultades (parsedData)
        extractedDiffs = parsedDiffs.map(d => ({
          id: d.id,
          name: d.name,
          stars: d.stars,
          keys: d.keys,
          label: d.label
        }));
      }

    } else if (files.some(f => f.toLowerCase().endsWith('.chart'))) {
      const chartFile = files.find(f => f.toLowerCase().endsWith('.chart'));
      log(5, 'Notas Clone Hero (.chart) en ZIP', `Archivo: ${chartFile}`, 'info');
      const txt = await zip.file(chartFile).async('text');
      extractedDiffs = CloneHeroParser.getAvailableDifficulties(txt);
      parsedBeatmap = CloneHeroParser.parse(txt, LaneRemapper.extractSourceDiffId(selectedDiffId) || 'ExpertSingle');
      targetAudioName = parsedBeatmap.audioFilename;

      // Check for song.ini
      const iniFile = files.find(f => f.toLowerCase().endsWith('song.ini'));
      if (iniFile) {
        try {
          const iniTxt = await zip.file(iniFile).async('text');
          const songIni = SongIniParser.parse(iniTxt);
          if (songIni.name) parsedBeatmap.title = songIni.name;
          if (songIni.artist) parsedBeatmap.artist = songIni.artist;
          if (songIni.charter || songIni.frets) parsedBeatmap.creator = songIni.charter || songIni.frets;
        } catch (e) {}
      }

    } else if (files.some(f => f.toLowerCase().endsWith('.mid') || f.toLowerCase().endsWith('.midi'))) {
      const midiFile = files.find(f => f.toLowerCase().endsWith('.mid') || f.toLowerCase().endsWith('.midi'));
      log(5, 'Notas Clone Hero (.mid) en ZIP', `Archivo: ${midiFile}`, 'info');
      const midiBuf = await zip.file(midiFile).async('arraybuffer');
      parsedBeatmap = MidiChartParser.parse(midiBuf, LaneRemapper.extractSourceDiffId(selectedDiffId) || 'Expert');
      extractedDiffs = [{ id: 'Expert', name: 'Expert Single', stars: 4.5, label: 'Expert Single (4.5★)' }];
      targetAudioName = parsedBeatmap.audioFilename;

      // Check for song.ini
      const iniFile = files.find(f => f.toLowerCase().endsWith('song.ini'));
      if (iniFile) {
        try {
          const iniTxt = await zip.file(iniFile).async('text');
          const songIni = SongIniParser.parse(iniTxt);
          if (songIni.name) parsedBeatmap.title = songIni.name;
          if (songIni.artist) parsedBeatmap.artist = songIni.artist;
          if (songIni.charter || songIni.frets) parsedBeatmap.creator = songIni.charter || songIni.frets;
        } catch (e) {}
      }
    }

    if (!parsedBeatmap) {
      log(5, 'Formato no reconocido', 'No se encontraron notas válidas (.osu, Info.dat, .chart, .mid)', 'error');
      throw new Error('Formato de mapa de ritmo no reconocido en el paquete.');
    }

    let audioFileEntry = null;
    if (targetAudioName) {
      const cleanTarget = targetAudioName.toLowerCase();
      const matchPath = files.find(f => {
        const l = f.toLowerCase();
        return l === cleanTarget || l.endsWith('/' + cleanTarget) || l.endsWith('\\' + cleanTarget);
      });
      if (matchPath) {
        audioFileEntry = zip.file(matchPath);
      }
    }

    if (!audioFileEntry) {
      const audioPath = files.find(f => {
        const lower = f.toLowerCase();
        return lower.endsWith('.mp3') || lower.endsWith('.ogg') || lower.endsWith('.egg') || lower.endsWith('.opus') || lower.endsWith('.wav') || lower.endsWith('.m4a');
      });
      if (audioPath) {
        audioFileEntry = zip.file(audioPath);
      }
    }

    if (!audioFileEntry) {
      log(5, 'Audio no encontrado en ZIP', 'No se encontró archivo de audio', 'error');
      throw new Error('No se encontró archivo de audio (.mp3, .ogg, .egg, .wav) dentro del paquete.');
    }

    log(5, 'Pista de audio cargada', `Archivo: ${audioFileEntry.name}`, 'info');
    const audioArrayBuffer = await audioFileEntry.async('arraybuffer');
    const audioName = audioFileEntry.name || 'audio.mp3';
    const ext = audioName.split('.').pop().toLowerCase();
    const mime = (ext === 'ogg' || ext === 'egg' || ext === 'opus') ? 'audio/ogg' : (ext === 'wav' ? 'audio/wav' : 'audio/mpeg');
    audioBlob = new Blob([audioArrayBuffer], { type: mime });

    log(5, 'Parseo completado con éxito', `${parsedBeatmap.notes.length} notas mapeadas a 3 carriles`, 'success');
    return {
      metadata: {
        id: parsedBeatmap.title.toLowerCase().replace(/\s+/g, '_'),
        title: parsedBeatmap.title,
        artist: parsedBeatmap.artist,
        creator: parsedBeatmap.creator,
        difficulty_name: parsedBeatmap.difficultyName,
        stars: parsedBeatmap.stars,
        bpm: parsedBeatmap.bpm,
        total_notes: parsedBeatmap.notes.length,
        source_keys: parsedBeatmap.keys || 4,
        num_lanes: 3
      },
      rawNotes: parsedBeatmap.rawNotes || parsedBeatmap.notes,
      tierRawNotes: parsedBeatmap.tierRawNotes || null,
      notes: parsedBeatmap.notes,
      audioBlob: audioBlob,
      audioUrl: null,
      availableDifficulties: extractedDiffs
    };
  }
}

// ==========================================
// 6. INDEXEDDB STORAGE (Offline Library, Favorites & Playlists)
// ==========================================

class IndexedDBStorage {
  static DB_NAME = 'BeatstarLibraryDB';
  static STORE_SAVED = 'saved_charts';
  static STORE_FAVORITES = 'favorites';
  static STORE_PLAYLISTS = 'playlists';
  static DB_VERSION = 2;
  static _dbPromise = null;

  static openDB() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.STORE_SAVED)) {
          db.createObjectStore(this.STORE_SAVED, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(this.STORE_FAVORITES)) {
          db.createObjectStore(this.STORE_FAVORITES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(this.STORE_PLAYLISTS)) {
          db.createObjectStore(this.STORE_PLAYLISTS, { keyPath: 'id' });
        }
      };
      request.onsuccess = (e) => {
        const db = e.target.result;
        db.onclose = () => { this._dbPromise = null; };
        db.onversionchange = () => { db.close(); this._dbPromise = null; };
        resolve(db);
      };
      request.onerror = (e) => {
        this._dbPromise = null;
        reject(e.target.error);
      };
    });
    return this._dbPromise;
  }

  // --- Saved Offline Charts ---
  static async saveChart(chartItem, beatmapData, audioBlob) {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_SAVED, 'readwrite');
      const store = tx.objectStore(this.STORE_SAVED);

      // Evitar duplicar audioBlob y arrays gigantes dentro de chartData para no saturar RAM ni provocar tirones de GC al iniciar la partida
      const baseNotes = beatmapData ? (beatmapData.notes || []) : [];
      const cleanChartData = beatmapData ? {
        id: beatmapData.id || chartItem.id,
        title: beatmapData.title || chartItem.title,
        artist: beatmapData.artist || chartItem.artist,
        creator: beatmapData.creator || chartItem.creator,
        bpm: beatmapData.bpm || (beatmapData.metadata && beatmapData.metadata.bpm) || 120,
        keys: beatmapData.keys || (beatmapData.metadata && beatmapData.metadata.source_keys) || 3,
        source: beatmapData.source || chartItem.source,
        source_name: beatmapData.source_name || chartItem.source_name,
        metadata: beatmapData.metadata,
        rawNotes: beatmapData.rawNotes || null,
        tierNotes: beatmapData.tierNotes || null,
        tierRawNotes: beatmapData.tierRawNotes || null,
        tierStars: beatmapData.tierStars || null,
        maxAllowedTier: beatmapData.maxAllowedTier || null,
        chorusStartSec: beatmapData.chorusStartSec || null,
        _choreographedVersion: beatmapData._choreographedVersion || chartItem._choreographedVersion || 0,
        _fullTrackVersion: beatmapData._fullTrackVersion || chartItem._fullTrackVersion || 0,
        _isAutoGeneratedDsp: Boolean(beatmapData._isAutoGeneratedDsp || chartItem._isAutoGeneratedDsp)
      } : null;

      const record = {
        id: chartItem.id,
        title: chartItem.title,
        artist: chartItem.artist,
        creator: chartItem.creator,
        source: chartItem.source,
        source_name: chartItem.source_name,
        thumbnail: chartItem.thumbnail,
        difficulties: chartItem.difficulties,
        download_url: chartItem.download_url || chartItem.direct_download_url || '',
        direct_download_url: chartItem.direct_download_url || chartItem.download_url || '',
        fallback_download_url: chartItem.fallback_download_url || '',
        sng_url: chartItem.sng_url || '',
        bs_hash: chartItem.bs_hash || '',
        drive_id: chartItem.drive_id || '',
        parent_folder_id: chartItem.parent_folder_id || '',
        md5: chartItem.md5 || '',
        videoId: chartItem.videoId || (beatmapData && beatmapData.videoId) || '',
        diff_id: chartItem.diff_id || '',
        difficulty_name: chartItem.difficulty_name || (beatmapData && beatmapData.metadata ? beatmapData.metadata.difficulty_name : '') || '',
        stars: chartItem.stars || (beatmapData && beatmapData.metadata ? beatmapData.metadata.stars : 3.5),
        is_top_song: Boolean(chartItem.is_top_song),
        is_community: Boolean(chartItem.is_community),
        chart_url: chartItem.chart_url || '',
        audio_url: chartItem.audio_url || '',
        metadata: beatmapData ? beatmapData.metadata : null,
        notes: baseNotes,
        tierNotes: (beatmapData && beatmapData.tierNotes) || chartItem.tierNotes || null,
        tierRawNotes: (beatmapData && beatmapData.tierRawNotes) || chartItem.tierRawNotes || null,
        tierStars: (beatmapData && beatmapData.tierStars) || chartItem.tierStars || null,
        maxAllowedTier: (beatmapData && beatmapData.maxAllowedTier) || chartItem.maxAllowedTier || null,
        chorusStartSec: (beatmapData && beatmapData.chorusStartSec) || chartItem.chorusStartSec || null,
        _choreographedVersion: (beatmapData && beatmapData._choreographedVersion) || chartItem._choreographedVersion || 0,
        _fullTrackVersion: (beatmapData && beatmapData._fullTrackVersion) || chartItem._fullTrackVersion || 0,
        _isAutoGeneratedDsp: Boolean((beatmapData && beatmapData._isAutoGeneratedDsp) || chartItem._isAutoGeneratedDsp),
        chartData: cleanChartData,
        audioBlob: audioBlob,
        savedAt: Date.now()
      };

      const req = store.put(record);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async getChart(chartId) {
    if (!chartId) return null;
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_SAVED, 'readonly');
      const store = tx.objectStore(this.STORE_SAVED);
      const req = store.get(chartId);
      req.onsuccess = () => {
        if (req.result) return resolve(req.result);
        // Usar getAllKeys() en lugar de getAll() para NO deserializar todos los audioBlobs de la base de datos en RAM
        if (typeof store.getAllKeys !== 'function') return resolve(null);
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const keys = keysReq.result || [];
          const targetSlug = String(chartId || '').toLowerCase().replace(/[\s\-_]+/g, '');
          if (!targetSlug) return resolve(null);
          const matchedKey = keys.find(k => {
            const kSlug = String(k || '').toLowerCase().replace(/[\s\-_]+/g, '');
            return kSlug && (kSlug === targetSlug || kSlug.includes(targetSlug) || targetSlug.includes(kSlug));
          });
          if (!matchedKey) return resolve(null);
          const subReq = store.get(matchedKey);
          subReq.onsuccess = () => resolve(subReq.result || null);
          subReq.onerror = () => resolve(null);
        };
        keysReq.onerror = () => resolve(null);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async countSavedCharts() {
    const db = await this.openDB();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_SAVED, 'readonly');
        const store = tx.objectStore(this.STORE_SAVED);
        const req = store.count();
        req.onsuccess = () => resolve(Number(req.result) || 0);
        req.onerror = () => resolve(0);
      } catch (_) {
        resolve(0);
      }
    });
  }

  static async countFavorites() {
    const db = await this.openDB();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_FAVORITES, 'readonly');
        const store = tx.objectStore(this.STORE_FAVORITES);
        const req = store.count();
        req.onsuccess = () => resolve(Number(req.result) || 0);
        req.onerror = () => resolve(0);
      } catch (_) {
        resolve(0);
      }
    });
  }

  static async countPlaylists() {
    const db = await this.openDB();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PLAYLISTS, 'readonly');
        const store = tx.objectStore(this.STORE_PLAYLISTS);
        const req = store.count();
        req.onsuccess = () => resolve(Number(req.result) || 0);
        req.onerror = () => resolve(0);
      } catch (_) {
        resolve(0);
      }
    });
  }

  static async getAllCharts() {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_SAVED, 'readonly');
      const store = tx.objectStore(this.STORE_SAVED);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async deleteChart(chartId) {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_SAVED, 'readwrite');
      const store = tx.objectStore(this.STORE_SAVED);
      const req = store.delete(chartId);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  // --- Favorites (❤️) ---
  static async toggleFavorite(chartItem) {
    const db = await this.openDB();
    const isFav = await this.isFavorite(chartItem.id);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_FAVORITES, 'readwrite');
      const store = tx.objectStore(this.STORE_FAVORITES);

      if (isFav) {
        const req = store.delete(chartItem.id);
        req.onsuccess = () => resolve(false); // Removed
        req.onerror = (e) => reject(e.target.error);
      } else {
        const favRecord = {
          id: chartItem.id,
          title: chartItem.title,
          artist: chartItem.artist,
          creator: chartItem.creator,
          source: chartItem.source,
          source_name: chartItem.source_name,
          thumbnail: chartItem.thumbnail,
          difficulties: chartItem.difficulties,
          download_url: chartItem.download_url || chartItem.direct_download_url || '',
          direct_download_url: chartItem.direct_download_url || chartItem.download_url || '',
          fallback_download_url: chartItem.fallback_download_url || '',
          sng_url: chartItem.sng_url || '',
          bs_hash: chartItem.bs_hash || '',
          drive_id: chartItem.drive_id || '',
          parent_folder_id: chartItem.parent_folder_id || '',
          md5: chartItem.md5 || '',
          diff_id: chartItem.diff_id || '',
          difficulty_name: chartItem.difficulty_name || (chartItem.metadata && chartItem.metadata.difficulty_name) || '',
          stars: chartItem.stars || (chartItem.metadata && chartItem.metadata.stars) || 3.5,
          is_top_song: Boolean(chartItem.is_top_song),
          is_community: Boolean(chartItem.is_community),
          chart_url: chartItem.chart_url || '',
          audio_url: chartItem.audio_url || '',
          addedAt: Date.now()
        };
        const req = store.put(favRecord);
        req.onsuccess = () => resolve(true); // Added
        req.onerror = (e) => reject(e.target.error);
      }
    });
  }

  static async putFavoriteRecord(chartItem) {
    if (!chartItem || !chartItem.id) return false;
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_FAVORITES, 'readwrite');
      const store = tx.objectStore(this.STORE_FAVORITES);
      const cover = chartItem.thumbnail || chartItem.cover_url || chartItem.artworkUrl600 || './app_logo.png';
      const prev = chartItem.preview_url || chartItem.previewUrl || '';
      const defaultDiffs = [
        { id: `${chartItem.id}_easy`, name: 'Fácil', stars: 1.8, densityMode: 'easy', keys: 3 },
        { id: `${chartItem.id}_medium`, name: 'Media', stars: 3.0, densityMode: 'medium', keys: 3 },
        { id: `${chartItem.id}_hard`, name: 'Difícil', stars: Number(chartItem.stars) || 4.5, densityMode: 'hard', keys: 3 },
        { id: `${chartItem.id}_extreme`, name: 'Extrema', stars: 6.5, densityMode: 'extreme', keys: 3 }
      ];
      const favRecord = {
        id: String(chartItem.id),
        raw_id: chartItem.raw_id || String(chartItem.id).replace(/^top_/, ''),
        title: chartItem.title || 'Canción Favorita',
        artist: chartItem.artist || 'Artista',
        creator: chartItem.creator || 'Catálogo',
        source: chartItem.source || 'official',
        source_name: chartItem.source_name || '',
        thumbnail: cover,
        cover_url: cover,
        artworkUrl600: cover,
        preview_url: prev,
        previewUrl: prev,
        videoId: chartItem.videoId || '',
        download_url: chartItem.download_url || '',
        direct_download_url: chartItem.direct_download_url || '',
        fallback_download_url: chartItem.fallback_download_url || '',
        difficulties: Array.isArray(chartItem.difficulties) && chartItem.difficulties.length > 0 ? chartItem.difficulties : defaultDiffs,
        stars: Number(chartItem.stars) || 4.2,
        bpm: Number(chartItem.bpm) || 120,
        is_top_song: Boolean(chartItem.is_top_song || String(chartItem.id).startsWith('top_')),
        is_community: Boolean(chartItem.is_community || String(chartItem.id).startsWith('comm_')),
        chart_url: chartItem.chart_url || '',
        audio_url: chartItem.audio_url || '',
        addedAt: Number(chartItem.addedAt) || Date.now()
      };
      const req = store.put(favRecord);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async saveFavorite(chartItem) {
    return this.putFavoriteRecord(chartItem);
  }

  static async deleteFavorite(chartId) {
    if (!chartId) return false;
    const db = await this.openDB();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_FAVORITES, 'readwrite');
        const store = tx.objectStore(this.STORE_FAVORITES);
        const req = store.delete(String(chartId));
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  static async isFavorite(chartId) {
    const db = await this.openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(this.STORE_FAVORITES, 'readonly');
      const store = tx.objectStore(this.STORE_FAVORITES);
      const req = store.get(chartId);
      req.onsuccess = () => resolve(!!req.result);
      req.onerror = () => resolve(false);
    });
  }

  static async getAllFavorites() {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_FAVORITES, 'readonly');
      const store = tx.objectStore(this.STORE_FAVORITES);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  // --- Playlists (📁) ---
  static async savePlaylist(playlistObj) {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_PLAYLISTS, 'readwrite');
      const store = tx.objectStore(this.STORE_PLAYLISTS);
      const req = store.put(playlistObj);
      req.onsuccess = () => resolve(playlistObj);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async putPlaylist(playlistObj) {
    return this.savePlaylist(playlistObj);
  }

  static async getAllPlaylists() {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_PLAYLISTS, 'readonly');
      const store = tx.objectStore(this.STORE_PLAYLISTS);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async getPlaylist(playlistId) {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_PLAYLISTS, 'readonly');
      const store = tx.objectStore(this.STORE_PLAYLISTS);
      const req = store.get(playlistId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async deletePlaylist(playlistId) {
    const db = await this.openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE_PLAYLISTS, 'readwrite');
      const store = tx.objectStore(this.STORE_PLAYLISTS);
      const req = store.delete(playlistId);
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  static async addTrackToPlaylist(playlistId, trackItem) {
    const playlist = await this.getPlaylist(playlistId);
    if (!playlist) throw new Error('Playlist no encontrada.');
    if (!playlist.tracks) playlist.tracks = [];
    
    // Evitar duplicados
    if (!playlist.tracks.some(t => t.id === trackItem.id)) {
      playlist.tracks.push(trackItem);
      playlist.item_count = playlist.tracks.length;
      await this.savePlaylist(playlist);
    }
    return playlist;
  }

  static async removeTrackFromPlaylist(playlistId, trackId) {
    const playlist = await this.getPlaylist(playlistId);
    if (!playlist) return;
    playlist.tracks = (playlist.tracks || []).filter(t => t.id !== trackId);
    playlist.item_count = playlist.tracks.length;
    await this.savePlaylist(playlist);
    return playlist;
  }

  static async clearAllDownloadedData() {
    try {
      const db = await this.openDB();
      const clearStore = (storeName) => new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readwrite');
          const store = tx.objectStore(storeName);
          const req = store.clear();
          req.onsuccess = () => resolve(true);
          req.onerror = () => resolve(false);
        } catch (e) {
          resolve(false);
        }
      });

      await clearStore(this.STORE_SAVED);
      if (typeof window !== 'undefined' && window.caches) {
        try {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        } catch (e) {}
      }
      return true;
    } catch (e) {
      console.warn('Error clearing IndexedDB data:', e);
      return false;
    }
  }

  // --- Custom Background Media (Image or Video Blob) ---
  static async saveCustomMedia(fileOrBlob, mediaType) {
    try {
      let cleanBlob = fileOrBlob;
      if (fileOrBlob && typeof fileOrBlob.arrayBuffer === 'function') {
        try {
          const buf = await fileOrBlob.arrayBuffer();
          cleanBlob = new Blob([buf], { type: fileOrBlob.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg') });
        } catch (bufErr) {
          cleanBlob = fileOrBlob;
        }
      }
      const db = await this.openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE_SAVED, 'readwrite');
        const store = tx.objectStore(this.STORE_SAVED);
        const record = {
          id: 'custom_bg_media_blob',
          mediaType: mediaType,
          blob: cleanBlob,
          updatedAt: Date.now()
        };
        const req = store.put(record);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('Error saving custom media to IndexedDB:', e);
      return false;
    }
  }

  static async getCustomMedia() {
    try {
      const db = await this.openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE_SAVED, 'readonly');
        const store = tx.objectStore(this.STORE_SAVED);
        const req = store.get('custom_bg_media_blob');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('Error getting custom media from IndexedDB:', e);
      return null;
    }
  }

  static async deleteCustomMedia() {
    try {
      const db = await this.openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE_SAVED, 'readwrite');
        const store = tx.objectStore(this.STORE_SAVED);
        const req = store.delete('custom_bg_media_blob');
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('Error deleting custom media from IndexedDB:', e);
      return false;
    }
  }

  // --- Highscores Respaldo Persistente ---
  static async saveHighscoreRecord(songId, record) {
    try {
      const db = await this.openDB();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_SAVED, 'readwrite');
        const store = tx.objectStore(this.STORE_SAVED);
        const item = {
          id: `highscore_${songId}`,
          songId,
          record,
          updatedAt: Date.now()
        };
        const req = store.put(item);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      });
    } catch (e) {
      console.warn('Error guardando highscore en IndexedDB:', e);
      return false;
    }
  }

  static async getAllHighscores() {
    try {
      const db = await this.openDB();
      return new Promise((resolve) => {
        const tx = db.transaction(this.STORE_SAVED, 'readonly');
        const store = tx.objectStore(this.STORE_SAVED);
        const req = store.getAll();
        req.onsuccess = () => {
          const results = {};
          const all = req.result || [];
          for (const item of all) {
            if (item && item.id && item.id.startsWith('highscore_') && item.record) {
              results[item.songId] = item.record;
            }
          }
          resolve(results);
        };
        req.onerror = () => resolve({});
      });
    } catch (e) {
      console.warn('Error leyendo highscores de IndexedDB:', e);
      return {};
    }
  }
}

// ==========================================
// 8. ULTRASTAR KARAOKE PARSER (Spanish & Vocal Charts -> Beatstar 3-Lanes)
// ==========================================

class UltraStarParser {
  /**
   * Parsea el contenido en texto plano de un archivo UltraStar (.txt)
   * y devuelve un chart adaptado a los 3 carriles de Beatstar.
   */
  static parseTxt(txtContent, options = {}) {
    if (!txtContent || typeof txtContent !== 'string') {
      throw new Error('Contenido de UltraStar vacío o inválido');
    }

    const lines = txtContent.split(/\r?\n/);
    const headers = {};
    const rawEvents = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#')) {
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx > 0) {
          const key = trimmed.slice(1, colonIdx).toUpperCase().trim();
          const val = trimmed.slice(colonIdx + 1).trim();
          headers[key] = val;
        }
      } else if (trimmed.startsWith(':') || trimmed.startsWith('*') || trimmed.startsWith('F') || trimmed.startsWith('R') || trimmed.startsWith('G')) {
        const parts = trimmed.split(/\s+/);
        if (parts.length >= 4) {
          rawEvents.push({
            typeChar: parts[0],
            startBeat: parseInt(parts[1], 10),
            durBeat: parseInt(parts[2], 10),
            pitch: parseInt(parts[3], 10),
            lyric: parts.slice(4).join(' '),
            isBreak: false
          });
        }
      } else if (trimmed.startsWith('-')) {
        const beat = parseInt(trimmed.slice(1).trim(), 10);
        rawEvents.push({ isBreak: true, beat });
      }
    }

    const rawBpm = parseFloat((headers.BPM || '120').replace(',', '.'));
    const gapMs = parseFloat((headers.GAP || '0').replace(',', '.'));
    const msPerBeat = 15000 / (rawBpm > 0 ? rawBpm : 120);

    const noteEvents = rawEvents.filter(e => !e.isBreak);
    if (noteEvents.length === 0) {
      throw new Error('No se encontraron notas vocales en el archivo UltraStar');
    }

    // Análisis de percentiles de tono vocal para equilibrar los 3 carriles
    const allPitches = noteEvents.map(e => e.pitch).sort((a, b) => a - b);
    const pLow = allPitches[Math.floor(allPitches.length * 0.33)];
    const pHigh = allPitches[Math.floor(allPitches.length * 0.67)];

    const notes = [];
    let prevPitch = noteEvents[0].pitch;
    let samePitchStreak = 0;

    for (let i = 0; i < noteEvents.length; i++) {
      const ev = noteEvents[i];
      const tMs = Math.round(gapMs + (ev.startBeat * msPerBeat));
      const durMs = Math.round(ev.durBeat * msPerBeat);
      const isGolden = ev.typeChar === '*';

      const nextEvent = (i < noteEvents.length - 1) ? noteEvents[i + 1] : null;
      const isEndOfPhrase = !nextEvent || ((nextEvent.startBeat - (ev.startBeat + ev.durBeat)) > 8);

      if (ev.pitch === prevPitch) {
        samePitchStreak++;
      } else {
        samePitchStreak = 0;
      }

      // Asignación de carril basada en altura melódica
      let lane = 1;
      if (ev.pitch <= pLow) lane = 0;
      else if (ev.pitch >= pHigh) lane = 2;
      else lane = 1;

      // Ergonomía humana: evitar ráfagas excesivas en un mismo carril
      if (samePitchStreak >= 2) {
        if (lane === 1) lane = (samePitchStreak % 2 === 0) ? 0 : 2;
        else if (lane === 0) lane = 1;
        else if (lane === 2) lane = 1;
      }

      let type = 'tap';
      let holdDur = 0;
      let swipeDir = null;

      // Swipes para remates de frase intensos o notas doradas
      if (isEndOfPhrase && (isGolden || durMs >= 220 || ev.pitch >= pHigh)) {
        type = 'swipe';
        swipeDir = lane === 0 ? 'left' : (lane === 2 ? 'right' : 'up');
      } else if (durMs >= 260 || isGolden) {
        type = 'hold';
        holdDur = durMs;
      }

      notes.push({
        id: i,
        lane,
        column: lane,
        track: lane,
        time: tMs / 1000,
        timeSec: tMs / 1000,
        timeMs: tMs,
        timestamp: tMs,
        timestamp_ms: tMs,
        type,
        duration: holdDur / 1000,
        duration_ms: holdDur,
        holdDuration: holdDur / 1000,
        end_timestamp_ms: type === 'hold' ? (tMs + holdDur) : null,
        direction: swipeDir,
        swipeDirection: swipeDir,
        lyric: ev.lyric,
        pitch: ev.pitch
      });

      prevPitch = ev.pitch;
    }

    const cleanTitle = (headers.TITLE || 'Canción UltraStar').replace(/^[\ufffd\?]+/, '¿');
    const cleanArtist = headers.ARTIST || 'Artista';
    const cleanCover = headers.COVER || '';

    return {
      title: cleanTitle,
      artist: cleanArtist,
      bpm: Math.round((rawBpm / 4) * 10) / 10,
      ultrastar_bpm: rawBpm,
      stars: 4.0,
      difficulty_name: 'Media',
      scrollDurationMs: 1550,
      firstBeatOffsetMs: gapMs,
      startMarkerMs: 0,
      endMarkerMs: parseInt(headers.END || '0', 10) || (notes[notes.length - 1].timeMs + 5000),
      notes_count: notes.length,
      cover_filename: cleanCover,
      mp3_filename: headers.MP3 || '',
      notes
    };
  }
}

class BeatSaberParser {
  static extractDifficultiesFromInfo(infoJson, files = []) {
    const diffs = [];
    if (!infoJson || typeof infoJson !== 'object') return diffs;

    const sets = infoJson._difficultyBeatmapSets || infoJson.difficultyBeatmapSets || [];
    for (const set of sets) {
      const charName = set._beatmapCharacteristicName || set.beatmapCharacteristicName || 'Standard';
      const bmaps = set._difficultyBeatmaps || set.difficultyBeatmaps || [];
      for (const b of bmaps) {
        const diffName = b._difficulty || b.difficulty || 'Normal';
        const fileName = b._beatmapFilename || b.beatmapFilename || b.beatmapDataFilename || '';
        const rank = b._difficultyRank || b.difficultyRank || 3;
        const label = charName === 'Standard' ? diffName : `${diffName} (${charName})`;
        if (fileName) {
          diffs.push({
            id: diffName,
            name: label,
            file: fileName,
            rank: rank
          });
        }
      }
    }
    return diffs;
  }

  static parse(datJson, infoJson = {}, diffMeta = {}, targetLanes = 3, densityMode = 'hard') {
    const bpm = parseFloat(infoJson._beatsPerMinute || infoJson.audio?.bpm || datJson._beatsPerMinute || 120) || 120;
    const offsetSec = parseFloat(infoJson._songTimeOffset || infoJson.audio?.songTimeOffset || 0) || 0;
    const offsetMs = Math.round(offsetSec * 1000);
    const title = infoJson._songName || infoJson.song?.title || 'Beat Saber Track';
    const artist = infoJson._songAuthorName || infoJson.song?.author || 'BeatSaver Artist';
    const creator = infoJson._levelAuthorName || infoJson.song?.subTitle || 'BeatSaver Mapper';
    const audioFilename = infoJson._songFilename || infoJson.audio?.songFilename || 'song.egg';
    const difficultyName = diffMeta.name || diffMeta.id || 'Expert';

    const beatToMs = (beat) => Math.max(0, Math.round((beat * 60000) / bpm) + offsetMs);

    // Extraer notas en formato v2 (_notes), v3 (colorNotes) o v4 (colorNotes + colorNotesData)
    const rawColorNotes = [];
    if (Array.isArray(datJson._notes)) {
      for (const n of datJson._notes) {
        if (!n || (n._type !== 0 && n._type !== 1)) continue; // Ignorar bombas (_type === 3)
        rawColorNotes.push({
          beat: parseFloat(n._time) || 0,
          x: Math.max(0, Math.min(3, parseInt(n._lineIndex, 10) || 0)),
          y: parseInt(n._lineLayer, 10) || 0,
          c: parseInt(n._type, 10) || 0,
          d: parseInt(n._cutDirection, 10) ?? 8
        });
      }
    } else if (Array.isArray(datJson.colorNotes)) {
      const notesData = Array.isArray(datJson.colorNotesData) ? datJson.colorNotesData : null;
      for (const n of datJson.colorNotes) {
        if (!n) continue;
        const meta = (notesData && typeof n.i === 'number' && notesData[n.i]) ? notesData[n.i] : {};
        const beat = parseFloat(n.b ?? n.time ?? 0) || 0;
        const x = Math.max(0, Math.min(3, parseInt(n.x ?? meta.x ?? 0, 10) || 0));
        const y = parseInt(n.y ?? meta.y ?? 0, 10) || 0;
        const c = parseInt(n.c ?? meta.c ?? 0, 10) || 0;
        const d = parseInt(n.d ?? meta.d ?? 8, 10);
        rawColorNotes.push({ beat, x, y, c, d: Number.isNaN(d) ? 8 : d });
      }
    }

    // Extraer sliders / arcos (holds) en v2 (_sliders), v3 (sliders / burstSliders) o v4 (arcs)
    const holdIntervalsByKey = new Map();
    const rawHolds = [];
    const registerSlider = (startBeat, tailBeat, x) => {
      if (!Number.isFinite(startBeat) || !Number.isFinite(tailBeat) || tailBeat <= startBeat) return;
      const startMs = beatToMs(startBeat);
      const endMs = beatToMs(tailBeat);
      const dur = endMs - startMs;
      if (dur >= 140 && dur <= 8000) {
        const laneX = Math.max(0, Math.min(3, parseInt(x, 10) || 0));
        holdIntervalsByKey.set(`${laneX}_${ Math.round(startBeat * 100) }`, endMs);
        rawHolds.push({ startMs, endMs, x: laneX });
      }
    };

    if (Array.isArray(datJson.sliders)) {
      for (const s of datJson.sliders) {
        if (s) registerSlider(parseFloat(s.b), parseFloat(s.tb), s.x);
      }
    }
    if (Array.isArray(datJson.burstSliders)) {
      for (const s of datJson.burstSliders) {
        if (s) registerSlider(parseFloat(s.b), parseFloat(s.tb), s.x);
      }
    }
    if (Array.isArray(datJson._sliders)) {
      for (const s of datJson._sliders) {
        if (s) registerSlider(parseFloat(s._headTime), parseFloat(s._tailTime), s._headLineIndex);
      }
    }

    rawColorNotes.sort((a, b) => a.beat - b.beat);

    const hitObjectsRaw = [];
    const usedHoldStarts = new Set();

    for (let i = 0; i < rawColorNotes.length; i++) {
      const n = rawColorNotes[i];
      const timeMs = beatToMs(n.beat);
      const key = `${n.x}_${Math.round(n.beat * 100)}`;
      let endTimeMs = holdIntervalsByKey.get(key) || null;
      if (endTimeMs) {
        usedHoldStarts.add(key);
      }

      const duration = endTimeMs ? Math.max(0, endTimeMs - timeMs) : 0;
      const isHold = duration >= 140;

      hitObjectsRaw.push({
        originalLane: n.x,
        sourceKeys: 4,
        timestamp_ms: timeMs,
        original_timestamp: timeMs,
        type: isHold ? 'hold' : 'tap',
        duration_ms: isHold ? duration : null,
        end_timestamp_ms: isHold ? endTimeMs : null,
        bsCutDirection: n.d,
        bsLayer: n.y
      });
    }

    // Añadir arcos independientes que no coincidían exactamente con una nota base
    for (const h of rawHolds) {
      const dur = h.endMs - h.startMs;
      if (dur >= 160) {
        const alreadyCovered = hitObjectsRaw.some(o => o.originalLane === h.x && Math.abs(o.timestamp_ms - h.startMs) < 35);
        if (!alreadyCovered) {
          hitObjectsRaw.push({
            originalLane: h.x,
            sourceKeys: 4,
            timestamp_ms: h.startMs,
            original_timestamp: h.startMs,
            type: 'hold',
            duration_ms: dur,
            end_timestamp_ms: h.endMs
          });
        }
      }
    }

    hitObjectsRaw.sort((a, b) => a.timestamp_ms - b.timestamp_ms);

    // Estimar estrellas según densidad de notas por segundo (NPS)
    let durationSec = 120;
    if (hitObjectsRaw.length >= 2) {
      durationSec = Math.max(15, (hitObjectsRaw[hitObjectsRaw.length - 1].timestamp_ms - hitObjectsRaw[0].timestamp_ms) / 1000);
    }
    const nps = hitObjectsRaw.length / durationSec;
    const estimatedStars = Math.max(1.2, Math.min(9.5, Math.round((1.2 + nps * 0.85) * 10) / 10));

    const finalNotes = LaneRemapper.resolveCollisions(hitObjectsRaw, 4, Math.round(bpm), estimatedStars, densityMode, targetLanes);

    return {
      audioFilename,
      audioLeadIn: 0,
      title,
      artist,
      creator,
      difficultyName,
      stars: estimatedStars,
      bpm: Math.round(bpm),
      keys: 4,
      rawNotes: hitObjectsRaw,
      notes: finalNotes
    };
  }
}

// ==========================================
// 9. AUDIO AUTO-MAPPER DSP (Analizador Espectral de 3 Bandas para cualquier MP3/WAV/OGG)
// ==========================================

class AudioAutoMapper {
  /**
   * Extrae Título y Artista limpios a partir del nombre de un archivo de audio
   */
  static parseFilenameMetadata(filename = '') {
    const base = String(filename || 'Cancion Local')
      .replace(/\.[^/.]+$/, '')
      .replace(/[_]+/g, ' ')
      .replace(/\b(official\s*(music\s*)?video|lyric\s*video|audio|hd|hq|4k|320kbps|128kbps)\b/gi, '')
      .replace(/\(\s*\)|\[\s*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const parts = base.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      return {
        artist: parts[0].trim() || 'Artista Local',
        title: parts.slice(1).join(' - ').trim() || base
      };
    }
    return {
      artist: 'Estudio Acústico DSP',
      title: base || 'Pista Importada'
    };
  }

  /**
   * Decodifica un Blob/File o ArrayBuffer de audio en un AudioBuffer usando Web Audio API
   */
  static async decodeAudio(fileOrBuffer) {
    const arrayBuffer = (fileOrBuffer instanceof ArrayBuffer)
      ? fileOrBuffer.slice(0)
      : await fileOrBuffer.arrayBuffer();
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (OfflineCtx) {
      const offCtx = new OfflineCtx(1, 1, 44100);
      return await new Promise((resolve, reject) => {
        const res = offCtx.decodeAudioData(
          arrayBuffer,
          (decoded) => resolve(decoded),
          (err) => reject(err || new Error('No se pudo decodificar el archivo de audio.'))
        );
        if (res && typeof res.then === 'function') {
          res.then(resolve, reject);
        }
      });
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API no está disponible en este navegador.');
    }
    const ctx = new AudioCtx({ latencyHint: 'playback' });
    try {
      if (ctx.state === 'running') {
        try { await ctx.suspend(); } catch (_) {}
      }
      const audioBuffer = await new Promise((resolve, reject) => {
        ctx.decodeAudioData(
          arrayBuffer,
          (decoded) => resolve(decoded),
          (err) => reject(err || new Error('No se pudo decodificar el archivo de audio.'))
        );
      });
      return audioBuffer;
    } finally {
      try { if (ctx.state === 'running') await ctx.suspend(); } catch (_) {}
      try { await ctx.close(); } catch (_) {}
    }
  }

  /**
   * MOTOR MAESTRO DE COREOGRAFIA HUMANA Y DSP ESPECTRAL v10
   * - Descomposicion estereo Mid/Side + Diezmado limpio a ~22 kHz.
   * - FFT Radix-2 real de 512 puntos (100 FPS / 10 ms) con banco de 24 bandas log-Mel + 12 clases tonales Chroma + Planitud Espectral.
   * - Separacion Armonico-Percusiva (HPSS) en espectrograma para aislar voz/melodia, riffs, bombo, caja y platos.
   * - SuperFlux 2D (Bock-Widmer) anti-vibrato + Flujo Chroma para cambios de nota en legato sin golpe percusivo.
   * - Rastreador de Tempo por Autocorrelacion con prior humano + Beat Tracking por Programacion Dinamica (Ellis) + Deteccion de Tiempo 1 (Downbeat 4/4).
   * - Cuantizacion elastica al groove (soft-snap) que pule ataques sin destruir acelerandos ni rubatos.
   * - Detector de Sostenidos (Holds) bloqueado por estabilidad armonica y similitud coseno Chroma.
   * - Segmentacion estructural por compases reales (Intro, Estrofa, Subida, Estribillo/Drop, Puente, Outro) con memoria de motivos por similitud musical.
   * - Coreografo humano de dos pulgares con dialogo bajo/melodia, presupuesto ergonomico de NPS y metadatos musicales por nota para Modo Pulso.
   */
  static _buildFftTables(n) {
    if (this._fftCache && this._fftCache.n === n) return this._fftCache;
    const half = n >> 1;
    const cos = new Float32Array(half);
    const sin = new Float32Array(half);
    const hann = new Float32Array(n);
    const bitRev = new Uint16Array(n);
    const bits = Math.round(Math.log2(n));

    for (let i = 0; i < half; i++) {
      const ang = (-2 * Math.PI * i) / n;
      cos[i] = Math.cos(ang);
      sin[i] = Math.sin(ang);
    }
    for (let i = 0; i < n; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      let x = i;
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | (x & 1);
        x >>= 1;
      }
      bitRev[i] = r;
    }

    this._fftCache = { n, cos, sin, hann, bitRev };
    return this._fftCache;
  }

  static _fftInPlace(re, im, tables) {
    const n = tables.n;
    const bitRev = tables.bitRev;
    const cos = tables.cos;
    const sin = tables.sin;

    for (let i = 0; i < n; i++) {
      const j = bitRev[i];
      if (j > i) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }

    for (let size = 2; size <= n; size <<= 1) {
      const halfSize = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        let k = 0;
        for (let j = i; j < i + halfSize; j++) {
          const wr = cos[k];
          const wi = sin[k];
          const j2 = j + halfSize;
          const tr = re[j2] * wr - im[j2] * wi;
          const ti = re[j2] * wi + im[j2] * wr;
          re[j2] = re[j] - tr;
          im[j2] = im[j] - ti;
          re[j] += tr;
          im[j] += ti;
          k += step;
        }
      }
    }
  }

  static _dspWorker = null;
  static _dspWorkerDisabled = false;
  static _dspWorkerReqId = 0;
  static _dspWorkerPending = new Map();

  static _getDspWorker() {
    if (this._dspWorkerDisabled) return null;
    if (this._dspWorker) return this._dspWorker;
    if (typeof Worker === 'undefined' || typeof window === 'undefined' || !_PARSERS_SCRIPT_URL) {
      this._dspWorkerDisabled = true;
      return null;
    }
    if (_PARSERS_SCRIPT_URL.startsWith('file:')) {
      this._dspWorkerDisabled = true;
      return null;
    }
    try {
      const worker = new Worker(_PARSERS_SCRIPT_URL);
      worker.onmessage = (ev) => {
        const msg = ev && ev.data;
        if (!msg || msg.id === undefined) return;
        const entry = this._dspWorkerPending.get(msg.id);
        if (!entry) return;
        this._dspWorkerPending.delete(msg.id);
        if (entry.timer) clearTimeout(entry.timer);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || 'DSP worker error'));
      };
      worker.onerror = () => {
        this._dspWorkerDisabled = true;
        try { worker.terminate(); } catch (_) {}
        this._dspWorker = null;
        for (const [id, entry] of this._dspWorkerPending.entries()) {
          if (entry.timer) clearTimeout(entry.timer);
          entry.reject(new Error('DSP worker error'));
          this._dspWorkerPending.delete(id);
        }
      };
      this._dspWorker = worker;
      return worker;
    } catch (_) {
      this._dspWorkerDisabled = true;
      return null;
    }
  }

  static async analyzeAudioBufferAsync(audioBuffer, options = {}) {
    const worker = this._getDspWorker();
    if (!worker) {
      return this.analyzeAudioBuffer(audioBuffer, options);
    }
    try {
      const origSr = audioBuffer.sampleRate || 44100;
      const numChannels = audioBuffer.numberOfChannels || 1;
      const chL = audioBuffer.getChannelData(0).slice();
      const chR = numChannels > 1 ? audioBuffer.getChannelData(1).slice() : null;
      const transfer = chR ? [chL.buffer, chR.buffer] : [chL.buffer];
      const id = ++this._dspWorkerReqId;
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this._dspWorkerPending.delete(id);
          reject(new Error('DSP worker timeout'));
        }, 25000);
        this._dspWorkerPending.set(id, { resolve, reject, timer });
        worker.postMessage({
          type: 'analyzePcm',
          id,
          sampleRate: origSr,
          chL,
          chR,
          options: {
            densityMode: options.densityMode || 'hard',
            targetLanes: options.targetLanes === 4 ? 4 : 3
          }
        }, transfer);
      });
    } catch (_) {
      return this.analyzeAudioBuffer(audioBuffer, options);
    }
  }

  static analyzeAudioBuffer(audioBuffer, options = {}) {
    const requestedDensity = options.densityMode || 'hard';
    const targetLanes = options.targetLanes === 4 ? 4 : 3;
    const origSr = audioBuffer.sampleRate || 44100;
    const numChannels = audioBuffer.numberOfChannels || 1;
    const origLen = audioBuffer.length;
    const durationSec = audioBuffer.duration || (origLen / origSr);

    // 1. Diezmado limpio a ~22 kHz con descomposicion Mid (voz/bombo/caja) y Side (guitarras/sintes estereo)
    const decim = Math.max(1, Math.round(origSr / 22050));
    const effSr = origSr / decim;
    const dsLen = Math.floor(origLen / decim);
    const midBuf = new Float32Array(dsLen);
    const sideBuf = new Float32Array(dsLen);

    if (numChannels === 1) {
      const ch0 = audioBuffer.getChannelData(0);
      if (decim === 1) {
        midBuf.set(ch0);
      } else {
        const invD = 1 / decim;
        for (let i = 0; i < dsLen; i++) {
          let sum = 0;
          const base = i * decim;
          for (let d = 0; d < decim; d++) sum += ch0[base + d];
          midBuf[i] = sum * invD;
        }
      }
    } else {
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.getChannelData(1);
      const invD = 1 / decim;
      for (let i = 0; i < dsLen; i++) {
        let sumM = 0;
        let sumS = 0;
        const base = i * decim;
        for (let d = 0; d < decim; d++) {
          const l = ch0[base + d];
          const r = ch1[base + d];
          sumM += (l + r) * 0.5;
          sumS += (l - r) * 0.5;
        }
        midBuf[i] = sumM * invD;
        sideBuf[i] = sumS * invD;
      }
    }

    // 2. Espectrograma FFT Radix-2 de 512 puntos (10ms por frame en temas estandar, 12ms en pistas > 6 min)
    const FFT_N = 512;
    const HALF_FFT = FFT_N >> 1;
    const hopSec = durationSec > 360 ? 0.012 : 0.010;
    const hopSize = Math.max(128, Math.round(effSr * hopSec));
    const frameDurMs = (hopSize * 1000) / effSr;
    const numFrames = Math.floor((dsLen - FFT_N) / hopSize);
    if (numFrames < 60) {
      throw new Error('El archivo de audio es demasiado corto para generar un mapa.');
    }

    const fftTables = this._buildFftTables(FFT_N);
    const hannWin = fftTables.hann;
    const re = new Float32Array(FFT_N);
    const im = new Float32Array(FFT_N);
    const binHz = effSr / FFT_N;

    // 24 bandas log-Mel perceptuales entre 45 Hz y 10500 Hz
    const NUM_BANDS = 24;
    const hzToMel = (hz) => 2595 * Math.log10(1 + hz / 700);
    const melToHz = (mel) => 700 * (Math.pow(10, mel / 2595) - 1);
    const minMel = hzToMel(45);
    const maxMel = hzToMel(Math.min(10500, effSr * 0.48));
    const bandStartBin = new Uint16Array(NUM_BANDS);
    const bandEndBin = new Uint16Array(NUM_BANDS);
    const bandCenterLogHz = new Float32Array(NUM_BANDS);

    for (let b = 0; b < NUM_BANDS; b++) {
      const fLo = melToHz(minMel + ((maxMel - minMel) * b) / NUM_BANDS);
      const fHi = melToHz(minMel + ((maxMel - minMel) * (b + 1)) / NUM_BANDS);
      const b0 = Math.max(1, Math.min(HALF_FFT - 2, Math.floor(fLo / binHz)));
      const b1 = Math.max(b0, Math.min(HALF_FFT - 1, Math.ceil(fHi / binHz)));
      bandStartBin[b] = b0;
      bandEndBin[b] = b1;
      bandCenterLogHz[b] = Math.log2(Math.max(45, (fLo + fHi) * 0.5));
    }

    // Tabla de mapeo de bins FFT -> 12 clases tonales Chroma (110 Hz - 2400 Hz)
    const binToChroma = new Int8Array(HALF_FFT);
    binToChroma.fill(-1);
    const binChromaWeight = new Float32Array(HALF_FFT);
    for (let k = 2; k < HALF_FFT; k++) {
      const hz = k * binHz;
      if (hz >= 110 && hz <= 2400) {
        const midi = 69 + 12 * Math.log2(hz / 440);
        const pc = ((Math.round(midi) % 12) + 12) % 12;
        binToChroma[k] = pc;
        // Mayor peso en registro fundamental vocal/piano (180 - 1200 Hz)
        binChromaWeight[k] = (hz >= 180 && hz <= 1250) ? 1.0 : 0.62;
      }
    }

    const logMel = new Float32Array(numFrames * NUM_BANDS);
    const chroma = new Float32Array(numFrames * 12);
    const totalRms = new Float32Array(numFrames);
    const midRatio = new Float32Array(numFrames);
    const tonality = new Float32Array(numFrames); // 1 = muy tonal (voz/piano), 0 = ruido percusivo (platos/caja)
    const subEnergy = new Float32Array(numFrames);
    const bodyEnergy = new Float32Array(numFrames);
    const vocalEnergy = new Float32Array(numFrames);
    const leadEnergy = new Float32Array(numFrames);
    const hatEnergy = new Float32Array(numFrames);

    const logComp = 64.0;
    const invFftScale = 1.0 / (FFT_N * 0.25);

    for (let f = 0; f < numFrames; f++) {
      const start = f * hopSize;
      let sumMidSq = 0;
      let sumSideSq = 0;

      for (let i = 0; i < FFT_N; i++) {
        const idx = start + i;
        const m = midBuf[idx];
        const s = sideBuf[idx];
        // Analizar mezcla equilibrada Mid + 30% Side para capturar tanto voz central como riffs paneados
        const mixed = m + s * 0.30;
        re[i] = mixed * hannWin[i];
        im[i] = 0;
        if (i < hopSize) {
          sumMidSq += m * m;
          sumSideSq += s * s;
        }
      }

      const mRms = Math.sqrt(sumMidSq / hopSize);
      const sRms = Math.sqrt(sumSideSq / hopSize);
      totalRms[f] = Math.sqrt((sumMidSq + sumSideSq * 0.5) / hopSize);
      midRatio[f] = mRms / Math.max(1e-5, mRms + sRms * 1.15);

      this._fftInPlace(re, im, fftTables);

      const melOff = f * NUM_BANDS;
      const chrOff = f * 12;

      // Acumular 12 clases Chroma
      for (let k = 2; k < HALF_FFT; k++) {
        const pc = binToChroma[k];
        if (pc >= 0) {
          const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * invFftScale;
          chroma[chrOff + pc] += mag * binChromaWeight[k];
        }
      }
      // Normalizar vector Chroma L2
      let chrNormSq = 0;
      for (let c = 0; c < 12; c++) {
        const v = chroma[chrOff + c];
        chrNormSq += v * v;
      }
      if (chrNormSq > 1e-8) {
        const invC = 1 / Math.sqrt(chrNormSq);
        for (let c = 0; c < 12; c++) chroma[chrOff + c] *= invC;
      }

      // Acumular 24 bandas log-Mel + planitud espectral (tonalidad vs ruido)
      let arithSum = 0;
      let logSum = 0;
      let flatCnt = 0;
      let eSub = 0, eBody = 0, eVoc = 0, eLead = 0, eHat = 0;

      for (let b = 0; b < NUM_BANDS; b++) {
        const b0 = bandStartBin[b];
        const b1 = bandEndBin[b];
        let pSum = 0;
        const bCnt = b1 - b0 + 1;
        for (let k = b0; k <= b1; k++) {
          const p = (re[k] * re[k] + im[k] * im[k]) * invFftScale * invFftScale;
          pSum += p;
        }
        const meanMag = Math.sqrt(pSum / bCnt);
        const logVal = Math.log1p(logComp * meanMag);
        logMel[melOff + b] = logVal;

        if (b >= 3 && b <= 21) {
          const safeM = meanMag + 1e-6;
          arithSum += safeM;
          logSum += Math.log(safeM);
          flatCnt++;
        }

        if (b <= 2) eSub += logVal;
        else if (b <= 5) eBody += logVal;
        else if (b <= 13) eVoc += logVal;
        else if (b <= 18) eLead += logVal;
        else eHat += logVal;
      }

      const flatness = flatCnt > 0
        ? Math.min(1, Math.exp(logSum / flatCnt) / Math.max(1e-6, arithSum / flatCnt))
        : 0.5;
      tonality[f] = Math.max(0, Math.min(1, 1.0 - flatness * 1.45));

      subEnergy[f] = eSub / 3;
      bodyEnergy[f] = eBody / 3;
      vocalEnergy[f] = eVoc / 8;
      leadEnergy[f] = eLead / 5;
      hatEnergy[f] = eHat / 5;
    }

    // 3. Separacion Armonico-Percusiva (HPSS) en el espectrograma de 24 bandas
    // Armonico: suavizado temporal horizontal (7 frames = 70ms) -> voz, piano sostenido, bajos, sintes
    // Percusivo: contraste vertical y transitorios rapidos -> bombo, caja, palmas, ataques de pua
    const harmMel = new Float32Array(numFrames * NUM_BANDS);
    const percMel = new Float32Array(numFrames * NUM_BANDS);

    for (let f = 0; f < numFrames; f++) {
      const f0 = Math.max(0, f - 3);
      const f1 = Math.min(numFrames - 1, f + 3);
      const invSpan = 1 / (f1 - f0 + 1);
      const outOff = f * NUM_BANDS;

      for (let b = 0; b < NUM_BANDS; b++) {
        let hSum = 0;
        let hMax = 0;
        for (let t = f0; t <= f1; t++) {
          const v = logMel[t * NUM_BANDS + b];
          hSum += v;
          if (v > hMax) hMax = v;
        }
        // Media recortada excluyendo el pico mas alto para resistir golpes percusivos cortos
        const hEst = (f1 - f0 >= 2) ? ((hSum - hMax) / (f1 - f0)) : (hSum * invSpan);
        const curV = logMel[outOff + b];
        harmMel[outOff + b] = Math.min(curV, hEst * 1.08);
        percMel[outOff + b] = Math.max(0, curV - hEst * 0.94);
      }
    }

    // 4. Contorno Melodico Armonico Real (inmune a bombos y hi-hats) + Registro adaptativo P10-P90
    const rawHarmPitch = new Float32Array(numFrames);
    const harmMelEnergy = new Float32Array(numFrames);
    const minPitchLog = bandCenterLogHz[4];  // ~180 Hz
    const maxPitchLog = bandCenterLogHz[17]; // ~2800 Hz
    const pitchLogSpan = Math.max(1.0, maxPitchLog - minPitchLog);

    for (let f = 0; f < numFrames; f++) {
      const off = f * NUM_BANDS;
      let num = 0;
      let den = 0;
      let peakB = 9;
      let peakVal = 0;

      for (let b = 4; b <= 17; b++) {
        // Ponderar mas la zona de melodia/voz (bandas 5..15)
        const wBand = (b >= 5 && b <= 15) ? 1.25 : 0.80;
        const v = harmMel[off + b] * wBand;
        const sq = v * v;
        num += bandCenterLogHz[b] * sq;
        den += sq;
        if (v > peakVal) {
          peakVal = v;
          peakB = b;
        }
      }

      harmMelEnergy[f] = Math.sqrt(den / 14);
      if (den > 1e-6) {
        const centroidNorm = (num / den - minPitchLog) / pitchLogSpan;
        const peakNorm = (bandCenterLogHz[peakB] - minPitchLog) / pitchLogSpan;
        rawHarmPitch[f] = Math.max(0, Math.min(1, centroidNorm * 0.68 + peakNorm * 0.32));
      } else {
        rawHarmPitch[f] = f > 0 ? rawHarmPitch[f - 1] : 0.5;
      }
    }

    // Suavizado triangular de 50ms del contorno melodico
    const smoothPitch = new Float32Array(numFrames);
    const smoothHarm = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      let pSum = 0, hSum = 0, wSum = 0;
      for (let d = -2; d <= 2; d++) {
        const idx = Math.max(0, Math.min(numFrames - 1, f + d));
        const w = 3 - Math.abs(d);
        pSum += rawHarmPitch[idx] * w;
        hSum += harmMelEnergy[idx] * w;
        wSum += w;
      }
      smoothPitch[f] = pSum / wSum;
      smoothHarm[f] = hSum / wSum;
    }

    // Normalizar altura melodica dentro del registro local de +/- 2.0s usando percentiles P10-P90
    const pitchContour = new Float32Array(numFrames);
    const regRadius = Math.round(2000 / frameDurMs);
    const regScratch = [];
    for (let f = 0; f < numFrames; f++) {
      const w0 = Math.max(0, f - regRadius);
      const w1 = Math.min(numFrames - 1, f + regRadius);
      regScratch.length = 0;
      for (let k = w0; k <= w1; k += 5) {
        if (smoothHarm[k] > 0.04) regScratch.push(smoothPitch[k]);
      }
      if (regScratch.length >= 6) {
        regScratch.sort((a, b) => a - b);
        const p10 = regScratch[Math.floor(regScratch.length * 0.10)];
        const p90 = regScratch[Math.min(regScratch.length - 1, Math.floor(regScratch.length * 0.90))];
        const span = Math.max(0.085, p90 - p10);
        pitchContour[f] = Math.max(0, Math.min(1, (smoothPitch[f] - p10) / span));
      } else {
        pitchContour[f] = smoothPitch[f];
      }
    }

    // 5. SuperFlux 2D (anti-vibrato) + Flujo Armonico Chroma (legato) + Clasificador de Rol Musical
    const kickFlux = new Float32Array(numFrames);
    const snareFlux = new Float32Array(numFrames);
    const vocalFlux = new Float32Array(numFrames);
    const leadFlux = new Float32Array(numFrames);
    const hatFlux = new Float32Array(numFrames);
    const chromaFlux = new Float32Array(numFrames);
    const percussiveFlux = new Float32Array(numFrames);
    const melodicFlux = new Float32Array(numFrames);
    const compositeFlux = new Float32Array(numFrames);
    const beatOnsetEnv = new Float32Array(numFrames);
    const domRole = new Uint8Array(numFrames);
    // Roles: 0 = bass_kick, 1 = snare_backbeat, 2 = vocal_melody, 3 = pluck_lead, 4 = hat_subdiv, 5 = accent_chord

    for (let f = 3; f < numFrames; f++) {
      const curOff = f * NUM_BANDS;
      const p1Off = (f - 1) * NUM_BANDS;
      const p2Off = (f - 2) * NUM_BANDS;

      let fKick = 0, fSnare = 0, fVocal = 0, fLead = 0, fHat = 0;

      for (let b = 0; b < NUM_BANDS; b++) {
        // SuperFlux: maximo sobre banda vecina [b-1..b+1] en frames [f-2, f-1] -> elimina falsos disparos por vibrato
        const bLo = b > 0 ? b - 1 : b;
        const bHi = b < NUM_BANDS - 1 ? b + 1 : b;
        let maxRef = 0;
        for (let nb = bLo; nb <= bHi; nb++) {
          const v1 = logMel[p1Off + nb];
          const v2 = logMel[p2Off + nb] * 0.95;
          if (v1 > maxRef) maxRef = v1;
          if (v2 > maxRef) maxRef = v2;
        }
        const diff = Math.max(0, logMel[curOff + b] - maxRef);
        if (diff <= 0) continue;

        const pBoost = 0.65 + Math.min(0.85, percMel[curOff + b] * 1.4);
        if (b <= 2) {
          fKick += diff * pBoost;
        } else if (b <= 5) {
          fSnare += diff * pBoost;
          fVocal += diff * 0.35;
        } else if (b <= 13) {
          fVocal += diff * (0.75 + tonality[f] * 0.55) * (0.72 + midRatio[f] * 0.55);
          fSnare += diff * (1.0 - tonality[f]) * 0.95;
        } else if (b <= 18) {
          fLead += diff * (0.70 + tonality[f] * 0.55);
          fSnare += diff * (1.0 - tonality[f]) * 0.65;
        } else {
          fHat += diff;
        }
      }

      // Flujo Chroma: detecta cambios de nota o acorde en legato suave sin golpe percusivo
      let cDiff = 0;
      const cCur = f * 12;
      const cPrev = (f - 3) * 12;
      for (let c = 0; c < 12; c++) {
        const cd = chroma[cCur + c] - chroma[cPrev + c];
        if (cd > 0) cDiff += cd;
      }
      const cFlux = (smoothHarm[f] > 0.08 && tonality[f] > 0.32 && cDiff > 0.28)
        ? (cDiff - 0.24) * Math.min(1.6, smoothHarm[f] * 2.2) * (0.6 + tonality[f] * 0.8)
        : 0;

      // Cambio melodico continuo en legato (salto tonal claro con voz/instrumento activo)
      const pStep = Math.abs(smoothPitch[f] - smoothPitch[Math.max(0, f - 4)]);
      const legatoStepFlux = (pStep > 0.048 && smoothHarm[f] > 0.09 && tonality[f] > 0.36)
        ? pStep * smoothHarm[f] * 2.4
        : 0;

      kickFlux[f] = fKick;
      snareFlux[f] = fSnare;
      vocalFlux[f] = fVocal;
      leadFlux[f] = fLead;
      hatFlux[f] = fHat;
      chromaFlux[f] = cFlux + legatoStepFlux;

      // Suprimir hi-hats ruidosos (peso 0.24) para evitar pistas saturadas por platillos constantes
      const pFl = fKick * 1.38 + fSnare * 1.18 + fHat * 0.24;
      const mFl = fVocal * 1.42 + fLead * 1.24 + (cFlux + legatoStepFlux) * 1.15;
      percussiveFlux[f] = pFl;
      melodicFlux[f] = mFl;

      // Fusion adaptativa: en pasajes tonales/vocales manda la melodia; en drops percusivos se equilibran ambos
      const melodyWeight = 1.05 + tonality[f] * 0.32;
      const percWeight = 0.88 + (1.0 - tonality[f]) * 0.22;
      compositeFlux[f] = mFl * melodyWeight + pFl * percWeight;
      beatOnsetEnv[f] = fKick * 1.55 + fSnare * 1.30 + mFl * 0.55;

      // Clasificar rol musical autentico del ataque normalizando por numero de bandas de cada familia
      const nKick = fKick / 3.0;
      const nSnare = fSnare / 5.5;
      const nVocal = fVocal / 8.0;
      const nLead = fLead / 5.0;
      const nHat = fHat / 5.0;
      const isLegatoVocal = (cFlux + legatoStepFlux) > 0.22 && tonality[f] >= 0.36;

      if (isLegatoVocal && nVocal >= nKick * 0.65 && nVocal >= nSnare * 0.72) {
        domRole[f] = 2; // vocal_melody
      } else if (nVocal >= nKick * 0.88 && nVocal >= nSnare * 0.90 && nVocal >= nLead * 0.92 && tonality[f] >= 0.28) {
        domRole[f] = 2; // vocal_melody
      } else if (nLead >= nKick * 0.90 && nLead >= nSnare * 0.92 && nLead > nVocal * 0.92) {
        domRole[f] = 3; // pluck_lead
      } else if (nKick >= nSnare * 1.04 && nKick >= nVocal * 0.90 && nKick >= nLead * 0.90) {
        domRole[f] = 0; // bass_kick
      } else if (nSnare >= nVocal * 0.85 && nSnare >= nKick * 0.82 && nSnare >= nHat * 0.82) {
        domRole[f] = 1; // snare_backbeat
      } else if (nHat > (nVocal + nLead + nKick + nSnare) * 0.42) {
        domRole[f] = 4; // hat_subdiv
      } else {
        domRole[f] = 2; // vocal_melody
      }
    }

    // 6. Puerta de Silencio Acustico Estricta + Extraccion de Eventos Musicales Reales
    const sortedRms = [];
    const sortedFlux = [];
    for (let f = 0; f < numFrames; f += 3) {
      if (totalRms[f] > 0.001) sortedRms.push(totalRms[f]);
      if (compositeFlux[f] > 0.01) sortedFlux.push(compositeFlux[f]);
    }
    sortedRms.sort((a, b) => a - b);
    sortedFlux.sort((a, b) => a - b);

    const refRmsP88 = sortedRms.length > 0
      ? sortedRms[Math.min(sortedRms.length - 1, Math.floor(sortedRms.length * 0.88))]
      : 0.14;
    const refRmsP20 = sortedRms.length > 0
      ? sortedRms[Math.min(sortedRms.length - 1, Math.floor(sortedRms.length * 0.20))]
      : 0.01;
    const globalFluxP70 = sortedFlux.length > 0
      ? sortedFlux[Math.min(sortedFlux.length - 1, Math.floor(sortedFlux.length * 0.70))]
      : 0.35;

    const silenceRmsGate = Math.max(0.012, refRmsP88 * 0.078, Math.min(refRmsP20 * 0.65, refRmsP88 * 0.13));
    const silenceFluxGate = Math.max(0.055, globalFluxP70 * 0.24);
    const stdFloor = Math.max(0.045, globalFluxP70 * 0.34);

    // Precalcular sumas acumuladas para media y varianza en O(1) por frame
    const fluxPref = new Float64Array(numFrames + 1);
    const fluxSqPref = new Float64Array(numFrames + 1);
    for (let f = 0; f < numFrames; f++) {
      const v = compositeFlux[f];
      fluxPref[f + 1] = fluxPref[f] + v;
      fluxSqPref[f + 1] = fluxSqPref[f] + v * v;
    }

    const winFrames = Math.round(780 / frameDurMs);
    const minPeakFrames = Math.max(4, Math.round(42 / frameDurMs));
    const minStartFrame = Math.max(12, Math.ceil(1560 / frameDurMs));
    const rawEvents = [];
    let lastEventFrame = -minPeakFrames;

    for (let f = minStartFrame; f < numFrames - 18; f++) {
      const val = compositeFlux[f];
      if (val < silenceFluxGate) continue;
      if (val < compositeFlux[f - 1] || val < compositeFlux[f + 1]) continue;

      const peakLocalRms = Math.max(totalRms[f], totalRms[f + 1] || 0, totalRms[f + 2] || 0);
      if (peakLocalRms < silenceRmsGate) continue;

      let fwdSum = 0;
      const fwdLen = 4;
      for (let k = 0; k < fwdLen; k++) fwdSum += totalRms[Math.min(numFrames - 1, f + k)];
      if ((fwdSum / fwdLen) < silenceRmsGate * 0.85) continue;

      // Verificar que sea un ataque real o un cambio armonico de nota en legato (no una cola de reverberacion muriendo)
      const prevRmsAvg = (totalRms[Math.max(0, f - 2)] + totalRms[Math.max(0, f - 3)]) * 0.5;
      const isTrueAttack = (peakLocalRms >= prevRmsAvg * 1.04) || (val >= globalFluxP70 * 0.58) || (chromaFlux[f] >= 0.14);
      if (!isTrueAttack) continue;

      const wStart = Math.max(0, f - winFrames);
      const wEnd = Math.min(numFrames - 1, f + winFrames);
      const count = wEnd - wStart + 1;
      const mean = (fluxPref[wEnd + 1] - fluxPref[wStart]) / count;
      const meanSq = (fluxSqPref[wEnd + 1] - fluxSqPref[wStart]) / count;
      const std = Math.max(stdFloor, Math.sqrt(Math.max(0, meanSq - mean * mean)));

      const salience = (val - mean) / std;
      if (salience < 0.34) continue;

      // Refinamiento parabolico sub-frame (+/- 3ms) para clavar el milisegundo exacto del ataque
      const vL = compositeFlux[f - 1];
      const vR = compositeFlux[f + 1];
      const denomP = (vL - 2 * val + vR);
      const subShift = Math.abs(denomP) > 1e-6 ? Math.max(-0.45, Math.min(0.45, 0.5 * (vL - vR) / denomP)) : 0;
      const timeMs = Math.round((f + subShift) * frameDurMs);

      const prevEv = rawEvents.length > 0 ? rawEvents[rawEvents.length - 1] : null;
      const pitchVal = pitchContour[f];
      const pitchDelta = prevEv ? (pitchVal - prevEv.pitch) : 0;

      const nKickEv = kickFlux[f] / 3.0;
      const nUpperEv = (vocalFlux[f] / 8.0) + (leadFlux[f] / 5.0) + (snareFlux[f] / 5.5);
      const isFullBandAccent = (
        val >= globalFluxP70 * 1.48 &&
        salience >= 1.65 &&
        peakLocalRms >= refRmsP88 * 0.65 &&
        nKickEv >= 0.32 &&
        nUpperEv >= 0.48
      );
      const finalRole = isFullBandAccent ? 5 : domRole[f];

      const evObj = {
        frame: f,
        timeMs,
        flux: val,
        salience,
        percFlux: percussiveFlux[f],
        melFlux: melodicFlux[f],
        chromaChange: chromaFlux[f],
        vocalScore: vocalFlux[f] * (0.65 + midRatio[f] * 0.7),
        tonality: tonality[f],
        role: finalRole,
        pitch: pitchVal,
        rawPitch: smoothPitch[f],
        pitchDelta,
        rms: peakLocalRms,
        rmsNorm: Math.min(1.5, peakLocalRms / Math.max(0.01, refRmsP88)),
        isAccent: isFullBandAccent || (salience >= 1.85 && peakLocalRms >= refRmsP88 * 0.68)
      };

      if (f - lastEventFrame < minPeakFrames) {
        if (prevEv && val > prevEv.flux) {
          rawEvents[rawEvents.length - 1] = evObj;
          lastEventFrame = f;
        }
      } else {
        rawEvents.push(evObj);
        lastEventFrame = f;
      }
    }

    // 7. Estimacion de Tempo por Autocorrelacion (Prior Humano 120 BPM) + Dynamic Programming Beat Tracker (Ellis)
    const minBpm = 72;
    const maxBpm = 184;
    const minLag = Math.max(10, Math.floor((60000 / maxBpm) / frameDurMs));
    const maxLag = Math.min(Math.floor(numFrames * 0.25), Math.ceil((60000 / minBpm) / frameDurMs));
    const lagScores = new Float64Array(maxLag + 1);

    // Usar tramo central representativo (hasta 120s) para autocorrelacion ultra rapida y precisa
    const acStart = Math.min(numFrames - 1, Math.floor(numFrames * 0.08));
    const acEnd = Math.min(numFrames, acStart + Math.floor(120000 / frameDurMs));
    for (let lag = minLag; lag <= maxLag; lag++) {
      let acc = 0;
      const lim = acEnd - lag;
      for (let f = acStart; f < lim; f += 2) {
        acc += beatOnsetEnv[f] * beatOnsetEnv[f + lag];
      }
      const candBpm = 60000 / (lag * frameDurMs);
      // Prior log-normal centrado en 120 BPM para evitar errores de doble/mitad de tempo
      const logDist = Math.log2(candBpm / 120.0);
      const humanPrior = Math.exp(-0.5 * (logDist / 0.48) * (logDist / 0.48));
      // Refuerzo armonico (2x lag = compas de 2 pulsos)
      let doubleAcc = 0;
      const lag2 = lag * 2;
      if (lag2 < acEnd - acStart) {
        const lim2 = acEnd - lag2;
        for (let f = acStart; f < lim2; f += 4) {
          doubleAcc += beatOnsetEnv[f] * beatOnsetEnv[f + lag2];
        }
      }
      lagScores[lag] = (acc + doubleAcc * 0.55) * humanPrior;
    }

    let bestLag = Math.round((60000 / 120) / frameDurMs);
    let bestLagScore = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (lagScores[lag] > bestLagScore) {
        bestLagScore = lagScores[lag];
        bestLag = lag;
      }
    }

    // Refinamiento parabolico del lag optimo
    let refinedLag = bestLag;
    if (bestLag > minLag && bestLag < maxLag) {
      const sL = lagScores[bestLag - 1];
      const sC = lagScores[bestLag];
      const sR = lagScores[bestLag + 1];
      const d = (sL - 2 * sC + sR);
      if (Math.abs(d) > 1e-9) {
        refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, 0.5 * (sL - sR) / d));
      }
    }

    let estimatedBpm = Math.round(60000 / (refinedLag * frameDurMs));
    estimatedBpm = Math.max(72, Math.min(184, estimatedBpm));
    const beatFrames = Math.max(12, Math.round(refinedLag));
    const beatMs = 60000 / estimatedBpm;

    // 7b. Dynamic Programming Beat Tracking (Ellis 2007): sigue el pulso real incluso con leves fluctuaciones humanas
    const dpScore = new Float32Array(numFrames);
    const dpBack = new Int32Array(numFrames);
    dpBack.fill(-1);
    const minStep = Math.max(8, Math.round(beatFrames * 0.58));
    const maxStep = Math.min(numFrames - 1, Math.round(beatFrames * 1.48));
    const dpAlpha = 18.0; // elasticidad musical: sigue bandas en vivo pero se mantiene firme en silencios

    // Normalizar beatOnsetEnv para DP estable
    let maxBeatEnv = 0.01;
    for (let f = 0; f < numFrames; f++) {
      if (beatOnsetEnv[f] > maxBeatEnv) maxBeatEnv = beatOnsetEnv[f];
    }
    const invMaxBeatEnv = 1.0 / maxBeatEnv;

    for (let f = 0; f < numFrames; f++) {
      const localStrength = beatOnsetEnv[f] * invMaxBeatEnv;
      let bestPrevScore = 0;
      let bestPrevIdx = -1;
      const pLo = Math.max(0, f - maxStep);
      const pHi = f - minStep;
      for (let p = pLo; p <= pHi; p++) {
        const ratio = (f - p) / refinedLag;
        const logErr = Math.log(ratio);
        const trans = dpScore[p] - dpAlpha * logErr * logErr;
        if (trans > bestPrevScore) {
          bestPrevScore = trans;
          bestPrevIdx = p;
        }
      }
      dpScore[f] = localStrength + bestPrevScore;
      dpBack[f] = bestPrevIdx;
    }

    // Backtrack desde el mejor punto del tramo final
    let endBestF = numFrames - 1;
    let endBestVal = -1;
    const tailStart = Math.max(0, numFrames - Math.round(beatFrames * 2.5));
    for (let f = tailStart; f < numFrames; f++) {
      if (dpScore[f] > endBestVal) {
        endBestVal = dpScore[f];
        endBestF = f;
      }
    }

    const trackedBeatFrames = [];
    let curB = endBestF;
    while (curB >= 0) {
      trackedBeatFrames.push(curB);
      curB = dpBack[curB];
    }
    trackedBeatFrames.reverse();

    // Garantizar rejilla de pulsos valida
    const beatGridMs = [];
    if (trackedBeatFrames.length >= 8) {
      for (let i = 0; i < trackedBeatFrames.length; i++) {
        beatGridMs.push(Math.round(trackedBeatFrames[i] * frameDurMs));
      }
    } else {
      for (let t = 400; t < durationSec * 1000; t += beatMs) {
        beatGridMs.push(Math.round(t));
      }
    }

    // Medir estabilidad del tempo (para decidir si aplicar cuantizacion suave al groove o respetar rubato/acelerando libre)
    let stableBeatIntervals = 0;
    let totalBeatIntervals = 0;
    for (let i = 1; i < beatGridMs.length; i++) {
      const dt = beatGridMs[i] - beatGridMs[i - 1];
      if (Math.abs(dt - beatMs) <= beatMs * 0.14) stableBeatIntervals++;
      totalBeatIntervals++;
    }
    const tempoStability = totalBeatIntervals > 0 ? (stableBeatIntervals / totalBeatIntervals) : 0.5;

    // 7c. Deteccion del Tiempo 1 del Compas (Downbeat 4/4): donde cambian los acordes (Chroma) + entra el bombo y cae la caja en 2 y 4
    const phaseBarScore = new Float64Array(4);
    for (let bIdx = 1; bIdx < beatGridMs.length; bIdx++) {
      const f = Math.max(3, Math.min(numFrames - 3, Math.round(beatGridMs[bIdx] / frameDurMs)));
      const phase = bIdx % 4;
      let localChromaNov = 0;
      let localKick = 0;
      let localSnare = 0;
      for (let d = -2; d <= 2; d++) {
        const ff = f + d;
        if (chromaFlux[ff] > localChromaNov) localChromaNov = chromaFlux[ff];
        if (kickFlux[ff] > localKick) localKick = kickFlux[ff];
        if (snareFlux[ff] > localSnare) localSnare = snareFlux[ff];
      }
      // Tiempo 1: cambio armonico fuerte + bombo; Tiempos 2 y 4: caja/palma (backbeat)
      phaseBarScore[phase] += localChromaNov * 1.8 + localKick * 1.35 + totalRms[f] * 0.6;
      phaseBarScore[(phase + 3) % 4] += localSnare * 0.75; // si bIdx es tiempo 2, phase-1 es tiempo 1
      phaseBarScore[(phase + 1) % 4] += localSnare * 0.75; // si bIdx es tiempo 4, phase+1 es tiempo 1
    }

    let downbeatPhase = 0;
    for (let p = 1; p < 4; p++) {
      if (phaseBarScore[p] > phaseBarScore[downbeatPhase]) downbeatPhase = p;
    }
    const bestPhaseMs = beatGridMs.length > downbeatPhase ? (beatGridMs[downbeatPhase] % Math.round(beatMs)) : 0;

    // 7d. Alinear cada evento al compas real + Cuantizacion Elastica al Groove (Soft-Snap)
    let bCursor = 0;
    for (let i = 0; i < rawEvents.length; i++) {
      const ev = rawEvents[i];
      const t = ev.timeMs;
      while (bCursor + 1 < beatGridMs.length && beatGridMs[bCursor + 1] <= t) {
        bCursor++;
      }
      const b0 = beatGridMs[bCursor] || 0;
      const b1 = (bCursor + 1 < beatGridMs.length) ? beatGridMs[bCursor + 1] : (b0 + beatMs);
      const localBeatDur = Math.max(240, Math.min(1100, b1 - b0));
      const frac = (t - b0) / localBeatDur; // [0..1) dentro del pulso actual
      const beatIdx = (frac >= 0.85 && bCursor + 1 < beatGridMs.length) ? (bCursor + 1) : bCursor;
      const beatInBar = ((beatIdx - downbeatPhase) % 4 + 4) % 4; // 0 = Tiempo 1 (Downbeat), 1 = T2, 2 = T3, 3 = T4

      const distBeat = Math.min(Math.abs(t - b0), Math.abs(b1 - t));
      const halfMs = b0 + localBeatDur * 0.5;
      const distHalf = Math.abs(t - halfMs);
      const q1Ms = b0 + localBeatDur * 0.25;
      const q3Ms = b0 + localBeatDur * 0.75;
      const distQuart = Math.min(Math.abs(t - q1Ms), Math.abs(t - q3Ms));
      const t1Ms = b0 + localBeatDur / 3;
      const t2Ms = b0 + (localBeatDur * 2) / 3;
      const distTrip = Math.min(Math.abs(t - t1Ms), Math.abs(t - t2Ms));

      let nearestGridMs = t;
      if (distBeat <= 34) {
        ev.subdivType = 1;
        ev.metricWeight = (beatInBar === 0) ? 1.18 : (beatInBar === 2 ? 1.04 : 0.96);
        nearestGridMs = (Math.abs(t - b0) <= Math.abs(b1 - t)) ? b0 : b1;
      } else if (distHalf <= 28) {
        ev.subdivType = 2;
        ev.metricWeight = 0.86;
        nearestGridMs = halfMs;
      } else if (distQuart <= 22) {
        ev.subdivType = 4;
        ev.metricWeight = 0.72;
        nearestGridMs = (Math.abs(t - q1Ms) <= Math.abs(t - q3Ms)) ? q1Ms : q3Ms;
      } else if (distTrip <= 20) {
        ev.subdivType = 3;
        ev.metricWeight = 0.74;
        nearestGridMs = (Math.abs(t - t1Ms) <= Math.abs(t - t2Ms)) ? t1Ms : t2Ms;
      } else {
        ev.subdivType = 8;
        ev.metricWeight = 0.56;
      }

      ev.beatInBar = beatInBar;
      ev.isDownbeat = (ev.subdivType === 1 && beatInBar === 0);
      ev.isBackbeat = (ev.subdivType === 1 && (beatInBar === 1 || beatInBar === 3));

      // Cuantizacion elastica: solo pule jitter de +/-24ms cuando el tempo es estable (preserva 100% acelerandos tipo Rush E)
      const gridErr = nearestGridMs - t;
      if (tempoStability >= 0.62 && ev.subdivType <= 4 && Math.abs(gridErr) <= 24) {
        const pull = ev.subdivType === 1 ? 0.52 : (ev.subdivType === 2 ? 0.42 : 0.30);
        ev.snappedTimeMs = Math.max(180, Math.round(t + gridErr * pull));
      } else {
        ev.snappedTimeMs = Math.max(180, t);
      }

      ev.sustainMs = 0;
      ev.isTrueSustainedNote = false;
    }

    // 8. Detector de Notas Sostenidas Reales (Holds) bloqueado por Estabilidad Armonica + Similitud Coseno Chroma
    const harmSample = [];
    for (let f = 0; f < numFrames; f += 3) {
      if (smoothHarm[f] > 0.02) harmSample.push(smoothHarm[f]);
    }
    harmSample.sort((a, b) => a - b);
    const harmP65 = harmSample.length > 0 ? harmSample[Math.floor(harmSample.length * 0.65)] : 0.25;
    const harmP42 = harmSample.length > 0 ? harmSample[Math.floor(harmSample.length * 0.42)] : 0.14;

    const chromaCosSim = (fA, fB) => {
      const oA = fA * 12;
      const oB = fB * 12;
      let dot = 0;
      for (let c = 0; c < 12; c++) dot += chroma[oA + c] * chroma[oB + c];
      return dot;
    };

    const sustainedSegments = [];
    let scanF = Math.max(minStartFrame, Math.ceil(1620 / frameDurMs));
    const maxHoldFrames = Math.floor(2300 / frameDurMs);

    while (scanF < numFrames - 45) {
      if (smoothHarm[scanF] >= harmP42 * 1.05 && totalRms[scanF] >= silenceRmsGate * 1.15 && tonality[scanF] >= 0.28) {
        const startF = scanF;
        const anchorF = Math.min(numFrames - 1, scanF + 4);
        const anchorP = smoothPitch[anchorF];
        let peakH = smoothHarm[scanF];
        let endF = scanF;
        let reattacks = 0;

        for (let k = scanF + 1; k < Math.min(numFrames, scanF + maxHoldFrames); k++) {
          const curH = smoothHarm[k];
          if (curH > peakH) peakH = curH;

          // 1. Caida de envolvente armonica o entrada en silencio
          if (curH < Math.max(harmP42 * 0.80, smoothHarm[startF] * 0.58, peakH * 0.50) || totalRms[k] < silenceRmsGate * 1.05) {
            break;
          }

          // 2. Corte por nueva silaba articulada o staccato repetido
          if (k - startF >= 9) {
            const prevMin = Math.min(smoothHarm[k - 2], smoothHarm[k - 3], smoothHarm[k - 4]);
            if (curH > prevMin * 1.32 && (curH - prevMin) > harmP65 * 0.20) {
              break;
            }
            if (melodicFlux[k] > globalFluxP70 * 1.18 && tonality[k] > 0.30) {
              reattacks++;
              if (reattacks >= 2) break;
            }
          }

          // 3. Verificacion de nota mantenida: Chroma estable (permite vibrato natural) + contorno tonal consistente
          if (k - startF >= 6) {
            const cSim = chromaCosSim(anchorF, k);
            const pDrift = Math.abs(smoothPitch[k] - anchorP);
            if (cSim < 0.72 || pDrift > 0.145) {
              break;
            }
          }

          endF = k;
        }

        const durMs = Math.round((endF - startF) * frameDurMs);
        if (durMs >= 420 && peakH >= harmP65 * 0.84) {
          sustainedSegments.push({
            startF,
            endF,
            startMs: Math.round(startF * frameDurMs),
            endMs: Math.round(endF * frameDurMs),
            durMs: Math.min(2100, durMs)
          });
          scanF = endF + 8;
          continue;
        }
      }
      scanF += 3;
    }

    for (const seg of sustainedSegments) {
      let bestEv = null;
      let bestScore = -Infinity;
      for (let i = 0; i < rawEvents.length; i++) {
        const ev = rawEvents[i];
        const dt = ev.timeMs - seg.startMs;
        if (dt >= -95 && dt <= 115) {
          const proximity = 1.0 - Math.abs(dt) / 125;
          const sc = proximity * 1.55 + (ev.salience || 0.5) * 0.42;
          if (sc > bestScore) {
            bestScore = sc;
            bestEv = ev;
          }
        }
      }

      if (!bestEv) {
        const f = seg.startF;
        bestEv = {
          frame: f,
          timeMs: seg.startMs,
          snappedTimeMs: Math.max(180, seg.startMs),
          flux: compositeFlux[f] || silenceFluxGate,
          salience: 1.40,
          percFlux: percussiveFlux[f] || 0,
          melFlux: melodicFlux[f] || 0.25,
          chromaChange: chromaFlux[f] || 0,
          vocalScore: vocalFlux[f] || 0.25,
          tonality: tonality[f] || 0.6,
          role: 2,
          pitch: pitchContour[f] || 0.5,
          rawPitch: smoothPitch[f] || 0.5,
          pitchDelta: 0,
          rms: totalRms[f] || silenceRmsGate * 1.5,
          rmsNorm: Math.min(1.5, (totalRms[f] || 0.1) / Math.max(0.01, refRmsP88)),
          isAccent: false,
          isDownbeat: false,
          isBackbeat: false,
          beatInBar: 0,
          subdivType: 1,
          metricWeight: 1.0,
          sustainMs: seg.durMs,
          isTrueSustainedNote: true
        };
        rawEvents.push(bestEv);
      } else {
        const effectiveDur = Math.min(2100, Math.max(360, seg.endMs - bestEv.snappedTimeMs));
        bestEv.isTrueSustainedNote = true;
        bestEv.sustainMs = effectiveDur;
        bestEv.salience = Math.max(bestEv.salience || 1.0, 1.32);
      }
    }

    rawEvents.sort((a, b) => (a.snappedTimeMs || a.timeMs) - (b.snappedTimeMs || b.timeMs));

    // 9. Segmentacion Estructural por Compases Reales (2 compases = 8 pulsos) + Auto-Similitud de Motivos Musicales
    const phraseBounds = [0];
    const barBeats = 8; // 2 compases de 4/4
    for (let b = downbeatPhase + barBeats; b < beatGridMs.length; b += barBeats) {
      const tMs = beatGridMs[b];
      if (tMs - phraseBounds[phraseBounds.length - 1] >= 2200) {
        phraseBounds.push(tMs);
      }
    }
    const totalMs = Math.round(durationSec * 1000);
    if (totalMs - phraseBounds[phraseBounds.length - 1] >= 1200) {
      phraseBounds.push(totalMs);
    } else if (phraseBounds.length > 1) {
      phraseBounds[phraseBounds.length - 1] = totalMs;
    } else {
      phraseBounds.push(totalMs);
    }

    const phrases = [];
    let bestChorusPhraseIdx = 0;
    let bestChorusScore = -1;

    for (let p = 0; p < phraseBounds.length - 1; p++) {
      const pStartMs = phraseBounds[p];
      const pEndMs = phraseBounds[p + 1];
      const f0 = Math.max(0, Math.floor(pStartMs / frameDurMs));
      const f1 = Math.min(numFrames - 1, Math.floor(pEndMs / frameDurMs));
      const fSpan = Math.max(1, f1 - f0 + 1);

      let sumRms = 0, sumSub = 0, sumTon = 0;
      const blockChroma = new Float32Array(12);
      for (let f = f0; f <= f1; f++) {
        sumRms += totalRms[f];
        sumSub += subEnergy[f];
        sumTon += tonality[f];
        const co = f * 12;
        for (let c = 0; c < 12; c++) blockChroma[c] += chroma[co + c];
      }
      let cNormSq = 0;
      for (let c = 0; c < 12; c++) cNormSq += blockChroma[c] * blockChroma[c];
      if (cNormSq > 1e-8) {
        const invC = 1 / Math.sqrt(cNormSq);
        for (let c = 0; c < 12; c++) blockChroma[c] *= invC;
      }

      const avgRms = sumRms / fSpan;
      const energyNorm = Math.min(1.35, avgRms / Math.max(0.008, refRmsP88));
      const avgSub = sumSub / fSpan;
      const avgTonality = sumTon / fSpan;

      const phraseEvents = rawEvents.filter(e => (e.snappedTimeMs || e.timeMs) >= pStartMs && (e.snappedTimeMs || e.timeMs) < pEndMs);
      const meaningfulEvents = phraseEvents.filter(e => e.salience >= 0.56 && e.role !== 4);
      const spanSec = Math.max(1.5, (pEndMs - pStartMs) / 1000);
      const onsetRate = meaningfulEvents.length / spanSec;

      phrases.push({
        index: p,
        startMs: pStartMs,
        endMs: pEndMs,
        energyNorm,
        avgSub,
        avgTonality,
        onsetRate,
        chromaProfile: blockChroma,
        events: phraseEvents,
        sectionType: 'verse',
        canonicalMotifGroup: p
      });

      const progressRatio = (pStartMs / 1000) / Math.max(30, durationSec);
      if (progressRatio >= 0.16 && progressRatio <= 0.74) {
        const chorusScore = energyNorm * 1.45 + (onsetRate / 7.5) + avgSub * 0.18;
        if (chorusScore > bestChorusScore) {
          bestChorusScore = chorusScore;
          bestChorusPhraseIdx = p;
        }
      }
    }

    // Clasificacion narrativa de secciones (Intro -> Estrofa -> Subida -> Estribillo/Drop -> Puente -> Outro)
    const energySorted = phrases.map(ph => ph.energyNorm).sort((a, b) => a - b);
    const eP35 = energySorted.length > 0 ? energySorted[Math.floor(energySorted.length * 0.35)] : 0.42;
    const eP70 = energySorted.length > 0 ? energySorted[Math.floor(energySorted.length * 0.70)] : 0.72;

    for (let p = 0; p < phrases.length; p++) {
      const ph = phrases[p];
      const nextPh = phrases[p + 1];
      const prevPh = phrases[p - 1];
      const isStart = (p <= 1 && ph.startMs < 14000);
      const isEnd = (p >= phrases.length - 2 && ph.endMs > totalMs - 14000);

      if (ph.energyNorm < Math.min(0.36, eP35 * 0.88) || ph.onsetRate < 1.15) {
        ph.sectionType = isStart ? 'intro' : (isEnd ? 'outro' : 'quiet');
      } else if (isStart && ph.energyNorm < eP70 * 0.88) {
        ph.sectionType = 'intro';
      } else if (isEnd && prevPh && ph.energyNorm < prevPh.energyNorm * 0.86) {
        ph.sectionType = 'outro';
      } else if (ph.energyNorm >= Math.max(0.68, eP70 * 0.96) || (ph.energyNorm >= 0.58 && ph.onsetRate >= 4.6)) {
        ph.sectionType = 'chorus';
      } else if (nextPh && nextPh.energyNorm >= ph.energyNorm + 0.14 && nextPh.energyNorm >= Math.max(0.64, eP70 * 0.92)) {
        ph.sectionType = 'buildup';
      } else if (p > phrases.length * 0.55 && p < phrases.length - 2 && ph.energyNorm < eP70 * 0.78 && prevPh && prevPh.sectionType === 'chorus') {
        ph.sectionType = 'bridge';
      } else {
        ph.sectionType = 'verse';
      }
    }
    if (phrases[bestChorusPhraseIdx] && phrases[bestChorusPhraseIdx].energyNorm >= eP70 * 0.88) {
      phrases[bestChorusPhraseIdx].sectionType = 'chorus';
    }

    // Vincular frases musicalmente repetidas (ej. Estribillo 1 y Estribillo 2) por similitud Chroma + Energia + Densidad
    for (let p = 1; p < phrases.length; p++) {
      const cur = phrases[p];
      if (cur.events.length < 4) continue;
      let bestMatch = -1;
      let bestSim = 0.86;
      for (let q = 0; q < p - 1; q++) {
        const cand = phrases[q];
        if (cand.sectionType !== cur.sectionType) continue;
        if (Math.abs(cand.energyNorm - cur.energyNorm) > 0.16) continue;
        if (Math.abs(cand.onsetRate - cur.onsetRate) > 1.35) continue;
        let dot = 0;
        for (let c = 0; c < 12; c++) dot += cur.chromaProfile[c] * cand.chromaProfile[c];
        if (dot > bestSim) {
          bestSim = dot;
          bestMatch = cand.canonicalMotifGroup;
        }
      }
      if (bestMatch >= 0) cur.canonicalMotifGroup = bestMatch;
    }

    for (let p = 0; p < phrases.length; p++) {
      const ph = phrases[p];
      for (const ev of ph.events) {
        ev.sectionType = ph.sectionType;
        ev.phraseIndex = p;
        ev.phraseEnergy = ph.energyNorm;
        ev.canonicalMotifGroup = ph.canonicalMotifGroup;
      }
    }

    const chorusStartSec = phrases[bestChorusPhraseIdx]
      ? Math.max(12, Math.round(phrases[bestChorusPhraseIdx].startMs / 1000))
      : Math.round(durationSec * 0.30);

    // 10. Evaluacion Honesta de Intensidad Acustica Real
    const activePhrases = phrases.filter(ph => ph.sectionType !== 'quiet' && ph.sectionType !== 'intro' && ph.sectionType !== 'outro');
    const sortedRates = (activePhrases.length > 0 ? activePhrases : phrases)
      .map(ph => ph.onsetRate)
      .sort((a, b) => a - b);
    const p75OnsetRate = sortedRates.length > 0
      ? sortedRates[Math.min(sortedRates.length - 1, Math.floor(sortedRates.length * 0.75))]
      : 2.5;
    const p90OnsetRate = sortedRates.length > 0
      ? sortedRates[Math.min(sortedRates.length - 1, Math.floor(sortedRates.length * 0.90))]
      : 3.0;

    let maxAllowedTier = 'impossible';
    if (p90OnsetRate < 3.45 || (p75OnsetRate < 2.45 && estimatedBpm < 96)) {
      maxAllowedTier = 'hard';
    } else if (p90OnsetRate < 4.95 && (p75OnsetRate < 3.85 || estimatedBpm < 112)) {
      maxAllowedTier = 'extreme';
    }

    const availableTiers = ['easy', 'medium', 'hard'];
    if (maxAllowedTier === 'extreme' || maxAllowedTier === 'impossible') {
      availableTiers.push('extreme');
    }
    if (maxAllowedTier === 'impossible') {
      availableTiers.push('impossible');
    }

    // Verificador final anti-silencio (garantiza 0 notas fantasma en pausas reales)
    const verifyNoNotesInSilence = (notesList) => {
      if (!Array.isArray(notesList) || notesList.length === 0) return [];
      const verified = [];
      for (let i = 0; i < notesList.length; i++) {
        const n = notesList[i];
        const fCenter = Math.max(0, Math.min(numFrames - 1, Math.round((n.timestamp_ms || 0) / frameDurMs)));
        let localMaxRms = 0;
        for (let k = Math.max(0, fCenter - 2); k <= Math.min(numFrames - 1, fCenter + 3); k++) {
          if (totalRms[k] > localMaxRms) localMaxRms = totalRms[k];
        }
        if (localMaxRms < silenceRmsGate * 0.90) continue;

        if (n.type === 'hold' && n.duration_ms > 0) {
          const fStart = fCenter;
          const fEnd = Math.min(numFrames - 1, Math.round(((n.timestamp_ms || 0) + n.duration_ms) / frameDurMs));
          let validEndFrame = fStart;
          let silentRun = 0;
          for (let f = fStart; f <= fEnd; f++) {
            if (totalRms[f] >= silenceRmsGate * 0.78) {
              validEndFrame = f;
              silentRun = 0;
            } else {
              silentRun++;
              if (silentRun >= 3) break;
            }
          }
          const validDurMs = Math.round((validEndFrame - fStart) * frameDurMs);
          if (validDurMs < 250) {
            n.type = 'tap';
            n.duration_ms = 0;
            n.end_timestamp_ms = null;
          } else {
            n.duration_ms = validDurMs;
            n.end_timestamp_ms = n.timestamp_ms + validDurMs;
          }
        }
        verified.push(n);
      }
      verified.forEach((n, idx) => { n.id = idx + 1; });
      return verified;
    };

    // 11. Construir mapas dedicados con Coreografia Humana de Piano para cada dificultad disponible
    const tierNotes = {};
    const tierRawNotes = {};
    const tierStars = {};

    for (const tier of availableTiers) {
      const built = this.buildHumanChoreographedTierChart(
        rawEvents,
        phrases,
        estimatedBpm,
        bestPhaseMs,
        durationSec,
        tier,
        targetLanes
      );
      const cleanTierNotes = verifyNoNotesInSilence(built.notes);
      tierNotes[tier] = cleanTierNotes;
      tierRawNotes[tier] = cleanTierNotes;
      tierStars[tier] = LaneRemapper.calculateObjectiveStars(cleanTierNotes, estimatedBpm, tier);
    }

    const effectiveTier = availableTiers.includes(requestedDensity)
      ? requestedDensity
      : availableTiers[availableTiers.length - 1];

    return {
      bpm: estimatedBpm,
      firstBeatOffsetMs: bestPhaseMs,
      chorusStartSec,
      durationSec: Math.round(durationSec),
      maxAllowedTier,
      availableTiers,
      tierNotes,
      tierRawNotes,
      tierStars,
      stars: tierStars[effectiveTier] || 4.2,
      rawNotes: tierRawNotes[effectiveTier] || [],
      notes: tierNotes[effectiveTier] || []
    };
  }

  /**
   * COREOGRAFO HUMANO DE PIANO Y RITMO v10:
   * - Seleccion musical por importancia (prioriza voz, melodia, Tiempo 1, caja en 2/4 y cambios de acorde; suprime spam de hi-hats).
   * - Dificultad ligeramente mas accesible y disfrutable (~14% menos saturada), con presupuesto local de NPS y micro-respiros humanos entre frases.
   * - Memoria de motivos por grupo armonico + firma ritmica: cuando vuelve un estribillo o riff, tus dedos reconocen la coreografia exacta.
   * - Dialogo mano izquierda (bajo/bombo) vs mano derecha (voz/melodia), arcos melodicos suaves, trinos ergonomicos de 2 pulgares,
   *   acordes abiertos en impactos reales del estribillo y swipes expresivos en cierres de subida.
   * - Adjunta metadatos musicales (_sectionType, _musicalRole, _isDownbeat, _isAccent, _pitchNorm, _energyNorm) para que Modo Pulso
   *   coreografie circulos, sliders, novas y swipes directamente sobre la musica real.
   */
  static buildHumanChoreographedTierChart(rawEvents, phrases, bpm, beatPhaseMs, durationSec, tier, targetLanes = 3) {
    const numLanes = targetLanes === 4 ? 4 : 3;
    const maxLane = numLanes - 1;
    const beatMs = 60000 / Math.max(70, Math.min(200, bpm || 120));
    const stepMs = beatMs / 4;

    const tierConfig = {
      easy: {
        minGapVerseMs: 315,
        minGapChorusMs: 265,
        minImportanceVerse: 1.24,
        minImportanceChorus: 1.06,
        maxWindowNps: 3.0,
        allowSubdiv8: false,
        allowSubdiv4: false,
        hatPenalty: 0.34,
        chordProbChorus: 0.0,
        chordProbVerse: 0.0,
        minChordSpacingMs: 99999,
        minSameLaneGapMs: 295,
        swipeCooldownMs: 3600,
        allowHoldCounterpoint: false
      },
      medium: {
        minGapVerseMs: 220,
        minGapChorusMs: 178,
        minImportanceVerse: 0.94,
        minImportanceChorus: 0.78,
        maxWindowNps: 4.3,
        allowSubdiv8: false,
        allowSubdiv4: true,
        hatPenalty: 0.42,
        chordProbChorus: 0.11,
        chordProbVerse: 0.0,
        minChordSpacingMs: 920,
        minSameLaneGapMs: 220,
        swipeCooldownMs: 2500,
        allowHoldCounterpoint: false
      },
      hard: {
        minGapVerseMs: 152,
        minGapChorusMs: 118,
        minImportanceVerse: 0.68,
        minImportanceChorus: 0.54,
        maxWindowNps: 5.8,
        allowSubdiv8: false,
        allowSubdiv4: true,
        hatPenalty: 0.48,
        chordProbChorus: 0.22,
        chordProbVerse: 0.06,
        minChordSpacingMs: 520,
        minSameLaneGapMs: 165,
        swipeCooldownMs: 1850,
        allowHoldCounterpoint: false
      },
      extreme: {
        minGapVerseMs: 104,
        minGapChorusMs: 78,
        minImportanceVerse: 0.44,
        minImportanceChorus: 0.30,
        maxWindowNps: 8.2,
        allowSubdiv8: true,
        allowSubdiv4: true,
        hatPenalty: 0.68,
        chordProbChorus: 0.36,
        chordProbVerse: 0.14,
        minChordSpacingMs: 320,
        minSameLaneGapMs: 112,
        swipeCooldownMs: 1450,
        allowHoldCounterpoint: true
      },
      impossible: {
        minGapVerseMs: 68,
        minGapChorusMs: 52,
        minImportanceVerse: 0.24,
        minImportanceChorus: 0.14,
        maxWindowNps: 12.5,
        allowSubdiv8: true,
        allowSubdiv4: true,
        hatPenalty: 0.85,
        chordProbChorus: 0.52,
        chordProbVerse: 0.24,
        minChordSpacingMs: 195,
        minSameLaneGapMs: 74,
        swipeCooldownMs: 1200,
        allowHoldCounterpoint: true
      }
    }[tier] || {
      minGapVerseMs: 152,
      minGapChorusMs: 118,
      minImportanceVerse: 0.68,
      minImportanceChorus: 0.54,
      maxWindowNps: 5.8,
      allowSubdiv8: false,
      allowSubdiv4: true,
      hatPenalty: 0.48,
      chordProbChorus: 0.22,
      chordProbVerse: 0.06,
      minChordSpacingMs: 520,
      minSameLaneGapMs: 165,
      swipeCooldownMs: 1850,
      allowHoldCounterpoint: false
    };

    const roleNames = ['bass_kick', 'snare_backbeat', 'vocal_melody', 'pluck_lead', 'hat_subdiv', 'accent_chord'];

    // Paso 1: Calculo de Importancia Musical Humana + Seleccion con Presupuesto Ergonomico de NPS
    const selectedEvents = [];
    let lastSelectedMs = -9999;
    let consecutiveFastCount = 0;

    const computeMusicalImportance = (ev, gapFromLast) => {
      const baseSal = Math.max(0.1, ev.salience || 0.5);
      const role = ev.role ?? 2;
      let roleW = 1.0;
      if (role === 5) roleW = 1.32;        // Impacto completo / acorde fuerte
      else if (role === 2) roleW = 1.24;   // Voz principal / melodia
      else if (role === 3) roleW = 1.15;   // Riff de guitarra/piano/sinte
      else if (role === 0) roleW = ev.isDownbeat ? 1.22 : 1.02; // Bombo / bajo
      else if (role === 1) roleW = ev.isBackbeat ? 1.16 : 0.96; // Caja / palma en 2 y 4
      else if (role === 4) roleW = tierConfig.hatPenalty;       // Hi-hat fuertemente atenuado

      const metricW = ev.metricWeight || 0.80;
      const chromaBonus = Math.min(0.32, (ev.chromaChange || 0) * 0.45);
      const phraseEntryBonus = (gapFromLast >= 380) ? 0.24 : 0;
      const downbeatBonus = ev.isDownbeat ? 0.26 : 0;
      return baseSal * roleW * (0.62 + metricW * 0.42) + chromaBonus + phraseEntryBonus + downbeatBonus;
    };

    for (let i = 0; i < rawEvents.length; i++) {
      const ev = rawEvents[i];
      const t = ev.snappedTimeMs || ev.timeMs;
      if (t < 180) continue;

      const sec = ev.sectionType || 'verse';
      const isChorusOrBuild = (sec === 'chorus' || sec === 'buildup');
      const isCalm = (sec === 'quiet' || sec === 'intro' || sec === 'outro' || sec === 'bridge');

      let effMinGap = isCalm
        ? Math.max(200, tierConfig.minGapVerseMs * 1.30)
        : (isChorusOrBuild ? tierConfig.minGapChorusMs : tierConfig.minGapVerseMs);

      // Micro-respiro humano tras rafagas seguidas en dificultades Easy/Medium/Hard
      if (consecutiveFastCount >= 4 && tier !== 'impossible') {
        effMinGap = Math.round(effMinGap * (tier === 'extreme' ? 1.12 : 1.24));
      }

      const gap = t - lastSelectedMs;
      const imp = computeMusicalImportance(ev, gap);
      ev._musicalImportance = imp;

      if (gap < effMinGap && !ev.isTrueSustainedNote) {
        // Si llega un golpe claramente mas musical muy pegado al anterior, sustituir al debil por el bueno
        if (selectedEvents.length > 0 && gap < Math.min(58, effMinGap * 0.52)) {
          const prevSel = selectedEvents[selectedEvents.length - 1];
          if (!prevSel.isTrueSustainedNote && (imp > (prevSel._musicalImportance || 0.8) * 1.22 || (ev.isDownbeat && !prevSel.isDownbeat))) {
            selectedEvents[selectedEvents.length - 1] = ev;
            lastSelectedMs = t;
          }
        }
        continue;
      }

      if (!ev.isTrueSustainedNote) {
        if (!tierConfig.allowSubdiv8 && ev.subdivType === 8 && imp < 1.85) continue;
        if (!tierConfig.allowSubdiv4 && (ev.subdivType === 4 || ev.subdivType === 3) && imp < 1.55) continue;
      }

      // Presupuesto de densidad local en ventana deslizante de 1.4s (evita picos inhumanos en canciones con mucho ruido)
      const winDurMs = 1400;
      const maxWinNotes = Math.max(3, Math.round(tierConfig.maxWindowNps * (isChorusOrBuild ? 1.12 : (isCalm ? 0.78 : 0.96)) * (winDurMs / 1000)));
      let recentCount = 0;
      for (let k = selectedEvents.length - 1; k >= 0; k--) {
        if (t - (selectedEvents[k].snappedTimeMs || selectedEvents[k].timeMs) <= winDurMs) {
          recentCount++;
        } else {
          break;
        }
      }

      const minImp = isCalm
        ? tierConfig.minImportanceVerse * 1.22
        : (isChorusOrBuild ? tierConfig.minImportanceChorus : tierConfig.minImportanceVerse);

      if (recentCount >= maxWinNotes && !ev.isTrueSustainedNote && !ev.isDownbeat && imp < minImp * 1.55) {
        continue;
      }

      const isPhraseEntry = (gap >= 420 && imp >= minImp * 0.76);
      const isStrongPulse = ((ev.isDownbeat || ev.isBackbeat) && imp >= minImp * 0.78);

      if (ev.isTrueSustainedNote || imp >= minImp || isPhraseEntry || isStrongPulse) {
        if (selectedEvents.length > 0 && gap < 55 && ev.isTrueSustainedNote && !selectedEvents[selectedEvents.length - 1].isTrueSustainedNote) {
          selectedEvents[selectedEvents.length - 1] = ev;
        } else {
          selectedEvents.push(ev);
        }
        if (gap <= effMinGap * 1.38) consecutiveFastCount++;
        else consecutiveFastCount = 0;
        lastSelectedMs = t;
      }
    }

    // Paso 2: Coreografo Humano de Dos Pulgares (Memoria de Motivos + Contorno Melodico + Ergonomia + Expresividad)
    const motifMemory = new Map();
    const groupMotifMemory = new Map();
    const choreographedNotes = [];
    const laneLastTapMs = new Array(numLanes).fill(-9999);
    const laneRecentWindow = [];
    let activeHold = null;
    let lastChordMs = -9999;
    let lastSwipeMs = -9999;
    let prevLane = 1;
    let prevPitch = 0.5;
    let prevRole = 2;
    let sameLaneStreak = 0;
    let trillAnchorLane = 1;
    let trillPartnerLane = 2;
    let trillToggle = false;

    const getEvPitch = (ev) => {
      if (ev && Number.isFinite(ev.pitch)) return ev.pitch;
      if (ev && Number.isFinite(ev.pitchNorm)) return ev.pitchNorm;
      if (ev && Number.isFinite(ev.leadPitchNorm)) return ev.leadPitchNorm;
      return 0.5;
    };
    const getEvSustainMs = (ev) => {
      if (ev && Number.isFinite(ev.sustainMs)) return ev.sustainMs;
      if (ev && Number.isFinite(ev.sustainDurationMs)) return ev.sustainDurationMs;
      return 0;
    };

    const resolveMusicalLane = (ev, p) => {
      if (numLanes === 3) {
        // Dialogo pianistico natural: Bajo/Bombo tira a Izquierda (0), Voz/Melodia sigue contorno, Leads agudos a Derecha (2)
        if (ev.role === 0 && p < 0.52) return 0;
        if (ev.role === 1 && ev.isBackbeat && p >= 0.30 && p <= 0.72) return (prevLane === 2 ? 1 : 2);
        if (p <= 0.34) return 0;
        if (p >= 0.66) return 2;
        return 1;
      }
      return Math.max(0, Math.min(3, Math.floor(p * 4)));
    };

    const phraseGroups = new Map();
    for (const ev of selectedEvents) {
      const pIdx = ev.phraseIndex ?? 0;
      if (!phraseGroups.has(pIdx)) phraseGroups.set(pIdx, []);
      phraseGroups.get(pIdx).push(ev);
    }

    const totalPhrasesCount = Math.max(1, phrases ? phrases.length : phraseGroups.size);

    for (const [pIdx, pEvents] of phraseGroups.entries()) {
      if (pEvents.length === 0) continue;

      const canonicalGroup = pEvents[0].canonicalMotifGroup ?? pIdx;
      const isFinalChorus = (pEvents[0].sectionType === 'chorus' && pIdx >= Math.floor(totalPhrasesCount * 0.68));

      const ioiSig = [];
      for (let k = 1; k < Math.min(pEvents.length, 9); k++) {
        const dtQuant = Math.round(((pEvents[k].snappedTimeMs || pEvents[k].timeMs) - (pEvents[k - 1].snappedTimeMs || pEvents[k - 1].timeMs)) / Math.max(45, stepMs));
        const pDelta = getEvPitch(pEvents[k]) - getEvPitch(pEvents[k - 1]);
        const pDir = pDelta > 0.05 ? 'U' : (pDelta < -0.05 ? 'D' : 'S');
        ioiSig.push(`${Math.min(8, Math.max(1, dtQuant))}${pDir}`);
      }
      const sigKey = ioiSig.join('_');

      // Buscar motivo guardado primero por similitud armonica del estribillo/frase y luego por firma ritmico-melodica
      let matchedMotif = null;
      if (groupMotifMemory.has(canonicalGroup)) {
        const gm = groupMotifMemory.get(canonicalGroup);
        if (Math.abs(gm.length - pEvents.length) <= Math.max(3, Math.round(gm.length * 0.35))) {
          matchedMotif = gm;
        }
      }
      if (!matchedMotif && sigKey.length >= 6 && motifMemory.has(sigKey)) {
        matchedMotif = motifMemory.get(sigKey);
      }

      const recordedPhraseLanes = [];

      for (let i = 0; i < pEvents.length; i++) {
        const ev = pEvents[i];
        const evPitch = getEvPitch(ev);
        const evSustainMs = getEvSustainMs(ev);
        const t = ev.snappedTimeMs || ev.timeMs;
        const isFirstInPhrase = (i === 0);
        const isLastInPhrase = (i === pEvents.length - 1);

        // Durante un Hold real: protegerlo limpio (en Extreme/Impossible permitir contrapunto unico en carril opuesto si es largo)
        if (activeHold) {
          if (t >= activeHold.endMs + 65) {
            activeHold = null;
          } else {
            const canCounterpoint = (
              tierConfig.allowHoldCounterpoint &&
              !activeHold.hadCounterpoint &&
              (activeHold.endMs - activeHold.startMs) >= 720 &&
              (t - activeHold.startMs) >= 240 &&
              (activeHold.endMs - t) >= 220 &&
              (ev.isAccent || ev.isDownbeat || ev.isBackbeat)
            );
            if (canCounterpoint) {
              const cpLane = activeHold.lane === 0 ? maxLane : (activeHold.lane === maxLane ? 0 : (evPitch >= 0.5 ? maxLane : 0));
              if (cpLane !== activeHold.lane && (t - laneLastTapMs[cpLane]) >= tierConfig.minSameLaneGapMs) {
                choreographedNotes.push({
                  id: choreographedNotes.length + 1,
                  lane: cpLane,
                  originalLane: cpLane,
                  sourceKeys: numLanes,
                  timestamp_ms: t,
                  original_timestamp: t,
                  type: 'tap',
                  duration_ms: 0,
                  end_timestamp_ms: null,
                  direction: 'up',
                  swipeDirection: 'up',
                  _sectionType: ev.sectionType || 'verse',
                  _musicalRole: roleNames[ev.role ?? 2] || 'vocal_melody',
                  _isDownbeat: Boolean(ev.isDownbeat),
                  _isAccent: Boolean(ev.isAccent),
                  _isPhraseStart: false,
                  _isPhraseEnd: false,
                  _pitchNorm: evPitch,
                  _energyNorm: ev.phraseEnergy || 0.5,
                  _beatInBar: ev.beatInBar ?? 0
                });
                laneLastTapMs[cpLane] = t;
                activeHold.hadCounterpoint = true;
              }
            }
            continue;
          }
        }

        const nextEv = (i + 1 < pEvents.length) ? pEvents[i + 1] : null;
        const nextT = nextEv ? (nextEv.snappedTimeMs || nextEv.timeMs) : (t + 1000);
        const gapToNext = nextT - t;
        const gapFromPrev = i > 0 ? (t - (pEvents[i - 1].snappedTimeMs || pEvents[i - 1].timeMs)) : 650;
        const actualPitchDiff = i > 0 ? (evPitch - prevPitch) : 0;

        let targetLane = resolveMusicalLane(ev, evPitch);

        if (matchedMotif && i < matchedMotif.length) {
          targetLane = Math.max(0, Math.min(maxLane, matchedMotif[i]));
        } else {
          const isRapidNote = (gapFromPrev <= 165);
          const isRepeatedSamePitch = (Math.abs(actualPitchDiff) < 0.042);

          if (isRapidNote && isRepeatedSamePitch) {
            // Trino limpio de 2 pulgares en notas repetidas rapidas
            if (gapFromPrev < tierConfig.minSameLaneGapMs * 1.15) {
              if (!trillToggle) {
                trillAnchorLane = targetLane;
                trillPartnerLane = targetLane === maxLane ? (targetLane - 1) : (targetLane + 1);
              }
              trillToggle = !trillToggle;
              targetLane = trillToggle ? trillPartnerLane : trillAnchorLane;
            } else {
              trillToggle = false;
            }
          } else {
            trillToggle = false;
            // Dialogo Bajo <-> Melodia: si alterna bombo/bajo (0) con voz/lead (2/3), separar espacialmente manos
            if (ev.role === 0 && (prevRole === 2 || prevRole === 3) && prevLane >= 1 && gapFromPrev <= 420) {
              targetLane = 0;
            } else if ((ev.role === 2 || ev.role === 3) && prevRole === 0 && prevLane === 0 && gapFromPrev <= 420) {
              targetLane = evPitch >= 0.62 ? maxLane : 1;
            } else if (actualPitchDiff >= 0.24) {
              // Salto melodico ascendente pronunciado -> llegar al extremo agudo
              targetLane = maxLane;
            } else if (actualPitchDiff <= -0.24) {
              // Caida melodica pronunciada -> bajar al extremo grave
              targetLane = 0;
            } else if (actualPitchDiff >= 0.048) {
              if (targetLane <= prevLane) targetLane = Math.min(maxLane, prevLane + 1);
            } else if (actualPitchDiff <= -0.048) {
              if (targetLane >= prevLane) targetLane = Math.max(0, prevLane - 1);
            }
          }

          // En subidas (buildup), crear escalada progresiva hacia el climax antes del Drop
          if (ev.sectionType === 'buildup' && pEvents.length >= 4 && i >= pEvents.length - 4) {
            const climbStep = i - (pEvents.length - 4);
            targetLane = Math.min(maxLane, climbStep % numLanes);
          }
        }

        // Regla anti-martilleo + balance ergonomico de pulgares
        const sameLaneTooFast = (t - laneLastTapMs[targetLane]) < tierConfig.minSameLaneGapMs;
        const streakExceeded = (targetLane === prevLane && sameLaneStreak >= 2);
        if (sameLaneTooFast || streakExceeded) {
          const preferredAlt = evPitch >= 0.5
            ? (targetLane < maxLane ? targetLane + 1 : targetLane - 1)
            : (targetLane > 0 ? targetLane - 1 : targetLane + 1);
          if ((t - laneLastTapMs[preferredAlt]) >= tierConfig.minSameLaneGapMs * 0.78 && preferredAlt !== targetLane) {
            targetLane = preferredAlt;
          } else {
            let bestAlt = preferredAlt;
            let bestIdle = -1;
            for (let l = 0; l < numLanes; l++) {
              if (l === targetLane) continue;
              const idle = t - laneLastTapMs[l];
              if (idle > bestIdle) {
                bestIdle = idle;
                bestAlt = l;
              }
            }
            targetLane = bestAlt;
          }
        }

        // Equilibrio de mano izquierda/derecha: si los ultimos 6 golpes abusaron de un extremo, suavizar hacia el centro/opuesto
        if (laneRecentWindow.length >= 6 && targetLane !== 1 && gapFromPrev >= 160 && !matchedMotif) {
          let sameExtCount = 0;
          for (let r = laneRecentWindow.length - 6; r < laneRecentWindow.length; r++) {
            if (laneRecentWindow[r] === targetLane) sameExtCount++;
          }
          if (sameExtCount >= 4 && (t - laneLastTapMs[1]) >= tierConfig.minSameLaneGapMs) {
            targetLane = 1;
          }
        }

        // Colocacion de Holds 100% guiados por sostenidos armonicos reales
        let isHoldNote = false;
        let holdDurationMs = 0;
        if (ev.isTrueSustainedNote && evSustainMs >= 360) {
          let maxAllowedEndMs = t + evSustainMs;
          for (let j = i + 1; j < pEvents.length; j++) {
            const candNext = pEvents[j];
            if (!candNext.isTrueSustainedNote) continue;
            const candT = candNext.snappedTimeMs || candNext.timeMs;
            const dt = candT - t;
            if (dt >= evSustainMs) break;
            if (dt >= 320) {
              maxAllowedEndMs = Math.min(maxAllowedEndMs, candT - 80);
              break;
            }
          }
          const validSpanMs = maxAllowedEndMs - t;
          if (validSpanMs >= 310) {
            isHoldNote = true;
            holdDurationMs = Math.min(2100, Math.round(validSpanMs));
          }
        }

        // Swipes expresivos solo en momentos musicales memorables (con enfriamiento para que siempre brillen)
        let noteType = isHoldNote ? 'hold' : 'tap';
        let swipeDir = 'up';
        const canSwipeNow = (
          !isHoldNote &&
          gapToNext >= 250 &&
          (t - lastSwipeMs) >= tierConfig.swipeCooldownMs
        );
        const isBuildClimax = (ev.sectionType === 'buildup' && isLastInPhrase);
        const isDramaticLeap = (ev.isAccent && Math.abs(actualPitchDiff) >= 0.25 && gapFromPrev >= 170);
        const isPhraseClimaxSwipe = (isLastInPhrase && ev.sectionType === 'chorus' && (ev.isAccent || ev.isDownbeat) && gapToNext >= 340);

        if (canSwipeNow && (isBuildClimax || isDramaticLeap || isPhraseClimaxSwipe)) {
          noteType = 'swipe';
          if (isBuildClimax) {
            swipeDir = 'up';
          } else if (targetLane === 0) {
            swipeDir = 'left';
          } else if (targetLane === maxLane) {
            swipeDir = 'right';
          } else {
            swipeDir = actualPitchDiff >= 0 ? 'up' : 'down';
          }
          lastSwipeMs = t;
        }

        const primaryNote = {
          id: choreographedNotes.length + 1,
          lane: targetLane,
          originalLane: targetLane,
          sourceKeys: numLanes,
          timestamp_ms: t,
          original_timestamp: t,
          type: noteType,
          duration_ms: isHoldNote ? holdDurationMs : 0,
          end_timestamp_ms: isHoldNote ? (t + holdDurationMs) : null,
          direction: swipeDir,
          swipeDirection: swipeDir,
          _sectionType: ev.sectionType || 'verse',
          _musicalRole: roleNames[ev.role ?? 2] || 'vocal_melody',
          _isDownbeat: Boolean(ev.isDownbeat),
          _isAccent: Boolean(ev.isAccent),
          _isPhraseStart: isFirstInPhrase,
          _isPhraseEnd: isLastInPhrase,
          _pitchNorm: evPitch,
          _energyNorm: ev.phraseEnergy || 0.5,
          _beatInBar: ev.beatInBar ?? 0
        };

        choreographedNotes.push(primaryNote);
        laneLastTapMs[targetLane] = isHoldNote ? (t + holdDurationMs) : t;
        sameLaneStreak = (targetLane === prevLane) ? (sameLaneStreak + 1) : 1;
        prevLane = targetLane;
        prevPitch = evPitch;
        prevRole = ev.role ?? 2;
        recordedPhraseLanes.push(targetLane);
        laneRecentWindow.push(targetLane);
        if (laneRecentWindow.length > 10) laneRecentWindow.shift();

        if (isHoldNote) {
          activeHold = {
            lane: targetLane,
            startMs: t,
            endMs: t + holdDurationMs,
            noteRef: primaryNote,
            hadCounterpoint: false
          };
        }

        // Acordes dobles de piano: SOLO en impactos musicales genuinos (Tiempo 1 del Estribillo, golpes multi-banda, final chorus)
        const minChordNeighborGap = tier === 'impossible' ? 72 : (tier === 'extreme' ? 98 : 132);
        const canPlaceChord = (
          !isHoldNote &&
          !activeHold &&
          noteType === 'tap' &&
          (t - lastChordMs) >= tierConfig.minChordSpacingMs &&
          gapFromPrev >= minChordNeighborGap &&
          gapToNext >= minChordNeighborGap
        );

        if (canPlaceChord) {
          const isChorus = (ev.sectionType === 'chorus');
          const isDropEntry = (isChorus && isFirstInPhrase && ev.isDownbeat);
          const isBigImpact = (ev.role === 5 || (ev.isDownbeat && ev.salience >= 1.32) || (isFinalChorus && ev.isDownbeat));
          const chordChance = isChorus
            ? Math.min(0.75, tierConfig.chordProbChorus * (isFinalChorus ? 1.25 : 1.0))
            : tierConfig.chordProbVerse;
          const deterministicTrigger = isDropEntry
            ? (chordChance > 0)
            : ((((pIdx * 7 + i * 13) % 100) / 100) < chordChance);

          if ((isDropEntry || isBigImpact) && deterministicTrigger) {
            // En Tiempo 1 de estribillo, acorde abierto simetrico (pulgares 0 + 2) para sensacion epica
            let partnerLane = targetLane === 0 ? maxLane : (targetLane === maxLane ? 0 : (evPitch >= 0.5 ? maxLane : 0));
            if (isDropEntry && targetLane === 1 && numLanes === 3) {
              primaryNote.lane = 0;
              primaryNote.originalLane = 0;
              laneLastTapMs[0] = t;
              partnerLane = 2;
            }
            if (partnerLane !== primaryNote.lane && (t - laneLastTapMs[partnerLane]) >= tierConfig.minSameLaneGapMs) {
              choreographedNotes.push({
                id: choreographedNotes.length + 1,
                lane: partnerLane,
                originalLane: partnerLane,
                sourceKeys: numLanes,
                timestamp_ms: t,
                original_timestamp: t,
                type: 'tap',
                duration_ms: 0,
                end_timestamp_ms: null,
                direction: 'up',
                swipeDirection: 'up',
                _sectionType: ev.sectionType || 'verse',
                _musicalRole: 'accent_chord',
                _isDownbeat: Boolean(ev.isDownbeat),
                _isAccent: true,
                _isPhraseStart: isFirstInPhrase,
                _isPhraseEnd: isLastInPhrase,
                _pitchNorm: evPitch,
                _energyNorm: ev.phraseEnergy || 0.7,
                _beatInBar: ev.beatInBar ?? 0
              });
              laneLastTapMs[partnerLane] = t;
              lastChordMs = t;
            }
          }
        }
      }

      if (recordedPhraseLanes.length >= 4) {
        if (sigKey.length >= 6 && !motifMemory.has(sigKey)) {
          motifMemory.set(sigKey, recordedPhraseLanes);
        }
        if (!groupMotifMemory.has(canonicalGroup)) {
          groupMotifMemory.set(canonicalGroup, recordedPhraseLanes);
        }
      }
    }

    choreographedNotes.sort((a, b) => a.timestamp_ms - b.timestamp_ms || a.lane - b.lane);
    choreographedNotes.forEach((n, idx) => { n.id = idx + 1; });

    const calculatedStars = LaneRemapper.calculateObjectiveStars(choreographedNotes, bpm, tier);
    return {
      notes: choreographedNotes,
      stars: calculatedStars
    };
  }

  /**
   * Conserva el buffer de audio integro sin duplicar ni poner en bucle cortes de preview.
   */
  static extendStudioBufferIfShort(audioBuffer, originalBlob) {
    return { buffer: audioBuffer, blob: originalBlob };
  }

  /**
   * Genera un paquete completo de cancion a partir de un archivo o Blob de audio (.mp3, .wav, .ogg, .m4a, .flac)
   */
  static async createPlayableChartFromAudioFile(fileOrBlob, customMeta = {}) {
    const safeMeta = (customMeta && typeof customMeta === 'object') ? customMeta : { densityMode: typeof customMeta === 'string' ? customMeta : 'hard' };
    const fileMeta = this.parseFilenameMetadata((fileOrBlob && fileOrBlob.name) || safeMeta.title || 'Cancion');
    const title = (safeMeta.title && String(safeMeta.title).trim()) || fileMeta.title || 'Canción Generada';
    const artist = (safeMeta.artist && String(safeMeta.artist).trim()) || fileMeta.artist || 'Artista';
    const requestedDensity = safeMeta.densityMode || 'hard';
    const sourceLabel = safeMeta.sourceLabel || 'Motor Maestro DSP v10';

    // Lanzar busqueda de letras en paralelo mientras se decodifica y analiza el audio (0ms de bloqueo extra)
    const lyricsTask = LrcLibLyricsHelper.fetchSyncedLyrics(title, artist, 0).catch(() => []);

    let decodedBuffer = await this.decodeAudio(fileOrBlob);
    const extended = this.extendStudioBufferIfShort(decodedBuffer, fileOrBlob);
    let finalAudioBuffer = extended.buffer;
    const finalAudioBlob = extended.blob;
    decodedBuffer = null;
    const analysis = await this.analyzeAudioBufferAsync(finalAudioBuffer, { densityMode: requestedDensity, targetLanes: 3 });
    finalAudioBuffer = null;

    try {
      const syncedLyrics = await Promise.race([
        lyricsTask,
        new Promise(resolve => setTimeout(() => resolve(null), 120))
      ]);
      if (syncedLyrics && syncedLyrics.length > 0) {
        for (const tKey of Object.keys(analysis.tierNotes || {})) {
          LrcLibLyricsHelper.attachLyricsToNotes(analysis.tierNotes[tKey], syncedLyrics);
        }
      } else {
        lyricsTask.then(lateLyrics => {
          if (typeof window !== 'undefined' && window.engine && window.engine.isRunning) return;
          if (lateLyrics && lateLyrics.length > 0) {
            for (const tKey of Object.keys(analysis.tierNotes || {})) {
              LrcLibLyricsHelper.attachLyricsToNotes(analysis.tierNotes[tKey], lateLyrics);
            }
          }
        }).catch(() => {});
      }
    } catch (_) {}

    const baseId = safeMeta.id || `dsp_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`;
    const diffNameMap = {
      easy: 'Fácil',
      medium: 'Media',
      hard: 'Difícil',
      extreme: 'Extrema',
      impossible: 'Imposible'
    };

    const rawDiffList = (analysis.availableTiers || ['easy', 'medium', 'hard']).map(tier => {
      const st = analysis.tierStars?.[tier] || (tier === 'easy' ? 1.6 : tier === 'medium' ? 2.8 : tier === 'hard' ? 4.2 : tier === 'extreme' ? 5.9 : 8.2);
      const tName = diffNameMap[tier] || 'Difícil';
      return {
        id: `${baseId}_${tier}`,
        sourceDiffId: `${baseId}_${tier}`,
        name: tName,
        stars: st,
        densityMode: tier,
        keys: 3,
        label: `${tName} (${st.toFixed(1)}★)`
      };
    });

    const difficulties = LaneRemapper.normalizeSongDifficulties(rawDiffList, baseId);
    const effectiveDensity = (analysis.availableTiers || []).includes(requestedDensity)
      ? requestedDensity
      : (analysis.availableTiers?.[analysis.availableTiers.length - 1] || 'hard');
    const chosenDiffName = safeMeta.difficultyName || diffNameMap[effectiveDensity] || 'Difícil';

    return {
      id: baseId,
      title,
      artist,
      creator: sourceLabel,
      thumbnail: safeMeta.thumbnail || './app_logo.png',
      bpm: analysis.bpm,
      firstBeatOffsetMs: analysis.firstBeatOffsetMs,
      chorusStartSec: analysis.chorusStartSec,
      maxAllowedTier: analysis.maxAllowedTier,
      stars: analysis.tierStars?.[effectiveDensity] || analysis.stars,
      difficulties,
      tierNotes: analysis.tierNotes,
      tierRawNotes: analysis.tierRawNotes,
      tierStars: analysis.tierStars,
      _choreographedVersion: 10,
      _fullTrackVersion: 10,
      rawNotes: analysis.rawNotes,
      notes: analysis.notes,
      audioBlob: finalAudioBlob,
      metadata: {
        id: baseId,
        title,
        artist,
        creator: sourceLabel,
        difficulty_name: chosenDiffName,
        stars: analysis.tierStars?.[effectiveDensity] || analysis.stars,
        bpm: analysis.bpm,
        firstBeatOffsetMs: analysis.firstBeatOffsetMs,
        chorusStartSec: analysis.chorusStartSec,
        total_notes: analysis.notes.length,
        source_keys: 3,
        num_lanes: 3
      }
    };
  }

  /**
   * Genera en < 50ms un mapa de piano completo de 5 dificultades (Facil a Imposible)
   * estructurado por secciones reales (Intro -> Estrofa -> Subida -> Estribillo -> Puente -> Final)
   * y anclado al fraseo real de letras LRC cuando estan disponibles, para reproduccion instantanea.
   */
  static async createInstantPlayableChartFromMetadata(rawTitle, rawArtist, durationSec = 195, customMeta = {}) {
    const title = String(rawTitle || customMeta.title || 'Canción').trim();
    const artist = String(rawArtist || customMeta.artist || 'Artista').trim();
    const requestedDensity = customMeta.densityMode || 'hard';
    const sourceLabel = customMeta.sourceLabel || 'Motor Maestro Instantaneo v10';
    const baseId = customMeta.id || `yt_inst_${Date.now()}`;
    const safeDurSec = Math.max(65, Math.min(480, Number(durationSec) || 195));

    let syncedLyrics = [];
    try {
      syncedLyrics = await Promise.race([
        LrcLibLyricsHelper.fetchSyncedLyrics(title, artist, safeDurSec),
        new Promise(resolve => setTimeout(() => resolve([]), 900))
      ]) || [];
    } catch (_) {}

    const hash = `${title.toLowerCase()}__${artist.toLowerCase()}`.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0);
    const absHash = Math.abs(hash);

    // Si hay letras LRC, inferir un BPM aproximado mas realista a partir de la cadencia media de versos
    let bpm = 102 + (absHash % 30);
    if (syncedLyrics.length >= 10) {
      const diffs = [];
      for (let i = 1; i < syncedLyrics.length; i++) {
        const d = syncedLyrics[i].timeMs - syncedLyrics[i - 1].timeMs;
        if (d >= 1200 && d <= 6500) diffs.push(d);
      }
      if (diffs.length >= 6) {
        diffs.sort((a, b) => a - b);
        const medLineMs = diffs[Math.floor(diffs.length * 0.5)];
        // Una linea tipica ocupa 4 u 8 pulsos
        let est = (60000 * 4) / medLineMs;
        while (est < 86) est *= 2;
        while (est > 152) est /= 2;
        bpm = Math.round(est);
      }
    }

    const beatMs = 60000 / bpm;
    const firstBeatOffsetMs = 480;
    const chorusStartSec = Math.round(Math.max(24, Math.min(56, safeDurSec * 0.27)));
    const totalMs = safeDurSec * 1000;

    // Patrones ritmicos musicales humanos (con respiros reales y sincopas suaves)
    const introRhythms = [
      [1.0, 1.0, 1.0, 1.0, 1.5, 0.5, 1.0, 1.0],
      [1.0, 0.5, 0.5, 1.0, 1.0, 1.0, 1.5, 1.5]
    ];
    const verseRhythms = [
      [0.75, 0.75, 0.5, 1.0, 0.5, 0.5, 1.0, 1.5],
      [1.0, 0.5, 0.5, 1.0, 0.75, 0.75, 1.0, 1.25],
      [0.5, 1.0, 0.5, 1.0, 0.5, 0.5, 1.5, 1.0]
    ];
    const buildupRhythms = [
      [0.75, 0.75, 0.5, 0.5, 0.5, 0.5, 0.5, 1.0],
      [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.25]
    ];
    const chorusRhythms = [
      [0.5, 0.5, 0.75, 0.75, 0.5, 0.5, 1.0, 1.0],
      [0.75, 0.5, 0.75, 0.5, 0.5, 0.5, 0.75, 1.25],
      [0.5, 0.5, 1.0, 0.5, 0.5, 0.5, 0.5, 1.0]
    ];
    const melodicContours = [
      [0.20, 0.45, 0.78, 0.54, 0.24, 0.50, 0.84, 0.52],
      [0.82, 0.56, 0.22, 0.48, 0.76, 0.52, 0.28, 0.18],
      [0.24, 0.28, 0.52, 0.82, 0.78, 0.50, 0.22, 0.68],
      [0.48, 0.80, 0.52, 0.20, 0.54, 0.86, 0.50, 0.24]
    ];

    const rawEvents = [];
    const phrases = [];
    let curMs = Math.max(1620, firstBeatOffsetMs + beatMs * 2);
    let stepIdx = 0;

    // Construir mapa rapido de lineas LRC para alinear fraseo vocal real
    const validLrc = syncedLyrics.filter(l => l && l.timeMs >= 1400 && l.timeMs <= totalMs - 1500);

    while (curMs < totalMs - 1600) {
      const secNow = curMs / 1000;
      const inIntro = secNow < 11;
      const inOutro = secNow > safeDurSec - 12;
      const inChorus1 = (secNow >= chorusStartSec && secNow <= chorusStartSec + 32);
      const inChorus2 = (secNow >= safeDurSec * 0.62 && secNow <= safeDurSec * 0.86);
      const inBuildup = (secNow >= chorusStartSec - 9 && secNow < chorusStartSec) ||
                        (secNow >= safeDurSec * 0.56 && secNow < safeDurSec * 0.62);
      const inBridge = (secNow >= safeDurSec * 0.48 && secNow < safeDurSec * 0.56);

      const sectionType = inIntro
        ? 'intro'
        : (inOutro ? 'outro' : (inChorus1 || inChorus2 ? 'chorus' : (inBuildup ? 'buildup' : (inBridge ? 'bridge' : 'verse'))));

      const phraseIdx = Math.floor(stepIdx / 8);
      const stepInPhrase = stepIdx % 8;
      // Estribillo 1 y Estribillo 2 comparten el mismo grupo de motivo para coherencia humana
      const canonicalMotifGroup = (sectionType === 'chorus') ? 900 : (sectionType === 'verse' ? 800 + (phraseIdx % 2) : phraseIdx);
      const contourArr = melodicContours[(canonicalMotifGroup + absHash) % melodicContours.length];
      const basePitch = contourArr[stepInPhrase];
      const pitchJitter = (((stepIdx * 31 + absHash) % 9) - 4) * 0.015;
      const pitchVal = Math.max(0.08, Math.min(0.92, basePitch + pitchJitter));

      let nearLrcLine = null;
      for (let i = 0; i < validLrc.length; i++) {
        if (Math.abs(curMs - validLrc[i].timeMs) <= beatMs * 0.42) {
          nearLrcLine = validLrc[i];
          break;
        }
      }

      const isDownbeat = (stepInPhrase === 0);
      const isBackbeat = (stepInPhrase === 2 || stepInPhrase === 6);
      const isHalfBar = (stepInPhrase === 4);
      const isPhraseEnd = (stepInPhrase === 7);
      const isChorus = (sectionType === 'chorus');
      const isCalm = (sectionType === 'intro' || sectionType === 'outro' || sectionType === 'bridge');

      const isHoldCandidate = !inIntro && (
        (isPhraseEnd && (phraseIdx % 2 === 1)) ||
        (nearLrcLine && isDownbeat && (phraseIdx % 3 === 0))
      );
      const holdDurMs = isHoldCandidate ? Math.round(beatMs * (isChorus ? 1.35 : 1.65)) : 0;

      const salience = isDownbeat
        ? (isChorus ? 1.58 : (isCalm ? 1.18 : 1.32))
        : (isHalfBar || isBackbeat
            ? (isChorus ? 1.18 : (isCalm ? 0.85 : 0.98))
            : (isChorus ? 0.78 : (isCalm ? 0.52 : 0.62)));

      rawEvents.push({
        timeMs: Math.round(curMs),
        snappedTimeMs: Math.round(curMs),
        salience: nearLrcLine ? salience + 0.24 : salience,
        pitch: pitchVal,
        pitchNorm: pitchVal,
        leadPitchNorm: pitchVal,
        phraseIndex: phraseIdx,
        canonicalMotifGroup,
        phraseEnergy: isChorus ? 0.92 : (sectionType === 'buildup' ? 0.76 : (isCalm ? 0.38 : 0.60)),
        isDownbeat,
        isBackbeat,
        beatInBar: Math.floor(stepInPhrase / 2) % 4,
        isAccent: isDownbeat || (isChorus && isHalfBar) || isPhraseEnd,
        role: isDownbeat && isChorus ? 5 : (pitchVal <= 0.34 ? 0 : (pitchVal >= 0.66 ? 2 : (isBackbeat ? 1 : 3))),
        subdivType: (isDownbeat || isHalfBar) ? 1 : (stepInPhrase % 2 === 0 ? 2 : 4),
        metricWeight: isDownbeat ? 1.18 : (isHalfBar ? 1.04 : (isBackbeat ? 0.96 : 0.82)),
        chromaChange: isDownbeat ? 0.35 : 0.08,
        sectionType,
        isTrueSustainedNote: isHoldCandidate,
        sustainMs: holdDurMs,
        sustainDurationMs: holdDurMs
      });

      const rSet = isChorus
        ? chorusRhythms
        : (sectionType === 'buildup' ? buildupRhythms : (isCalm ? introRhythms : verseRhythms));
      const rPat = rSet[(canonicalMotifGroup + absHash) % rSet.length];
      const beatStep = rPat[stepInPhrase] || 0.75;
      const advanceMs = isHoldCandidate
        ? Math.max(beatMs * 1.15, holdDurMs + beatMs * 0.40)
        : Math.max(165, beatMs * beatStep);
      curMs += advanceMs;
      stepIdx++;
    }

    const availableTiers = ['easy', 'medium', 'hard', 'extreme', 'impossible'];
    const tierNotes = {};
    const tierRawNotes = {};
    const tierStars = {};

    for (const tier of availableTiers) {
      const built = this.buildHumanChoreographedTierChart(
        rawEvents,
        phrases,
        bpm,
        firstBeatOffsetMs,
        safeDurSec,
        tier,
        3
      );
      if (syncedLyrics.length > 0) {
        LrcLibLyricsHelper.attachLyricsToNotes(built.notes, syncedLyrics);
      }
      tierNotes[tier] = built.notes;
      tierRawNotes[tier] = built.notes;
      tierStars[tier] = LaneRemapper.calculateObjectiveStars(built.notes, bpm, tier);
    }

    const diffNameMap = {
      easy: 'Fácil',
      medium: 'Media',
      hard: 'Difícil',
      extreme: 'Extrema',
      impossible: 'Imposible'
    };

    const rawDiffList = availableTiers.map(tier => {
      const st = tierStars[tier] || 4.0;
      const tName = diffNameMap[tier] || 'Difícil';
      return {
        id: `${baseId}_${tier}`,
        sourceDiffId: `${baseId}_${tier}`,
        name: tName,
        stars: st,
        densityMode: tier,
        keys: 3,
        label: `${tName} (${st.toFixed(1)}★)`
      };
    });

    const difficulties = LaneRemapper.normalizeSongDifficulties(rawDiffList, baseId);
    const effectiveDensity = availableTiers.includes(requestedDensity) ? requestedDensity : 'hard';
    const chosenDiffName = customMeta.difficultyName || diffNameMap[effectiveDensity] || 'Difícil';

    return {
      id: baseId,
      title,
      artist,
      creator: sourceLabel,
      thumbnail: customMeta.thumbnail || './app_logo.png',
      bpm,
      firstBeatOffsetMs,
      chorusStartSec,
      durationSec: Math.round(safeDurSec),
      maxAllowedTier: 'impossible',
      stars: tierStars[effectiveDensity] || 4.2,
      difficulties,
      tierNotes,
      tierRawNotes,
      tierStars,
      _choreographedVersion: 10,
      _fullTrackVersion: 10,
      rawNotes: tierRawNotes[effectiveDensity] || [],
      notes: tierNotes[effectiveDensity] || [],
      audioUrl: customMeta.audioUrl || '',
      audioBlob: null,
      metadata: {
        id: baseId,
        title,
        artist,
        creator: sourceLabel,
        difficulty_name: chosenDiffName,
        stars: tierStars[effectiveDensity] || 4.2,
        bpm,
        firstBeatOffsetMs,
        chorusStartSec,
        total_notes: (tierNotes[effectiveDensity] || []).length,
        source_keys: 3,
        num_lanes: 3
      }
    };
  }
}

// ==========================================
// 10. LRCLIB SYNCED LYRICS HELPER (Letras de Karaoke Automáticas)
// ==========================================

class LrcLibLyricsHelper {
  static parseLrcString(lrcText = '') {
    if (!lrcText || typeof lrcText !== 'string') return [];
    const lines = lrcText.split(/\r?\n/);
    const entries = [];
    const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

    for (const rawLine of lines) {
      const text = rawLine.replace(timeRegex, '').trim();
      if (!text) continue;
      let match;
      timeRegex.lastIndex = 0;
      while ((match = timeRegex.exec(rawLine)) !== null) {
        const min = parseInt(match[1], 10) || 0;
        const sec = parseInt(match[2], 10) || 0;
        const fracStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
        const ms = parseInt(fracStr, 10) || 0;
        const totalMs = min * 60000 + sec * 1000 + ms;
        entries.push({ timeMs: totalMs, text });
      }
    }

    entries.sort((a, b) => a.timeMs - b.timeMs);
    return entries;
  }

  static async fetchSyncedLyrics(title, artist, durationSec = 0) {
    const cleanTitle = String(title || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
    const cleanArtist = String(artist || '').replace(/\b(Estudio Acústico DSP|Artista Local|MIDI|Unknown)\b/gi, '').trim();
    if (!cleanTitle || cleanTitle.length < 2) return [];

    const query = encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim());
    const urls = [
      `/api/v1/lyrics?q=${query}&title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}`,
      `https://lrclib.net/api/search?q=${query}`
    ];

    for (const url of urls) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1400);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (Array.isArray(data?.results) ? data.results : []);
        const withSynced = list.find(item => item && typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 20);
        if (withSynced) {
          return this.parseLrcString(withSynced.syncedLyrics);
        }
      } catch (_) {}
    }
    return [];
  }

  static attachLyricsToNotes(notes = [], lrcEntries = []) {
    if (!Array.isArray(notes) || notes.length === 0 || !Array.isArray(lrcEntries) || lrcEntries.length === 0) {
      return notes;
    }

    for (const line of lrcEntries) {
      const words = line.text.split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;

      // Buscar las notas más cercanas dentro de la ventana de este verso
      let startIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < notes.length; i++) {
        const nMs = notes[i].timestamp_ms ?? notes[i].timeMs ?? 0;
        const d = Math.abs(nMs - line.timeMs);
        if (d < bestDist && d <= 1800) {
          bestDist = d;
          startIdx = i;
        }
      }
      if (startIdx === -1) continue;

      for (let w = 0; w < words.length && (startIdx + w) < notes.length; w++) {
        const targetNote = notes[startIdx + w];
        if (!targetNote.lyric) {
          targetNote.lyric = words[w];
        }
      }
    }
    return notes;
  }
}

// Export to global window scope
if (typeof window !== 'undefined') {
  window.LaneRemapper = LaneRemapper;
  window.OsuManiaParser = OsuManiaParser;
  window.BeatSaberParser = BeatSaberParser;
  window.SongIniParser = SongIniParser;
  window.ArchiveHelper = ArchiveHelper;
  window.CloneHeroParser = CloneHeroParser;
  window.MidiChartParser = MidiChartParser;
  window.SngUnpacker = SngUnpacker;
  window.PackageUnpacker = PackageUnpacker;
  window.IndexedDBStorage = IndexedDBStorage;
  window.UltraStarParser = UltraStarParser;
  window.AudioAutoMapper = AudioAutoMapper;
  window.LrcLibLyricsHelper = LrcLibLyricsHelper;
}

// Dedicated Web Worker handler for zero-jank background DSP analysis
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = function(ev) {
    const msg = ev && ev.data;
    if (!msg || msg.type !== 'analyzePcm') return;
    try {
      const chL = msg.chL;
      const chR = msg.chR || null;
      const sampleRate = msg.sampleRate || 44100;
      const fakeAudioBuffer = {
        sampleRate,
        length: chL.length,
        duration: chL.length / sampleRate,
        numberOfChannels: chR ? 2 : 1,
        getChannelData: (idx) => (idx === 1 && chR ? chR : chL)
      };
      const result = AudioAutoMapper.analyzeAudioBuffer(fakeAudioBuffer, msg.options || {});
      self.postMessage({ id: msg.id, ok: true, result });
    } catch (err) {
      self.postMessage({ id: msg.id, ok: false, error: (err && err.message) ? err.message : String(err) });
    }
  };
}
